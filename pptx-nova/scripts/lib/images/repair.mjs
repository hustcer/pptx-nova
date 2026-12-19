import { resolve } from 'node:path'
import { chosen, selectCandidate } from './candidates.mjs'
import { ensure, hash, regular, required } from './common.mjs'
import { descendants, guardCascade, inputHash, synchronize } from './dependencies.mjs'
import { pendingRequests, estimate } from './queue.mjs'
import { checkpoint } from './history.mjs'
import { repairSource } from './studio.mjs'

function fingerprints(tasks) {
  return chosen(tasks).flatMap((t) =>
    (t.actual ?? t.placements).map((p) => ({
      placementId: p.placementId,
      placementHash: p.placementHash,
      contentHash: t.candidate?.contentHash,
      requestHash: t.waitingFor ? null : inputHash(t),
      candidateId: t.candidateId,
    })),
  )
}

function repairBudget({ state, route }, tasks, cascade, ids) {
  const { budget, studio } = route
  const history = new Set(state.ledger.map((r) => r.requestHash))
  const pending = pendingRequests(state.ledger, tasks)
  const costs = estimate({ ...state, tasks }, route, pending.size, ids)
  const { remainingRequests, remainingMicros, estimatedMaxMicros, deferred } = costs
  const remainingRepairs = studio.maxRepairs - (state.repairs?.length ?? 0)
  const blockers = []
  if (remainingRepairs <= 0) blockers.push('maxRepairs')
  if (cascade.length > studio.maxCascadePlacements) blockers.push('maxCascadePlacements')
  if (pending.size + deferred > remainingRequests) blockers.push('maxRequests')
  if (new Set([...history, ...pending]).size + deferred > budget.maxImages)
    blockers.push('maxImages')
  if (
    remainingMicros !== null &&
    (estimatedMaxMicros === null || estimatedMaxMicros > remainingMicros)
  )
    blockers.push('maxCostUSD')
  return { ...costs, remainingRepairs, submissions: pending.size, blockers }
}

function imageChange(ctx, a, difference, snapshot) {
  const { state } = ctx
  const { placement } = a
  ensure(!state.locks?.some((l) => l.placement === placement), 'Locked repair target')
  const source = chosen(state.tasks).find((t) =>
    t.placements.some((p) => p.placementId === placement),
  )
  const alternatives = state.tasks.filter(
    (t) =>
      t.id === source.id &&
      t.status === 'approved' &&
      t.candidate.contentHash !== source.candidate.contentHash,
  )
  ensure(!(a.revision && a.candidate), 'Choose one repair strategy')
  let tasks, cascadeIds, next, action
  if (a.revision) {
    const path = regular(resolve(a.revision))
    const delta = difference(ctx, path, 'placement', placement)
    ensure(delta.report.changed.length === 1, 'Expected one placement change')
    next = snapshot({ ...ctx.paths, plan: path }, ctx.config)
    ensure(hash(next.inputs.plan) === delta.report.newPlan, 'Repair plan changed')
    tasks = delta.tasks
    cascadeIds = delta.report.cascade
    const targets = tasks.filter((t) => t.placements.some((p) => p.placementId === placement))
    // A replacement may add conditioning but must keep the existing
    // identity, group and reference obligations through the next review.
    const original = source.placements.find((p) => p.placementId === placement)
    const revised = targets[0].placements.find((p) => p.placementId === placement)
    ensure(
      (!original.continuityGroup || original.continuityGroup === revised.continuityGroup) &&
        (!original.scene || hash([original.scene]) === hash([revised.scene])) &&
        (!original.revisionGoal ||
          (original.revisionGoal === revised.revisionGoal &&
            (!original.revisionChecks ||
              hash([original.revisionChecks]) === hash([revised.revisionChecks])))) &&
        (original.subjects ?? []).every((s) =>
          revised.subjects?.some((r) => hash(r) === hash(s)),
        ) &&
        (source.references ?? []).every((ref) =>
          targets[0].references?.some((r) => r.role === ref.role && r.taskId === ref.taskId),
        ),
      'Repair must preserve continuity requirements',
    )
    action = targets.every((t) => t.candidate) ? 'reposition' : 'replace'
    if (action === 'replace' && alternatives.length)
      required(a.reason, 'Reason to skip approved alternatives')
  } else {
    ensure(source.placements.length === 1, 'Split the shared image in a scoped --revision')
    const candidate = alternatives.find(
      (t) => t.candidateId === (a.candidate ?? alternatives[0]?.candidateId),
    )
    ensure(candidate, 'Choose an approved alternative or supply a scoped --revision')
    tasks = structuredClone(state.tasks)
    const temporary = { ...state, tasks }
    selectCandidate(
      temporary,
      tasks.find((t) => t.id === source.id && t.candidateId === candidate.candidateId),
      true,
    )
    synchronize(temporary)
    cascadeIds = descendants(tasks, source.id)
    action = 'select'
  }
  return { tasks, next, action, cascadeIds, alternatives }
}

function pageChange(ctx, a, slide, snapshot) {
  ensure(!a.candidate && !a.revision, 'Use --revised-content for a native page')
  const content = regular(resolve(required(a['revised-content'], '--revised-content')))
  const next = snapshot({ ...ctx.paths, content }, ctx.config)
  const original = ctx.inputs.content
  const expected = structuredClone(original)
  expected.slides[slide - 1].data = next.inputs.content.slides[slide - 1]?.data
  ensure(
    expected.slides[slide - 1].data &&
      hash(expected) !== hash(original) &&
      hash(expected) === hash(next.inputs.content),
    'Change only the failed slide data',
  )
  ensure(
    hash(next.tasks) === hash(snapshot(ctx.paths, ctx.config).tasks),
    'Native repair changes an image placement',
  )
  return { tasks: ctx.state.tasks, action: 'native', cascadeIds: [], alternatives: [], next }
}

// Stage one reviewed placement or one native page. Only resolve can submit work here.
export function repair(ctx, a, difference, snapshot) {
  const { state } = ctx
  const { placement } = a
  const slide = a.slide === undefined ? undefined : Number(a.slide)
  ensure(
    placement
      ? slide === undefined && !a['revised-content']
      : Number.isSafeInteger(slide) && slide > 0,
    'Choose --placement or --slide',
  )
  const { diagnostics, deck } = repairSource(ctx)
  const issues = diagnostics.filter(
    (d) =>
      d.disposition === 'repair' &&
      (placement ? d.placementId === placement : d.slide === slide && !d.placementId),
  )
  ensure(issues.length, 'No repair requested for this target')
  const { tasks, next, action, cascadeIds, alternatives } = placement
    ? imageChange(ctx, a, difference, snapshot)
    : pageChange(ctx, a, slide, snapshot)
  const cascade = chosen(tasks)
    .filter((t) => cascadeIds.includes(t.id))
    .flatMap((t) => t.placements.map((p) => p.placementId))
  const budget = repairBudget(ctx, tasks, cascade, cascadeIds)
  const change = hash([state, next?.snapshot, placement, slide, tasks, a.reason])
  const record = {
    action,
    // Rebuilding after a strict finding must never fall back to standard.
    ...(diagnostics.some((d) => d.renderedContrast) ? { renderedContrast: deck.contrastMode } : {}),
    placement,
    slide,
    oldSnapshot: state.snapshot,
    newSnapshot: next?.snapshot ?? state.snapshot,
    issues,
    reason: a.reason,
    before: state.deckReview.digest,
    from: fingerprints(state.tasks),
    to: fingerprints(tasks),
    cascade,
    budget,
    change,
  }
  if (!a.change)
    return { status: 'preview', ...record, alternatives: alternatives.map((t) => t.candidateId) }
  ensure(a.change === change, 'Stale repair preview')
  ensure(!budget.blockers.length, 'Repair budget exceeded: ' + budget.blockers.join(', '))
  guardCascade(state, cascadeIds, !!a.cascade)
  checkpoint(ctx)
  if (next) {
    Object.assign(state, { paths: next.paths, snapshot: next.snapshot })
    Object.assign(ctx, next)
  }
  Object.assign(state, {
    tasks,
    bound: null,
    out: null,
    repairs: [...(state.repairs ?? []), record],
  })
  ctx.persist()
}
