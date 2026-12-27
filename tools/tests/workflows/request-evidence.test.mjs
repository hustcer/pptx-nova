import { execFileSync } from 'node:child_process'
import { verifyComparison } from '../../../pptx-nova/scripts/lib/review/design-quality.mjs'
import {
  verifyRequestObjects,
  verifyStableObjects,
  resolveRequestTargets,
} from '../../../pptx-nova/scripts/lib/create/request-readback.mjs'
import {
  planRequestStory,
  changedRequestObjects,
  checkRequestStory,
  requestPrompts,
} from '../../../pptx-nova/scripts/lib/create/request-story.mjs'
import { existsSync, readdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileIdentity, runNodeStatus, runNode, skillPath, writeJson } from '../helpers/common.mjs'
import { operationsSource as input, task } from '../helpers/operations-pilot.mjs'
import { requestEvidence } from '../../../pptx-nova/scripts/lib/create/request-evidence.mjs'
import { verifyRequestPages } from '../../../pptx-nova/scripts/lib/create/request-delivery.mjs'
import {
  captureVisualBinding,
  REVIEW_CHECKS,
} from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { designReviewFixture } from '../helpers/design-review-fixtures.mjs'
test('frozen operations brief matches the original Cartesian exhibit', () => {
  const source = input()
  assert.deepEqual(
    source.requests.rows.map((r) => r.value),
    task.source.requests.values,
  )
  assert.deepEqual(
    source.success.rows.map((r) => r.value),
    task.source.success.values,
  )
  assert.equal(task.pages, 6)
})
test('trace individual observations through reorder and source overrides', () => {
  const facts = input(true)
  facts.success.rows.reverse()
  const { rows } = requestEvidence(facts)
  assert.match(rows[0].sources.success, /series\/1\/values\/0$/)
  assert.equal(rows.at(-1).sources.success, 'operations.json#/revision/success')
  assert.match(rows.at(-1).sources.requests, /series\/0\/values\/3$/)
})
test('align by quarter and recompute failure direction without certifying unverified claims', () => {
  const facts = input()
  facts.success.rows.reverse()
  const before = requestEvidence(facts)
  const r = task.revision
  facts.success.rows.find((row) => row.key === r.key).value = r.success
  const after = requestEvidence(facts)
  assert.notEqual(before.sourceHash, after.sourceHash)
  for (const [result, expected] of [
    [before, task.expected],
    [after, r.expected],
  ]) {
    assert.deepEqual(
      result.rows.map((row) => row.estimatedFailures),
      expected.counts,
    )
    assert.equal(result.claims[1].direction, expected.direction)
    assert.equal(result.claims[1].delta, expected.delta)
    assert.deepEqual(
      result.claims.filter((c) => c.kind !== 'computed'),
      task.statements.filter((c) => c.kind !== 'computed'),
    )
  }
})
for (const [problem, change, error] of [
  ['missing Q3', (s) => s.rows.splice(2, 1), /Missing category: Q3/],
  ['duplicate quarter', (s) => s.rows.push(s.rows[0]), /Duplicate/],
  ['wrong units', (s) => (s.unit = 'percent'), /unit/],
  ['different denominator', (s) => (s.population = 'users'), /denominator/],
  ['wrong period', (s) => (s.period = 'other year'), /period/],
  ['missing precision', (s) => delete s.decimals, /precision/],
  ['invalid ratio', (s) => (s.rows[0].value = 1.1), /Invalid value/],
  ['unbound source', (s) => (s.source = ''), /Missing source/],
])
  test('reject ' + problem, () => {
    const facts = input()
    change(facts.success)
    assert.throws(() => requestEvidence(facts), error)
  })

test('a fractional failure is rounded after applying the ratio, including decimal ties', () => {
  const facts = input()
  facts.success.rows[0].value = 0.965
  facts.requests.decimals = 2
  facts.requests.rows[0].value = 0.1
  assert.equal(requestEvidence(facts).rows[0].estimatedFailures, 4)
  facts.requests.rows[0].value = 0
  assert.throws(() => requestEvidence(facts), /Invalid request count/)
})
test('no free-form formula evaluation or unsupported comparison', () => {
  const facts = input()
  facts.statements[1].metric = 'requests * success'
  assert.throws(() => requestEvidence(facts), /Unsupported/)
})
const title = (p) =>
  p.ops.find((o) => o.op === 'set-text-frame' && o.shape.name === 'S3_Title' && o.text)
test('revision invalidates a stale conclusion even with current chart values', () => {
  const original = planRequestStory(input())
  const revised = planRequestStory(input(true))
  assert.deepEqual(changedRequestObjects(revised, revised.patch), [])
  assert.deepEqual(changedRequestObjects(revised, original.patch), [
    'S2_Body',
    'S2_ExhibitChart0',
    'S3_Title',
    'S3_Body',
    'S3_ExhibitChartLabel1',
    'S3_ExhibitChart1',
    'S5_Title',
    'S3_Notes',
    'S5_Notes',
    'S3_ExhibitChart1.emphasis',
  ])
  const stale = structuredClone(revised.patch)
  title(stale).text = title(original.patch).text
  assert.deepEqual(changedRequestObjects(revised, stale), ['S3_Title'])
  const missing = structuredClone(revised.patch)
  missing.ops = missing.ops.filter((op) => op.name !== 'S3_ExhibitChart1')
  assert.deepEqual(changedRequestObjects(revised, missing), ['S3_ExhibitChart1'])
})
test('alternate reading orders preserve facts and two distinct comparison views', () => {
  const operations = planRequestStory(input()),
    technical = planRequestStory(input(), { technical: true })
  assert.notEqual(operations.lock.artDirection.audience, technical.lock.artDirection.audience)
  assert.deepEqual(operations.evidence, technical.evidence)
  assert.deepEqual(operations.content.slides[1], technical.content.slides[2])
  assert.deepEqual(operations.content.slides[2], technical.content.slides[1])
  const single = planRequestStory(input(), { paired: false })
  const charts = (plan) => plan.content.slides[3].data.specimen.charts
  assert.deepEqual(charts(single), [charts(operations)[1]])
  assert.equal(single.content.slides.length, task.pages)
})

test('synthetic route brief keeps stable stations, endpoints and the bypassed focus', () => {
  const route = JSON.parse(
    readFileSync(new URL('../fixtures/design-roadmap/route.json', import.meta.url)),
  )
  const { places, before, after, focus, coordinates, direction } = route.source
  assert.equal(route.pages, 3)
  assert.equal(route.copy.length, route.pages)
  assert.equal(coordinates, 'schematic')
  assert.equal(direction, 'ordered')
  assert.equal(new Set(places.map((p) => p.id)).size, places.length)
  assert.equal(before.indexOf(focus), 2)
  assert.deepEqual(
    before.filter((id) => id !== focus),
    after,
  )
  assert.deepEqual(
    before,
    places.map((p) => p.id),
  )
  assert.ok(places.every((p) => p.label.trim() && Number.isFinite(p.x) && Number.isFinite(p.y)))
  assert.ok(route.questions.every((q) => q.question.trim() && q.answer.trim()))
})

const cli = (name) => skillPath('scripts/cli/create/' + name + '.mjs')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
function prepare(root, variant) {
  const runDir = join(root, variant)
  const file = (name) => join(runDir, name + '.json')
  const source = join(root, variant + '.json')
  writeJson(source, input(variant === 'revised'))
  const options =
    variant === 'single' ? ['--single'] : variant === 'technical' ? ['--technical'] : []
  runNode([cli('story'), '--requests', ...options, source, runDir])
  const output = join(runDir, 'output.pptx')
  const args = [
    cli('run'),
    '--content',
    file('content'),
    '--lock',
    file('deck_lock'),
    '--run-dir',
    runDir,
    '--output',
    output,
    '--progress',
    'off',
    '--json-full',
  ]
  return { runDir, output, source, file, args, candidate: join(runDir, 'candidate.pptx') }
}
test('request CLI binds the source snapshot, final patch and stale title independently', () => {
  const root = mkdtempSync(join(tmpdir(), 'nova-request-'))
  const { file, args, source } = prepare(root, 'revised')
  const patch = file('patch')
  runNode([cli('build'), '--deckkit', 'cartesian', file('content'), '-o', patch])
  const check = [
    cli('check-lock'),
    '--content',
    file('content'),
    '--lock',
    file('deck_lock'),
    '--patch',
    patch,
    '--json',
  ]
  const report = JSON.parse(runNode(check).stdout)
  const { bindings, evidence } = read(file('request-evidence'))
  assert.deepEqual(report.summary.requestStory, {
    bindings: bindings.length,
    sourceHash: evidence.sourceHash,
  })
  const original = planRequestStory(input())
  const built = read(patch)
  const stale = structuredClone(built)
  title(stale).text = title(original.patch).text
  writeJson(patch, stale)
  const failed = JSON.parse(runNodeStatus(check, 1).stdout)
  assert.ok(
    failed.errors.some((e) => e.code === 'request-story-drift' && e.message.includes('S3_Title')),
  )
  const lock = read(file('deck_lock')),
    content = read(file('content'))
  assert.throws(
    () => checkRequestStory(lock, content, built, input()),
    /S3_Title.*S5_Title.*S3_Notes.*emphasis/,
  )
  const extra = structuredClone(built)
  extra.ops.push({ op: 'set-run', slide: 3, shape: { name: 'S3_Title' }, text: 'late override' })
  assert.throws(() => checkRequestStory(lock, content, extra), /patch drift/)
  delete lock.requestStory
  assert.throws(() => checkRequestStory(lock, content, built), /Missing request/)
  assert.match(runNodeStatus(args, 1).stdout, /requires --request-source/)
  assert.match(
    runNodeStatus([...args, '--request-source', source, '--overwrite'], 1).stdout,
    /new output path/,
  )
})
test('request judgments stay out of slides and need individual responses', () => {
  const source = input()
  const { patch } = planRequestStory(source)
  const prompts = requestPrompts(source)
  const unsafe = input(true)
  unsafe.statements[0].text = '升级让估算失败次数减少至 2790 次，建议马上推广。'
  const corrected = planRequestStory(unsafe)
  assert.equal(corrected.evidence.claims[0].text, unsafe.statements[0].text)
  assert.ok(!JSON.stringify(corrected.patch).includes('2790'))
  assert.match(corrected.content.slides[0].data.subtitle, /？$/)
  assert.throws(
    () => planRequestStory({ ...unsafe, sourceLabel: unsafe.statements[0].text }),
    /sourceLabel/,
  )
  assert.deepEqual(
    prompts.map((p) => p.id),
    ['request-verbatim', 'request-action', 'request-review-2', 'request-review-3'],
  )
  const comparison = {
    reference: 'Source',
    kept: 'Comparison',
    departure: 'Two charts',
    revision: 'Updated title',
    responses: {},
  }
  for (const { id } of prompts) {
    assert.throws(
      () => verifyComparison({ prompts }, { designReview: { comparison } }),
      new RegExp(id),
    )
    comparison.responses[id] = 'Reviewed limitations in source'
  }
  for (const claim of source.statements.filter((c) => c.kind === 'review'))
    assert.ok(!JSON.stringify(patch).includes(claim.text))
  source.success.population = source.requests.population = 'users'
  assert.throws(() => planRequestStory(source), /denominator/)
})
const live = { skip: !process.env.XDOC_TEST_BIN }
const runtime = { env: { ...process.env, XDOC_FIELD_DATE: '2026-12-25' } }
function buildLive(root, variant, previous) {
  const run = prepare(root, variant)
  const { args, source, candidate, file } = run
  args.push('--xdoc-bin', process.env.XDOC_TEST_BIN, '--request-source', source)
  if (previous)
    args.push(
      '--previous-deck',
      previous.report.deliveryReady ? previous.output : previous.candidate,
      '--previous-binding',
      previous.file('create-binding'),
    )
  const report = JSON.parse(runNode(args, runtime).stdout)
  assert.equal(report.machineGatesPassed, true)
  assert.equal(report.deliveryReady, false)
  assert.ok(
    report.gates.some(
      (g) => g.name === 'request-readback' && g.passed && g.notes === 2 && g.emphasis === 1,
    ),
  )
  assert.ok(read(file('quality')).composition.prompts.some((p) => p.id === 'request-review-3'))
  assert.deepEqual(changedRequestObjects(read(file('request-evidence')), read(file('patch'))), [])
  assert.equal(read(file('design-readback')).checkedCharts, variant === 'single' ? 3 : 4)
  assert.deepEqual(read(file('design-readback')).issues, [])
  assert.ok(existsSync(candidate))
  return { ...run, report }
}
let originalRun
function original() {
  if (!originalRun)
    originalRun = buildLive(mkdtempSync(join(tmpdir(), 'nova-operations-update-')), 'original')
  return originalRun
}
test('Cartesian operations pilot: original', live, (t) => t.diagnostic(original().runDir))
for (const variant of ['technical', 'single']) {
  test('Cartesian operations pilot: ' + variant, live, (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-operations-' + variant + '-'))
    t.diagnostic(root)
    buildLive(root, variant)
  })
}
test('Cartesian operations pilot: revised', live, (t) => {
  const previous = original()
  const root = join(previous.runDir, '..')
  t.diagnostic(root)
  const revised = buildLive(root, 'revised', previous)
  const { file, report, args, output, source, candidate } = revised
  const expected = changedRequestObjects(
    read(file('request-evidence')),
    read(previous.file('patch')),
  )
  assert.equal(expected.length, 10)
  assert.deepEqual(report.changedObjects, expected)
  const before = read(previous.file('design-inspect')),
    after = read(file('design-inspect'))
  const story = read(file('deck_lock')).requestStory
  const duplicate = structuredClone(after)
  const shapes = duplicate.slides[3].shapes
  shapes.push({ ...shapes.find((s) => s.name === 'S3_Title'), id: 999 })
  assert.equal(resolveRequestTargets(duplicate, story), null)
  const fontDrift = structuredClone(after)
  fontDrift.slides[3].shapes.find((s) => s.name === 'S3_Title').fontFacts[0].font.name = 'Other'
  assert.throws(() => verifyStableObjects(before, fontDrift, expected), /Unrelated/)
  after.slides[0].shapes.reverse()
  assert.throws(() => verifyStableObjects(before, after, expected), /Unrelated/)
  const wrong = read(file('patch'))
  wrong.ops.find(
    (o) => o.op === 'set-chart' && o.series?.[0]?.points?.length,
  ).series[0].points[0].fill.color = 'FFFFFF'
  assert.throws(() => verifyRequestObjects(candidate, wrong), /emphasis mismatch/)
  wrong.ops.find((o) => o.op === 'set-slide-notes').text = 'stale'
  assert.throws(() => verifyRequestObjects(candidate, wrong), /notes mismatch/)
  const finalize = [...args, '--finalize', '--visual-review', file('unreviewed')]
  writeJson(source, input())
  assert.match(runNodeStatus(finalize, 1, runtime).stdout, /S3_Title.*S5_Title/)
  writeJson(source, input(true))
  const mapping = read(file('request-evidence'))
  writeJson(file('request-evidence'), { ...mapping, bindings: [] })
  assert.match(runNodeStatus(finalize, 1, runtime).stdout, /mapping changed/)
  writeJson(file('request-evidence'), mapping)
  const missingPrevious = finalize.filter(
    (a) =>
      ![
        '--previous-deck',
        previous.candidate,
        '--previous-binding',
        previous.file('create-binding'),
      ].includes(a),
  )
  assert.match(
    runNodeStatus(missingPrevious, 1, runtime).stdout,
    /inputs or machine evidence changed/,
  )
  const snapshot = previous.file('request-source')
  writeJson(snapshot, input(true))
  assert.match(runNodeStatus(finalize, 1, runtime).stdout, /Use Edit/)
  writeJson(snapshot, input())
  const move = join(root, 'move.json')
  writeJson(move, {
    schemaVersion: 'pptx-patch/v1',
    ops: [{ op: 'set-shape', slide: 0, shape: { name: 'S0_Title' }, dx: '0.05in' }],
  })
  const moved = join(root, 'moved.pptx')
  execFileSync(
    process.env.XDOC_TEST_BIN,
    ['pptx', 'apply', '--input', previous.candidate, '-p', move, '-o', moved, '--json'],
    runtime,
  )
  const identity = fileIdentity(moved)
  const handoff = prepare(root, 'handoff')
  const retry = [
    ...handoff.args,
    '--request-source',
    handoff.source,
    '--xdoc-bin',
    process.env.XDOC_TEST_BIN,
    '--previous-deck',
    moved,
  ]
  for (const attempt of [
    retry,
    [...retry, '--previous-binding', previous.file('create-binding')],
    finalize.map((a) => (a === previous.candidate ? moved : a)),
  ]) {
    assert.match(runNodeStatus(attempt, 1, runtime).stdout, /Use Edit/)
  }
  const dirs = readdirSync(handoff.runDir).filter((n) => n.startsWith('edit-handoff-'))
  assert.equal(dirs.length, 2)
  for (const dir of dirs) {
    const next = read(join(handoff.runDir, dir, 'edit-handoff.json'))
    assert.equal(next.workflow, 'edit')
    assert.ok(next.targets?.some((t) => t.name === 'S3_Title'))
    assert.equal(next.sha256, identity.sha256)
    assert.equal(read(next.inspectPath).slides.length, 6)
  }
  assert.deepEqual(fileIdentity(moved), identity)
  assert.ok(!existsSync(output) && !existsSync(handoff.candidate))
})

test('revision checks every unaffected PNG by page number, including a no-op rebuild', () => {
  const page = (slide, sha256) => ({ slide, sha256, subjectId: 'candidate', mimeType: 'image/png' })
  const revision = {
    visual: { artifacts: [page(2, 'b'), page(1, 'a')] },
    inspect: { slides: [{}, {}] },
    impact: { objects: [] },
    changed: [],
  }
  const summary = {}
  const check = (...artifacts) => verifyRequestPages(summary, revision, { artifacts })
  check(page(1, 'a'), page(2, 'b'))
  assert.deepEqual(
    summary.requestRevision.unchangedPages.map((p) => p.slide),
    [1, 2],
  )
  assert.throws(() => check(page(1, 'a')), /slide count/)
  assert.throws(() => check(page(1, 'a'), page(3, 'b')), /Missing request PNG/)
  assert.throws(() => check(page(1, 'a'), page(2, 'c')), /changed on slide 2/)
  revision.impact.objects.push({ slide: 1 })
  check(page(2, 'c'), page(1, 'a'))
  assert.deepEqual(summary.requestRevision.unchangedPages, [{ slide: 1, sha256: 'a' }])
  assert.throws(() => check(page(1, 'd'), page(2, 'c')), /changed on slide 1/)
})

// Synthetic reviews exercise the publication contract only, never visual acceptance.
function publishFixture(run) {
  const { canonicalManifest, candidate, previews } = run.report.artifacts
  const binding = captureVisualBinding(canonicalManifest, candidate, run.report.contrastMode)
  const review = designReviewFixture(binding)
  const { prompts, reviewId } = read(run.file('quality')).composition
  review.comparison = {
    reviewId,
    reference: 'Operations fixture',
    kept: 'Quarter order',
    departure: 'Paired charts',
    revision: 'Recomputed totals',
    responses: Object.fromEntries(prompts.map(({ id }) => [id, 'Synthetic response for ' + id])),
  }
  const design = run.file('design_review')
  const visual = run.file('visual_review')
  writeJson(design, review)
  runNode(
    [
      skillPath('scripts/cli/review/visual-review.mjs'),
      '--mode',
      'create',
      '--candidate',
      candidate,
      '--manifest',
      canonicalManifest,
      '--previews',
      previews,
      '--design-review',
      design,
      '--output',
      visual,
      '--slides-reviewed',
      String(binding.slideCount),
      ...[...REVIEW_CHECKS, 'textFit'].flatMap((name) => ['--check', name + '=pass']),
    ],
    runtime,
  )
  run.report = JSON.parse(
    runNode([...run.args, '--finalize', '--visual-review', visual], runtime).stdout,
  )
  assert.equal(run.report.status, 'delivered')
  assert.deepEqual(readFileSync(run.output), readFileSync(candidate))
}

test(
  'Cartesian revisions rebuild a delivered file and preserve the original evidence',
  live,
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-delivered-update-'))
    t.diagnostic(root)
    const prior = buildLive(root, 'original')
    publishFixture(prior)
    const identity = fileIdentity(prior.output)
    const revised = buildLive(root, 'revised', prior)
    const impact = revised.report.requestRevision
    assert.equal(impact.previousDeckSha256, identity.sha256)
    assert.equal(impact.rows.length, 1)
    assert.equal(impact.rows[0].before.key, 'Q4')
    assert.equal(impact.rows[0].before.success, 0.991)
    assert.equal(impact.rows[0].after.success, 0.97)
    assert.equal(impact.rows[0].before.estimatedFailures, 2790)
    assert.equal(impact.rows[0].after.estimatedFailures, 9300)
    assert.equal(impact.claims.length, 1)
    assert.equal(impact.claims[0].before.delta, -4410)
    assert.equal(impact.claims[0].after.delta, 2100)
    assert.deepEqual(
      impact.objects.map((o) => o.name),
      revised.report.changedObjects,
    )
    assert.deepEqual(impact.affectedSlides, [3, 4, 6])
    assert.deepEqual(
      impact.unchangedPages.map((p) => p.slide),
      [1, 2, 5],
    )
    for (const { slide, sha256 } of impact.unchangedPages) {
      for (const run of [prior, revised])
        assert.equal(
          fileIdentity(join(run.report.artifacts.previews, 'candidate', 'slide-' + slide + '.png'))
            .sha256,
          sha256,
        )
    }
    const finalize = [...revised.args, '--finalize', '--visual-review', revised.file('unreviewed')]
    for (const path of [
      prior.file('request-source'),
      prior.file('design-contract'),
      prior.file('design-plan'),
      prior.file('visual-evidence/manifest'),
      join(prior.report.artifacts.previews, 'candidate', 'slide-1.png'),
      prior.output,
    ]) {
      const saved = readFileSync(path)
      writeFileSync(path, path === prior.output ? readFileSync(revised.candidate) : 'changed')
      try {
        assert.match(runNodeStatus(finalize, 1, runtime).stdout, /Use Edit/)
        assert.ok(!existsSync(revised.output))
      } finally {
        writeFileSync(path, saved)
      }
    }
    publishFixture(revised)
    assert.deepEqual(revised.report.requestRevision, impact)
    assert.deepEqual(fileIdentity(prior.output), identity)
  },
)
