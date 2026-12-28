import assert from 'node:assert/strict'
import test from 'node:test'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import { inspectExpressRhythm } from '../../../pptx-nova/scripts/lib/create/express-rhythm.mjs'
import {
  autoTrialPages,
  projectPages,
  revisionQueue,
  inspectTrialGeometry,
  relatedNumericFields,
  untestedLayoutPeers,
} from '../../../pptx-nova/scripts/lib/create/express-trial.mjs'

function deck(count = 3) {
  return {
    meta: { deckkit: 'paper-scholar', designScope: 'excerpt' },
    slides: Array.from({ length: count }, (_, i) => ({
      pageId: 's' + i,
      type: 'scholarDiagramSlide',
      layoutId: 'diagramWide',
      data: {
        label: '水车',
        title: '水怎样带动磨盘',
        body: '跟着水流看转动方向。',
        source: '演示',
        diagram: {
          kind: 'process',
          steps: ['流水', '叶轮转动', '磨盘转动'],
          emphasis: ['叶轮转动'],
        },
      },
    })),
  }
}

test('A rejected cadence reports original page numbers and validates each alternative against the entire deck', () => {
  const content = deck(4)
  const before = structuredClone(content)
  const errors = validateDeckkitContent(content).errors.map((e) => e.message)
  assert.match(errors.join(' '), /repeated composition/)
  const {
    cadence,
    processRuns: [run],
  } = inspectExpressRhythm(content, errors)
  assert.deepEqual(content, before)
  assert.equal(cadence.page, 3)
  assert.deepEqual(cadence.pages, [1, 2, 3, 4])
  const auto = structuredClone(content)
  for (const { page } of cadence.tryAuto) auto.slides[page - 1].layoutId = 'auto'
  const fit = validateDeckkitContent(auto)
  assert.equal(fit.valid, true)
  for (const { page, resolvesTo } of cadence.tryAuto)
    assert.equal(fit.designCapacity[page - 1].layoutId, resolvesTo)
  const alt = run.alternative
  assert.equal(alt.rendered, false)
  assert.deepEqual(alt.diagram, {
    kind: 'mechanism',
    inputs: ['流水'],
    action: '叶轮转动',
    output: '磨盘转动',
    emphasis: ['叶轮转动'],
  })
  content.slides[alt.page - 1].data.diagram = alt.diagram
  assert.equal(validateDeckkitContent(content).valid, true)
})

test('Process review survives alternating frame IDs and never removes a conditional branch', () => {
  const content = deck()
  content.slides[1].layoutId = 'diagramRail'
  const run = inspectExpressRhythm(content, []).processRuns[0]
  assert.equal(run.focus, 2)
  assert.equal(run.alternative.page, 2)
  for (const slide of content.slides)
    slide.data.diagram.branches = [{ from: '流水', steps: ['水位低', '停机'] }]
  const advice = inspectExpressRhythm(content, []).processRuns[0]
  assert.equal(advice.alternative, undefined)
  assert.match(advice.check, /decision/)
  content.slides[1].data.diagram = run.alternative.diagram
  assert.deepEqual(inspectExpressRhythm(content, []), {})
})

test('No unsupported suggestion for a deck with other errors or missing capacity', () => {
  const content = deck()
  content.slides[0].data.title = ''
  assert.deepEqual(inspectExpressRhythm(content, ['Unrelated error']), {})
  const report = inspectExpressRhythm(content, [
    'slides[2]: repeated composition exceeds registered cadence',
  ])
  assert.equal(report.cadence.tryAuto, undefined)
  assert.equal(report.processRuns[0].alternative, undefined)
})

test('Row sampling distinguishes an offset sibling from a staggered stack or a short caption', () => {
  const ops = [3.26, 3.09, 3.09, 3.09].map((y, i) => ({
    op: 'add-text-box',
    slide: 3,
    name: 'box' + i,
    x: i * 3 + 'in',
    y: y + 'in',
    w: '2.6in',
    h: 6.26 - y + 'in',
  }))
  const patch = { ops }
  assert.deepEqual(inspectTrialGeometry(patch).rows, [
    { page: 4, name: 'box0', peers: ['box1', 'box2', 'box3'] },
  ])
  assert.deepEqual(autoTrialPages(patch, 10), [4])
  assert.deepEqual(
    revisionQueue({ findings: [{ slide: 4, kind: 'arrangement-imbalance' }] }, 10).prepareArgs,
    ['--pages', '4'],
  )
  for (const change of [
    { x: '3in' },
    { y: '3.09in' },
    { h: '0.3in' },
    { h: '2in' },
    { slide: 0 },
  ]) {
    assert.deepEqual(
      inspectTrialGeometry({ ops: [{ ...ops[0], ...change }, ...ops.slice(1)] }).rows,
      [],
    )
  }
})

test('Only a later horizontal rule inside the same text frame warrants a divider check', () => {
  const body = {
    op: 'add-text-box',
    name: 'body',
    slide: 1,
    x: '1in',
    y: '2in',
    w: '4in',
    h: '1in',
  }
  const line = {
    op: 'add-shape',
    kind: 'rectangle',
    name: 'rule',
    slide: 1,
    x: '1in',
    y: '2.5in',
    w: '1in',
    h: '0.05in',
  }
  assert.deepEqual(inspectTrialGeometry({ ops: [body, line] }).dividers, [
    { page: 2, name: 'rule', textBox: 'body' },
  ])
  assert.deepEqual(autoTrialPages({ ops: [body, line] }, 3), [2])
  for (const ops of [
    [line, body],
    [body, { ...line, slide: 2 }],
    [body, { ...line, y: '2in' }],
    [body, { ...line, x: '6in' }],
  ])
    assert.deepEqual(autoTrialPages({ ops }, 3), [])
})

test('Auto sampling checks small folios once and prioritizes mixed numeric prose over legends', () => {
  const frame = (slide, name, text, pt = '10.5pt') => [
    { op: 'set-text-frame', slide, shape: { name }, text },
    { op: 'set-run', slide, shape: { name }, font: { size: pt } },
  ]
  const ops = [
    ...frame(0, 'S0_Page', '01 / 10', '10pt'),
    ...frame(1, 'S1_Page', '02 / 10', '10pt'),
    ...frame(2, 'Subtitle', '本季 55 万元 | 销售'),
    ...frame(3, 'Summary', '销量提高 3.1%'),
    ...frame(4, 'Legend', '配件 17 | 23%'),
  ]
  assert.deepEqual(autoTrialPages({ ops }, 10), [1, 3, 4])
  assert.deepEqual(autoTrialPages({ ops }, 4), [3, 4])
})

test('Alignment peers exclude sampled pages, other layouts and unrelated findings', () => {
  const layouts = ['rail', 'band', 'rail', 'rail', 'rail'].map((layoutId, slideIndex) => ({
    slideIndex,
    layoutId,
    slideType: slideIndex === 4 ? 'other' : 'proof',
  }))
  const preview = {
    pages: [{ page: 3 }, { page: 4 }],
    findings: [{ page: 4, kind: 'arrangement-imbalance' }],
  }
  assert.deepEqual(untestedLayoutPeers(layouts, preview), [1])
  assert.equal(preview.findings.length, 1)
  preview.findings[0].kind = 'rendered-contrast-unverified'
  assert.deepEqual(untestedLayoutPeers(layouts, preview), [])
})

test('Projected text retains added runs, units and fonts with the remapped slide', () => {
  const add = { op: 'add-slide', layout: 'blank' }
  const unit = {
    op: 'add-run',
    slide: 1,
    shape: { name: 'Amount' },
    text: ' 万元',
    paragraph: 0,
    font: { size: '12pt' },
  }
  const { patch } = projectPages({ ops: [add, add, unit] }, 2, '2')
  assert.deepEqual(patch.ops, [add, { ...unit, slide: 0 }])
  assert.equal(unit.slide, 1)
})

test('Small percentages appended to a paragraph participate in sampling and field hints', () => {
  const ops = [0, 1].flatMap((slide) => {
    const target = { slide, shape: { name: 'S' + slide + '_Change' } }
    return [
      { op: 'set-text-frame', ...target, text: '同比增长\n数据来源' },
      { op: 'add-run', ...target, paragraph: 0, text: '3.2%', font: { size: '11pt' } },
    ]
  })
  assert.deepEqual(autoTrialPages({ ops }, 4), [1, 2])
  const slides = [0, 1].map(() => ({ data: { note: '同比增长3.2%' } }))
  const findings = [{ kind: 'rendered-contrast-unverified', source: { shapeName: 'S0_Change' } }]
  assert.deepEqual(relatedNumericFields({ ops }, slides, findings), [
    { field: 'data.note', pages: [1, 2] },
  ])
})
