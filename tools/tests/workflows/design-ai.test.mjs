import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalSha256V1 as hash } from '../../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { scoreAI } from '../../lib/design-ai-review.mjs'
import { read } from '../../lib/study-evidence.mjs'

const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/ai-' + name + '.json', import.meta.url))
const data = fixture('ballots')
const plan = fixture('plan')
function change(fn) {
  const copy = structuredClone(data)
  const r = copy.readers[0]
  delete r.digest
  fn(r)
  r.digest = hash(r)
  return copy
}
test('AI comparison is isolated from human timing, uses only main pairs and covers all 108 pages', () => {
  const report = scoreAI(data)
  assert.equal(report.answers.length, 72)
  assert.equal(report.votes.length, 144)
  assert.equal(report.controls.length, 36)
  assert.equal('comprehensionThreshold' in report, false)
  assert.ok(report.answers.every((r) => !('ms' in r)))
  let pages = 0
  for (const [id, arms] of Object.entries(plan.pages)) {
    for (const [arm, images] of Object.entries(arms)) {
      pages += images.length
      assert.equal(report.answers.filter((v) => v.id === id && v.arm === arm).length, 2)
      if (arm === 'A') continue
      const pairs = report.votes.filter((v) => v.id === id && v.sides.includes(arm))
      assert.equal(pairs.length, 6)
      assert.equal(pairs.filter((v) => v.sides[0] === 'A').length, 3)
      assert.equal(
        report.controls.filter((v) => v.type === 'mirror' && v.id === id && v.sides.includes(arm))
          .length,
        1,
      )
    }
  }
  assert.equal(pages, 108)
})
test('AI answers reject human tokens, changed readers, missing evidence and order drift', () => {
  assert.throws(() => scoreAI({ token: 'human' }), /Wrong ballot/)
  assert.throws(() => scoreAI({ ...data, plan: '' }), /plan/)
  assert.throws(() => scoreAI({ ...data, readers: data.readers.slice(1) }), /six readers/)
  assert.throws(() => scoreAI(change((r) => (r.reader = 2))), /six readers/)
  assert.throws(() => scoreAI(change((r) => r.single.reverse())), /reordered/)
  assert.throws(() => scoreAI(change((r) => (r.single[0][2] = 7))), /page evidence/)
  assert.throws(() => scoreAI(change((r) => (r.pairs[0][5] = ' '))), /page evidence/)
  assert.throws(() => scoreAI(change((r) => (r.pairs[0][1] = 'A'))), /Invalid comparison/)
  const copy = structuredClone(data)
  copy.readers[0].pairs.pop()
  assert.throws(() => scoreAI(copy), /Incomplete/)
  copy.readers[0].pairs.push(copy.readers[0].pairs[0])
  assert.throws(() => scoreAI(copy), /Changed reader/)
})
test('mirror checks compare the same deck after swapping sides and never change main totals', () => {
  const copy = structuredClone(data)
  for (const r of copy.readers) {
    delete r.digest
    const { pairs } = plan.assignments[r.reader - 1]
    for (const [i, p] of pairs.entries()) {
      const side = p.type === 'same' ? 'T' : p.sides[0] === 'A' ? 'L' : 'R'
      r.pairs[i][1] = side
      r.pairs[i][2] = 'T'
    }
    r.digest = hash(r)
  }
  const report = scoreAI(copy)
  assert.equal(report.consistencyPassed, true)
  assert.equal(report.totals.B.beauty.A, 12)
  assert.equal(report.totals.C.preference.none, 12)
  const r = copy.readers[0]
  delete r.digest
  const pairs = plan.assignments[0].pairs
  r.pairs[pairs.findIndex((p) => p.type === 'same')][2] = 'R'
  for (const [i, p] of pairs.entries()) if (p.type === 'mirror') r.pairs[i][1] = 'T'
  r.digest = hash(r)
  const fail = scoreAI(copy)
  assert.equal(fail.consistencyPassed, false)
  assert.equal(fail.mirror.beauty, 20)
  assert.equal(fail.identical.preference, 11)
  assert.deepEqual(fail.totals, report.totals)
})

test('frozen AI result keeps aesthetic votes distinct from suitability and single citations', () => {
  const r = scoreAI(data)
  assert.deepEqual(r.totals.correct, { A: 24, B: 24, C: 24 })
  assert.deepEqual(r.totals.B.beauty, { A: 7, B: 5, none: 0 })
  assert.deepEqual(r.totals.C.preference, { A: 1, C: 10, none: 1 })
  assert.equal(r.byGroup.holdout.C.beauty.A, 4)
  assert.equal(r.byGroup.holdout.C.preference.C, 4)
  assert.equal(r.diagnostics.splitDecisions, 61)
  assert.deepEqual(r.diagnostics.firstPage, { A: 2, B: 3, C: 13 })
  assert.deepEqual(r.diagnostics.unchangedCitations, [
    { reader: 6, round: 7, id: 'earth', page: 3 },
  ])
})
