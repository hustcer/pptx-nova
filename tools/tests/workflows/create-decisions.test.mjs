import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { brief, dispatch } from '../fixtures/create-decisions.mjs'
import { runNode, runNodeStatus, writeJson, skillPath } from '../helpers/common.mjs'
import {
  checkLockedPlan,
  assessVisualPlan,
} from '../../../pptx-nova/scripts/lib/create/visual-plan.mjs'
import { bindVisualDecisions } from '../../../pptx-nova/scripts/lib/create/visual-decisions.mjs'
import { inspectComposition } from '../../../pptx-nova/scripts/lib/create/composition.mjs'
import { verifyComparison } from '../../../pptx-nova/scripts/lib/review/design-quality.mjs'
import { createDeck } from '../../../pptx-nova/assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { createDeck as impactDeck } from '../../../pptx-nova/assets/deckkits/clear-impact/clear-impact.kit.mjs'

test('repeated process layouts with freeform arrows are reviewed as one run', () => {
  const content = JSON.parse(
    readFileSync(skillPath('assets/deckkits/clear-impact/examples/content.json')),
  )
  const process = content.slides.find((s) => s.type === 'impactProcessSlide')
  content.slides = [1, 2, 3].map((i) => ({
    ...process,
    pageId: 'step-' + i,
    data: { ...process.data, title: 'Shift ' + i },
  }))
  const { patch, designContract, designPlan } = impactDeck(content)
  const report = inspectComposition(patch, 3, designContract, [], designPlan.layouts)
  assert.deepEqual(report.forms, ['other', 'other', 'other'])
  assert.deepEqual(report.structures, Array(3).fill('layout-chain'))
  assert.deepEqual(report.prompts[0].slides, [1, 2, 3])
  assert.equal(report.prompts[0].requiresSequenceReview, true)
  const mixed = designPlan.layouts.map((l, i) => (i === 1 ? { ...l, layoutId: 'break' } : l))
  assert.deepEqual(inspectComposition(patch, 3, designContract, [], mixed).prompts, [])
})

function build(arm) {
  const { content, lock } = dispatch(arm)
  const { patch, designContract } = createDeck(content)
  const report = checkLockedPlan(lock, 'lock.json', content)
  const composition = inspectComposition(patch, 6, designContract)
  composition.deliveryVersion = 1
  bindVisualDecisions(composition, report.decisions, patch)
  return { content, composition, patch }
}

test('planning covers the whole outline and does not force a diagram or an equal card grid', () => {
  const { lock } = dispatch('B')
  const kinds = [
    'compare-values',
    'lookup',
    'process',
    'dependency',
    'spatial',
    'claim',
    'parallel',
  ]
  for (const [i, first] of [
    'native-chart',
    'native-table',
    'native-diagram',
    'native-diagram',
    'photo',
    'statement',
    'aligned-text',
  ].entries()) {
    const plan = structuredClone(lock.outline)
    const proof = plan.slides[0].proofObject
    Object.assign(proof, { readerTask: kinds[i], kind: first })
    const report = assessVisualPlan(plan, brief)
    assert.equal(report.decisions[0].firstTrial, first)
    assert.notEqual(report.decisions[0].fallback, first)
  }
  for (const change of [
    { readerTask: '__proto__' },
    { readerTask: undefined },
    { alternative: ' ' },
    { focus: '<todo>' },
    { kind: 'cards', reason: 'Same size' },
    { kind: 'cards ', reason: 'Same size' },
    { kind: 'native-table' },
  ]) {
    const plan = structuredClone(lock.outline)
    Object.assign(plan.slides[2].proofObject, change)
    const report = assessVisualPlan(plan, brief)
    assert.equal(report.status, 'revise')
    assert.match(report.errors.join(' '), /Slide 3/)
    assert.equal(report.planSha256, undefined)
  }
  lock.slides[1].proofObject = { ...lock.slides[1].proofObject, focus: 'Different bar' }
  assert.throws(() => checkLockedPlan(lock, 'lock.json'), /Slide 2 proofObject.focus/)
  delete lock.slides[1].proofObject.focus
  assert.doesNotThrow(() => checkLockedPlan(lock, 'lock.json'))
  lock.outline.slides[1].proofObject.focus = 'Changed focus'
  assert.throws(() => checkLockedPlan(lock, 'lock.json'), /Outline changed/)
})

test('named diagram trial reports the capacity gap and keeps the requested kit', () => {
  const result = runNodeStatus(
    [
      skillPath('scripts/cli/design/context.mjs'),
      '--workflow',
      'create',
      '--deckkit',
      'clear-impact',
      '--capability',
      'native-diagram',
      '--input',
      skillPath('assets/examples/create/diagrams.json'),
    ],
    1,
  )
  assert.match(result.stderr, /clear-impact.*ineligible.*Keep the named kit.*editable sequence/s)
})

test('ferry comparison freezes the copy, data and gate order while rebuilding the lookup sequence', () => {
  const a = build('A'),
    b = build('B')
  assert.deepEqual(a.content.slides.slice(0, 3), b.content.slides.slice(0, 3))
  for (let i = 3; i < 6; i++) {
    const { chart, source, ...copy } = a.content.slides[i].data
    const { rows, ...other } = b.content.slides[i].data
    assert.deepEqual(copy, other)
    assert.deepEqual(rows[0], {
      item: source.split(' / ')[0],
      start: source.split(' / ')[1],
      duration: chart.series[0].name,
    })
    assert.deepEqual(
      rows.slice(1).map((r) => r.item + ' ' + r.start),
      chart.categories,
    )
    assert.deepEqual(
      rows.slice(1).map((r) => Number(r.duration)),
      chart.series[0].values,
    )
  }
  assert.deepEqual(
    a.composition.prompts.map((p) => p.id),
    ['sequence-1', 'choice-4', 'choice-5', 'choice-6'],
  )
  assert.deepEqual(a.composition.prompts[0].slides, [1, 2, 3, 4, 5, 6])
  assert.deepEqual(
    b.composition.prompts.map((p) => [p.slides, p.neighbors]),
    [
      [[1, 2, 3], [4]],
      [[4, 5, 6], [3]],
    ],
  )
  assert.ok(b.composition.prompts.every((p) => p.requiresSequenceReview))
  assert.equal(b.composition.decisions[3].form, 'table')
  const decision = {
    slide: 1,
    decision: 'keep',
    observation: 'Peak moves',
    action: 'Held axis',
    recheck: 'Fourth page is a table',
  }
  const responses = {}
  for (const p of b.composition.prompts)
    responses[p.id] = {
      ...decision,
      slide: p.slides[0],
      sharedReference: 'Gate order',
      sequence: p.slides.map((slide) => ({ slide, observation: 'Gate ' + slide })),
    }
  const comparison = {
    reference: 'print sample',
    kept: 'type',
    departure: 'tables',
    revision: 'lookup',
    responses,
  }
  const check = () =>
    verifyComparison(b.composition, { designReview: { comparison, weakestSlide: decision } })
  check()
  delete responses['sequence-4'].sharedReference
  assert.throws(check, /sharedReference/)
  responses['sequence-1'].sequence.reverse()
  assert.throws(check, /sequence-1/)
})

test('a planned native object missing from the emitted slide needs specific review', () => {
  const { patch } = build('A')
  const composition = inspectComposition(patch, 6)
  bindVisualDecisions(composition, assessVisualPlan(dispatch('B').lock.outline).decisions, patch)
  assert.equal(composition.decisions[3].evidenceCheck, 'missing')
  assert.match(composition.prompts.find((p) => p.id === 'choice-4').question, /No native-table/)
})

test('icons cannot stand in for photos and missing exceptions do not suggest themselves', () => {
  const { lock } = dispatch('A')
  const slides = lock.outline.slides
  Object.assign(slides[0].proofObject, { kind: 'native-table', reason: 'Look up one row' })
  for (const s of slides.slice(1, 4))
    Object.assign(s.proofObject, { kind: 'photo', readerTask: 'spatial', reason: 'Show each gate' })
  const decisions = assessVisualPlan(lock.outline).decisions
  const patch = {
    ops: [1, 2, 3].map((slide) => ({
      slide,
      op: 'add-image',
      name: slide === 2 ? 'S2_SemanticIcon_pin' : 'Scene',
      x: '1in',
      w: slide === 1 ? '0.3in' : '6in',
      h: '4in',
    })),
  }
  const composition = inspectComposition(patch, 6, { canvas: { widthIn: 12, heightIn: 7 } })
  bindVisualDecisions(composition, decisions, patch)
  assert.match(composition.prompts.find((p) => p.id === 'choice-1').question, /Trial native-chart/)
  assert.deepEqual(
    composition.decisions.slice(1, 4).map((d) => d.evidenceCheck),
    ['missing', 'missing', 'inspect'],
  )
})

test(
  'standard Create exposes the bound choices, real structures and escaped prompts next to the PNGs',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const { lock, content } = dispatch('B')
    const root = mkdtempSync(join(tmpdir(), 'nova-choices-'))
    const run = join(root, 'run')
    lock.outline.slides[0].proofObject.focus = 'Gate B <img src=x>'
    lock.visualPlanSha256 = assessVisualPlan(lock.outline).planSha256
    for (const [key, value] of Object.entries({ lock, content }))
      writeJson(join(root, key + '.json'), value)
    runNode([
      skillPath('scripts/cli/create/run.mjs'),
      '--content',
      join(root, 'content.json'),
      '--lock',
      join(root, 'lock.json'),
      '--deckkit',
      'editorial-photo',
      '--output',
      join(root, 'final.pptx'),
      '--run-dir',
      run,
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--json',
    ])
    const page = readFileSync(join(run, 'visual-evidence/review.html'), 'utf8')
    assert.match(page, /Gate B &lt;img src=x&gt;/)
    assert.doesNotMatch(page, /<img src=x>/)
    assert.match(page, /Check adjacent slides 4/)
    assert.match(page, /A route diagram shows order/)
    const { composition } = JSON.parse(readFileSync(join(run, 'quality.json')))
    assert.equal(composition.decisions.length, 6)
    assert.equal(composition.reviewId.length, 36)
  },
)
