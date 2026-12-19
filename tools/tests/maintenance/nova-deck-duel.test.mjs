import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hash, json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { score, outcome } from '../../nova-deck-duel.mjs'

const fixture = json(new URL('../../fixtures/nova-images/deck-duel.json', import.meta.url))
test('ten complete pairs recover the sealed ballot and separate expression from quality', () => {
  const result = score(fixture)
  assert.equal(hash(fixture), 'd99f9ec756873619a7fb077e81b9d986ade67983e890b4453a19376f757911ea')
  assert.deepEqual(result.interval95, [1.167, 6.967])
  assert.equal(result.withoutDiningAndBilingual, 1.875)
  assert.deepEqual(result.decisions, [5, 4, 1])
  assert.equal(result.unanimous, 4)
  assert.equal(result.delta, 3.867)
  assert.deepEqual(result.nova.means, [4.767, 4.6, 4.667, 4.767, 4.667, 4.833, 3.933, 94.267])
  assert.deepEqual(result.master.means, [4.767, 4.967, 3.833, 4.767, 3.967, 4.633, 3.767, 90.4])
  assert.deepEqual(
    result.nova.cost.map((c) => c.ms),
    [315, 192],
  )
  assert.deepEqual(
    result.master.cost.map((c) => c.ms),
    [1789.2, 1766.6],
  )
  const copy = structuredClone(fixture)
  for (const judge of Object.values(copy.votes))
    for (const [a, b] of Object.values(judge)) {
      a[6] = 0
      b[6] = 5
    }
  assert.equal(score(copy).delta, result.delta)
})
test('strict two-point margin and A/B decoding are independent of review position', () => {
  assert.deepEqual([-7, -6, 6, 7].map(outcome), ['loss', 'tie', 'tie', 'win'])
  const copy = structuredClone(fixture)
  for (const r of copy.plan) {
    r.nova = r.nova === 'A' ? 'B' : 'A'
    for (const judge of Object.values(copy.votes)) {
      const [a, b, reason] = judge[r.key]
      judge[r.key] = [b, a, reason]
    }
  }
  assert.deepEqual(score(copy), score(fixture))
})
test('reject incomplete or malformed evidence before aggregation', () => {
  for (const change of [
    (d) => d.plan.pop(),
    (d) => (d.plan[0].key = d.plan[1].key),
    (d) => delete d.votes.blue[d.plan[0].key],
    (d) => (d.votes.red[d.plan[1].key][1][5] = 6),
    (d) => (d.plan[2].masterResult.records[0].ms = -1),
    (d) => d.plan[3].novaResult.check.otherPages.push(1),
  ]) {
    const copy = structuredClone(fixture)
    change(copy)
    assert.throws(() => score(copy))
  }
})
