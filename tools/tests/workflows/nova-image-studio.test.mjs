import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, readFileSync, existsSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, skillPath, runNode, runNodeStatus } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json, version, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { mediaReport } from '../../../pptx-nova/scripts/lib/images/media.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
import { captureVisualBinding } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { designReviewFixture } from '../helpers/design-review-fixtures.mjs'

const live = { skip: !rasterAvailable }
const drift = {
  placementId: 'scene',
  code: 'subject',
  severity: 'high',
  observation: 'Synthetic hull changed',
  disposition: 'repair',
}
function review(form, findings = []) {
  form.reviewer = 'human'
  form.overview = 'Synthetic workflow test only'
  for (const p of form.pages)
    for (const key of Object.keys(p.checks)) p.checks[key] = 'Test observation'
  form.pages[0].findings = findings
  return form
}
function create(f, dir = 'create', base = 'bound') {
  const args = [
    skillPath('scripts/cli/create/run.mjs'),
    '--content',
    f.file(base + '/content.json'),
    '--lock',
    f.file(base + '/deck_lock.json'),
    '--assets',
    f.file(base + '/assets_manifest.json'),
    '--image-binding',
    f.file(base + '/image_binding.json'),
    '--run-dir',
    f.file(dir),
    '--output',
    f.file(dir + '.pptx'),
    '--json',
  ]
  runNode(args)
  const summary = json(f.file(dir + '/create-run-summary.json'))
  assert.equal(summary.machineGatesPassed, true)
  return { summary, args }
}
function formalFixture(f, run) {
  const art = run.summary.artifacts
  const design = f.file('design.json'),
    visual = f.file('visual.json')
  writeJson(design, designReviewFixture(captureVisualBinding(art.canonicalManifest, art.candidate)))
  const checks =
    'titleWrap bodyReadability alignment spacing contrast chartTableLegibility repeatedLayoutRhythm placeholderResidue footerPageChrome assetFit'.split(
      ' ',
    )
  runNode([
    skillPath('scripts/cli/review/visual-review.mjs'),
    '--mode',
    'create',
    '--design-review',
    design,
    '--candidate',
    art.candidate,
    '--manifest',
    art.canonicalManifest,
    '--previews',
    art.previews,
    '--output',
    visual,
    '--slides-reviewed',
    '1',
    ...checks.flatMap((k) => ['--check', k + '=pass']),
  ])
  return [...run.args, '--finalize', '--visual-review', visual]
}
async function supply(f, r, n) {
  const file = f.file('import.png'),
    receipt = f.file('receipt.json'),
    bytes = r.taskId === 'cover' ? png(2048, 1152, n) : png(1200, 900, n)
  writeFileSync(file, bytes)
  writeJson(receipt, {
    schemaVersion: version('receipt'),
    taskId: r.taskId,
    requestHash: r.requestHash,
    contentHash: digest(bytes),
    source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'Test only' },
  })
  await execute('import', { ...f.resume, file, receipt })
}
async function approve(f) {
  const form = json(f.file('run/review.json'))
  for (const e of form.entries)
    Object.assign(e, {
      decision: 'approved',
      reviewer: 'human',
      observations: 'Synthetic',
      rightsBasis: 'Test',
      allowReference: true,
      continuity: { subject: 'Test', action: 'Test', style: 'Test' },
    })
  const apply = f.file('checked.json')
  writeJson(apply, form)
  return execute('review', { ...f.resume, apply, 'auto-select': true })
}
async function setup(
  t,
  { count = 1, dependent = false, limits = {}, mediaBudget, requests = 5 } = {},
) {
  const f = fixture(t, 'host-native')
  f.config.studio = { maxRepairs: 1, maxCascadePlacements: 1, ...limits }
  f.config.mediaBudget = mediaBudget
  f.config.budget.maxRequests = requests
  f.plan.items[0].candidateCount = count
  if (dependent) {
    f.config.hostPolicy = { allowReferenceUpload: true, roles: ['style'], maxReferences: 1 }
    f.content.slides.push(structuredClone(f.content.slides[0]))
    f.lock.slides.push(structuredClone(f.lock.slides[0]))
    const b = structuredClone(f.plan.items[0])
    Object.assign(b, {
      id: 'end',
      candidateCount: 1,
      prompt: 'Other',
      references: [{ taskId: 'wind', role: 'style' }],
    })
    Object.assign(b.placements[0], { slideKey: 'end', placementId: 'end' })
    f.plan.items.push(b)
    f.plan.slideMap = { page: 0, end: 1 }
  }
  f.save()
  const first = await execute('run', f.args)
  for (const [i, r] of json(first.requests).items.entries()) await supply(f, r, i)
  const approved = await approve(f)
  if (count > 1)
    await execute('select', { ...f.resume, task: 'wind', candidate: approved.tasks[0].candidateId })
  if (dependent) {
    const result = await execute('resolve', f.resume)
    await supply(f, json(result.requests).items[0], 3)
    await approve(f)
  }
  await execute('bind', { ...f.resume, out: f.file('bound') })
  f.run = create(f)
  f.studio = { ...f.resume, 'create-dir': f.file('create') }
  f.repair = { ...f.resume, placement: 'scene' }
  await execute('studio', { ...f.studio, export: f.file('deck') })
  f.apply = f.file('apply.json')
  writeJson(f.apply, review(json(f.file('deck/deck-review.json')), mediaBudget ? [] : [drift]))
  const result = await execute('studio', { ...f.studio, apply: f.apply })
  assert.equal(result.status, 'needs-repair')
  return f
}

test('studio checks every slide and never accepts unresolved continuity findings', () => {
  const deck = {
    evidence: 'hash',
    pages: [
      { slide: 1, png: 'aa', rows: [{ placementId: 'scene' }] },
      { slide: 2, png: 'bb', rows: [] },
    ],
    media: { violations: [] },
  }
  const form = review(reviewForm(deck), [drift])
  assert.equal(assessDeck(deck, form).status, 'needs-repair')
  form.pages[0].findings[0] = { ...drift, disposition: 'accept' }
  assert.throws(() => assessDeck(deck, form), /Unresolved/)
  form.pages[0].findings[0].severity = 'low'
  assert.equal(assessDeck(deck, form).status, 'reviewed')
  form.pages[1].checks.rhythm = ''
  assert.throws(() => assessDeck(deck, form), /rhythm/)
  form.pages.pop()
  assert.throws(() => assessDeck(deck, form), /Incomplete/)
})

test('media totals count parts once, count repeated bytes twice and respect largest placement', () => {
  const file = { name: 'a', bytes: 42, contentHash: 'x', placements: [{ ppi: 400 }, { ppi: 120 }] }
  const report = mediaReport(
    [file, { ...file, name: 'b', placements: [{ ppi: 420 }] }],
    { maxImageBytes: 42, maxTotalMediaBytes: 83, maxPackageBytes: 90 },
    100,
  )
  assert.equal(report.totalBytes, 84)
  assert.equal(report.duplicateBytes, 42)
  assert.deepEqual(
    report.warnings.map((x) => x.code),
    ['duplicate-media', 'excess-resolution'],
  )
  assert.deepEqual(
    report.violations.map((x) => x.code),
    ['maxTotalMediaBytes', 'maxPackageBytes'],
  )
})

test(
  'studio repairs an approved variant without submission and requires a new whole-deck review',
  live,
  async (t) => {
    const f = await setup(t, { count: 2 })
    const args = formalFixture(f, f.run)
    assert.match(runNodeStatus(args, 1).stdout, /Unresolved deck review/)
    const preview = await execute('repair', f.repair)
    assert.equal(preview.budget.submissions, 0)
    await assert.rejects(
      execute('select', { ...f.resume, task: 'wind', candidate: preview.alternatives[0] }),
      /Use repair/,
    )
    await execute('lock', { ...f.resume, task: 'wind' })
    await assert.rejects(execute('repair', { ...f.repair, change: preview.change }), /Locked/)
    await execute('unlock', { ...f.resume, task: 'wind' })
    await assert.rejects(execute('repair', { ...f.repair, change: preview.change }), /Stale/)
    const fresh = await execute('repair', f.repair)
    const next = await execute('repair', { ...f.repair, change: fresh.change })
    assert.equal(next.attempts, 2)
    assert.equal(next.remainingRepairs, 0)
    await execute('bind', { ...f.resume, out: f.file('next') })
    const updated = create(f, 'rebuilt', 'next')
    const studio = { ...f.resume, 'create-dir': f.file('rebuilt') }
    await assert.rejects(execute('studio', { ...studio, apply: f.apply }), /Stale/)
    await execute('studio', { ...studio, export: f.file('after') })
    assert.ok(existsSync(f.file('after/before-1.png')))
    assert.match(readFileSync(f.file('after/index.html'), 'utf8'), /Before · changed/)
    assert.match(readFileSync(f.file('after/index.html'), 'utf8'), /Synthetic hull changed/)
    const form = json(f.file('after/deck-review.json'))
    writeJson(f.apply, review(form))
    assert.equal((await execute('studio', { ...studio, apply: f.apply })).status, 'reviewed')
    const finalize = formalFixture(f, updated)
    const decision = f.file('rebuilt/image-deck-review.json')
    writeJson(decision, { ...form, overview: 'Changed after applying' })
    assert.match(runNodeStatus(finalize, 1).stdout, /Changed deck review decision/)
    writeJson(decision, form)
    assert.equal(JSON.parse(runNode(finalize).stdout).status, 'delivered')
  },
)

test(
  'studio only reframes the failed scene and retains its original request and history',
  live,
  async (t) => {
    const f = await setup(t)
    const revision = f.file('frame.json')
    f.plan.items[0].placements[0].layoutId = 'image-right'
    writeJson(revision, f.plan)
    const args = { ...f.repair, revision }
    const preview = await execute('repair', args)
    assert.equal(preview.action, 'reposition')
    assert.equal(preview.budget.submissions, 0)
    const moved = await execute('repair', { ...args, change: preview.change })
    assert.equal(moved.pending, 1)
    assert.equal(moved.attempts, 1)
    await approve(f)
    const next = await execute('bind', { ...f.resume, out: f.file('moved') })
    const original = json(f.file('bound/image_binding.json')).rows[0]
    const row = json(f.file('moved/image_binding.json')).rows[0]
    assert.equal(row.contentHash, original.contentHash)
    assert.equal(row.requestHash, original.requestHash)
    assert.notEqual(row.placementHash, original.placementHash)
    const restored = await execute('restore', {
      ...f.resume,
      history: next.history[0],
      placement: 'scene',
    })
    assert.equal(restored.tasks[0].candidateId, original.candidateId)
    assert.equal(restored.remainingRepairs, 0)
    assert.equal(restored.attempts, 1)
  },
)

test(
  'studio rejects unconfirmed cascade and keeps the independent submission ledger',
  live,
  async (t) => {
    const f = await setup(t, { count: 2, dependent: true })
    const preview = await execute('repair', f.repair)
    assert.deepEqual(preview.cascade, ['end'])
    const args = { ...f.repair, change: preview.change }
    await assert.rejects(execute('repair', args), /cascade/)
    const changed = await execute('repair', { ...args, cascade: true })
    assert.equal(changed.attempts, 3)
    assert.equal(changed.tasks[2].status, 'planned')
    const resolved = await execute('resolve', f.resume)
    assert.deepEqual(
      json(resolved.requests).items.map((r) => r.taskId),
      ['end'],
    )
    assert.equal(resolved.attempts, 4)
  },
)

test(
  'studio stages only failed replacements and enforces cascade, request and package caps',
  live,
  async (t) => {
    const f = await setup(t, { requests: 2, dependent: true, limits: { maxCascadePlacements: 0 } })
    const revision = f.file('revision.json')
    f.plan.items[0].prompt = 'Replace scene'
    f.plan.items[1].prompt = 'Out of scope'
    writeJson(revision, f.plan)
    const args = { ...f.repair, revision }
    await assert.rejects(execute('repair', args), /exceeds/)
    f.plan.items[1].prompt = 'Other'
    writeJson(revision, f.plan)
    const preview = await execute('repair', args)
    assert.deepEqual(preview.budget.blockers, ['maxCascadePlacements', 'maxRequests'])
    await assert.rejects(
      execute('repair', { ...args, change: preview.change, cascade: true }),
      /budget exceeded/,
    )
    assert.equal((await execute('status', f.resume)).attempts, 2)
  },
)

test('hard media budgets block finalize and trigger actionable diagnostics', live, async (t) => {
  const f = await setup(t, {
    mediaBudget: { maxPackageBytes: 1, maxImageBytes: 10, warnImageBytes: 10 },
  })
  writeJson(f.apply, review(json(f.file('deck/deck-review.json'))))
  const result = await execute('studio', { ...f.studio, apply: f.apply })
  assert.equal(result.status, 'needs-repair')
  assert.equal(result.media.files.length, 1)
  assert.equal(result.diagnostics.length, 2)
  assert.equal(result.diagnostics[0].placementId, 'scene')
  assert.match(runNodeStatus(formalFixture(f, f.run), 1).stdout, /Media budget exceeded/)
  assert.ok(!existsSync(f.file('create.pptx')))
})

test(
  'a scoped redraw requires a reason to bypass alternatives and only submits on resolve',
  live,
  async (t) => {
    const f = await setup(t, { count: 2 })
    const revision = f.file('redraw.json')
    f.plan.items[0].prompt = 'Different scene'
    f.plan.items[0].candidateCount = 1
    writeJson(revision, f.plan)
    const args = { ...f.repair, revision }
    await assert.rejects(execute('repair', args), /Reason/)
    args.reason = 'Both variants have incorrect markings'
    const preview = await execute('repair', args)
    assert.equal(preview.budget.submissions, 1)
    const staged = await execute('repair', { ...args, change: preview.change })
    assert.equal(staged.attempts, 2)
    assert.equal(staged.tasks[0].status, 'planned')
    const started = await execute('resolve', f.resume)
    assert.equal(started.attempts, 3)
    assert.equal((await execute('resolve', f.resume)).attempts, 3)
  },
)

test(
  'an unresolved review survives re-apply, no-op reflow and zero repair allowance',
  live,
  async (t) => {
    const f = await setup(t, { count: 2, limits: { maxRepairs: 0 } })
    const exhausted = await execute('repair', f.repair)
    await assert.rejects(execute('repair', { ...f.repair, change: exhausted.change }), /maxRepairs/)
    await assert.rejects(execute('plan', f.resume), /Use repair/)
    writeJson(f.apply, review(json(f.file('deck/deck-review.json'))))
    await assert.rejects(execute('studio', { ...f.studio, apply: f.apply }), /unresolved/)
    assert.equal((await execute('status', f.resume)).deckReview.status, 'needs-repair')
    assert.match(runNodeStatus(formalFixture(f, f.run), 1).stdout, /Unresolved deck review/)
  },
)

test(
  'an additional candidate is a replacement even while the original is approved',
  live,
  async (t) => {
    const f = await setup(t, { count: 2 })
    const revision = f.file('expand.json')
    f.plan.items[0].candidateCount = 3
    writeJson(revision, f.plan)
    const args = { ...f.repair, revision }
    await assert.rejects(execute('repair', args), /Reason/)
    const preview = await execute('repair', { ...args, reason: 'Different camera angle needed' })
    assert.equal(preview.action, 'replace')
    assert.equal(preview.budget.submissions, 1)
  },
)

test(
  'reframing an anchor keeps its locked dependent at zero remaining requests',
  live,
  async (t) => {
    const f = await setup(t, { dependent: true, requests: 2, limits: { maxCascadePlacements: 0 } })
    await execute('lock', { ...f.resume, task: 'end' })
    const revision = f.file('framing.json')
    f.plan.items[0].placements[0].layoutId = 'image-right'
    writeJson(revision, f.plan)
    const args = { ...f.repair, revision }
    const preview = await execute('repair', args)
    assert.deepEqual(preview.cascade, [])
    assert.deepEqual(preview.budget.submissionRange, [0, 0])
    await execute('repair', { ...args, change: preview.change })
    const checked = await approve(f)
    assert.equal(checked.attempts, 2)
    assert.equal(checked.tasks[1].status, 'selected')
    assert.equal(checked.tasks[1].contentHash, preview.from[1].contentHash)
  },
)

test('media preflight counts all pending variants, including unsized host handoffs', async (t) => {
  for (const mode of ['host-native', 'api']) {
    const f = fixture(t, mode)
    f.plan.items[0].candidateCount = 4
    if (mode === 'api') {
      f.config.provider = 'test'
      f.config.providers = {
        test: {
          type: 'openai-images',
          apiKeyEnv: 'NO_KEY',
          model: 'mock',
          sizes: [{ width: 1200, height: 900, ratio: '4:3' }],
        },
      }
    }
    f.save()
    const { media } = await execute('plan', f.args)
    if (mode === 'api') assert.equal(media.estimatedRawBytes, 4 * 1200 * 900 * 4)
    else assert.equal(media.unknown, 4)
  }
})

test(
  'development fault redraws just the closing slide and preserves other embedded hashes',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    const path = (name) => f.file('dev/offshore/' + name + '.json')
    runNode(['tools/nova-images-eval.mjs', '--out', f.file('dev')])
    const { faults, isolatedRepair } = json(path('faults'))
    const { slide, expectedCascade, ...issue } = faults.at(-1)
    f.config.studio = { maxRepairs: 2, maxCascadePlacements: 0 }
    f.config.hostPolicy = {
      allowSubjectText: true,
      allowReferenceUpload: true,
      maxReferences: 2,
      roles: ['style', 'subject'],
    }
    f.config.budget.maxImages = 5
    f.save()
    let result = await execute('run', {
      ...f.args,
      plan: path('anchored'),
      content: path('content'),
      lock: path('lock'),
    })
    let n = 0
    for (let round = 0; round < 3; round++) {
      for (const request of json(result.requests).items) await supply(f, request, ++n)
      const approved = await approve(f)
      if (!round)
        await execute('select', {
          ...f.resume,
          task: 'cover',
          candidate: approved.tasks[0].candidateId,
        })
      result = await execute('resolve', f.resume)
    }
    await execute('bind', { ...f.resume, out: f.file('bound') })
    create(f)
    const studio = { ...f.resume, 'create-dir': f.file('create') }
    await execute('studio', { ...studio, export: f.file('deck') })
    const form = review(json(f.file('deck/deck-review.json')))
    form.pages[slide - 1].findings.push(issue)
    const apply = f.file('checked-deck.json')
    writeJson(apply, form)
    await execute('studio', { ...studio, apply })
    const args = {
      ...f.resume,
      revision: f.file('dev/offshore/' + isolatedRepair.revision),
      placement: issue.placementId,
    }
    const preview = await execute('repair', args)
    assert.deepEqual(preview.cascade, expectedCascade)
    await execute('repair', { ...args, change: preview.change })
    const after = await execute('resolve', f.resume)
    assert.equal(after.attempts - result.attempts, isolatedRepair.maximumRequests)
    const pending = json(after.requests).items
    assert.deepEqual(
      pending.map((r) => r.taskId),
      ['closing'],
    )
    await supply(f, pending[0], ++n)
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('next') })
    create(f, 'rebuilt', 'next')
    const embedded = (dir) =>
      Object.fromEntries(
        json(f.file(dir + '/image-readback.json')).rows.map((r) => [r.placementId, r.contentHash]),
      )
    const old = embedded('create'),
      current = embedded('rebuilt')
    for (const id of isolatedRepair.unchanged) {
      assert.ok(old[id])
      assert.equal(current[id], old[id])
    }
    assert.notEqual(current.closing, old.closing)

    // Correct copy on a native-only slide after exhausting all five requests.
    const rebuilt = { ...studio, 'create-dir': f.file('rebuilt') }
    await execute('studio', { ...rebuilt, export: f.file('after') })
    const second = review(json(f.file('after/deck-review.json')))
    second.pages[1].findings.push({
      code: 'legibility',
      severity: 'medium',
      observation: 'Shorten the statement',
      disposition: 'repair',
    })
    writeJson(apply, second)
    await execute('studio', { ...rebuilt, apply })
    const proposed = json(path('content'))
    const revised = f.file('shorter.json')
    const native = { ...f.resume, slide: '2', 'revised-content': revised }
    proposed.slides[1].data.body = '从阵列到登乘点。'
    writeJson(revised, { ...proposed, meta: { ...proposed.meta, extra: true } })
    await assert.rejects(execute('repair', native), /only the failed slide/)
    writeJson(revised, proposed)
    const edit = await execute('repair', native)
    assert.equal(edit.budget.submissions, 0)
    const fixed = await execute('repair', { ...native, change: edit.change })
    assert.equal(fixed.attempts, after.attempts)
    assert.equal(fixed.remainingRepairs, 0)
    await execute('bind', { ...f.resume, out: f.file('native') })
    create(f, 'last', 'native')
    assert.deepEqual(embedded('last'), current)
  },
)
