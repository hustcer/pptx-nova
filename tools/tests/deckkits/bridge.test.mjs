import assert from 'node:assert/strict'
import test from 'node:test'
import { bridgeSteps } from '../../../pptx-nova/assets/deckkits/shared/bridge.mjs'

const build = (opening, values, closing) =>
  bridgeSteps({
    openingLabel: 'Before',
    opening,
    drivers: values.map((value, i) => ({ label: 'D' + i, value })),
    closingLabel: 'After',
    closing,
  })

test('bridge endpoints start at zero, drivers accumulate across zero and preserve zero movements', () => {
  const steps = build(3, [-8, 0, 2], -3)
  assert.deepEqual(
    steps.map(({ label, from, to }) => [label, from, to]),
    [
      ['Before', 0, 3],
      ['D0', 3, -5],
      ['D1', -5, -5],
      ['D2', -5, -3],
      ['After', 0, -3],
    ],
  )
  assert.deepEqual(
    build(0, [0, 0], 0).map((x) => x.to),
    [0, 0, 0, 0],
  )
  assert.equal(build(-3, [5, -1], 1)[1].to, 2)
})

test('bridge reconciliation preserves decimal tolerance and the original sum order', () => {
  assert.equal(build(0.1, [0.2], 0.3).at(-1).value, 0.3)
  assert.equal(build(1, [1e16, -1e16], 1).at(-1).value, 1)
  assert.throws(() => build(100, [-10, -6, -4], 88), /must equal closing/)
  assert.throws(() => build(0, [1], 1.00001), /must equal closing/)
})
