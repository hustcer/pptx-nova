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
import { checkpoint, restore } from './history.mjs'
import { exportComparison } from './comparison.mjs'
import { storyboard } from './storyboard.mjs'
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
import { configure, routeFor } from './providers.mjs'
import { makeTasks } from './layout.mjs'
import {
  accept,
  bytesOf,
  pendingReview,
  applyReview,
  resolveQueue,
  importReceipt,
} from './queue.mjs'
import { createAssetContext } from '../assets/asset-manifest.mjs'
import { bind, verifyInputs } from './binding.mjs'
import { DESIGN_MODES } from '../review/design-quality.mjs'

const flags =
  'run-dir plan content lock assets config file receipt out review export apply task candidate mode scope placement change only history'.split(
    ' ',
  )
const switches = ['init', 'json', 'help', 'resume', 'auto-select']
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
function snapshot(paths, config) {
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
  const tasks = makeTasks(plan, content, route)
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
function prepare(root, args, config) {
  const file = join(root, 'image_state.json')
  const before = existsSync(file) ? contract('state', json(regular(file))) : null
  const paths =
    before?.paths ??
    Object.fromEntries(
      ['plan', 'content', 'lock', ...(args.assets ? ['assets'] : [])].map((k) => [
        k,
        fileArg(args, k),
      ]),
    )
  for (const [k, v] of Object.entries(paths))
    if (args[k] && k !== 'plan') ensure(resolve(args[k]) === v, 'Input path changed')
  const data = snapshot(paths, config)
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
    for (const k of ['id', 'requestHash', 'placements', 'request', 'priority', 'purpose'])
      ensure(hash(fresh[k]) === hash(task[k]), 'Image state changed')
  }
  assertLocks(state, state.tasks)
  return { root, state, ...data, persist: () => save(root, 'image_state.json', state) }
}
// Reorder or update copy without resubmitting. A changed request needs a scoped diff instead.
function reflow(ctx, args) {
  const { state, root } = ctx
  ensure(
    chosen(state.tasks).every((t) => t.status === 'selected'),
    'Select all pictures before reflow',
  )
  const paths = { ...ctx.paths }
  for (const k of ['plan', 'content', 'lock']) if (args[k]) paths[k] = fileArg(args, k)
  const next = snapshot(paths, ctx.config)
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
    if (!old.candidate && old.status === 'blocked') {
      t.status = 'blocked'
      t.reason = old.reason
      continue
    }
    ensure(old.candidate, 'Resolve candidates before reflow')
    bytesOf(root, old.candidate.contentHash)
    accept(t, old.candidate)
  }
  assertLocks(state, next.tasks)
  checkpoint(ctx)
  Object.assign(state, {
    snapshot: next.snapshot,
    paths,
    tasks: next.tasks,
    bound: null,
    out: args.out ? resolve(args.out) : null,
  })
  ctx.persist()
  save(root, 'review.json', pendingReview(state))
  return report({ ...ctx, ...next })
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
    status: t.status,
    requestHash: t.requestHash,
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
  const unique = new Set(state.tasks.map((t) => t.requestHash)).size
  const submissions = new Set(
    state.tasks
      .filter((t) => t.status === 'planned' && t.request.mode !== 'manual')
      .map((t) => t.requestHash),
  ).size
  const active = groups(tasks).flatMap((g) => {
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
  return {
    status,
    tasks,
    storyboard: storyboard(ctx.inputs.content, chosen(state.tasks)),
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
        bound: 'create',
        retryable: 'resolve',
      }[status] ?? 'inspect',
    out: state.bound,
  }
}
function estimate(state, route, submissions) {
  const reserved = state.ledger.reduce((sum, r) => sum + (r.reservedMicros ?? 0), 0)
  return {
    cacheHits: state.tasks.filter((t) => t.candidate).length,
    reservedMicros: state.ledger.some((r) => !Number.isSafeInteger(r.reservedMicros))
      ? null
      : reserved,
    estimatedMaxMicros:
      submissions === 0
        ? 0
        : route.maxMicrosPerRequest
          ? submissions * route.maxMicrosPerRequest
          : null,
    remainingRequests: route.budget.maxRequests - state.ledger.length,
  }
}
function difference(ctx, path, placement) {
  const { inputs, state } = ctx
  const plan = json(regular(path))
  const route = routeFor(ctx.config, plan)
  const tasks = makeTasks(plan, inputs.content, route)
  ensure(
    placement && state.tasks.some((t) => t.placements.some((p) => p.placementId === placement)),
    'Expected an existing --placement or --only',
  )
  ensure(hash(route) === hash(ctx.route), 'Cannot change budget during a scoped edit')
  ensure(
    !state.tasks.some((t) => ['running', 'unknown-outcome'].includes(t.status)),
    'Reconcile outstanding submissions before editing',
  )
  retainOrigins(state, tasks, inputs.plan, plan, placement)
  const changed = placementChanges(state.tasks, tasks)
  ensure(
    changed.every((id) => id === placement),
    'Edit exceeds placement scope',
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
      carryReview(task, previous)
      if (task.status === 'selected') reused.push(task.id)
      if (task.status === 'validated') review.push(task.id)
    } else if (previous) {
      task.status = previous.status
      task.reason = previous.reason
      task.notBefore = previous.notBefore
    }
  }
  for (const group of groups(tasks)) {
    const selected = group.find((t) => t.status === 'selected')
    if (selected && group.some((t) => ['planned', 'validated'].includes(t.status))) {
      selected.status = 'approved'
      reused.splice(reused.indexOf(selected.id), 1)
    }
  }
  assertLocks(state, tasks)
  const change = hash([state, plan, placement])
  const submissions = new Set(
    tasks
      .filter(
        (t) =>
          t.status === 'planned' &&
          t.request.mode !== 'manual' &&
          t.placements.some((p) => p.placementId === placement) &&
          !state.ledger.some(
            (row) => row.requestHash === t.requestHash && row.status === 'received',
          ),
      )
      .map((t) => t.requestHash),
  ).size
  return {
    tasks,
    report: {
      change,
      placement,
      changed,
      reused,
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
  if (cmd === 'diff' || a.change) {
    const saved = cmd === 'diff' ? null : json(regular(join(root, 'change.json')))
    const path = saved?.path ?? fileArg(a, 'plan')
    const { tasks, report: delta } = difference(ctx, path, cmd === 'diff' ? a.placement : a.only)
    if (cmd === 'diff') {
      save(root, 'change.json', { path, change: delta.change })
      return delta
    }
    ensure(
      cmd === 'resolve' && saved.change === a.change && a.change === delta.change,
      'Stale change',
    )
    checkpoint(ctx)
    const next = snapshot({ ...ctx.paths, plan: path }, ctx.config)
    ensure(
      hash(next.inputs.plan) === delta.newPlan &&
        hash(next.tasks.map((t) => t.requestHash)) === hash(tasks.map((t) => t.requestHash)),
      'Changed plan',
    )
    Object.assign(state, {
      snapshot: next.snapshot,
      paths: next.paths,
      tasks,
      bound: null,
      out: null,
    })
    Object.assign(ctx, next)
    persist()
  }
  if (cmd === 'restore') restore(ctx, a.history, a.placement, snapshot)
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
    if (a.apply) applyReview(ctx, json(resolve(a.apply)), a['auto-select'])
    if (a.export) {
      const out = resolve(a.export)
      ensure(!existsSync(join(out, 'review.json')), 'Review export already exists')
      mkdirSync(out, { recursive: true, mode: 0o700 })
      exportComparison(ctx, out)
      save(out, 'review.json', pendingReview(state))
    }
  }
  if (cmd === 'select') {
    const t = state.tasks.find((t) => t.id === a.task && t.candidateId === a.candidate)
    if (t?.status !== 'selected') checkpoint(ctx)
    selectCandidate(state, t)
    persist()
  }
  if (cmd === 'run' || cmd === 'resolve') {
    if (a.review) applyReview(ctx, json(resolve(a.review)), true)
    persist()
    await resolveQueue(ctx, a.only)
  }
  if (state.tasks.some((t) => t.status === 'validated'))
    save(root, 'review.json', pendingReview(state))
  if (
    cmd === 'bind' ||
    (cmd === 'run' && chosen(state.tasks).every((t) => t.status === 'selected'))
  ) {
    if (!state.bound) {
      const out = a.out ? resolve(a.out) : required(state.out, '--out')
      ensure(!existsSync(out), 'Binding destination exists')
      state.bound = bind({ ...ctx, state: { ...state, tasks: chosen(state.tasks) } }, out)
      persist()
    }
  }
  return report(ctx)
}
export async function execute(cmd, a, expectedConfigHash) {
  ensure(!a.mode || (cmd === 'run' && a.mode === 'express'), 'Only Express run is supported')
  ensure(
    !a.scope || (cmd === 'diff' && a.scope === 'placement'),
    'Only placement scope is supported',
  )
  ensure(!a.only || (cmd === 'resolve' && a.change), 'Use --only with a previewed change')
  ensure(!a.review || cmd === 'run', 'Use run --review or review --apply')
  const config = configure(a.config ? resolve(a.config) : undefined, cmd === 'doctor' && a.init)
  if (expectedConfigHash)
    ensure(hash(config) === expectedConfigHash, 'Image configuration changed during verification')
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
