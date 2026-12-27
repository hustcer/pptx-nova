import { waveIds, wavePlan } from '../../lib/design-wave.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { schedule, score, validateBriefs } from '../../lib/design-ballot.mjs'
import { read } from '../../lib/study-evidence.mjs'
import { runNode, runNodeStatus, writeJson } from '../helpers/common.mjs'

const tasks = read(new URL('../fixtures/design-roadmap/briefs.json', import.meta.url))
const temp = () => mkdtempSync(join(tmpdir(), 'design-study-'))
test('twelve tasks, four held out and a balanced first exposure, side and comparison order', () => {
  validateBriefs(tasks)
  const assignments = schedule(tasks)
  for (const t of tasks) {
    const first = assignments.map((a) => a.single.find((q) => q.id === t.id))
    assert.deepEqual(first.map((q) => q.arm).sort(), ['A', 'A', 'B', 'B', 'C', 'C'])
    for (const q of first) assert.equal(q.options[q.answer], t.answer)
    const pairs = assignments.map((a) => a.pairs.filter((p) => p.id === t.id))
    assert.equal(pairs.filter((p) => p[0].arm === 'B').length, 3)
    for (const round of [0, 1])
      assert.equal(pairs.filter((p) => p[round].sides[0] === 'A').length, 3)
    for (const arm of ['B', 'C'])
      assert.equal(pairs.filter((p) => p.find((r) => r.arm === arm).sides[0] === 'A').length, 3)
  }
  assert.throws(() => validateBriefs(tasks.slice(1)), /twelve/)
})
function votes(assignments) {
  return assignments.map(({ token, single, pairs }) => ({
    token,
    single: single.map((q) => ({ choice: q.answer, ms: q.arm === 'C' ? 400 : 900 })),
    pairs: pairs.map((p) => ({
      beauty: p.sides.indexOf(p.arm),
      preference: p.sides.indexOf(p.arm),
      page: 1,
      reason: 'fixture',
    })),
  }))
}
test('visual votes and understanding are separate, ties, wrong answers and missing readers cannot be wins', () => {
  const a = schedule(tasks),
    b = votes(a)
  const full = score(tasks, a, b)
  assert.equal(full.visualThreshold, true)
  assert.equal(full.comprehensionThreshold, true)
  for (const [i, row] of b.entries()) {
    for (const [j, p] of row.pairs.entries()) if (i < 3 && a[i].pairs[j].arm === 'B') p.beauty = 2
    for (const [j, q] of row.single.entries())
      if (a[i].single[j].arm === 'C') q.choice = (q.choice + 1) % 4
  }
  const fail = score(tasks, a, b)
  assert.ok(fail.reports.every((r) => r.visual === 'tie'))
  assert.equal(fail.totals.C.correctMedianMs, null)
  assert.equal(fail.comprehensionThreshold, false)
  assert.throws(() => score(tasks, a, b.slice(1)), /six/)
  assert.throws(() => score(tasks, a, [b[1], ...b.slice(1)]), /six/)
  b[0].single[0].ms = 0
  assert.throws(() => score(tasks, a, b), /clock/)
  const small = tasks.slice(0, 2),
    sample = schedule(small)
  assert.equal(score(small, sample, votes(sample)).visualThreshold, false)
})
test('formal wave fixes content and assets across visual variants and excludes holdouts', () => {
  const subset = tasks.filter((t) => waveIds.includes(t.id))
  assert.equal(subset.length, 6)
  assert.equal(new Set(subset.map((t) => t.category)).size, 4)
  assert.throws(() => wavePlan('lens', 'A'), /Unknown wave/)
  for (const t of subset) {
    const [a, b, c] = ['A', 'B', 'C'].map((arm) => wavePlan(t.id, arm))
    assert.deepEqual(a.source, b.source)
    assert.deepEqual(b.source, c.source)
    assert.equal(t.split, 'development')
    for (const entry of [a, b, c]) assert.equal(entry.plan.content.slides.length, t.pages)
    const copy = (entry) =>
      entry.plan.content.slides.map(({ layoutId: _layoutId, ...slide }) => slide)
    if (t.id !== 'route') assert.deepEqual(copy(a), copy(b))
    assert.notDeepEqual(a.plan.content, b.plan.content)
    assert.notDeepEqual(b.plan.content, c.plan.content)
  }
  const schedule6 = schedule(subset)
  const summary = score(subset, schedule6, votes(schedule6))
  assert.equal(summary.full, false)
  assert.equal(summary.visualThreshold, false)
  assert.equal(summary.comprehensionThreshold, false)
})

test(
  'wave packs accept reviewed full candidates only and keep assignments private',
  {
    skip: !process.env.XDOC_TEST_BIN || !process.env.ROUTE_STUDY_PHOTOS,
  },
  () => {
    const dir = temp(),
      work = join(dir, 'work'),
      pack = join(dir, 'readers')
    runNode(['tools/design-wave.mjs', work, process.env.ROUTE_STUDY_PHOTOS])
    const config = join(work, 'config-template.json')
    const args = (path) => ['tools/design-blind.mjs', 'wave', path, pack]
    assert.match(runNodeStatus(args(config), 1).stderr, /Review source/)
    const rows = read(config)
    for (const entry of Object.values(rows))
      Object.assign(entry, {
        fixedCopyReviewed: true,
        conditionsReviewed: true,
        factsReviewed: true,
        assetsReviewed: true,
      })
    const fixture = join(dir, 'fixture.json')
    writeJson(fixture, rows)
    runNode(args(fixture))
    const { tasks: subset, assignments } = read(join(pack, 'coordinator.json'))
    assert.equal(subset.length, 6)
    const answers = votes(assignments).map((r, i) => {
      const html = readFileSync(join(pack, 'reader-' + (i + 1) + '.html'), 'utf8')
      assert.ok(html.includes(r.token))
      assert.doesNotMatch(html, /"answer":|"sides":|"arm":|coordinator.json/)
      const path = join(dir, i + '.json')
      writeJson(path, r)
      return path
    })
    const result = JSON.parse(runNode(['tools/design-blind.mjs', 'score', pack, ...answers]).stdout)
    assert.equal(result.full, false)
    assert.equal(result.comprehensionThreshold, false)
    writeFileSync(join(rows.earth.A, 'earth.jpg'), 'replaced')
    assert.match(runNodeStatus(args(fixture), 1).stderr, /Changed photograph/)
  },
)

test('replay timing separates archived candidates and refuses partial or duplicated arms', async () => {
  const { replaySummary } = await import('../../lib/replay-summary.mjs')
  const rows = tasks.flatMap(({ id, pages }) =>
    ['A', 'B', 'C'].map((arm) => ({
      id,
      pages,
      arm,
      renders: 1,
      renderMs: 35.4,
      elapsedMs: arm === 'A' ? 100 : 150,
      matchesArchive: arm !== 'C',
    })),
  )
  rows[2].elapsedMs = 1200
  const result = replaySummary(rows)
  assert.deepEqual(result.medianMs, { A: 100, B: 150, C: 150 })
  assert.equal(result.slowest.elapsedMs, 1200)
  assert.equal(result.renders, 36)
  assert.equal(result.pages, 108)
  assert.equal(result.matchesArchive, 24)
  assert.equal(result.replayWithinExpressBudget, true)
  for (const row of rows) if (row.arm === 'B') row.elapsedMs++
  assert.equal(replaySummary(rows).replayWithinExpressBudget, false)
  assert.throws(() => replaySummary(rows.slice(1)), /complete triples/)
  assert.throws(() => replaySummary([...rows.slice(1), rows[3]]), /duplicate arm/)
  for (const invalid of [
    { renders: undefined },
    { renders: 0 },
    { renders: 0.5 },
    { renderMs: -1 },
    { renderMs: 200 },
  ]) {
    assert.throws(
      () => replaySummary([{ ...rows[0], ...invalid }, ...rows.slice(1)]),
      /Invalid render/,
    )
  }
  rows[0].elapsedMs = 0
  assert.throws(() => replaySummary(rows), /Invalid elapsed/)
})
