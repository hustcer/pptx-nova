import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  colorSample,
  directSequence,
  artDirection,
} from '../../../pptx-nova/scripts/lib/images/art-direction.mjs'
const art = (title, photoPalette, mode = 'auto') =>
  artDirection(
    { inputs: { content: { meta: { photoPalette }, slides: [{ data: { title } }] }, plan: {} } },
    [],
    mode,
  )
test('subject intent respects explicit direction and pinned palettes', () => {
  assert.equal(art('候诊区').intent, 'documentary')
  assert.equal(art('旅行').intent, 'travel')
  assert.equal(art('旅行', 'iris').suggested, 'iris')
  assert.equal(art('旅行', 'auto', 'story').suggested, 'iris')
  assert.equal(art('Coffee').intent, 'craft')
  assert.equal(art('Architecture').intent, 'product')
})
test('color sampling estimates texture under each title plate and ignores transparent pixels', () => {
  const options = [{ quietZone: [0, 0, 0.5, 1] }, { quietZone: [0.5, 0, 0.5, 1] }]
  const sample = (pixel) => colorSample({ width: 40, height: 40, pixel }, options)
  assert.equal(sample((x) => (x >= 20 && x % 2 ? 0 : 0xff9933)).tone, 'warm')
  assert.ok(options[0].plateDetail < options[1].plateDetail)
  assert.equal(
    sample(() => -1),
    null,
  )
  assert.equal(sample(() => 0x2244ee).tone, 'cool')
  assert.equal(sample(() => 0xe955cb).tone, 'pink')
  assert.equal(sample(() => 0xbababa).tone, 'neutral')
})
test('global sequencing looks ahead across interludes and preserves deliberate echoes', () => {
  const option = (side) => ({
    side,
    layoutId: side,
    area: 0.35,
    cropped: 0,
    empty: 0,
    keep: side === 'left',
  })
  const rows = [
    { slide: 3, task: 'b', options: [option('left')] },
    { slide: 1, task: 'a', options: [option('left'), option('right')] },
  ]
  directSequence(rows, 'story')
  assert.equal(rows[1].recommended.side, 'right')
  rows[0].echoOf = 'opening'
  directSequence(rows, 'story')
  assert.equal(rows[1].recommended.side, 'left')
})
test('one unsafe use disqualifies a shared candidate from current-window ranking', () => {
  const rows = [1, 2].map((slide) => ({
    task: 'a',
    candidateId: 'v',
    slide,
    options:
      slide === 1 ? [{ layoutId: 'image', area: 0.3, cropped: 0, empty: 0, keep: true }] : [],
  }))
  assert.deepEqual(directSequence(rows, 'product')[0].ranked, [])
})
