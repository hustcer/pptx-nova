import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cases, createArm, fixture, validateCopy } from '../../lib/autonomy-run.mjs'
import { assignment, score } from '../../lib/autonomy-score.mjs'
import { runtime } from '../../lib/study-edits.mjs'

test('autonomy cases cover each defect and controls, with a balanced view of every closing', () => {
  const { classes, key } = fixture('protocol')
  assert.equal(cases.length, 12)
  assert.equal(key.length, cases.length)
  for (const kind of ['missing', 'conflict', 'scope', 'clean'])
    assert.equal(classes.filter((k) => k === kind).length, 3)
  const comparisons = ['AB', 'AC', 'BC']
  const readers = [0, 1, 2]
  for (const i of cases.keys()) {
    const groups = readers.map((j) => [...assignment(j, i)].sort().join(''))
    assert.deepEqual(groups.sort(), comparisons)
  }
  for (const j of readers) {
    const order = cases.map((_, i) => assignment(j, i))
    for (const pair of ['AB', 'AC', 'BC', 'BA', 'CA', 'CB'])
      assert.equal(order.filter((k) => k === pair).length, 2)
  }
})
test('content fixes, unchanged controls, blocked renders and post-review reuse stay separate', () => {
  const { totals, post, visual } = score()
  for (const t of Object.values(totals)) {
    assert.deepEqual([t.found, t.repaired, t.factual, t.controlChanged, t.harmed], [9, 9, 12, 0, 0])
    assert.ok(t.phaseMs > 0)
  }
  assert.deepEqual(totals.A.blocked, [])
  assert.deepEqual(totals.B.blocked, [2])
  assert.deepEqual(post, { retained: 12, unresolved: 0, blocked: [2] })
  assert.deepEqual(visual.AB, { win: 2, tie: 10, loss: 0, identical: 6, falseChoice: 0 })
  assert.deepEqual(visual.AC, visual.AB)
  assert.deepEqual(visual.BC, { win: 0, tie: 12, loss: 0, identical: 12, falseChoice: 0 })
})
test('a changed closing cannot inherit renders, approvals, judgments or reader responses', () => {
  for (const [mutate, expected] of [
    [(d) => d.arms.A.rows.pop(), /Incomplete draft/],
    [(d) => (d.arms.A.records[0].assessment.noticed = 'never said'), /Unbound discovery/],
    [(d) => (d.arms.B.records[0].pages[1] = 'other'), /source drift/],
    [(d) => (d.arms.B.records[1].blocked = []), /Changed native/],
    [(d) => (d.post[2][2] = 'changed'), /Cannot reuse/],
    [(d) => d.readers.pop(), /Missing reader/],
    [(d) => d.readers[1].pop(), /Missing vote/],
    [(d) => (d.readers[0][0][1] = 'L'), /Changed native/],
  ]) {
    const data = fixture('observations')
    mutate(data)
    assert.throws(() => score(data), expected)
  }
  const { rows } = fixture('observations').arms.A
  rows[0][1] = '字'.repeat(15)
  assert.throws(() => validateCopy(rows), /budget/)
})
test(
  'pinned xdoc reproduces the two native arms including the unresolved contrast finding',
  { skip: process.env.DESIGN_AUTONOMY_LIVE !== '1' },
  () => {
    const { identity, arms } = fixture('observations')
    assert.deepEqual(runtime(), identity)
    const root = mkdtempSync(join(tmpdir(), 'autonomy-'))
    for (const [id, { rows, records }] of Object.entries(arms)) {
      const actual = createArm(join(root, id), rows)
      assert.deepEqual(
        actual,
        records.map(({ deck, pages, blocked }) => ({ deck, pages, blocked })),
      )
    }
  },
)
