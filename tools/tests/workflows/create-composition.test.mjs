import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createDeck } from '../../../pptx-nova/assets/deckkits/blue-research/blue-research.kit.mjs'
import { verifyComparison } from '../../../pptx-nova/scripts/lib/review/design-quality.mjs'
import {
  inspectComposition,
  compositionNote,
  photoReviewNote,
} from '../../../pptx-nova/scripts/lib/create/composition.mjs'

const contract = { canvas: { widthIn: 12, heightIn: 7 } }
test('flags isolated Han endings after long lines without storing text or flagging short verse', () => {
  const ops = [
    '山路转过一道石\n壁。',
    '春\n风',
    'A long sentence\nB.',
    '远处的山石与树木\n相映。',
  ].map((text, slide) => ({ op: 'set-text-frame', slide, text }))
  const report = inspectComposition({ ops }, 4, contract)
  assert.deepEqual(
    report.prompts.map((p) => p.id),
    ['last-line-1'],
  )
  assert.doesNotMatch(JSON.stringify(report), /山路/)
})
test('inline shape and text box endings follow explicit CR, LF and CRLF breaks', () => {
  const content = JSON.parse(
    readFileSync(
      new URL(
        '../../../pptx-nova/assets/deckkits/blue-research/examples/content.json',
        import.meta.url,
      ),
    ),
  )
  content.slides[7].data.steps[0].gate = '山路转过一道石\n壁。'
  const { patch, designContract } = createDeck(content)
  const report = inspectComposition(patch, content.slides.length, designContract)
  assert.ok(report.prompts.some((p) => p.id === 'last-line-8'))
  const ops = ['\r', '\n', '\r\n'].map((br, slide) => ({
    op: 'add-text-box',
    slide,
    text: '山路转过一道石' + br + '壁。',
  }))
  assert.equal(inspectComposition({ ops }, 3, contract).prompts.length, 3)
})

const spread = (slide, x, path) => [
  { op: 'add-image', slide, x, w: '5in', h: '5in', assetSource: { path } },
  { op: 'add-text-box', slide, x: x === '0in' ? '6in' : '1in', w: '4in', h: '2in' },
  { op: 'add-image', slide, x: '0in', w: '1in', h: '1in', assetSource: { path: 'logo' } },
]

test('mirroring a photo does not hide a split sequence, small logos do not count', () => {
  const ops = [
    ...spread(0, '0in', 'a'),
    ...spread(1, '6in', 'b'),
    ...spread(2, '0in', 'a'),
    { op: 'add-table', slide: 3 },
    ...spread(4, '0in', 'c'),
  ]
  const report = inspectComposition({ ops }, 5, contract)
  assert.deepEqual(report.forms, ['split', 'split', 'split', 'data', 'split'])
  assert.deepEqual(
    report.prompts.map((p) => p.slides),
    [
      [1, 2, 3],
      [1, 3],
    ],
  )
  assert.deepEqual(inspectComposition({ ops }, 5).prompts, [])
})

test('new split reviews cover the entire run including both sides of a local repair', () => {
  const ops = [0, 1, 2].flatMap((slide) => spread(slide, '0in', 'image-' + slide))
  const composition = inspectComposition({ ops }, 3, contract)
  assert.match(photoReviewNote(composition.forms), /3\/3.*crowds/)
  assert.equal(photoReviewNote(['data', 'other']), '')
  composition.deliveryVersion = 1
  const decision = {
    slide: 2,
    decision: 'revised',
    observation: 'Leaves were cut off',
    action: 'Changed crop',
    recheck: 'Leaves visible',
  }
  const comparison = {
    reference: 'Sample',
    kept: 'Margins',
    departure: 'New crops',
    revision: 'Restored leaves',
    responses: { 'sequence-1': decision },
  }
  const check = () =>
    verifyComparison(composition, { designReview: { comparison, weakestSlide: decision } })
  const sequence = ['Whole tree', 'Leaf edge', 'Vein detail'].map((observation, i) => ({
    slide: i + 1,
    observation,
  }))
  for (const invalid of [
    undefined,
    [sequence[1]],
    sequence.slice().reverse(),
    sequence.map((s) => ({ ...s, observation: 'Looks fine' })),
    [...sequence.slice(0, 2), { slide: 3, observation: '<check>' }],
  ]) {
    decision.sequence = invalid
    assert.throws(check, /sequence-1.*1, 2, 3/)
  }
  decision.sequence = sequence
  check()
  delete composition.prompts[0].requiresSequenceReview
  delete decision.sequence
  check()
})

test('repeated pictures on the same slides have distinct targets independent of sequences', () => {
  const ops = [0, 1, 2].flatMap((slide) =>
    ['left', 'right'].map((side, index) => ({
      ...spread(slide, index ? '6in' : '0in', '/private/' + side)[0],
      name: side + slide,
    })),
  )
  const { prompts } = inspectComposition({ ops }, 3, contract)
  assert.deepEqual(
    prompts.map((p) => p.id),
    ['sequence-1', 'picture-1', 'picture-2'],
  )
  assert.doesNotMatch(JSON.stringify(prompts), /private/)
  assert.match(compositionNote(prompts[1]), /1: left0, 2: left1, 3: left2/)
  assert.match(compositionNote(prompts[2], 2), /\(2: right1\)/)
  const pair = inspectComposition({ ops }, 2, contract)
  assert.deepEqual(
    pair.prompts.map((p) => p.id),
    ['picture-1', 'picture-2'],
  )
})

test('empty reports need an empty response object and completed comparison fields', () => {
  const comparison = { reference: 'Pilot', kept: 'Grid', departure: 'Scale', revision: 'Crop' }
  const check = () => verifyComparison({ prompts: [] }, { designReview: { comparison } })
  for (const responses of [undefined, null, 123, 'text', [], { stale: 'Old observation' }]) {
    comparison.responses = responses
    assert.throws(check, /comparison.responses/)
  }
  comparison.responses = {}
  check()
  comparison.reference = ' <sample name and design feature examined> '
  assert.throws(check, /comparison.reference/)
})

test('coverage follows the bound composition prompts without blocking deliberate reuse', () => {
  const composition = { prompts: [{ id: 'picture-1', slides: [2, 3] }] }
  const comparison = {
    reference: 'Pilot',
    kept: 'Baseline',
    departure: 'Scale',
    revision: 'Recrop',
    responses: {},
  }
  const review = { designReview: { comparison } }
  verifyComparison(undefined, {})
  assert.throws(() => verifyComparison(composition, review), /picture-1 on slides 2, 3/)
  comparison.responses = { 'picture-1': '  ' }
  assert.throws(() => verifyComparison(composition, review), /picture-1/)
  comparison.responses['picture-1'] = '<explain this crop>'
  assert.throws(() => verifyComparison(composition, review), /picture-1/)
  comparison.responses['picture-1'] = 'The second view isolates the inlet'
  verifyComparison(composition, review)
  comparison.revision = ''
  assert.throws(() => verifyComparison(composition, review), /comparison.revision/)
})
