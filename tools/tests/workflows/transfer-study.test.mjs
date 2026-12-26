import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { runNode } from '../helpers/common.mjs'
import { read } from '../../lib/study-evidence.mjs'
import { tallyTransfer, transferPlan } from '../../lib/transfer-study.mjs'
import { scoreTransfer } from '../../lib/transfer-run.mjs'

const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/transfer-' + name + '.json', import.meta.url))
test('role-based proposal uses actual object IDs, guards original text and rejects invented numbers', () => {
  const shape = {
    name: 'S0_Description',
    shapeType: 'textBox',
    id: 177,
    textPreview: 'Reserve ahead',
    fontFacts: [
      {
        scope: 'textRun',
        paragraph: 0,
        run: 0,
        text: 'Reserve ahead',
        font: { effectiveSizePt: 15 },
      },
    ],
  }
  const original = { slides: [{ shapes: [shape] }, { shapes: [] }, { shapes: [] }] }
  const cue = { role: 'lead', enlarge: true, text: 'Reserve early', reason: 'Readability' }
  const plan = (changes) => transferPlan(original, { assessment: 'Review', changes })
  const op = plan([cue]).patch.ops[0]
  assert.equal(op.shape.id, 177)
  assert.equal(op.sourceText, 'Reserve ahead')
  assert.deepEqual(plan([]).patch.ops, [])
  for (const change of [
    { role: 'not-a-role' },
    { text: 'Reserve by 7' },
    { slide: 3 },
    { text: '' },
  ])
    assert.throws(() => plan([{ ...cue, ...change }]))
  assert.throws(() => plan([cue, cue]))
  original.slides[0].shapes.push(shape)
  assert.throws(() => plan([cue]), /Ambiguous/)
})
test(
  'replay all 12 new inputs and all approved native changes',
  { skip: process.env.DESIGN_TRANSFER_LIVE !== '1' },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'transfer-')),
      input = join(dir, 'input'),
      out = join(dir, 'output')
    const cli = 'tools/design-transfer.mjs'
    runNode([cli, 'prepare', input])
    runNode([cli, 'repair', input, out])
    assert.deepEqual(read(join(out, 'results.json')), fixture('observations'))
  },
)

test('the first three replies alone cannot produce a final result', () => {
  const partial = fixture('ballots')
  for (const record of partial.records.slice(3)) {
    record.answers = null
    record.digest = null
  }
  const { votes, missing, interim, results } = scoreTransfer(partial)
  assert.equal(results, null)
  assert.deepEqual(missing, [4, 5, 6])
  assert.equal(votes.length, 36)
  for (const [id, r] of Object.entries(interim)) {
    const control = ['ferry', 'orchard'].includes(id)
    assert.equal(r.proposed, !control)
    assert.equal(r.expected, control ? 'keep' : 'repair')
    assert.equal(r.status, control ? 'keep' : 'edited')
    if (control) {
      assert.equal(r.A.beauty.tie, 3)
      assert.equal(r.A.use.tie, 3)
    } else {
      assert.equal(r.A.use.T, 3)
      assert.equal(r.A.beauty.A, 0)
      assert.equal(r.C.use.C, ['kiln', 'cache'].includes(id) ? 3 : 0)
    }
  }
})
test('require four votes on each criterion, counting ties only for preservation', () => {
  const rows = Array.from({ length: 6 }, (_, reader) => ({
    reader,
    A: { beauty: reader < 4 ? 'tie' : 'A', use: reader < 4 ? 'T' : 'tie' },
    C: { beauty: 'C', use: reader >= 2 ? 'tie' : 'C' },
  }))
  assert.equal(tallyTransfer(rows).passed, true)
  assert.equal(tallyTransfer(rows).joint, 2)
  for (const [arm, key, choice] of [
    ['A', 'beauty', 'A'],
    ['C', 'use', 'C'],
    ['A', 'use', 'tie'],
  ]) {
    const changed = structuredClone(rows)
    changed[3][arm][key] = choice
    assert.equal(tallyTransfer(changed).passed, false)
  }
  assert.throws(() => tallyTransfer(rows.slice(1)), /six reviews/)
  assert.throws(() => tallyTransfer([...rows.slice(1), rows[1]]), /six reviews/)
})
test('reject changes to the frozen allocation, answer content and incomplete packets', () => {
  for (const mutate of [
    (b) => b.records.pop(),
    (b) => b.records.reverse(),
    (b) => b.records[0].answers.pop(),
    (b) => (b.records[0].answers[0][4] = 'altered'),
    (b) => b.records[0].rows.reverse(),
    (b) => (b.labels.wind = 'keep'),
    (b) => (b.records[1] = b.records[0]),
  ]) {
    const b = fixture('ballots')
    mutate(b)
    assert.throws(() => scoreTransfer(b))
  }
})

test('all 72 judgments preserve side balance, joint support and identical-image errors', () => {
  const { summary, results, votes } = scoreTransfer()
  assert.equal(votes.length, 72)
  assert.deepEqual(summary, {
    repairCount: 4,
    detected: 4,
    edited: 4,
    passed: 2,
    controlCount: 2,
    unnecessaryProposals: 0,
    controlEdits: 0,
    identicalPairs: 12,
    identicalDisagreements: [
      { reader: 4, id: 'orchard', sides: 'TA', beauty: 'A', use: 'tie' },
      { reader: 4, id: 'ferry', sides: 'AT', beauty: 'T', use: 'tie' },
    ],
  })
  const observations = fixture('observations').records
  for (const [id, r] of Object.entries(results)) {
    for (const a of ['A', 'C']) {
      for (const sides of [a + 'T', 'T' + a])
        assert.equal(votes.filter((v) => v.id === id && v.sides === sides).length, 3)
    }
    if (r.expected === 'keep') {
      assert.deepEqual(observations[id].A, observations[id].T)
      assert.equal(r.A.beauty.tie, 5)
      assert.equal(r.A.use.tie, 6)
      assert.equal(r.passed, null)
    } else {
      assert.equal(r.A.use.T, 6)
      assert.equal(r.A.beauty.A, 0)
      assert.equal(r.C.use.T, { wind: 5, audio: 6, kiln: 0, cache: 0 }[id])
      assert.equal(r.joint, r.C.use.T)
      assert.equal(r.passed, ['wind', 'audio'].includes(id))
    }
  }
})
