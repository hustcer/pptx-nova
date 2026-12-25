import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  inspectComposition,
  verifyComparison,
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

test('coverage follows the bound composition prompts without blocking deliberate reuse', () => {
  const composition = { prompts: [{ id: 'picture-1', slides: [2, 3] }] }
  const comparison = {
    reference: 'Pilot',
    kept: 'Baseline',
    departure: 'Scale',
    revision: 'Recrop',
  }
  const review = { designReview: { comparison } }
  verifyComparison(undefined, {})
  assert.throws(() => verifyComparison(composition, review), /picture-1 on slides 2, 3/)
  comparison.responses = { 'picture-1': '  ' }
  assert.throws(() => verifyComparison(composition, review), /picture-1/)
  comparison.responses['picture-1'] = 'The second view isolates the inlet'
  verifyComparison(composition, review)
  comparison.revision = ''
  assert.throws(() => verifyComparison(composition, review), /comparison.revision/)
})
