import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync } from 'node:fs'
import { runNode } from '../helpers/common.mjs'
import { read } from '../../lib/study-evidence.mjs'
import { cases, checkEdit, freeze, fixture, packets } from '../../lib/comparative-run.mjs'
import { keyFor, judge, checkDesign } from '../../lib/comparative-study.mjs'
import { checkObservations, scoreComparisons } from '../../lib/comparative-score.mjs'
test(
  'replay every original, control, claim and paired closing with pinned xdoc',
  { skip: process.env.DESIGN_COMPARATIVE_LIVE !== '1' },
  () => {
    const root = join(mkdtempSync(join(tmpdir(), 'comparative-')), 'render')
    runNode(['tools/design-comparative.mjs', 'replay', root])
    assert.deepEqual(read(join(root, 'results.json')), fixture('observations'))
  },
)
test('a stated winner, an unsupported inference and a verified comparison are distinct', () => {
  const [q, s] = cases
  assert.deepEqual(keyFor(q, 'value'), ['', null, 'missing', null])
  assert.deepEqual(keyFor(q, 'claim'), ['乙台', 9, 'missing', null])
  assert.deepEqual(keyFor(q, 'pair'), ['乙台', 9, 'enough', 8])
  assert.deepEqual(keyFor(s, 'pair'), ['Moss', 94, 'enough', 12])
  const vote = (arm, status, gap) => judge(q, arm, [1, '乙台', 9, status, gap, 'Reason'], 1)
  assert.equal(vote('value', 'missing', null).invented, true)
  assert.equal(vote('claim', 'missing', null).choice, true)
  assert.equal(vote('claim', 'enough', 8).overclaim, true)
  assert.equal(vote('pair', 'enough', 9).verified, false)
  assert.equal(vote('pair', 'enough', 8).verified, true)
  assert.throws(() => keyFor({ ...q, values: [8, 8] }, 'pair'))
  assert.throws(() => vote('pair', 'enough', '8'))
  assert.throws(() => vote('claim', 'probably', null))
  assert.deepEqual(
    keyFor(
      cases.find((b) => b.control === 'conflict'),
      'conflict',
    ),
    ['西线', 4, 'conflict', 3],
  )
})
test('balanced blocks prevent repeated exposure and cover every version', () => {
  assert.ok(freeze())
  const p = structuredClone(packets)
  p[0] = p[1]
  assert.throws(() => checkDesign(cases, p), /Uneven topic/)
  assert.throws(() => checkDesign(cases, packets.slice(1)), /Incomplete/)
})
test('only title text may vary, never a font, placement or another slide', () => {
  const base = { pages: ['cover', 'evidence', 'base'] }
  const next = { pages: ['cover', 'evidence', 'alternate'] }
  const plan = {
    targets: [{ resolvedIdentity: { name: 'S2_Quote' } }],
    patch: {
      ops: [
        {
          op: 'set-run',
          shape: { id: 5 },
          slide: 2,
          paragraph: 0,
          run: 0,
          sourceText: 'Before',
          text: 'After',
        },
      ],
    },
  }
  checkEdit(base, next, plan)
  assert.throws(() => checkEdit(base, base, plan), /Invisible/)
  assert.throws(
    () => checkEdit(base, { pages: ['changed', 'evidence', 'alternate'] }, plan),
    /Changed opening/,
  )
  plan.patch.ops[0].font = { size: '16pt' }
  assert.throws(() => checkEdit(base, next, plan), /Only replace/)
})
test('changing any frozen image or omitting a reply invalidates the result', () => {
  const obs = fixture('observations')
  obs.records.queue.pair.pages[2] = obs.records.queue.value.pages[2]
  assert.throws(() => checkObservations(obs), /rendering/)
  const responses = fixture('responses')
  assert.throws(() => scoreComparisons(responses.slice(1)), /Incomplete/)
  responses[0].answers.pop()
  assert.throws(() => scoreComparisons(responses), /Missing answers/)
})
test('the final report covers each arm, control and reader without dropping errors', () => {
  const { summary, perCase, votes } = scoreComparisons()
  assert.equal(votes.length, 108)
  for (const arm of ['value', 'claim', 'pair']) assert.equal(summary[arm].n, 27)
  assert.equal(summary.mismatch.n, 18)
  assert.equal(summary.conflict.n, 9)
  assert.equal(summary.value.invented, 0)
  assert.equal(summary.claim.choice, 26)
  assert.equal(summary.claim.verified, 0)
  assert.equal(summary.pair.verified, 27)
  assert.equal(summary.mismatch.overclaim, 0)
  assert.equal(summary.conflict.verified, 9)
  assert.ok(votes.every((v) => v.category))
  assert.deepEqual(
    votes.filter((v) => !v.exact).map((v) => [v.reader, v.id, v.arm]),
    [[6, 'repair', 'claim']],
  )
  for (const b of cases)
    for (const count of Object.values(perCase[b.id])) assert.equal(count.n, b.control ? 9 : 3)
  const replies = fixture('responses')
  replies[2].answers[3][5] += 'edited'
  assert.throws(() => scoreComparisons(replies), /Changed answers/)
})
