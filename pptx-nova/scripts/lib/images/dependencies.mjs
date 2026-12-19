import { ensure, hash, required } from './common.mjs'

// Only edges retained after capability negotiation are generation dependencies.
function ordered(nodes) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const visited = new Set(),
    visiting = new Set(),
    result = []
  function visit(n) {
    if (visited.has(n.id)) return
    ensure(!visiting.has(n.id), 'Reference cycle at ' + n.id)
    visiting.add(n.id)
    for (const r of n.references ?? []) {
      const source = byId.get(r.taskId)
      ensure(source, 'Unknown reference task: ' + r.taskId)
      visit(source)
    }
    visiting.delete(n.id)
    visited.add(n.id)
    result.push(n)
  }
  for (const n of nodes) visit(n)
  return result
}

export function referencePlan(plan, route) {
  const sources = new Map(plan.items.map((i) => [i.id, i]))
  const policy = route.referencePolicy
  const anchors = new Set(),
    entries = new Map()
  for (const item of plan.items) {
    const refs = item.references ?? []
    const seen = new Set()
    if (item.useSubjectText) {
      ensure(
        item.sourcePolicy === 'generate' &&
          item.subjectIds?.length &&
          policy?.allowSubjectText === true,
        'Subject text needs explicit permission and subject IDs',
      )
    }
    if (!refs.length) continue
    ensure(item.sourcePolicy === 'generate', 'Only generation tasks can request references')
    const supported = (r) => policy?.allowReferenceUpload === true && policy.roles?.includes(r.role)
    let remaining = policy?.maxReferences ?? 0
    for (const r of refs) {
      const source = sources.get(r.taskId)
      ensure(source, 'Unknown reference task: ' + r.taskId)
      ensure(source.sourcePolicy === 'generate', 'Reference must be a generated concept')
      const key = r.taskId + ':' + r.role
      ensure(!seen.has(key), 'Duplicate reference')
      seen.add(key)
      if (r.role === 'subject')
        ensure(
          item.subjectIds?.some((id) => source.subjectIds?.includes(id)),
          'Subject reference needs a shared subject profile',
        )
      if (r.required !== false) {
        ensure(supported(r) && remaining > 0, 'Required reference unavailable: ' + key)
        remaining--
      } else required(r.fallback, 'Optional reference fallback')
    }
    const references = [],
      fallbacks = []
    for (const r of refs) {
      if (r.required === false) {
        if (!supported(r) || remaining === 0) {
          fallbacks.push(r)
          continue
        }
        remaining--
      }
      references.push({ taskId: r.taskId, role: r.role })
      anchors.add(r.taskId)
    }
    entries.set(item.id, { references, fallbacks })
  }
  ordered(plan.items.map(({ id }) => ({ id, references: entries.get(id)?.references })))
  return { anchors, entries }
}

export function descendants(tasks, id) {
  const result = new Set([id])
  for (const t of ordered(tasks))
    if (t.references?.some((r) => result.has(r.taskId))) result.add(t.id)
  result.delete(id)
  return [...result]
}

export function guardCascade(state, ids, allow = true) {
  if (!ids.length) return
  ensure(allow, 'Confirm affected reference tasks with --cascade: ' + ids.join(', '))
  for (const t of state.tasks.filter((t) => ids.includes(t.id))) {
    ensure(
      !['unknown-outcome', 'running'].includes(t.status),
      'Reconcile outstanding reference submission',
    )
    ensure(
      !state.locks?.some((l) => t.placements.some((p) => p.placementId === l.placement)),
      'Locked image dependency: ' + t.id,
    )
  }
}

export const needsContinuity = (t) =>
  !!(
    t.placements?.[0]?.revisionChecks?.originalReference ||
    t.references?.length ||
    t.placements?.[0]?.subjects?.length ||
    t.anchor
  )
export function checkDecision(t, review) {
  ensure(review?.decision === 'approved', 'Missing approved review')
  ensure(['human', 'vision'].includes(review.reviewer), 'Invalid reference reviewer')
  required(review.observations, 'Reference observations')
  if (t.anchor) ensure(review.allowReference === true, 'Reference permission required for ' + t.id)
  if (needsContinuity(t))
    for (const field of ['style', 'subject', 'action'])
      required(review.continuity?.[field], 'Continuity review ' + field)
}

// The static plan hash includes the edges. The submitted request identity
// depends on ordered roles and actual bytes, never on upstream task names.
export function originalInput(t) {
  const checks = t.placements?.[0]?.revisionChecks
  if (!checks?.originalReference) return
  const { role, format } = checks.originalReference
  return { role, format, contentHash: checks.beforeHash }
}
export function withOriginal(t, refs = t.referenceInputs) {
  const original = originalInput(t)
  return original ? [...(refs ?? []), original] : refs
}
export function inputHash(t) {
  const references = withOriginal(t)
  return references?.length ? hash({ ...t.request, references }) : t.requestHash
}
export const generationHash = (task) => task.originalRequestHash ?? inputHash(task)

export function synchronize(state, verify = false) {
  if (!state.tasks.some((t) => t.references?.length)) return
  const groups = new Map()
  for (const t of state.tasks) {
    if (!groups.has(t.id)) groups.set(t.id, [])
    groups.get(t.id).push(t)
  }
  const selected = new Map()
  for (const node of ordered(state.tasks)) {
    const variants = groups.get(node.id)
    const waiting = (node.references ?? [])
      .filter((r) => !selected.has(r.taskId))
      .map((r) => r.taskId)
    const inputs = waiting.length
      ? null
      : node.references?.map((r) => {
          const source = selected.get(r.taskId)
          const { contentHash, format } = source.candidate
          return { role: r.role, contentHash, format }
        })
    for (const t of variants) {
      if (waiting.length) {
        t.waitingFor = [...new Set(waiting)]
        continue
      }
      delete t.waitingFor
      if (inputs?.length && hash(t.referenceInputs ?? []) !== hash(inputs)) {
        ensure(!verify, 'Changed reference inputs')
        ensure(
          !['running', 'unknown-outcome'].includes(t.status),
          'Reconcile outstanding reference submission',
        )
        for (const key of [
          'candidate',
          'candidateId',
          'actual',
          'originalRequestHash',
          'previousSelection',
          'review',
          'reason',
          'notBefore',
        ])
          delete t[key]
        t.referenceInputs = inputs
        t.status = 'planned'
        state.bound = null
      }
      if (t.status === 'selected' && t.anchor) {
        verifyReference(t, state.ledger)
        selected.set(t.id, t)
      }
    }
  }
}

export function verifyReference(t, ledger) {
  ensure(
    t.status === 'selected' &&
      t.request.sourcePolicy === 'generate' &&
      t.request.mode !== 'manual' &&
      t.review?.allowReference === true,
    'Reference permission required for ' + t.id,
  )
  const review = t.review
  ensure(
    t.candidate?.source.kind === 'ai' &&
      review?.decision === 'approved' &&
      review.taskId === t.id &&
      review.contentHash === t.candidate.contentHash &&
      review.candidateId === t.candidateId &&
      hash(t.actual.map((p) => p.placementHash)) === hash(review.placements) &&
      hash([generationHash(t), review.contentHash, review.placements]) === t.candidateId,
    'Stale reference selection',
  )
  const receipt = ledger.find(
    (row) =>
      row.status === 'received' &&
      row.requestHash === generationHash(t) &&
      row.blob === t.candidate.originalHash,
  )
  ensure(
    receipt && (receipt.normalizedHash ?? receipt.blob) === t.candidate.contentHash,
    'Missing reference generation receipt',
  )
  required(review.rightsBasis, 'Reference rights')
  checkDecision(t, review)
}
