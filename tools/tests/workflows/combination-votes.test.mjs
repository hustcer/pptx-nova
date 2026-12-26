import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canonicalSha256V1 as hash } from '../../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { scoreCombination, scoreContinuity } from '../../lib/combination-votes.mjs'
import { read } from '../../lib/study-evidence.mjs'
const ballot = () =>
  read(new URL('../fixtures/design-roadmap/combination-ballots.json', import.meta.url))
test('pairs reject stale allocation, missing judgment and tampering', () => {
  const data = ballot()
  data.records[0].answers[0][3] = 99
  assert.throws(() => scoreCombination(data), /Changed ballot/)
  data.records[0].answers.pop()
  assert.throws(() => scoreCombination(data), /Incomplete/)
  data.records.reverse()
  assert.throws(() => scoreCombination(data), /allocation/)
})
test('a tie preserves without winning and joint agreement counts readers, not margins', () => {
  const data = ballot()
  for (const r of data.records) {
    for (const [i, [, sides]] of r.rows.entries()) {
      const side = (a) => (sides[0] === a ? 'L' : 'R')
      const v = r.answers[i]
      v[1] = sides.includes('A') && r.reader <= 2 ? side('A') : 'T'
      v[2] = sides.includes('C') && r.reader > 4 ? side('C') : 'T'
    }
    const { reader, rows, answers } = r
    r.digest = hash({ reader, rows, answers })
  }
  for (const t of Object.values(scoreCombination(data).results)) {
    assert.equal(t.AD.beauty.winner, 'none')
    assert.deepEqual(t.retention, { visual: 4, practical: 4, joint: 2, passed: true })
  }
})

test('the second round tests both reference arms directly with fresh ballots', () => {
  const { results: first } = scoreCombination()
  const { results: next } = scoreContinuity()
  assert.deepEqual(first.lamp.retention, { visual: 5, practical: 2, joint: 1, passed: false })
  assert.deepEqual(first.bookings.retention, { visual: 6, practical: 0, joint: 0, passed: false })
  assert.throws(() => scoreContinuity(ballot()), /allocation/)
  for (const row of Object.values(next)) {
    assert.deepEqual(row.retention, { visual: 6, practical: 6, joint: 6, passed: true })
    assert.equal(row.AF.beauty.votes.F, 6)
    assert.equal(row.CF.use.votes.F, 6)
    assert.equal(row.EF.use.votes.F, 6)
  }
  assert.equal(next.lamp.EF.beauty.votes.T, 6)
  assert.equal(next.bookings.EF.beauty.votes.F, 6)
})
