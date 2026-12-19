import { checkLocalSource } from './local-edit.mjs'
import { preservesContinuity } from './continuity.mjs'
import { revise } from './revision.mjs'
import { exportSequence } from './sequence.mjs'
import { direct } from './director.mjs'
import { exportPrompts } from './prompt-preview.mjs'
import { exportDirection } from './direction.mjs'
import {
  assertLocks,
  groups,
  chosen,
  changeLock,
  selectCandidate,
  carryReview,
  placementChanges,
  generationHash,
  retainOrigins,
} from './candidates.mjs'
import {
  verifyReference,
  needsContinuity,
  withOriginal,
  synchronize,
  inputHash,
  guardCascade,
  checkDecision,
} from './dependencies.mjs'
import { subjectImpact, scopes, editScope, impact } from './scope.mjs'
import { migrate } from './migrate.mjs'
import { historyId, verifyOriginals, adoptSnapshot, checkpoint, restore } from './history.mjs'
import { framingExport } from './framing.mjs'
import { exportComparison } from './comparison.mjs'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  lstatSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  unlinkSync,
  realpathSync,
  renameSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { contract, ensure, hash, json, save, required, version, regular } from './common.mjs'
import { configure, diagnostics, routeFor } from './providers.mjs'
import { directScenes, makeTasks, checkCandidate } from './layout.mjs'
import {
  accept,
  bytesOf,
  pendingReview,
  applyReview,
  resolveQueue,
  pendingRequests,
  estimate,
  importReceipt,
  exportWaiting,
} from './queue.mjs'
import { createAssetContext } from '../assets/asset-manifest.mjs'
import { bind, verifyInputs } from './binding.mjs'
import { selectedMedia } from './media.mjs'
import { studio } from './studio.mjs'
import { repair } from './repair.mjs'
import { DESIGN_MODES } from '../review/design-quality.mjs'

const flags =
  'intent brief preview previous run-dir plan content lock assets config file receipt out review export apply task candidate mode scope placement subject asset continuity-group change only history create-dir revision reason slide revised-content framing direction scenes'.split(
    ' ',
  )
const switches = ['init', 'json', 'help', 'resume', 'auto-select', 'cascade', 'detect-subjects']
const fileArg = (args, key) => resolve(required(args[key], '--' + key))
export function options(argv) {
  return parseArgs({
    args: argv,
    options: Object.fromEntries([
      ...flags.map((k) => [k, { type: 'string' }]),
      ...switches.map((k) => [k, { type: 'boolean' }]),
    ]),
  }).values
}
function snapshot(paths, config, sequence) {
  // Reconstruct request data from the trusted configuration on every resume.
  const inputs = Object.fromEntries(
    Object.entries(paths).map(([key, path]) => [key, json(regular(path))]),
  )
  const { plan, content, lock } = inputs
  ensure(
    DESIGN_MODES.includes(lock.artDirection?.mode),
    'Set deck_lock.artDirection.mode before image preflight',
  )
  ensure(
    lock.slides?.length === content.slides?.length &&
      !lock.slides.some((s, i) => s.type && s.type !== content.slides[i].type),
    'Deck lock and content pages disagree',
  )
  ensure(!lock.assetsManifestPath || inputs.assets, 'Supply existing --assets')
  ensure(
    lock.schemaVersion === 'pptx-nova-deck-lock/v1' &&
      !lock.imageBinding &&
      (!lock.deckkit?.id || lock.deckkit.id === plan.deckkit),
    'Invalid original deck lock',
  )
  const route = routeFor(config, plan)
  const tasks = makeTasks(plan, content, route, sequence)
  const assets = inputs.assets ? createAssetContext(inputs.assets, paths.assets) : null
  ensure(!inputs.assets?.imageBinding, 'Original manifest required')
  for (const task of tasks)
    for (const p of task.placements) {
      ensure(!lock.slides[p.index].imageSlots?.[p.slotId], 'Locked image conflict')
      ensure(!assets?.get('nova-' + p.placementId), 'Existing asset ID conflict')
    }
  for (const slide of content.slides)
    for (const slot of Object.keys(slide.imageSlots ?? {})) {
      ensure(assets?.resolveImageSlot(slide, slot), 'Missing existing asset ' + slot)
    }
  return { paths, inputs, route, tasks, snapshot: hash([inputs, route, tasks]) }
}
function inputPaths(args) {
  return Object.fromEntries(
    ['plan', 'content', 'lock', ...(args.assets ? ['assets'] : [])].map((k) => [
      k,
      fileArg(args, k),
    ]),
  )
}
function prepare(root, args, config) {
  const file = join(root, 'image_state.json')
  const before = existsSync(file) ? contract('state', json(regular(file))) : null
  const paths = before?.paths ?? inputPaths(args)
  for (const [k, v] of Object.entries(paths))
    if (args[k] && k !== 'plan') ensure(resolve(args[k]) === v, 'Input path changed')
  const data = snapshot(paths, config)
  if (!before)
    ensure(
      !data.tasks.some((t) => t.placements.some((p) => p.revisionChecks)),
      'Add revision checks through a scoped edit after selecting the original',
    )
  const state = before ?? {
    schemaVersion: version('state'),
    snapshot: data.snapshot,
    paths,
    tasks: data.tasks,
    ledger: [],
    out: args.out ? resolve(args.out) : null,
  }
  ensure(
    state.schemaVersion === version('state') &&
      state.snapshot === data.snapshot &&
      state.tasks.length === data.tasks.length,
    'Inputs, policy or prices changed. Preflight a new run.',
  )
  if (data.route.budget.maxCostUSD !== undefined) {
    ensure(
      state.ledger.every((r) => r.reservedMicros === data.route.maxMicrosPerRequest),
      'Unverified request reservation',
    )
  }
  for (const [i, fresh] of data.tasks.entries()) {
    const task = state.tasks[i]
    for (const k of [
      'id',
      'requestHash',
      'placements',
      'request',
      'priority',
      'purpose',
      'references',
      'fallbackRoles',
      'anchor',
    ])
      ensure(hash([fresh[k]]) === hash([task[k]]), 'Image state changed')
    ensure(fresh.references || !task.referenceInputs, 'Unexpected reference inputs')
    if (task.status === 'selected' && needsContinuity(task)) {
      checkDecision(task, task.review)
      ensure(
        hash(checkCandidate(task, task.candidate)) === hash(task.actual),
        'Stale reference placement',
      )
    }
  }
  verifyOriginals(root, state)
  synchronize(state, !!before)
  assertLocks(state, state.tasks)
  return {
    root,
    state,
    ...data,
    persist: () => {
      synchronize(state)
      if (!state.bound) delete state.deckReview
      assertLocks(state, state.tasks)
      save(root, 'image_state.json', state)
    },
  }
}
// Reorder or update copy without resubmitting. A changed request needs a scoped diff instead.
function reflow(ctx, args) {
  const { state, root } = ctx
  ensure(state.deckReview?.status !== 'needs-repair', 'Use repair for pending deck findings')
  ensure(
    chosen(state.tasks).every((t) => t.status === 'selected'),
    'Select all pictures before reflow',
  )
  const paths = { ...ctx.paths }
  for (const k of ['plan', 'content', 'lock']) if (args[k]) paths[k] = fileArg(args, k)
  const next = snapshot(paths, ctx.config)
  checkRevisionSources(ctx, next.tasks)
  ensure(
    hash(next.route) === hash(ctx.route) && next.tasks.length === state.tasks.length,
    'Reflow changes route or tasks',
  )
  for (const t of next.tasks) {
    const old = state.tasks.find((o) => o.id === t.id && o.requestHash === t.requestHash)
    const identity = (p) => [p.placementId, p.slideKey, p.slotId]
    ensure(
      old?.requestHash === t.requestHash &&
        hash(t.placements.map(identity)) === hash(old.placements.map(identity)),
      'Reflow changes request or placement',
    )
    if (old.originalRequestHash) t.originalRequestHash = old.originalRequestHash
    if (old.referenceInputs) t.referenceInputs = old.referenceInputs
    if (!old.candidate && old.status === 'blocked') {
      t.status = 'blocked'
      t.reason = old.reason
      continue
    }
    ensure(old.candidate, 'Resolve candidates before reflow')
    bytesOf(root, old.candidate.contentHash)
    accept(t, old.candidate)
    if (
      hash(ctx.inputs.content) === hash(next.inputs.content) &&
      hash(ctx.inputs.lock) === hash(next.inputs.lock)
    )
      carryReview(t, old)
    // A new review can clear approval without authorizing a different anchor.
    if (t.anchor && old.status === 'selected' && t.status !== 'selected')
      t.previousSelection = old.candidate.contentHash
  }
  adoptSnapshot(ctx, next, args.out ? resolve(args.out) : null)
  save(root, 'review.json', pendingReview(state, ctx.route))
  return report(ctx)
}
function report(ctx) {
  const { state, root, route } = ctx
  if (state.bound) {
    const path = (name) => join(state.bound, name + '.json')
    ensure(
      verifyInputs({
        content: path('content'),
        lock: path('deck_lock'),
        assets: path('assets_manifest'),
        imageBinding: path('image_binding'),
      }).snapshot === state.snapshot,
      'Stale bound output',
    )
  }
  const tasks = state.tasks.map((t) => ({
    id: t.id,
    variant: t.request.variant,
    contentHash: t.candidate?.contentHash,
    versionId: t.candidate ? hash([generationHash(t), t.candidate.contentHash]) : undefined,
    originalRequestHash: t.originalRequestHash,
    rejection: t.status === 'rejected' ? t.review?.observations : undefined,
    status: t.waitingFor ? 'waiting-reference' : t.status,
    requestHash: t.waitingFor ? null : inputHash(t),
    anchor: t.anchor,
    references: t.references,
    fallbackRoles: t.fallbackRoles,
    waitingFor: t.waitingFor,
    referenceInputs: t.waitingFor ? undefined : withOriginal(t),
    candidateId: t.candidateId,
    reason: t.reason,
    notBefore: t.notBefore,
    placements: (t.actual ?? t.placements).map((p) => ({
      id: p.placementId,
      layout: p.layoutId,
      frame: p.frame,
      fit: p.fit,
      ppi: p.ppi,
      cropped: p.cropped,
      empty: p.empty,
      caption: p.caption,
    })),
    file: t.candidate ? join(root, t.candidate.contentHash) : undefined,
  }))
  const unique = new Set(state.tasks.map((t) => (t.waitingFor ? t.requestHash : inputHash(t)))).size
  const submissions = pendingRequests(state.ledger, state.tasks).size
  const active = groups(tasks.filter((t) => !t.waitingFor)).flatMap((g) => {
    const selected = g.find((t) => t.status === 'selected')
    if (selected) return [selected]
    const available = g.filter((t) => !['rejected', 'blocked'].includes(t.status))
    return available.length ? available : g
  })
  const waiting = active.some((t) => t.status === 'validated')
  const status = state.bound
    ? 'bound'
    : (active.find((t) => ['unknown-outcome', 'blocked', 'rejected'].includes(t.status))?.status ??
      (waiting
        ? 'waiting-review'
        : (active.find((t) => !['selected', 'approved'].includes(t.status))?.status ??
          (active.some((t) => t.status === 'approved') ? 'approved' : 'selected'))))
  const storyboard = directScenes(ctx.inputs, chosen(state.tasks))
  if (state.bound && state.imagePalette)
    for (const page of storyboard) page.palette = state.imagePalette
  return {
    status,
    tasks,
    storyboard,
    media: selectedMedia(root, state.tasks, route.mediaBudget),
    repairs: state.repairs,
    deckReview: state.deckReview,
    remainingRepairs: route.studio && route.studio.maxRepairs - (state.repairs?.length ?? 0),
    pending: tasks.filter((t) => t.status === 'validated').length,
    snapshot: state.snapshot,
    unique,
    locks: state.locks ?? [],
    history: state.history ?? [],
    placements: chosen(tasks).flatMap((t) => t.placements).length,
    submissions,
    attempts: state.ledger.length,
    budget: route.budget,
    ...estimate(state, route, submissions),
    reviewPackage: waiting ? join(root, 'review.json') : undefined,
    requests: tasks.some((t) => t.status === 'waiting-input')
      ? join(root, 'requests.json')
      : undefined,
    nextAction:
      {
        'waiting-review': 'apply-review',
        'waiting-input': 'import',
        planned: 'resolve',
        approved: 'select',
        selected: 'bind',
        bound:
          state.deckReview?.status === 'needs-repair'
            ? 'repair'
            : state.deckReview
              ? 'finalize'
              : 'create',
        retryable: 'resolve',
      }[status] ?? 'inspect',
    out: state.bound,
  }
}
function difference(ctx, path, scope, target) {
  return previewPlan(ctx, json(regular(path)), scope, target)
}
function checkRevisionSources(ctx, tasks) {
  const previous = new Map(
    chosen(ctx.state.tasks).flatMap((t) => t.placements.map((p) => [p.placementId, { t, p }])),
  )
  for (const task of tasks)
    for (const p of task.placements) {
      const old = previous.get(p.placementId)
      if (old?.p.revisionChecks?.kind || p.revisionChecks?.kind)
        ensure(
          old &&
            p.revisionChecks?.kind &&
            old.t.request.sourcePolicy === task.request.sourcePolicy &&
            preservesContinuity(old.t, old.p, task, p),
          'Semantic revisions must preserve continuity and source policy',
        )
      if (!p.revisionChecks) continue
      if (
        old &&
        hash([old.p.revisionChecks, old.p.revisionGoal]) ===
          hash([p.revisionChecks, p.revisionGoal])
      )
        continue
      const { beforeHash, originalReference: pin } = p.revisionChecks
      if (pin) {
        ensure(
          pin.history === historyId(ctx.state) &&
            chosen(ctx.state.tasks).every((t) => t.status === 'selected') &&
            pin.format === old.t.candidate?.format,
          'Stale original reference',
        )
        verifyReference(old.t, ctx.state.ledger)
      }
      ensure(
        old?.t.status === 'selected' && old.t.candidate.contentHash === beforeHash,
        'Expected the selected original for revision checks',
      )
      const bytes = bytesOf(ctx.root, beforeHash)
      if (p.revisionChecks.localEdit) checkLocalSource(p.revisionChecks.localEdit, bytes)
    }
}
function previewPlan(ctx, plan, scope, target) {
  const { inputs, state } = ctx
  const route = routeFor(ctx.config, plan)
  const tasks = makeTasks(plan, inputs.content, route)
  ensure(
    plan.paletteSource === inputs.plan.paletteSource,
    'Cannot change deck palette policy in a scoped edit',
  )
  const allowed = editScope(inputs.plan, plan, scope, target)
  // Subject scope already requires an identical plan except for one profile.
  // Updating that profile must still work after a placement has been revised.
  if (scope !== 'subject') checkRevisionSources(ctx, tasks)
  ensure(hash(route) === hash(ctx.route), 'Cannot change budget during a scoped edit')
  ensure(
    !state.tasks.some((t) => ['running', 'unknown-outcome'].includes(t.status)),
    'Reconcile outstanding submissions before editing',
  )
  retainOrigins(
    state,
    tasks,
    inputs.plan,
    plan,
    scope === 'placement' ? target : undefined,
    allowed,
  )
  const changed = placementChanges(state.tasks, tasks)
  ensure(
    changed.every((id) => allowed.includes(id)),
    'Edit exceeds ' + scope + ' scope',
  )
  const reused = [],
    review = []
  for (const task of tasks) {
    const previous = state.tasks.find(
      (t) => t.id === task.id && generationHash(t) === generationHash(task),
    )
    if (previous?.candidate) {
      bytesOf(ctx.root, previous.candidate.contentHash)
      accept(task, previous.candidate)
      if (!task.anchor || previous.anchor) carryReview(task, previous)
      if (task.status === 'selected') reused.push(task.id)
      if (task.status === 'validated') review.push(task.id)
    } else if (previous) {
      task.status = previous.status
      task.reason = previous.reason
      task.notBefore = previous.notBefore
    }
  }
  for (const group of groups(tasks)) {
    const prior = state.tasks.find((t) => t.id === group[0].id && t.previousSelection)
    if (prior && group[0].anchor) group[0].previousSelection = prior.previousSelection
    const selected = group.find((t) => t.status === 'selected')
    if (selected && group.some((t) => ['planned', 'validated'].includes(t.status))) {
      selected.status = 'approved'
      reused.splice(reused.indexOf(selected.id), 1)
    }
  }
  synchronize({ ...state, tasks })
  assertLocks(state, tasks)
  const affected = tasks.filter((t) => t.waitingFor).map((t) => t.id)
  // A placement-only review can temporarily hide dependents without changing any reference bytes.
  const original =
    scope === 'placement' &&
    chosen(state.tasks).find((t) => t.placements.some((p) => p.placementId === target))
  const unchangedAnchor =
    original?.anchor &&
    original.candidate &&
    tasks
      .filter((t) => t.id === original.id)
      .every((t) => t.candidate?.contentHash === original.candidate.contentHash)
  const cascade = unchangedAnchor
    ? []
    : [...new Set(affected.filter((id) => state.tasks.some((t) => t.id === id && !t.waitingFor)))]
  guardCascade(state, cascade)
  const change = hash([state, plan, scope, target])
  const submissions = pendingRequests(state.ledger, tasks, new Set(changed)).size
  return {
    tasks,
    report: {
      change,
      scope,
      [scope]: target,
      changed,
      impact: impact(state.tasks, tasks, state.ledger),
      ...(scope === 'subject' ? { subjectImpact: subjectImpact(tasks, target, cascade) } : {}),
      reused: reused.filter((id) => !affected.includes(id)),
      cascade,
      externalCascade: chosen(tasks)
        .filter((t) => cascade.includes(t.id))
        .flatMap((t) => t.placements.map((p) => p.placementId))
        .filter((id) => !allowed.includes(id)),
      review,
      oldPlan: hash(inputs.plan),
      newPlan: hash(plan),
      submissions,
      budget: route.budget,
      ...estimate({ ...state, tasks }, route, submissions),
    },
  }
}
async function dispatch(ctx, cmd, a) {
  const { state, root, persist } = ctx
  if (cmd === 'revise') return revise(ctx, a, previewPlan)
  if (cmd === 'studio') return studio(ctx, a)
  if (state.deckReview?.status === 'needs-repair')
    ensure(
      cmd !== 'select' && cmd !== 'restore' && !(cmd === 'resolve' && a.change),
      'Use repair for pending deck findings',
    )
  if (cmd === 'repair') {
    const preview = repair(ctx, a, difference, snapshot)
    if (preview) return preview
    save(root, 'review.json', pendingReview(state, ctx.route))
    exportWaiting(ctx)
    return report(ctx)
  }
  let only
  if (cmd === 'diff' || a.change) {
    const saved = cmd === 'diff' ? null : json(regular(join(root, 'change.json')))
    const path = saved?.path ?? fileArg(a, 'plan')
    const scope = (saved ?? a).scope ?? 'placement'
    ensure(scopes.includes(scope), 'Invalid edit scope')
    const { tasks, report: delta } = difference(
      ctx,
      path,
      scope,
      cmd === 'diff' ? a[scope] : a.only,
    )
    if (cmd === 'diff') {
      save(root, 'change.json', { path, scope, change: delta.change })
      return delta
    }
    ensure(
      cmd === 'resolve' && saved.change === a.change && a.change === delta.change,
      'Stale change',
    )
    guardCascade(state, delta.cascade, !!a.cascade)
    only = new Set(delta.changed)
    const next = snapshot({ ...ctx.paths, plan: path }, ctx.config)
    ensure(
      hash(next.inputs.plan) === delta.newPlan &&
        hash(next.tasks.map((t) => t.requestHash)) === hash(tasks.map((t) => t.requestHash)),
      'Changed plan',
    )
    adoptSnapshot(ctx, { ...next, tasks })
    exportWaiting(ctx)
  }
  if (cmd === 'restore') restore(ctx, a.history, a[a.scope ?? 'placement'], snapshot, a.scope)
  if (cmd === 'lock' || cmd === 'unlock') {
    changeLock(state, a.task, cmd === 'lock')
    persist()
  }
  if (cmd === 'plan') {
    persist()
    return report(ctx)
  }
  if (cmd === 'status') return report(ctx)
  if (cmd === 'import') importReceipt(ctx, json(fileArg(a, 'receipt')), fileArg(a, 'file'))
  if (cmd === 'review') {
    ensure(a.apply || a.export, 'Specify --apply or --export')
    if (a.apply) {
      applyReview(ctx, json(resolve(a.apply)), a['auto-select'], a.cascade)
      persist()
      exportWaiting(ctx)
    }
    if (a.export) {
      const out = resolve(a.export)
      ensure(!existsSync(join(out, 'review.json')), 'Review export already exists')
      mkdirSync(out, { recursive: true, mode: 0o700 })
      for (const task of state.tasks) {
        if (!task.candidate || task.waitingFor) continue
        const expected = { ...task }
        accept(expected, task.candidate)
        ensure(
          expected.candidateId === task.candidateId && hash(expected.actual) === hash(task.actual),
          'Stale comparison geometry',
        )
      }
      const framing = framingExport(
        ctx,
        out,
        a.framing ? json(fileArg(a, 'framing')) : undefined,
        previewPlan,
        a['detect-subjects'],
      )
      const direction = a.direction
        ? exportDirection(
            ctx,
            out,
            a.direction,
            a.scenes ? json(fileArg(a, 'scenes')) : undefined,
            previewPlan,
            framing,
          )
        : undefined
      exportComparison(ctx, out, framing, direction)
      save(out, 'review.json', pendingReview(state, ctx.route))
    }
  }
  if (cmd === 'select') {
    const t = state.tasks.find((t) => t.id === a.task && t.candidateId === a.candidate)
    if (t?.status !== 'selected') checkpoint(ctx)
    selectCandidate(state, t, a.cascade)
    persist()
    exportWaiting(ctx)
  }
  if (cmd === 'run' || cmd === 'resolve') {
    if (a.review) applyReview(ctx, json(resolve(a.review)), true, a.cascade)
    persist()
    verifyOriginals(root, state)
    await resolveQueue(ctx, only)
  }
  if (state.tasks.some((t) => t.status === 'validated'))
    save(root, 'review.json', pendingReview(state, ctx.route))
  if (
    cmd === 'bind' ||
    (cmd === 'run' && chosen(state.tasks).every((t) => t.status === 'selected'))
  ) {
    if (!state.bound) {
      const out = a.out ? resolve(a.out) : required(state.out, '--out')
      ensure(!existsSync(out), 'Binding destination exists')
      state.bound = bind(ctx, out)
      persist()
    }
  }
  return report(ctx)
}
function trustedConfig(cmd, a, expectedConfigHash) {
  const config = configure(a.config ? resolve(a.config) : undefined, cmd === 'doctor' && a.init)
  if (expectedConfigHash)
    ensure(hash(config) === expectedConfigHash, 'Image configuration changed during verification')
  return config
}
export async function execute(cmd, a, expectedConfigHash) {
  if (cmd === 'revise')
    ensure(
      Object.keys(a).every((k) =>
        ['run-dir', 'config', 'placement', 'intent', 'export', 'json', 'resume'].includes(k),
      ),
      'Unexpected option for revise',
    )
  else ensure(a.intent === undefined, 'Use --intent with revise')
  const preview = cmd === 'plan' && a.preview !== undefined
  if (cmd === 'direct' || preview) {
    const allowed =
      (preview ? 'plan content lock assets preview' : 'brief export') + ' config previous json'
    ensure(
      Object.keys(a).every((k) => allowed.split(' ').includes(k)),
      'Unexpected option for offline image planning',
    )
    const config = trustedConfig(cmd, a, expectedConfigHash)
    if (cmd === 'direct')
      return direct(json(regular(fileArg(a, 'brief'))), config, fileArg(a, 'export'), a.previous)
    return exportPrompts(snapshot(inputPaths(a), config).tasks, fileArg(a, 'preview'), a.previous)
  }
  ensure(
    a.brief === undefined && a.preview === undefined && a.previous === undefined,
    'Use direct or plan --preview',
  )
  ensure(!a.mode || (cmd === 'run' && a.mode === 'express'), 'Only Express run is supported')
  ensure(
    !a.scope || (['diff', 'restore'].includes(cmd) && scopes.includes(a.scope)),
    'Choose placement, asset, continuity-group or subject scope',
  )
  ensure(!a.only || (cmd === 'resolve' && a.change), 'Use --only with a previewed change')
  ensure(
    a.framing === undefined || (cmd === 'review' && a.export && !a.apply && !a.change && a.framing),
    'Use --framing only with review --export',
  )
  ensure(
    !a['detect-subjects'] || (cmd === 'review' && a.export && !a.apply && !a.change && !a.framing),
    'Use --detect-subjects only with a fresh review --export',
  )
  const planning = cmd === 'plan' && (a.direction !== undefined || a.export !== undefined)
  ensure(
    (planning &&
      a.direction &&
      a.export &&
      !a.resume &&
      a.scenes === undefined &&
      !a.apply &&
      !a.change) ||
      (!planning && a.direction === undefined && a.scenes === undefined) ||
      (cmd === 'review' &&
        a.export &&
        a.direction &&
        !a.apply &&
        !a.change &&
        !a.framing &&
        (a.scenes === undefined || (a.scenes && !a['detect-subjects']))),
    'Use --direction with plan --export or review --export and optional --scenes',
  )
  ensure(!a.review || cmd === 'run', 'Use run --review or review --apply')
  const config = trustedConfig(cmd, a, expectedConfigHash)
  if (planning) {
    const choices = new Map()
    const data = snapshot(inputPaths(a), config, choices)
    return exportSequence(data, choices, a.direction, fileArg(a, 'export'))
  }
  if (cmd === 'doctor') {
    const route = routeFor(config)
    const probe = spawnSync('xdoc', ['image', 'capabilities'], { timeout: 10000, encoding: 'utf8' })
    const raster = probe.status === 0 ? JSON.parse(probe.stdout) : null
    return {
      status: raster?.schemaVersion === 'image-capabilities/v1' ? 'checked' : 'blocked',
      imageCapabilities: raster?.formats ?? [],
      mode: route.mode,
      credentialsPresent: !!(route.apiKeyEnv && process.env[route.apiKeyEnv]),
      verification: 'local-only',
      providers: diagnostics(config),
    }
  }
  const dir = fileArg(a, 'run-dir')
  if (!existsSync(join(dir, 'image_state.json')) && (cmd === 'plan' || cmd === 'run')) {
    ensure(!existsSync(dir) || !readdirSync(dir).length, 'Use a fresh image run directory')
  }
  if (cmd === 'plan' || (cmd === 'run' && !a.resume))
    mkdirSync(dir, { recursive: true, mode: 0o700 })
  ensure(lstatSync(dir).isDirectory(), 'Expected a real run directory')
  const root = realpathSync(dir),
    lock = join(root, '.writer')
  try {
    writeFileSync(lock, String(process.pid), { flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    const pid = json(regular(lock))
    ensure(Number.isSafeInteger(pid) && pid > 0, 'Invalid writer lock')
    try {
      process.kill(pid, 0)
      throw Error('Active image writer')
    } catch (error) {
      if (error.code !== 'ESRCH') throw error
    }
    // Serialize contenders reclaiming a dead writer. Never rename a new writer's lock.
    const claim = join(root, '.reclaim')
    writeFileSync(claim, String(process.pid), { flag: 'wx' })
    try {
      ensure(json(regular(lock)) === pid, 'Image writer changed')
      renameSync(lock, join(root, '.stale-' + pid + '-' + Date.now()))
      writeFileSync(lock, String(process.pid), { flag: 'wx' })
    } finally {
      unlinkSync(claim)
    }
  }
  try {
    const existing = existsSync(join(root, 'image_state.json'))
    ensure(existing || cmd === 'plan' || (cmd === 'run' && !a.resume), 'Plan first')
    if (cmd === 'migrate') {
      const ctx = { ...prepare(root, {}, config), config }
      return migrate(ctx, a, snapshot) ?? report(ctx)
    }
    if (cmd === 'plan' && a.resume) {
      ensure(existing, 'Plan first')
      return reflow({ ...prepare(root, {}, config), config }, a)
    }
    if (existing && cmd !== 'diff' && a.plan)
      ensure(
        fileArg(a, 'plan') === json(join(root, 'image_state.json')).paths.plan,
        'Use diff for edits',
      )
    const ctx = prepare(root, a, config)
    return await dispatch({ ...ctx, config }, cmd, a)
  } finally {
    unlinkSync(lock)
  }
}
export async function main(cmd, argv) {
  try {
    const a = options(argv)
    if (a.help) {
      if (cmd === 'revise')
        return console.log(
          'Nova Images revise --run-dir <dir> --placement <id> --export <fresh-directory> [--intent <intent.json>] [--config <trusted.json>]',
        )
      if (cmd === 'direct')
        return console.log(
          'Nova Images direct --brief <json> --export <fresh-directory> [--previous <prompts.json>] [--config <trusted.json>]',
        )
      console.log(
        'Nova Images ' +
          cmd +
          ' — see references/create/nova-images.md. Use --run-dir <dir> --json.',
      )
      return
    }
    const result = await execute(cmd, a)
    console.log(JSON.stringify(result, null, 2))
    if (['blocked', 'unknown-outcome', 'rejected', 'retryable'].includes(result.status))
      process.exitCode = 2
  } catch (e) {
    console.log(
      JSON.stringify({
        status: 'error',
        code: 'image-' + cmd,
        message: e instanceof SyntaxError ? 'Malformed JSON input' : e.message,
        retryable: false,
      }),
    )
    process.exitCode = 1
  }
}
