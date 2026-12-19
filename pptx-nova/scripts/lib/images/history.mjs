import { join } from 'node:path'
import { assertLocks, chosen, carryReview, generationHash } from './candidates.mjs'
import { ensure, hash, contract, json, regular, save } from './common.mjs'
import { accept, bytesOf } from './queue.mjs'
import { synchronize } from './dependencies.mjs'

export function checkpoint({ root, state }) {
  if (!chosen(state.tasks).every((t) => t.status === 'selected')) return
  const { history, ...record } = state
  const key = hash(record)
  save(root, 'history-' + key + '.json', record)
  state.history = [...new Set([...(history ?? []), key])]
}

function outside(tasks, placement) {
  return chosen(tasks)
    .flatMap((t) =>
      (t.actual ?? t.placements)
        .filter((p) => p.placementId !== placement)
        .map((p) => [
          p.placementId,
          hash([t.id, t.status, t.priority, t.purpose, generationHash(t), p]),
        ]),
    )
    .sort(([a], [b]) => a.localeCompare(b))
}

export function restore(ctx, key, placement, snapshot) {
  const { state, root } = ctx
  ensure(state.history?.includes(key), 'Unknown image history')
  ensure(
    !state.tasks.some((t) => ['running', 'unknown-outcome'].includes(t.status)),
    'Reconcile outstanding submissions before restoring',
  )
  const old = contract('state', json(regular(join(root, 'history-' + key + '.json'))))
  ensure(hash(old) === key, 'Changed history')
  for (const name of ['content', 'assets', 'lock'])
    ensure(old.paths[name] === ctx.paths[name], 'Restore requires the same deck inputs')
  const saved = snapshot(old.paths, ctx.config)
  ensure(
    saved.snapshot === old.snapshot && hash(saved.route) === hash(ctx.route),
    'Stale history inputs or policy',
  )
  const contains = (item) => item.placements.some((p) => p.placementId === placement)
  const target = saved.inputs.plan.items.find(contains)
  ensure(target && ctx.inputs.plan.items.some(contains), 'Expected an existing --placement')
  // Change just the target item. A previous split can rejoin its original task
  // only if every other placement still has the same reviewed media and geometry.
  const plan = structuredClone(ctx.inputs.plan)
  const items = []
  const historical = new Set([target.id])
  for (const item of plan.items) {
    if (item.id === target.id) items.push(target)
    else if (!contains(item)) items.push(item)
    else if (item.placements.length > 1) {
      // Redo a split after an undo. Require an exact historical counterpart
      // for the remaining group, including any pinned generation identity.
      const remainder = saved.inputs.plan.items.find((i) => i.id === item.id)
      const placements = item.placements.filter((p) => p.placementId !== placement)
      ensure(
        remainder && hash(remainder) === hash({ ...item, placements }),
        'Restore would change other placements',
      )
      historical.add(item.id)
      items.push(remainder)
    }
  }
  if (!items.includes(target)) items.push(target)
  plan.items = items
  const name = 'restored-' + hash(plan) + '.json'
  save(root, name, plan)
  const next = snapshot({ ...ctx.paths, plan: join(root, name) }, ctx.config)
  for (const t of next.tasks) {
    const source = historical.has(t.id) ? old : state
    const previous = source.tasks.find((o) => o.id === t.id && o.requestHash === t.requestHash)
    ensure(previous, 'Stale history request')
    if (previous.referenceInputs) t.referenceInputs = previous.referenceInputs
    if (previous.originalRequestHash) t.originalRequestHash = previous.originalRequestHash
    if (!previous.candidate) {
      ensure(['blocked', 'rejected'].includes(previous.status), 'Unfinished history candidate')
      t.status = previous.status
      t.reason = previous.reason
      continue
    }
    bytesOf(root, previous.candidate.originalHash)
    bytesOf(root, previous.candidate.contentHash)
    accept(t, previous.candidate)
    carryReview(t, previous)
  }
  ensure(
    hash(outside(state.tasks, placement)) === hash(outside(next.tasks, placement)),
    'Restore would change other placements',
  )
  ensure(
    chosen(next.tasks).every((t) => t.status === 'selected'),
    'Stale history review',
  )
  synchronize({ ...state, tasks: next.tasks }, true)
  assertLocks(state, next.tasks)
  checkpoint(ctx)
  // History owns plan and selections only. Never rewind spending or remove current locks.
  Object.assign(state, {
    tasks: next.tasks,
    paths: next.paths,
    snapshot: next.snapshot,
    bound: null,
    out: null,
  })
  Object.assign(ctx, next)
  ctx.persist()
}
