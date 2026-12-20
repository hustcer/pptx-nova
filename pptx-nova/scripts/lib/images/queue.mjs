import { existsSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  contract,
  ensure,
  hash,
  readBounded,
  digest,
  save,
  regular,
  version,
  required,
} from './common.mjs'
import { withOriginal, inputHash, needsContinuity, checkDecision } from './dependencies.mjs'
import { decode, header } from './raster.mjs'
import { generate } from './providers.mjs'
import { checkCandidate } from './layout.mjs'
import { groups, selectCandidate, generationHash } from './candidates.mjs'

export function storeBlob(root, bytes) {
  const name = digest(bytes),
    file = join(root, name)
  if (!existsSync(file)) {
    const tmp = join(root, randomUUID())
    writeFileSync(tmp, bytes, { flag: 'wx', mode: 0o600 })
    renameSync(tmp, file)
  }
  ensure(digest(readBounded(regular(file))) === name, 'Corrupt stored image')
  return name
}
export function bytesOf(root, key) {
  ensure(/^[a-f0-9]{64}$/.test(key), 'Invalid image key')
  const bytes = readBounded(regular(join(root, key)))
  ensure(digest(bytes) === key, 'Image hash changed')
  return bytes
}
export function receive(ctx, task, bytes, source, normalize = false) {
  const originalHash = storeBlob(ctx.root, bytes)
  const { data, ...file } = decode(bytes, {
    transparent: task.request.background === 'transparent',
    allowNormalize: normalize,
  })
  ensure(file.originalHash === originalHash, 'Input changed')
  // A retry keeps beforeHash pinned to the original. Also exclude the
  // rejected replacement for this request, without ruling out reframing.
  const repair = ctx.state.repairs?.at(-1)
  if (
    repair?.action === 'replace' &&
    task.placements.some((p) => p.revisionChecks?.kind && p.placementId === repair.placement) &&
    repair.to.some((p) => p.placementId === repair.placement && p.requestHash === inputHash(task))
  ) {
    const failed = repair.from.find((p) => p.placementId === repair.placement)
    ensure(
      file.contentHash !== failed.contentHash,
      'Cannot reuse the failed image for a replacement',
    )
  }
  storeBlob(ctx.root, data)
  const candidate = { ...file, source }
  accept(task, candidate)
  return candidate
}
export function accept(task, candidate) {
  const placements = checkCandidate(task, candidate)
  task.candidate = candidate
  task.actual = placements
  task.candidateId = hash([
    generationHash(task),
    candidate.contentHash,
    placements.map((p) => p.placementHash),
  ])
  task.status = 'validated'
  delete task.reason
}
export function importReceipt(ctx, r, path) {
  contract('receipt', r)
  const { requestHash } = r
  const t = ctx.state.tasks.find((t) => t.id === r.taskId && inputHash(t) === requestHash)
  ensure(
    r.schemaVersion === version('receipt') && t?.status === 'waiting-input' && !t.waitingFor,
    'Stale or mismatched receipt',
  )
  const kind = r.source?.kind
  const allowed = {
    generate: ['ai'],
    user: ['user'],
    licensed: ['licensed'],
    manual: ['user', 'licensed', 'ai'],
  }[t.request.sourcePolicy]
  ensure(allowed.includes(kind) && r.source.licenseRisk === 'none', 'Unapproved image origin')
  const licenseNote = required(r.source.licenseNote, 'Rights basis')
  const bytes = readBounded(regular(path))
  ensure(r.contentHash === digest(bytes), 'Receipt file hash mismatch')
  const same = ctx.state.tasks.filter(
    (other) =>
      !other.waitingFor && other.status === 'waiting-input' && inputHash(other) === requestHash,
  )
  const candidate = receive(ctx, t, bytes, { kind, licenseNote }, r.allowNormalize === true)
  for (const other of same) if (other !== t) accept(other, candidate)
  const row = ctx.state.ledger.findLast((row) => row.requestHash === requestHash)
  if (row)
    Object.assign(row, {
      status: 'received',
      blob: candidate.originalHash,
      normalizedHash: candidate.contentHash,
    })
  ctx.persist()
  exportWaiting(ctx)
  return t
}

export function pendingReview(state, route) {
  return {
    schemaVersion: version('review'),
    snapshot: state.snapshot,
    entries: state.tasks
      .filter((t) => !t.waitingFor && t.status === 'validated')
      .map((t) => ({
        taskId: t.id,
        candidateId: t.candidateId,
        contentHash: t.candidate.contentHash,
        placements: t.actual.map((p) => p.placementHash),
        ...(t.anchor ||
        (route?.studio &&
          route.referencePolicy?.allowReferenceUpload &&
          t.request.sourcePolicy === 'generate' &&
          t.candidate.source.kind === 'ai')
          ? { allowReference: false }
          : {}),
        ...(needsContinuity(t) ? { continuity: { style: '', subject: '', action: '' } } : {}),
        reviewer: '',
        decision: '',
        observations: '',
        rightsBasis: t.candidate.source.licenseNote ?? '',
      })),
  }
}
export function applyReview(ctx, review, select, cascade) {
  contract('review', review)
  const expected = pendingReview(ctx.state, ctx.route)
  const seen = new Set()
  ensure(
    review.schemaVersion === expected.schemaVersion &&
      review.snapshot === expected.snapshot &&
      review.entries?.length,
    'Stale or empty review',
  )
  for (const r of review.entries) {
    const matches = (t) => t.id === r.taskId && t.candidateId === r.candidateId
    const t = ctx.state.tasks.find(matches)
    const key = r.taskId + ':' + r.candidateId
    ensure(!seen.has(key), 'Duplicate review entry')
    seen.add(key)
    if (t?.review && select && hash(t.review) === hash(r)) {
      bytesOf(ctx.root, r.contentHash)
      continue
    }
    const current = expected.entries.find(
      (e) => e.taskId === r.taskId && e.candidateId === r.candidateId,
    )
    ensure(
      current &&
        t.status === 'validated' &&
        current.candidateId === r.candidateId &&
        current.contentHash === r.contentHash &&
        hash(current.placements) === hash(r.placements),
      'Stale image review',
    )
    ensure(
      ['human', 'vision'].includes(r.reviewer) && ['approved', 'rejected'].includes(r.decision),
      'Invalid review decision',
    )
    required(r.observations, 'Visual observations')
    if (r.decision === 'approved') required(r.rightsBasis, 'Rights basis')
    bytesOf(ctx.root, r.contentHash)
    if (r.decision === 'approved') checkDecision(t, r)
    t.review = r
    t.status = r.decision
  }
  if (select)
    for (const group of groups(ctx.state.tasks)) {
      const approved = group.filter((t) => t.status === 'approved')
      if (
        approved.length === 1 &&
        !approved[0].waitingFor &&
        group.every((t) => ['approved', 'rejected'].includes(t.status))
      )
        selectCandidate(ctx.state, approved[0], cascade)
    }
}
function reserve(ctx, t) {
  const { ledger } = ctx.state,
    { budget, maxMicrosPerRequest } = ctx.route
  const limit = budget.maxCostUSD === undefined ? Infinity : Math.round(budget.maxCostUSD * 1e6)
  const count = new Set(ledger.map((r) => r.requestHash))
  count.add(inputHash(t))
  if (
    ledger.length >= budget.maxRequests ||
    count.size > budget.maxImages ||
    ledger.reduce((a, r) => a + (r.reservedMicros ?? 0), 0) + (maxMicrosPerRequest ?? 0) > limit
  )
    return null
  const row = {
    key: randomUUID(),
    task: t.id,
    requestHash: inputHash(t),
    status: 'running',
    reservedMicros: maxMicrosPerRequest ?? null,
  }
  ledger.push(row)
  t.status = 'running'
  ctx.persist()
  return row
}
function stop(t, reason, status = 'blocked') {
  t.status = status
  t.reason = reason
}
export async function resolveQueue(ctx, only) {
  const { state, route, root, persist } = ctx
  const groups = new Map()
  for (const t of state.tasks) {
    if (t.waitingFor) continue
    if (only && !t.placements.some((p) => only.has(p.placementId))) continue
    if (!['planned', 'running', 'retryable', 'received'].includes(t.status)) continue
    if (t.request.mode === 'manual') {
      t.status = 'waiting-input'
      continue
    }
    const key = inputHash(t)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(t)
  }
  const pending = [...groups.values()]
  let concurrency = route.budget.maxConcurrency,
    halt = false
  // A provider cooldown covers the entire queue, including previously unstarted tasks.
  // Reservations are ordered by submission, but concurrent responses can finish out of order.
  let resumeAt = 0
  for (const row of state.ledger) {
    if (row.status !== 'rate-limited') continue
    resumeAt = Math.max(resumeAt, row.retryAt ?? 0)
    concurrency = Math.min(concurrency, row.concurrency ?? 1)
  }
  ensure(Number.isSafeInteger(concurrency) && concurrency > 0, 'Invalid recovered concurrency')
  const denied = state.ledger.some(
    (r) => [401, 402, 403].includes(r.httpStatus) || r.quota === true,
  )
  async function execute(t) {
    const requestHash = inputHash(t)
    let row = state.ledger.findLast((r) => r.requestHash === requestHash)
    if (row?.status === 'running') {
      row.status = 'unknown-outcome'
      return stop(
        t,
        row.download === 'pending'
          ? 'Submitted but download interrupted; reconcile the original request'
          : 'Interrupted submission',
        'unknown-outcome',
      )
    }
    if (row?.status === 'unknown-outcome')
      return stop(t, 'Check the original request', 'unknown-outcome')
    if (row?.status === 'received') {
      try {
        receive(ctx, t, bytesOf(root, row.blob), { kind: 'ai' })
      } catch (e) {
        stop(t, e.message)
      }
      return
    }
    if (row?.status === 'waiting-input') {
      t.status = 'waiting-input'
      return
    }
    if (row?.status === 'rejected') return stop(t, 'Request was rejected')
    let images
    try {
      images = (withOriginal(t) ?? []).map(({ contentHash, format }) => {
        const bytes = bytesOf(root, contentHash)
        ensure(header(bytes).format === format, 'Reference format changed')
        return { bytes, format }
      })
    } catch (e) {
      return stop(t, e.message)
    }
    if (t.request.mode === 'host-native') {
      if (!reserve(ctx, t)) return stop(t, 'Budget exhausted')
      state.ledger.at(-1).status = 'waiting-input'
      t.status = 'waiting-input'
      return
    }
    if (
      state.ledger.filter((r) => r.requestHash === requestHash).length >
      route.budget.maxRetriesPerImage
    )
      return stop(t, 'Retry limit reached')
    if (denied) return stop(t, 'Provider authentication or quota blocked')
    const key = process.env[route.apiKeyEnv]
    if (!key) return stop(t, 'Missing credential', 'retryable')
    while (!halt) {
      if (Math.max(t.notBefore ?? 0, resumeAt) > Date.now()) {
        t.notBefore = Math.max(t.notBefore ?? 0, resumeAt)
        stop(t, 'Retry after cooldown', 'retryable')
        return
      }
      row = reserve(ctx, t)
      if (!row) return stop(t, 'Budget exhausted')
      let result
      try {
        result = await generate(t.request, key, images, (receipt) => {
          Object.assign(row, receipt, { download: 'pending' })
          persist()
        })
      } catch {
        row.status = 'unknown-outcome'
        return stop(t, 'Submission outcome unknown', 'unknown-outcome')
      }
      const { status, bytes, remoteId, usage } = result
      Object.assign(row, { httpStatus: status, remoteId, usage })
      if (row.download) row.download = bytes ? 'received' : 'failed'
      if (result.quota) {
        halt = true
        Object.assign(row, { status: 'rejected', quota: true })
        return stop(t, 'Provider quota exhausted')
      }
      if (status === 429) {
        row.status = 'rate-limited'
        concurrency = Math.max(1, Math.floor(concurrency / 2))
        const attempts = state.ledger.filter((r) => r.requestHash === requestHash).length
        const wait =
          Math.max(result.retryMs, 250 * 2 ** Math.min(10, attempts)) +
          Math.floor(Math.random() * 150)
        resumeAt = Math.max(resumeAt, Date.now() + wait)
        t.notBefore = resumeAt
        Object.assign(row, { retryAt: resumeAt, concurrency })
        stop(t, 'Rate limited', 'retryable')
        persist()
        if (attempts > route.budget.maxRetriesPerImage) {
          halt = true
          return stop(t, 'Retry limit reached')
        }
        if (wait > 5000) {
          halt = true
          return
        }
        await sleep(wait)
        continue
      }
      if ([401, 402, 403].includes(status)) halt = true
      if (status >= 500 || status === 408) {
        row.status = 'unknown-outcome'
        return stop(t, 'HTTP ' + status, 'unknown-outcome')
      }
      if (status >= 300 || !bytes) {
        row.status = 'rejected'
        return stop(
          t,
          status >= 300 ? 'HTTP ' + status : (result.failure ?? 'No single image returned'),
        )
      }
      Object.assign(row, { status: 'received', blob: storeBlob(root, bytes) })
      t.status = 'received'
      persist()
      try {
        receive(ctx, t, bytes, { kind: 'ai' })
      } catch (e) {
        stop(t, e.message)
      }
      return
    }
  }
  while (pending.length && !halt) {
    const batch = pending.splice(0, concurrency)
    const results = await Promise.allSettled(
      batch.map(async ([first, ...rest]) => {
        await execute(first)
        for (const t of rest) {
          if (first.candidate) {
            try {
              accept(t, first.candidate)
            } catch (e) {
              stop(t, e.message)
            }
          } else
            Object.assign(t, {
              status: first.status,
              reason: first.reason,
              notBefore: first.notBefore,
            })
        }
        persist()
      }),
    )
    const failure = results.find((r) => r.status === 'rejected')
    if (failure) throw failure.reason
  }
  persist()
  exportWaiting(ctx)
}
export function exportWaiting({ root, state }) {
  const waiting = state.tasks.filter((t) => !t.waitingFor && t.status === 'waiting-input')
  const items = [...new Map(waiting.map((t) => [inputHash(t), t])).values()].map((t) => ({
    taskId: t.id,
    requestHash: inputHash(t),
    purpose: t.purpose,
    ...t.request,
    references: withOriginal(t),
    filename: t.id + (t.request.variant ? '.' + t.request.variant : '') + '.' + t.request.format,
  }))
  if (items.length || existsSync(join(root, 'requests.json'))) {
    save(root, 'requests.json', { items })
    const md = items
      .map((t) =>
        [
          '## ' + t.taskId,
          t.purpose,
          t.ratio + ' / ' + t.filename,
          t.prompt,
          ...(t.references ?? []).map((r, i) => i + 1 + ' ' + r.role + ' ' + r.contentHash),
        ].join('\n\n'),
      )
      .join('\n\n')
    saveText(root, md)
  }
}
function saveText(root, md) {
  const tmp = join(root, randomUUID())
  writeFileSync(tmp, md + '\n', { mode: 0o600, flag: 'wx' })
  renameSync(tmp, join(root, 'requests.md'))
}

export function pendingRequests(ledger, tasks, only) {
  const received = new Set(ledger.filter((r) => r.status === 'received').map((r) => r.requestHash))
  const attempted = new Set(ledger.map((r) => r.requestHash))
  const pending = new Set()
  for (const t of tasks) {
    if (t.waitingFor || t.request.mode === 'manual') continue
    if (only && !t.placements.some((p) => only.has(p.placementId))) continue
    const key = inputHash(t)
    // Missing credentials and queue cooldowns can defer even the first paid attempt.
    if (t.status === 'planned' && !received.has(key)) pending.add(key)
    if (t.status === 'retryable' && !attempted.has(key)) pending.add(key)
  }
  return pending
}

export function estimate(state, route, submissions, cascade) {
  const reserved = state.ledger.reduce((sum, r) => sum + (r.reservedMicros ?? 0), 0)
  const deferred = state.tasks.filter(
    (t) => t.waitingFor && (!cascade || cascade.includes(t.id)),
  ).length
  const maximum = submissions + deferred
  return {
    deferred,
    submissionRange: [submissions, maximum],
    cacheHits: state.tasks.filter((t) => t.candidate).length,
    reservedMicros: state.ledger.some((r) => !Number.isSafeInteger(r.reservedMicros))
      ? null
      : reserved,
    estimatedMaxMicros:
      maximum === 0 ? 0 : route.maxMicrosPerRequest ? maximum * route.maxMicrosPerRequest : null,
    remainingRequests: route.budget.maxRequests - state.ledger.length,
    remainingMicros:
      route.budget.maxCostUSD === undefined
        ? null
        : Math.round(route.budget.maxCostUSD * 1e6) - reserved,
  }
}
