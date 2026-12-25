import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runNode, skillPath, writeJson } from '../helpers/common.mjs'
import {
  operationsSource as input,
  operationsPlan,
  operationsDrift,
  task,
} from '../helpers/operations-pilot.mjs'
import { requestEvidence } from '../../../pptx-nova/scripts/lib/create/request-evidence.mjs'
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
test('revision invalidates a stale conclusion even with current chart values', () => {
  const original = operationsPlan(input())
  const revised = operationsPlan(input(true))
  assert.deepEqual(operationsDrift(revised, revised.patch), [])
  assert.deepEqual(operationsDrift(revised, original.patch), [
    'S2_Body',
    'S2_ExhibitChart0',
    'S3_Title',
    'S3_Body',
    'S3_ExhibitChart1',
    'S5_Title',
  ])
  const stale = structuredClone(revised.patch)
  const title = (p) =>
    p.ops.find((o) => o.op === 'set-text-frame' && o.shape.name === 'S3_Title' && o.text)
  title(stale).text = title(original.patch).text
  assert.deepEqual(operationsDrift(revised, stale), ['S3_Title'])
  const missing = structuredClone(revised.patch)
  missing.ops = missing.ops.filter((op) => op.name !== 'S3_ExhibitChart1')
  assert.deepEqual(operationsDrift(revised, missing), ['S3_ExhibitChart1'])
})
test('alternate reading orders preserve facts and two distinct comparison views', () => {
  const operations = operationsPlan(input()),
    technical = operationsPlan(input(), { technical: true })
  assert.notEqual(operations.lock.artDirection.audience, technical.lock.artDirection.audience)
  assert.deepEqual(operations.evidence, technical.evidence)
  assert.deepEqual(operations.content.slides[1], technical.content.slides[2])
  assert.deepEqual(operations.content.slides[2], technical.content.slides[1])
  const single = operationsPlan(input(), { paired: false })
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

for (const variant of ['original', 'revised', 'technical', 'single']) {
  test('Cartesian operations pilot: ' + variant, { skip: !process.env.XDOC_TEST_BIN }, (t) => {
    const runDir = mkdtempSync(join(tmpdir(), 'nova-operations-' + variant + '-'))
    t.diagnostic(runDir)
    const finalPptx = join(runDir, 'final.pptx')
    const source = input(variant === 'revised')
    const plan = operationsPlan(source, {
      technical: variant === 'technical',
      paired: variant !== 'single',
    })
    const { lock, content, evidence, bindings } = plan
    lock.output = { runDir, finalPptx }
    const file = (name) => join(runDir, name + '.json')
    for (const [name, obj] of Object.entries({
      input: source,
      content,
      deck_lock: lock,
      outline: lock.slides,
      evidence,
      bindings,
    }))
      writeJson(file(name), obj)
    const result = runNode(
      [
        skillPath('scripts/cli/create/run.mjs'),
        '--xdoc-bin',
        process.env.XDOC_TEST_BIN,
        '--content',
        file('content'),
        '--lock',
        file('deck_lock'),
        '--run-dir',
        runDir,
        '--output',
        finalPptx,
        '--progress',
        'off',
        '--json',
      ],
      { env: { ...process.env, XDOC_FIELD_DATE: '2026-12-25' } },
    )
    const report = JSON.parse(result.stdout)
    assert.equal(report.machineGatesPassed, true)
    assert.equal(report.deliveryReady, false)
    const read = (name) => JSON.parse(readFileSync(file(name), 'utf8'))
    assert.deepEqual(operationsDrift(plan, read('patch')), [])
    assert.equal(read('design-readback').checkedCharts, variant === 'single' ? 3 : 4)
    assert.deepEqual(read('design-readback').issues, [])
  })
}
