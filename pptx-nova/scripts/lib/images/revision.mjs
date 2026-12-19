import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chosen } from './candidates.mjs'
import { contract, ensure, hash, json, regular, required, save, version } from './common.mjs'
import { descendants } from './dependencies.mjs'
import { bytesOf } from './queue.mjs'
import { prompts } from './prompt-preview.mjs'
import { repairSource } from './studio.mjs'
import { protectedTraits } from './continuity.mjs'
import { historyId } from './history.mjs'

// A related image is useful for inspection even if it must never be uploaded.
// Only already approved anchors can be added without touching another task.
function related(ctx, source, target) {
  const blocked = new Set(descendants(ctx.state.tasks, source.id))
  const policy = ctx.route.referencePolicy
  const entries = []
  for (const task of chosen(ctx.state.tasks)) {
    if (task.status !== 'selected') continue
    for (const p of task.placements) {
      if (p.placementId === target.placementId) continue
      const group = !!p.continuityGroup && p.continuityGroup === target.continuityGroup
      const subjects = (p.subjects ?? [])
        .filter((s) => target.subjects?.some((o) => o.id === s.id))
        .map((s) => s.id)
      if (!group && !subjects.length && source.id !== task.id) continue
      const roles = []
      if (
        task.id !== source.id &&
        task.candidate.contentHash !== source.candidate.contentHash &&
        !blocked.has(task.id) &&
        task.anchor &&
        task.review.allowReference === true &&
        task.request.sourcePolicy === 'generate' &&
        task.candidate.source.kind === 'ai' &&
        policy?.allowReferenceUpload
      ) {
        if (subjects.length) roles.push('subject')
        if (group && target.scene) roles.push('composition')
        if (group) roles.push('style')
      }
      entries.push({
        slide: p.index + 1,
        placementId: p.placementId,
        taskId: task.id,
        contentHash: task.candidate.contentHash,
        group,
        subjects,
        roles: roles.filter(
          (r) =>
            policy.roles?.includes(r) &&
            !source.references?.some((e) => e.role === r && e.taskId === task.id),
        ),
      })
    }
  }
  return entries.sort((a, b) => a.slide - b.slide)
}

function rolesFor(kind) {
  const priorities = {
    viewpoint: ['subject', 'style'],
    action: ['subject', 'composition', 'style'],
    lighting: ['composition', 'subject'],
    detail: ['subject', 'style'],
    composition: ['subject', 'style'],
  }
  return priorities[kind] ?? ['subject', 'composition', 'style']
}

function recommendations(context, kind, used) {
  const byCoverage = [...context].sort((a, b) => b.subjects.length - a.subjects.length)
  return rolesFor(kind).flatMap((role) =>
    (role === 'subject' ? byCoverage : context).flatMap((p) => {
      if (!p.roles.includes(role) || used.has(p.contentHash)) return []
      used.add(p.contentHash)
      return [{ role, taskId: p.taskId }]
    }),
  )
}

// Keep the previous original separate from live references: the replacement
// must never depend on its own future selection.
function strategyFor(ctx, source, target, intent, advice) {
  const strategy = intent?.referenceStrategy ?? 'suggest'
  const prior = advice.pending && target.revisionChecks
  const policy = ctx.route.referencePolicy
  const kind = intent?.kind ?? prior?.kind
  const role =
    target.subjects?.length && policy?.roles?.includes('subject')
      ? 'subject'
      : policy?.roles?.includes('composition') &&
          (rolesFor(kind).includes('composition') || intent?.useRevisionText)
        ? 'composition'
        : null
  function unavailable() {
    if (source.request.sourcePolicy !== 'generate' || source.candidate.source.kind !== 'ai')
      return 'local-source'
    if (!policy?.allowReferenceUpload) return 'upload-disabled'
    if (prior) return 'fixed-repair-checks'
    if (!advice.referenceSlots) return 'reference-limit'
    if (source.review?.allowReference !== true) return 'original-not-approved'
    if (!role) return 'no-compatible-role'
    if (!chosen(ctx.state.tasks).every((t) => t.status === 'selected'))
      return 'incomplete-selection'
    if (source.referenceInputs?.some((r) => r.contentHash === advice.beforeHash))
      return 'already-referenced'
    return null
  }
  const reason = unavailable()
  const original =
    prior?.originalReference ??
    (!reason ? { role, format: source.candidate.format, history: historyId(ctx.state) } : null)
  ensure(
    strategy === 'suggest' || !intent.references?.length,
    'Choose explicit references or a reference strategy',
  )
  ensure(strategy !== 'require' || original, 'Approved original reference required: ' + reason)
  const useOriginal = !!prior?.originalReference || (!!original && strategy !== 'suggest')
  const alternate = advice.suggestions.find((r) => r.role !== 'style')
  const add = strategy === 'prefer' && !useOriginal && alternate ? [alternate] : []
  const status = useOriginal
    ? 'original'
    : add.length
      ? 'related'
      : intent?.references?.length || advice.existingReferences.length
        ? 'linked'
        : original
          ? 'suggested'
          : 'text-only'
  return {
    strategy,
    status,
    original,
    add,
    reason: original ? null : reason,
    review: [
      'verify-requested-change',
      'verify-preserved-details',
      ...(target.subjects?.length ? ['compare-identities'] : []),
      ...(target.scene ? ['verify-geometry', 'verify-adjacency'] : []),
    ],
  }
}

function revisionPlan(ctx, source, target, intent, advice) {
  const plan = structuredClone(ctx.inputs.plan)
  let item = plan.items.find((i) => i.id === source.id)
  const placement = item.placements.find((p) => p.placementId === target.placementId)
  ensure(!placement.callout, 'Verify new callout coordinates in a separate plan')
  if (item.placements.length > 1) {
    item.placements = item.placements.filter((p) => p !== placement)
    item = { ...item, id: 'revision-' + intent.baseline.slice(0, 16), placements: [placement] }
    ensure(!plan.items.some((i) => i.id === item.id), 'Split task ID collision')
    plan.items.push(item)
  }
  // Measurements refer to the old original. Never trust them on a replacement.
  delete placement.crop
  const { goal, kind, change, preserve, allowedChanges, shot, viewpoint } = intent
  const { localEdit } = intent
  const previous = target.revisionChecks
  let checks = { kind, change, preserve, allowedChanges, beforeHash: advice.beforeHash }
  if (localEdit) checks.localEdit = localEdit
  if (advice.referencePlan.status === 'original')
    checks.originalReference = advice.referencePlan.original
  if (advice.pending && previous) {
    ensure(
      kind === (previous.kind ?? kind) &&
        hash([localEdit]) === hash([previous.localEdit]) &&
        hash([change, preserve, allowedChanges]) ===
          hash([previous.change, previous.preserve, previous.allowedChanges ?? []]),
      'Keep the original revision requirements during repair',
    )
    checks = previous
  }
  if (advice.pending && target.revisionGoal) {
    ensure(goal === target.revisionGoal, 'Keep the original revision requirements during repair')
  }
  placement.revisionGoal = goal
  placement.revisionChecks = checks
  if (shot) placement.shot = shot
  if (viewpoint) placement.viewpoint = viewpoint
  if (item.sourcePolicy === 'generate') {
    item.prompt = required(intent.prompt, 'Approved replacement prompt')
    delete item.translations
    delete item.useRevisionText
    if (intent.useRevisionText) item.useRevisionText = true
    if (shot || viewpoint) ensure(item.guidance, 'Camera controls require guidance')
  } else
    ensure(
      !intent.prompt && !intent.useRevisionText && !intent.references?.length,
      'Local replacement cannot request generation',
    )
  const additions = intent.references?.length ? intent.references : advice.referencePlan.add
  if (additions.length) {
    const used = new Set(source.referenceInputs?.map((r) => r.contentHash))
    if (checks.originalReference) used.add(checks.beforeHash)
    for (const r of additions) {
      const match = advice.context.find((x) => x.taskId === r.taskId && x.roles.includes(r.role))
      ensure(
        match && rolesFor(kind).includes(r.role) && !used.has(match.contentHash),
        'Reference not eligible for this revision',
      )
      used.add(match.contentHash)
    }
    ensure(additions.length <= advice.referenceSlots, 'No available reference slots')
    item.references = [...(item.references ?? []), ...additions]
  }
  // One new candidate. A fresh variant prevents reuse of the original even
  // for a local import or an intentional repeat of the previous prompt.
  item.variant =
    1 + Math.max(...ctx.state.tasks.filter((t) => t.id === source.id).map((t) => t.request.variant))
  item.candidateCount = 1
  return plan
}

export function revise(ctx, a, previewPlan) {
  const { state, route } = ctx
  ensure(route.studio, 'Semantic revisions require Studio')
  const id = required(a.placement, '--placement')
  const out = resolve(required(a.export, '--export'))
  const source = chosen(state.tasks).find((t) => t.placements.some((p) => p.placementId === id))
  ensure(source?.status === 'selected' && !source.waitingFor, 'Select the original before revising')
  ensure(!state.locks?.some((l) => l.placement === id), 'Locked revision target')
  const target = source.placements.find((p) => p.placementId === id)
  const beforeHash = source.candidate.contentHash
  bytesOf(ctx.root, beforeHash)
  const pending = state.deckReview?.status === 'needs-repair'
  const issues = pending
    ? repairSource(ctx).diagnostics.filter(
        (d) => d.placementId === id && d.disposition === 'repair',
      )
    : []
  ensure(!pending || issues.length, 'No repair requested for this placement')
  const baseline = hash([state, id])
  const intent =
    a.intent === undefined ? null : contract('intent', json(regular(resolve(a.intent))))
  if (intent)
    ensure(intent.placementId === id && intent.baseline === baseline, 'Stale revision intent')
  const context = related(ctx, source, target)
  const alternatives = state.tasks
    .filter(
      (t) =>
        t.id === source.id && t.status === 'approved' && t.candidate.contentHash !== beforeHash,
    )
    .map((t) => t.candidateId)
  const fixed = pending && target.revisionChecks?.originalReference
  const occupied = (source.references?.length ?? 0) + Number(!!fixed)
  const used = new Set(source.referenceInputs?.map((r) => r.contentHash))
  if (fixed) used.add(target.revisionChecks.beforeHash)
  const referenceSlots =
    source.request.sourcePolicy === 'generate' && route.referencePolicy?.allowReferenceUpload
      ? Math.max(
          0,
          Math.min(
            (route.referencePolicy.maxReferences ?? 0) - occupied,
            4 - occupied - (source.fallbackRoles?.length ?? 0),
          ),
        )
      : 0
  const advice = {
    baseline,
    placementId: id,
    slide: target.index + 1,
    beforeHash,
    sourcePixels: source.candidate.sourcePixels,
    pending,
    issues,
    scene: target.scene,
    subjects: target.subjects,
    protected: protectedTraits(target),
    context,
    existingReferences: source.references ?? [],
    referenceSlots,
    suggestions: recommendations(
      context,
      intent?.kind ?? (pending ? target.revisionChecks?.kind : null),
      used,
    ).slice(0, referenceSlots),
    alternatives,
    steps: [
      ...(issues.some((d) => d.localEditReport) ? ['inspect-local-edit'] : []),
      ...(issues.some((d) => d.code === 'crop' || d.code === 'legibility') ? ['reframe'] : []),
      ...(issues.some((d) => d.continuity?.result === 'uncertain') ? ['inspect-originals'] : []),
      ...(issues.some((d) => d.continuity?.trait.startsWith('Change: ')) ? ['verify-change'] : []),
      ...(issues.some(
        (d) => d.continuity?.result === 'drift' && !d.continuity.trait.startsWith('Change: '),
      )
        ? ['restore-invariants']
        : []),
      ...(alternatives.length ? ['compare-approved'] : []),
      source.request.sourcePolicy === 'generate' ? 'revise-prompt' : 'replace-original',
    ],
  }
  advice.referencePlan = strategyFor(ctx, source, target, intent, advice)
  const prior = pending ? target.revisionChecks : null
  if (prior?.localEdit)
    advice.localEditBaseline = { contentHash: prior.beforeHash, ...prior.localEdit }
  const template = {
    schemaVersion: version('intent'),
    baseline,
    placementId: id,
    kind: prior?.kind ?? '',
    goal: pending ? (target.revisionGoal ?? '') : '',
    change: prior?.change ?? [],
    preserve: prior?.preserve ?? [],
    allowedChanges: prior?.allowedChanges ?? [],
    ...(prior?.localEdit ? { localEdit: prior.localEdit } : {}),
    ...(source.request.sourcePolicy === 'generate' ? { prompt: '' } : {}),
  }
  let plan, preview
  if (intent) {
    plan = revisionPlan(ctx, source, target, intent, advice)
    const { report, tasks } = previewPlan(ctx, plan, 'placement', id)
    ensure(
      report.changed.length === 1 && report.changed[0] === id,
      'Revision must isolate one placement',
    )
    advice.impact = report
    preview = prompts(tasks)
  }
  mkdirSync(out, { mode: 0o700 })
  save(out, 'advice.json', advice)
  save(out, 'intent.json', intent ?? template)
  if (plan) {
    save(out, 'plan.json', plan)
    save(out, 'prompts.json', preview)
  }
  return {
    status: intent ? 'proposed' : 'waiting-intent',
    submissions: 0,
    nextAction: intent ? (pending ? 'repair' : 'diff') : 'revise',
    out,
  }
}
