import { join } from 'node:path'
import { assertLocks, chosen, carryReview, generationHash } from './candidates.mjs'
import { ensure, hash, contract, json, regular, save } from './common.mjs'
import { accept, bytesOf } from './queue.mjs'
import { scopeIds } from './scope.mjs'
import { synchronize, verifyReference } from './dependencies.mjs'

export function historyId({ history: _history, ...record }) {
  return hash(record)
}

export function verifyOriginals(root, state) {
  const records = new Map()
  for (const t of state.tasks) {
    const p = t.placements[0]
    const pin = p.revisionChecks?.originalReference
    if (!pin) continue
    const key = pin.history
    if (!records.has(key)) {
      ensure(state.history?.includes(key), 'Unknown original reference')
      const old = contract('state', json(regular(join(root, 'history-' + key + '.json'))))
      ensure(hash(old) === key, 'Changed original reference history')
      records.set(key, chosen(old.tasks))
    }
    const prior = records
      .get(key)
      .find((o) => o.placements.some((r) => r.placementId === p.placementId))
    ensure(
      prior?.candidate?.contentHash === p.revisionChecks.beforeHash &&
        prior.candidate.format === pin.format,
      'Stale original reference',
    )
    verifyReference(prior, state.ledger)
    bytesOf(root, p.revisionChecks.beforeHash)
  }
}

export function checkpoint({ root, state }) {
  if (!chosen(state.tasks).every((t) => t.status === 'selected')) return
  const { history, ...record } = state
  const key = hash(record)
  save(root, 'history-' + key + '.json', record)
  state.history = [...new Set([...(history ?? []), key])]
}

// A snapshot changes the plan and selected tasks, never spending or locks.
export function adoptSnapshot(ctx, next, out = null) {
  const { tasks, paths, snapshot } = next
  assertLocks(ctx.state, tasks)
  checkpoint(ctx)
  Object.assign(ctx.state, { tasks, paths, snapshot, bound: null, out })
  Object.assign(ctx, next)
  ctx.persist()
}

function outside(tasks, ids) {
  return chosen(tasks)
    .flatMap((t) =>
      (t.actual ?? t.placements)
        .filter((p) => !ids.has(p.placementId))
        .map((p) => [
          p.placementId,
          hash([t.id, t.status, t.anchor, t.priority, t.purpose, generationHash(t), p]),
        ]),
    )
    .sort(([a], [b]) => a.localeCompare(b))
}

export function restore(ctx, key, target, snapshot, scope = 'placement') {
  const { state, root } = ctx
  ensure(state.history?.includes(key), 'Unknown image history')
  ensure(
    !state.tasks.some((t) => ['running', 'unknown-outcome'].includes(t.status)),
    'Reconcile outstanding submissions before restoring',
  )
  const old = contract('state', json(regular(join(root, 'history-' + key + '.json'))))
  ensure(hash(old) === key, 'Changed history')
  ensure(old.paths.assets === ctx.paths.assets, 'Restore requires the same deck assets')
  const saved = snapshot(old.paths, ctx.config)
  ensure(
    saved.snapshot === old.snapshot && hash(saved.route) === hash(ctx.route),
    'Stale history inputs or policy',
  )
  const plan = structuredClone(ctx.inputs.plan)
  const original = saved.inputs.plan
  ensure(original.deckkit === plan.deckkit, 'Restore within the current DeckKit')
  const ids = new Set(scopeIds(plan, scope, target))
  ensure(
    hash([...ids].sort()) === hash(scopeIds(original, scope, target).sort()),
    'Changed history scope',
  )
  const contains = (item) => item.placements.some((p) => ids.has(p.placementId))
  const newCopy =
    hash(ctx.inputs.content) !== hash(saved.inputs.content) ||
    hash(ctx.inputs.lock) !== hash(saved.inputs.lock)
  const historical = new Set(original.items.filter(contains).map((item) => item.id))
  // A detached use needs its own fresh review after a copy change. Rejoining
  // it would also revoke the current approval of every untouched sibling.
  const detached = new Map()
  const replacements = original.items
    .filter((i) => historical.has(i.id))
    .map((item) => {
      if (!newCopy || !contains(item) || item.placements.every((p) => ids.has(p.placementId)))
        return item
      const placements = item.placements.filter((p) => ids.has(p.placementId))
      const split = plan.items.find(
        (i) =>
          hash(i.placements.map((p) => p.placementId).sort()) ===
          hash(placements.map((p) => p.placementId).sort()),
      )
      ensure(
        split && split.id !== item.id && !historical.has(split.id),
        'Restoring would change shared placements',
      )
      historical.delete(item.id)
      historical.add(split.id)
      detached.set(split.id, item.id)
      return { ...item, id: split.id, placements }
    })
  // On redo, narrow the current approval to the retained placements. The
  // historical task may predate a newer selection or copy review.
  const current = plan.items.flatMap((item) => {
    if (historical.has(item.id)) return []
    if (!contains(item)) return [item]
    const placements = item.placements.filter((p) => !ids.has(p.placementId))
    if (!placements.length) return []
    detached.set(item.id, item.id)
    return [{ ...item, placements }]
  })
  const order = new Map(plan.items.map((item, index) => [item.id, index]))
  plan.items = [...current, ...replacements].sort(
    (a, b) => (order.get(a.id) ?? Infinity) - (order.get(b.id) ?? Infinity),
  )
  if (scope === 'subject')
    plan.subjects = plan.subjects.map((s) =>
      s.id === target ? original.subjects.find((o) => o.id === target) : s,
    )
  const name = 'restored-' + hash(plan) + '.json'
  save(root, name, plan)
  const next = snapshot({ ...ctx.paths, plan: join(root, name) }, ctx.config)
  const selected = new Map()
  for (const t of next.tasks) {
    const source = historical.has(t.id) ? old : state
    const from = detached.get(t.id)
    const previous = source.tasks.find((o) =>
      from
        ? o.id === from &&
          o.request.variant === t.request.variant &&
          hash([{ ...o.request, prompt: t.request.prompt }, o.references]) ===
            hash([t.request, t.references])
        : o.id === t.id && o.requestHash === t.requestHash,
    )
    ensure(previous, 'Stale history request')
    if (previous.referenceInputs) t.referenceInputs = previous.referenceInputs
    if (from) t.originalRequestHash = generationHash(previous)
    if (previous.originalRequestHash) t.originalRequestHash = previous.originalRequestHash
    if (source === old && newCopy && previous.status === 'rejected') {
      t.status = 'blocked'
      t.reason = 'Previously rejected candidate'
      continue
    }
    if (!previous.candidate) {
      ensure(['blocked', 'rejected'].includes(previous.status), 'Unfinished history candidate')
      t.status = previous.status
      t.reason = previous.reason
      continue
    }
    bytesOf(root, previous.candidate.originalHash)
    bytesOf(root, previous.candidate.contentHash)
    accept(t, previous.candidate)
    if (previous.status === 'selected') selected.set(t.id, t)
    if (source === state || !newCopy) carryReview(t, previous)
    if (t.anchor && previous.status === 'selected' && t.status !== 'selected')
      t.previousSelection = previous.candidate.contentHash
  }
  ensure(
    hash(outside(state.tasks, ids)) === hash(outside(next.tasks, ids)),
    'Restore would change other placements',
  )
  // Check the actual proposed selections before synchronize can pause a
  // dependent for re-review and defer the reference comparison.
  for (const t of next.tasks) {
    const pick = selected.get(t.id)
    ensure(
      pick &&
        (pick.status === 'selected' ||
          (newCopy && historical.has(t.id) && pick.status === 'validated')),
      'Stale history review',
    )
    if (t.references)
      ensure(
        hash(t.referenceInputs ?? []) ===
          hash(
            t.references.map(({ role, taskId }) => {
              const candidate = selected.get(taskId)?.candidate
              return { role, contentHash: candidate?.contentHash, format: candidate?.format }
            }),
          ),
        'Changed reference inputs',
      )
  }
  synchronize({ ...state, tasks: next.tasks }, true)
  adoptSnapshot(ctx, next)
}
