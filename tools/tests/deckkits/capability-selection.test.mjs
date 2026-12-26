import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { CATALOG_PATH, selectDeckKit } from '../../../pptx-nova/scripts/lib/deckkits/selection.mjs'
import { prepareDesignContext } from '../../../pptx-nova/scripts/lib/design/context.mjs'
import { runNode, runNodeStatus, skillPath } from '../helpers/common.mjs'
import { operationsSource } from '../helpers/operations-pilot.mjs'

const example = (name) => skillPath('assets/examples/create/' + name + '.json')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const select = skillPath('scripts/cli/deckkits/select.mjs')
const context = skillPath('scripts/cli/design/context.mjs')
const ids = (r) => r.ranked.map((e) => e.id)
const rejected = (r, id) => r.rejected.find((e) => e.id === id)
const data = (required = [], options = {}) =>
  selectDeckKit({
    ...options,
    capability: { name: 'ordered-comparison', input: operationsSource(), require: required },
  })
const coverage = { language: 'zh', density: 'normal' }

test('capability trials inspect the full eligible catalog without changing legacy scores or queries', () => {
  const broad = {
    ...coverage,
    brief: '做一份运营复盘，分析本季订单下降的原因，并明确下季度负责人和行动',
  }
  const explicit = { ...coverage, scenario: 'operating review' }
  const old = selectDeckKit(broad)
  assert.deepEqual(
    old.ranked.slice(0, 3).map((e) => [e.id, e.score]),
    [
      ['paper-scholar', 440],
      ['sky-compass', 440],
      ['teal-journal', 440],
    ],
  )
  assert.equal('capability' in old.query, false)
  assert.ok(old.ranked.every((e) => !('capability' in e)))
  assert.equal(selectDeckKit(explicit).selected.score, 520)
  assert.equal(selectDeckKit(explicit).selected.id, 'sky-compass')
  for (const options of [broad, explicit]) {
    const baseline = selectDeckKit(options)
    const trial = data([], options)
    assert.deepEqual(
      ids(trial),
      ids(baseline).filter((id) => ['cartesian', 'clear-impact'].includes(id)),
    )
    assert.equal(trial.ranked.length, 2)
    const context = prepareDesignContext({
      workflow: 'create',
      ...options,
      capability: { name: 'ordered-comparison', input: operationsSource() },
    })
    assert.deepEqual(
      context.candidates.map((e) => e.id),
      ids(trial),
    )
    assert.equal(rejected(trial, 'sky-compass').capability.status, 'unknown')
    for (const e of trial.ranked) {
      assert.deepEqual(e.scoreParts, baseline.ranked.find((b) => b.id === e.id).scoreParts)
      assert.equal(e.capability.status, 'matched')
      assert.ok(e.capability.pages.every((p) => p.title && p.layoutId))
    }
  }
})

test('same-page charts and a native table require different evidence and change with the input', () => {
  const paired = data(['same-page-charts'])
  assert.deepEqual(ids(paired), ['cartesian'])
  assert.equal(paired.selected.capability.pages[3].native.chart, 2)
  assert.ok(paired.selected.capability.pages[3].fit.some((c) => c.path.endsWith('.title')))
  assert.ok(paired.selected.capability.pages[3].requiredSlots.length)
  assert.equal(rejected(paired, 'clear-impact').capability.status, 'missing')
  const table = data(['native-table'])
  assert.deepEqual(ids(table), ['clear-impact'])
  assert.equal(table.selected.capability.pages[0].native.table, 1)
  const revision = selectDeckKit({
    deckkit: 'clear-impact',
    capability: { name: 'ordered-comparison', input: operationsSource(true) },
  })
  assert.match(revision.selected.capability.pages[0].title, /增加 2100/)
  assert.notEqual(revision.selected.capability.patchSha256, table.selected.capability.patchSha256)
  assert.equal(data(['native-table', 'same-page-charts']).passed, false)
  const bad = operationsSource()
  bad.success.rows.pop()
  const failed = selectDeckKit({ capability: { name: 'ordered-comparison', input: bad } })
  assert.equal(failed.selected, null)
  assert.match(rejected(failed, 'cartesian').capability.reason, /Missing category/)
})

test('identity, coverage and readiness precede trials and custom catalogs cannot borrow evidence', () => {
  for (const options of [
    { target: 'default' },
    { language: 'unavailable' },
    { density: 'unavailable' },
    { slideTypes: ['absentSlide'] },
  ]) {
    const result = data([], options)
    assert.equal(result.passed, false)
    for (const id of ['cartesian', 'clear-impact'])
      assert.equal(rejected(result, id).capability, undefined)
    assert.deepEqual(
      result.rejected
        .filter((e) => e.capability)
        .map((e) => e.id)
        .sort(),
      ids(selectDeckKit(options)).sort(),
    )
  }
  assert.deepEqual(ids(data([], { slideTypes: ['impactChartSlide'] })), ['clear-impact'])
  assert.throws(() => data([], { deckkit: 'absent-kit' }), /no substitute/)
  const pinned = data(['native-table'], { deckkit: 'cartesian' })
  assert.equal(pinned.selected, null)
  assert.equal(rejected(pinned, 'clear-impact').capability, undefined)
  const catalog = join(mkdtempSync(join(tmpdir(), 'selection-')), 'catalog.json')
  const copy = read(CATALOG_PATH)
  copy.entries.find((e) => e.id === 'cartesian').readiness = 'candidate'
  writeFileSync(catalog, JSON.stringify(copy))
  const delivery = data([], { catalog })
  assert.equal(delivery.selected, null)
  assert.equal(rejected(delivery, 'cartesian').capability, undefined)
  assert.equal(rejected(delivery, 'clear-impact').capability.status, 'unknown')
  assert.equal(
    rejected(data([], { catalog, target: 'candidate' }), 'cartesian').capability.status,
    'unknown',
  )
})

test('bound local chains survive view reordering, while topology provides no physical path', () => {
  const input = read(example('directed-path'))
  const trial = (require, name = 'directed-path') =>
    selectDeckKit({ capability: { name, input, require } })
  for (const first of [true, false]) {
    input.comparisonFirst = first
    const both = trial(['bound-links'])
    assert.deepEqual(ids(both), ['cartesian', 'clear-impact'])
    assert.equal(both.selected.capability.pages[first ? 2 : 1].native.connector, 2)
    assert.deepEqual(ids(trial(['physical-path'])), ['cartesian'])
  }
  assert.equal(trial(['photo-crop'], 'overview-detail').selected, null)
  assert.deepEqual(ids(trial([], 'overview-detail')), ['cartesian'])
  input.source.coordinates = 'topology'
  input.source.places = input.source.places.map(({ id, label }) => ({ id, label }))
  assert.equal(trial(['physical-path']).selected, null)
  input.copy[0].title = '容量'.repeat(300)
  const oversized = trial([])
  assert.equal(rejected(oversized, 'cartesian').capability.status, 'unfit')
})

test(
  'selection reads the requested task and catalog through POSIX symlink parents',
  { skip: process.platform === 'win32' },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'trial-input-'))
    const actual = join(root, 'actual')
    mkdirSync(join(actual, 'child'), { recursive: true })
    symlinkSync(join(actual, 'child'), join(root, 'link'))
    const parent = root + '/link/..'
    writeFileSync(join(root, 'task.json'), JSON.stringify(operationsSource()))
    writeFileSync(join(actual, 'task.json'), JSON.stringify(operationsSource(true)))
    const args = [
      '--capability',
      'ordered-comparison',
      '--input',
      parent + '/task.json',
      '--require',
      'native-table',
    ]
    const result = JSON.parse(runNode([select, ...args, '--json']).stdout)
    assert.match(result.selected.capability.pages[0].title, /增加 2100/)
    symlinkSync(CATALOG_PATH, join(root, 'catalog.json'))
    writeFileSync(join(actual, 'catalog.json'), JSON.stringify(read(CATALOG_PATH)))
    const catalog = parent + '/catalog.json'
    assert.equal(data([], { catalog }).selected, null)
    const external = JSON.parse(
      runNodeStatus([select, ...args, '--catalog', catalog, '--json'], 1).stdout,
    )
    assert.equal(rejected(external, 'clear-impact').capability.status, 'unknown')
    assert.match(
      runNodeStatus([context, '--workflow', 'create', ...args, '--catalog', catalog], 1).stderr,
      /No verified/,
    )
  },
)

test('CLI and Create context expose the same trial, with no fallback on malformed or unmatched queries', () => {
  const args = [
    '--capability',
    'ordered-comparison',
    '--input',
    example('ordered-comparison'),
    '--require',
    'native-table',
  ]
  const r = JSON.parse(runNode([select, ...args, '--json']).stdout)
  assert.deepEqual(ids(r), ['clear-impact'])
  const report = JSON.parse(runNode([context, '--workflow', 'create', ...args]).stdout)
  assert.equal(report.query.capability.rendered, false)
  assert.deepEqual(report.candidates[0].capability, r.selected.capability)
  assert.match(runNode([select, ...args]).stdout, /impactComparisonSlide\/side/)
  const blocked = runNodeStatus([select, ...args, '--deckkit', 'cartesian', '--json'], 1)
  assert.equal(JSON.parse(blocked.stdout).selected, null)
  for (const flags of [
    ['--input', example('ordered-comparison')],
    args.slice(0, 2),
    [...args, '--require', 'native-table'],
    [...args.slice(0, 4), '--require', 'bound-links'],
  ])
    assert.ok(runNodeStatus([select, ...flags], 1).stderr)
  const capability = {
    name: 'ordered-comparison',
    input: operationsSource(),
    require: ['native-table'],
  }
  assert.throws(() => prepareDesignContext({ workflow: 'edit', capability }), /workflow create/)
  assert.throws(
    () => prepareDesignContext({ workflow: 'create', deckkit: 'cartesian', capability }),
    /missing.*native-table/i,
  )
})
