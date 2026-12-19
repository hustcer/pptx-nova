import { resolve } from 'node:path'
import { chosen, assertLocks, generationHash } from './candidates.mjs'
import { hash, ensure, save, required } from './common.mjs'
import { synchronize } from './dependencies.mjs'
import { accept, bytesOf, pendingReview } from './queue.mjs'
import { adoptSnapshot } from './history.mjs'
import { header } from './raster.mjs'
import { impact } from './scope.mjs'

// A destination plan supplies slot mapping, not new subjects, prompts or permissions.
function intent(plan) {
  const { deckkit: _deckkit, slideMap: _slideMap, items, ...settings } = plan
  return {
    ...settings,
    items: items
      .map(({ placements, ...item }) => ({
        ...item,
        placements: placements.map((p) => p.placementId).sort(),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  }
}

export function migrate(ctx, args, snapshot) {
  const { state, config, inputs, root } = ctx
  ensure(
    state.deckReview?.status !== 'needs-repair' &&
      chosen(state.tasks).every((t) => t.status === 'selected' && !t.waitingFor),
    'Resolve all pictures before migration',
  )
  const paths = Object.fromEntries(
    ['plan', 'content', 'lock', ...(args.assets ? ['assets'] : [])].map((k) => [
      k,
      resolve(required(args[k], '--' + k)),
    ]),
  )
  const next = snapshot(paths, config)
  const revisions = (tasks) =>
    chosen(tasks)
      .flatMap((t) =>
        t.placements
          .filter((p) => p.revisionChecks)
          .map((p) => [p.placementId, p.revisionGoal, p.revisionChecks]),
      )
      .sort(([a], [b]) => a.localeCompare(b))
  ensure(
    hash(revisions(next.tasks)) === hash(revisions(state.tasks)),
    'Migration changes revision checks',
  )
  ensure(
    hash(next.route) === hash(ctx.route) &&
      hash(intent(next.inputs.plan)) === hash(intent(inputs.plan)),
    'Migration changes generation intent or policy',
  )
  const change = hash([state, paths, next.snapshot])
  for (const t of next.tasks) {
    const old = state.tasks.find((o) => o.id === t.id && o.request.variant === t.request.variant)
    ensure(old && hash([old.references]) === hash([t.references]), 'Changed migration dependency')
    if (old.referenceInputs) t.referenceInputs = old.referenceInputs
    t.originalRequestHash = generationHash(old)
    if (!old.candidate || old.status === 'rejected') {
      t.status = 'blocked'
      t.reason = 'Unavailable source variant'
      continue
    }
    bytesOf(root, old.candidate.originalHash)
    const { width, height, format } = header(bytesOf(root, old.candidate.contentHash))
    ensure(
      format === old.candidate.format &&
        width === old.candidate.sourcePixels.width &&
        height === old.candidate.sourcePixels.height,
      'Stale source dimensions',
    )
    try {
      accept(t, old.candidate)
    } catch (error) {
      ensure(
        old.status !== 'selected',
        'Incompatible selected picture ' + t.id + ': ' + error.message,
      )
      t.status = 'blocked'
      t.reason = error.message
    }
    if (t.anchor && old.status === 'selected') t.previousSelection = old.candidate.contentHash
  }
  synchronize({ ...state, tasks: next.tasks }, true)
  assertLocks(state, next.tasks)
  const preview = {
    status: 'preview',
    change,
    from: inputs.plan.deckkit,
    to: next.inputs.plan.deckkit,
    submissions: 0,
    impact: impact(state.tasks, next.tasks),
  }
  if (!args.change) return preview
  ensure(change === args.change, 'Stale migration preview')
  adoptSnapshot(ctx, next, args.out ? resolve(args.out) : null)
  save(root, 'review.json', pendingReview(state, ctx.route))
}
