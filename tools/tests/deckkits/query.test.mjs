import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { queryDeckkit } from '../../lib/deckkit-query.mjs'
import { operationsSource } from '../helpers/operations-pilot.mjs'
import { fileSha256 } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { loadCatalog } from '../../../pptx-nova/assets/deckkits/shared/core-primitives.kit.mjs'

const cli = fileURLToPath(new URL('../../deckkit-query.mjs', import.meta.url))
const fixture = (name) =>
  JSON.parse(readFileSync(new URL('../fixtures/design-roadmap/' + name + '.json', import.meta.url)))

test('query probes only the registered study and preserves untested kits as unknown', () => {
  const { report } = queryDeckkit('ordered-comparison')
  assert.equal(report.scope, 'study-only')
  assert.equal(report.evidence, 'patch')
  assert.equal(report.deckkit.id, 'cartesian')
  assert.deepEqual(
    report.unknown,
    loadCatalog()
      .entries.map((k) => k.id)
      .filter((id) => id !== 'cartesian'),
  )
  assert.ok(report.unknown.includes('editorial-photo'))
  assert.equal(report.capacity.checkedPages, 6)
  const [p] = report.pages
  assert.equal(p.page, 4)
  assert.equal(p.layoutId, 'wide')
  assert.equal(p.type, 'cartesianComparisonSlide')
  assert.ok(p.requiredSlots.includes('data.specimen'))
  assert.ok(p.fit.some((f) => f.path.endsWith('.title') && f.requiredHeight <= f.heightIn))
  assert.equal(p.native.chart, 2)
  assert.deepEqual(p.categories, ['Q1', 'Q2', 'Q3', 'Q4'])
  assert.deepEqual(p.series[1].values, [7200, 6475, 4800, 2790])
})

test('a changed source is checked and reflected in the same ordered comparison', () => {
  const source = operationsSource(true)
  source.success.rows.reverse()
  const { report } = queryDeckkit('ordered-comparison', source)
  assert.deepEqual(report.pages[0].series[1].values, [7200, 6475, 4800, 9300])
  assert.match(report.pages[0].title, /增加 2100/)
  source.success.rows.pop()
  assert.throws(() => queryDeckkit('ordered-comparison', source))
})

test('both route queries advertise the copy binding that validation requires', () => {
  for (const query of ['directed-path', 'overview-detail']) {
    const task = fixture('route')
    assert.ok(queryDeckkit(query, task).report.required.includes('copyFor'))
    delete task.copyFor
    assert.throws(() => queryDeckkit(query, task), /copyFor/)
  }
})

test('directional paths distinguish freeforms, bound links and the bypass', () => {
  const { report } = queryDeckkit('directed-path')
  const [overview, detail, comparison] = report.pages
  assert.deepEqual(
    report.pages.map((p) => p.page),
    [2, 3, 1],
  )
  assert.equal(overview.native.freeform, 4)
  assert.equal(detail.native.connector, 2)
  assert.equal(comparison.native.freeform, 7)
  assert.deepEqual(comparison.panels[1].stations, ['A', 'B', 'D', 'E'])
  assert.ok(report.capacity.warnings.some((w) => w.diagnostic.code === 'design.diversity.repeated'))
})

test('overview and local pages track the supplied focus without implying photo support', () => {
  const task = fixture('alternate-route')
  const { pages } = queryDeckkit('overview-detail', task).report
  assert.deepEqual(
    pages.map((p) => p.page),
    [1, 2],
  )
  assert.equal(pages[1].panels[0].stations[1], task.source.focus)
  assert.equal(pages[1].picture, null)
  const { sha256, anchor, span, credit } = fixture('photos').earth
  const photo = { id: 'subject', sha256, anchor, span, credit }
  assert.throws(
    () => queryDeckkit('overview-detail', { ...fixture('photo-route'), photo }),
    /photograph/,
  )
})

test('unknown queries, invalid direction, excessive count and overflowing copy fail closed', () => {
  assert.throws(() => queryDeckkit('constructor'), /Expected one of/)
  const source = fixture('route')
  source.source.direction = 'reverse'
  assert.throws(() => queryDeckkit('directed-path', source), /direction/)
  source.source.direction = 'ordered'
  source.source.places.push({})
  assert.throws(() => queryDeckkit('directed-path', source), /three to five/)
  source.source.places.pop()
  source.copy[1].title = '长'.repeat(150)
  assert.throws(() => queryDeckkit('overview-detail', source), /title/)
})

test('CLI emits an actionable failure without returning a match', () => {
  const result = spawnSync(process.execPath, [cli, 'unknown'], { encoding: 'utf8' })
  assert.equal(result.status, 1)
  assert.equal(result.stdout, '')
  assert.match(JSON.parse(result.stderr).message, /ordered-comparison/)
})

test(
  'live queries bind the actual Create deck and preview pages in fresh directories',
  {
    skip: !process.env.XDOC_TEST_BIN,
  },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'deckkit-query-'))
    for (const query of ['ordered-comparison', 'directed-path', 'overview-detail']) {
      const out = join(root, query)
      const result = spawnSync(process.execPath, [cli, query, '--out', out], { encoding: 'utf8' })
      assert.equal(result.status, 0, result.stderr)
      const report = JSON.parse(result.stdout)
      assert.equal(report.evidence, 'create-candidate')
      assert.equal(fileSha256(report.candidate.path), report.candidate.sha256)
      for (const { page, preview } of report.pages) {
        assert.equal(
          preview.path,
          join(out, query, 'visual-evidence/candidate/slide-' + page + '.png'),
        )
        assert.equal(fileSha256(preview.path), preview.sha256)
      }
      assert.deepEqual(JSON.parse(readFileSync(join(out, 'query.json'))), report)
    }
  },
)
