import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { read } from '../../lib/study-evidence.mjs'
import { bottleViews, checkBottleViews, focusSteps } from '../../lib/transfer-exhibits.mjs'
import { checkProductFrame } from '../../lib/studio-readback.mjs'
import { rates, trialPlan } from '../../lib/transfer-trials.mjs'
import { schedule, validateBriefs } from '../../lib/design-ballot.mjs'
import { transferScore, verifyReview } from '../../lib/transfer-ballot.mjs'
import { runNode, runNodeStatus, writeJson } from '../helpers/common.mjs'

const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/transfer-' + name + '.json', import.meta.url))
const tasks = fixture('briefs').map((t) => ({
  ...t,
  language: 'mixed',
  pages: 2,
  assets: [],
  required: [t.brief, t.detail],
}))

test('bottle views reject detached caps and ambiguous offsets independently of captions', () => {
  const t = fixture('pilot').find((t) => t.category === 'product')
  const parts = bottleViews(t).map(({ text, x, y, w, h }, i) => ({
    name: 'S1_ExhibitNode' + i,
    textPreview: text,
    bbox: { xEmu: x * 925000, yEmu: y * 445000, wEmu: w * 925000, hEmu: h * 445000 },
  }))
  checkBottleViews(parts, t)
  checkProductFrame({ index: 1, shapes: parts }, t, false)
  const misplaced = structuredClone(parts)
  for (const i of [2, 3, 6, 7]) misplaced[i].bbox.yEmu -= 0.51 * 445000
  assert.throws(() => checkProductFrame({ index: 1, shapes: misplaced }, t, false), /Detached/)
  const crossed = structuredClone(parts)
  for (const i of [0, 4, 8]) {
    const distance = parts[9].bbox.xEmu - parts[8].bbox.xEmu
    crossed[i].bbox.xEmu += distance
    crossed[i + 1].bbox.xEmu -= distance
  }
  assert.throws(() => checkProductFrame({ index: 1, shapes: crossed }, t, false), /framing order/)
  const bad = structuredClone(parts)
  bad[5].bbox.xEmu += 5000
  assert.throws(() => checkBottleViews(bad, t), /Detached/)
  assert.throws(() => checkBottleViews(parts.slice(1), t), /Missing/)
  assert.throws(() => checkBottleViews(parts, { ...t, offset: 0.76 }), /offset/)
  assert.throws(() => bottleViews({ ...t, offset: 0.5 }), /offset/)
  assert.throws(() => focusSteps(['one', 'two', 'two'], 'two'), /sequence/)
})

test('pilot data and formal material are disjoint and C changes only the conclusion', () => {
  validateBriefs(tasks)
  const pilot = fixture('pilot')
  for (const t of tasks) {
    assert.ok(!pilot.some((p) => p.id === t.id))
    const [a, b, c] = ['A', 'B', 'C'].map((arm) => trialPlan(t, arm, 'fixture').content.slides)
    assert.deepEqual(a[0], b[0])
    assert.notDeepEqual(a[1], b[1])
    assert.deepEqual(b[1], c[1])
    assert.notEqual(c[0].data.title, b[0].data.title)
  }
  assert.deepEqual(rates(pilot[0]), [12, 18, 9])
  pilot[0].rows[1][2] = 0
  assert.throws(() => rates(pilot[0]), /Invalid unit/)
})

test('a checked pack needs all observations and an exact batch', () => {
  const checked = {
    facts: true,
    copy: true,
    assets: true,
    conditions: true,
    observation: 'fixture',
  }
  const review = {
    batch: 'one',
    notes: Object.fromEntries(tasks.map((t) => [t.id, { ...checked }])),
  }
  verifyReview(tasks, review, 'one')
  assert.throws(() => verifyReview(tasks, review, 'two'), /Wrong review/)
  review.notes[tasks[0].id].copy = false
  assert.throws(() => verifyReview(tasks, review, 'one'), /incomplete/)
  delete review.notes[tasks[1].id]
  assert.throws(() => verifyReview(tasks, review, 'one'), /Missing topic/)
})

// Pure fixtures use a fresh schedule. Never read coordinator assignments here.
test('preference cannot stand in for comprehension and partial ties do not earn wins', () => {
  const assignments = schedule(tasks)
  const votes = assignments.map(({ token, single, pairs }) => ({
    token,
    single: single.map((q) => ({ choice: q.answer, ms: q.arm === 'C' ? 200 : 400 })),
    pairs: pairs.map(() => ({ beauty: 2, preference: 2, page: 1, reason: 'test only' })),
  }))
  const evaluate = () => transferScore(tasks, assignments, votes)
  const report = evaluate()
  assert.equal(report.understandingWins, 12)
  assert.equal(report.understandingThreshold, true)
  assert.equal(report.legacyPreferenceAndSpeed, false)
  assert.equal(report.visualThreshold, false)
  assert.equal(report.promotionApproved, false)
  for (const t of tasks)
    for (const arm of ['A', 'C']) {
      const i = assignments.findIndex((a) => a.single.some((q) => q.id === t.id && q.arm === arm))
      const j = assignments[i].single.findIndex((q) => q.id === t.id)
      const answer = votes[i].single[j]
      answer.choice = (answer.choice + 1) % 4
    }
  assert.equal(evaluate().understandingWins, 0)
  assert.equal(evaluate().understandingThreshold, false)
  votes[1].token = votes[0].token
  assert.throws(evaluate, /six distinct/)
})

test(
  'a changed freeze cannot start a build or replace an existing directory',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'transfer-study-')), 'round')
    const command = 'tools/transfer-study.mjs'
    const options = { env: { ...process.env, XDOC_FIELD_DATE: '2026-12-27' } }
    runNode([command, 'freeze', dir], options)
    assert.match(runNodeStatus([command, 'freeze', dir], 1, options).stderr, /EEXIST/)
    const path = join(dir, 'method.json')
    const record = read(path)
    record.tasks[0].answer = 'different'
    writeJson(path, record)
    assert.match(runNodeStatus([command, 'build', dir], 1, options).stderr, /Changed freeze/)
  },
)

test(
  'full integration seals six blinded readers and detects changed HTML',
  {
    skip:
      process.env.TRANSFER_STUDY_LIVE !== '1' ||
      !process.env.XDOC_TEST_BIN ||
      !process.env.XDOC_FIELD_DATE,
  },
  () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'transfer-full-')), 'round')
    const args = (name, ...files) => ['tools/transfer-study.mjs', name, dir, ...files]
    runNode(args('freeze'))
    runNode(args('build'))
    const review = join(dir, 'review-template.json')
    assert.match(runNodeStatus(args('pack', review), 1).stderr, /incomplete/)
    const rows = read(review)
    for (const r of Object.values(rows.notes))
      Object.assign(r, {
        facts: true,
        copy: true,
        conditions: true,
        assets: true,
        observation: 'integration fixture only',
      })
    const fixture = join(dir, 'test-only.json')
    writeJson(fixture, rows)
    runNode(args('pack', fixture))
    const audit = (name, ...files) => ['tools/transfer-audit.mjs', name, dir, ...files]
    assert.equal(JSON.parse(runNode(audit('check')).stdout).productViewsChecked, 9)
    // Only this test's isolated tokens. Force a 3:3 tie and a 3:2:1 split.
    const files = read(join(dir, 'coordinator.json')).assignments.map(
      ({ token, single, pairs }, i) => {
        const file = join(dir, 'test-ballot-' + i + '.json')
        writeJson(file, {
          token,
          single: single.map(() => ({ choice: 0, ms: 250 })),
          pairs: pairs.map(({ sides }) => {
            const choice = i < 3 ? sides.indexOf('A') : 1 - sides.indexOf('A')
            return { beauty: choice, preference: i === 5 ? 2 : choice, reason: 'fixture', page: 2 }
          }),
        })
        return file
      },
    )
    const result = JSON.parse(runNode(args('score', ...files)).stdout)
    assert.equal(result.reports.length, 12)
    assert.equal(result.visualThreshold, false)
    assert.equal(result.promotionApproved, false)
    const detailed = JSON.parse(runNode(audit('score', ...files)).stdout)
    for (const row of detailed.reports) {
      for (const arm of ['B', 'C']) {
        assert.equal(row.breakdown[arm].beauty.outcome, 'tie')
        assert.equal(row.breakdown[arm].preference.outcome, 'no-majority')
      }
      delete row.breakdown
    }
    assert.deepEqual(detailed, result)
    assert.match(
      runNodeStatus(args('score', ...files.slice(1), files[1]), 1).stderr,
      /six distinct/,
    )
    const html = join(dir, 'packets', 'reader-1.html')
    assert.doesNotMatch(readFileSync(html, 'utf8'), /"answer":|"arm":|"sides":|coordinator.json/)
    writeFileSync(html, 'test')
    assert.match(runNodeStatus(args('check'), 1).stderr, /Broken seal/)
    assert.match(runNodeStatus(args('score', ...files), 1).stderr, /Changed reader pack/)
    assert.match(runNodeStatus(audit('score', ...files), 1).stderr, /Changed reader pack/)
  },
)
