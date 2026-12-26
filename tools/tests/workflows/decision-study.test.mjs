import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fixture, cases, auditDecision, proposalsFor } from '../../lib/decision-run.mjs'
import { planGains } from '../../lib/decision-study.mjs'
import { scoreReader, scoreDecisions } from '../../lib/decision-score.mjs'
import { runNode } from '../helpers/common.mjs'
import { read } from '../../lib/study-evidence.mjs'
test('predict only new answers on the intended page and cite the evidence slide', () => {
  const proposal = () => fixture('proposals')[0].full
  const evidence = cases[0].items
  const ledger = (p) => planGains(p, evidence)
  const initial = ledger(proposal())
  assert.equal(initial.before, 0)
  assert.deepEqual(
    initial.steps.map((s) => s.after),
    [1, 2],
  )
  const one = proposal()
  one.gains.pop()
  one.changes.pop()
  assert.deepEqual(ledger(one).unresolved, ['proof'])
  for (const mutate of [
    (p) => (p.checks.open.covered = true),
    (p) => (p.checks.proof.source = 'unsupported'),
    (p) => p.gains.reverse(),
    (p) => p.gains.pop(),
    (p) => {
      p.changes[1].role = 'lead'
      p.gains[1] = 'open'
    },
    (p) => (p.changes[0].text = ''),
    (p) => (p.changes[0].reason = ''),
  ]) {
    const p = proposal()
    mutate(p)
    assert.throws(() => ledger(p))
  }
})
test('a predicted gain requires a distinct question and a new answer in the native text', () => {
  const shape = (name, text) => ({
    name,
    textPreview: text,
    id: 7,
    shapeType: 'textBox',
    fontFacts: [{ scope: 'textRun', paragraph: 0, run: 0, text, font: { effectiveSizePt: 15 } }],
  })
  const lead = '请按场次前往排练厅。'
  const original = {
    slides: [
      { shapes: [shape('S0_Description', lead)] },
      { shapes: [shape('Evidence', cases[0].items.join(' '))] },
      { shapes: [shape('S2_Quote', '请准时入场')] },
    ],
  }
  const { full } = fixture('proposals')[0]
  assert.equal(auditDecision(original, full).steps.length, 2)
  const local = { ...full, changes: [{ ...full.changes[0], text: lead, enlarge: true }] }
  assert.deepEqual(proposalsFor(original, local, full).plans.local.targets[0].expected, {
    changeCategories: ['style'],
  })
  for (const mutate of [
    (p) => Object.assign(p.changes[0], { text: lead, enlarge: true }),
    (p) => (p.changes[0].text = ' ' + lead),
    (p) => (p.checks.proof.question = p.checks.open.question + ' '),
    (p) => (p.changes[1].text = p.changes[0].text),
  ]) {
    const p = structuredClone(full)
    mutate(p)
    assert.throws(() => auditDecision(original, p), /Duplicate decision|No additional/)
    assert.throws(() => proposalsFor(original, local, p), /Duplicate decision|No additional/)
  }
})
test('two independent blocks, preserved controls and two failed incremental predictions', () => {
  const { totals, revised, edits, controls, additional, perCase } = scoreDecisions()
  assert.deepEqual(edits, { original: 0, local: 16, first: 6, full: 10 })
  assert.deepEqual(controls, { original: 0, local: 2, first: 0, full: 0 })
  assert.deepEqual(additional, { predicted: 10, observed: 8 })
  assert.deepEqual(
    Object.values(totals).map((r) => [r.reads, r.direct, r.both, r.lookups, r.after]),
    [
      [16, 12, 4, 12, 32],
      [16, 28, 12, 4, 32],
      [16, 24, 8, 8, 32],
      [16, 27, 11, 4, 31],
    ],
  )
  assert.equal(revised.full.direct, revised.local.direct)
  assert.equal(revised.full.direct, 20)
  for (const [id, { gains }] of Object.entries(perCase)) {
    for (const [i, g] of gains.entries())
      assert.equal(g.onTarget, i === 1 && ['river', 'relay'].includes(id) ? 0 : 1)
  }
  for (const { candidates: c } of Object.values(fixture('observations').records)) {
    assert.deepEqual(c.first.ops ?? [], (c.full.ops ?? []).slice(0, 1))
    for (const arm of ['first', 'full', 'local']) assert.equal(c[arm].pages[1], c.original.pages[1])
  }
})
test('reject repeated topics, changed answers after lookup, missing readers and broken image bindings', () => {
  const packets = () => fixture('readers')
  const p = packets()[0]
  const row = p.first.findIndex((r) => r[1])
  p.final[row][1] = 'changed'
  assert.throws(() => scoreReader(p), /changed/)
  const q = packets()[0]
  q.opened.pop()
  assert.throws(() => scoreReader(q), /Lookup/)
  const r = packets()[0]
  r.rows[0] = r.rows[1]
  assert.throws(() => scoreReader(r), /repeated/)
  assert.throws(() => scoreDecisions(packets().slice(1)), /all readers/)
  const data = packets()
  data[0].images.reverse()
  assert.throws(() => scoreDecisions(data), /assignment/)
  const changed = packets()
  changed[0].first[row][1] = changed[0].final[row][1] = 'fabricated'
  assert.throws(() => scoreDecisions(changed), /replies/)
})
test(
  'native replay matches every slide and the audit distinguishes size-only edits',
  { skip: process.env.DESIGN_DECISION_LIVE !== '1' },
  () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'decision-')), 'replay')
    runNode(['tools/design-decision.mjs', 'replay', dir])
    const inspect = (id) => read(join(dir, id, 'A', 'design-inspect.json'))
    const [hall, archive] = fixture('proposals')
    assert.equal(auditDecision(inspect('hall'), hall.full).steps[1].after, 2)
    const { plans } = proposalsFor(inspect('archive'), archive.local, archive.full)
    assert.deepEqual(plans.local.targets[1].expected, { changeCategories: ['style'] })
    assert.ok(plans.local.patch.ops[1].sourceText)
    assert.equal(plans.full.targets.length, 0)
  },
)
