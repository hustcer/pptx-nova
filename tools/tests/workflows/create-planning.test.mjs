import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'

const context = skillPath('scripts/cli/design/context.mjs')
const check = skillPath('scripts/cli/create/check-lock.mjs')
const brief = '四大造园手法四象限，默认配齐完整演讲稿'
const body = '借景引来远山，框景用门窗裁画，漏景让枝叶隐现，障景让人转弯见水。'

function outline() {
  return {
    visualPlan: {
      schemaVersion: 'pptx-nova-visual-plan/v1',
      audience: '初访园林的读者',
      setting: '行前分享',
      question: '墙怎样改变视线？',
      answer: '开口和遮挡控制了看得见的范围。',
      requirements: [
        {
          id: 'views',
          quote: '四象限',
          kind: 'quadrants',
          scope: [1],
          count: 4,
          verify: '遮住标题辨认四区',
        },
        {
          id: 'talk',
          quote: '完整演讲稿',
          kind: 'speaker-notes',
          scope: 'all',
          verify: '逐页回读讲稿',
        },
      ],
    },
    slides: [
      {
        purpose: '辨认墙内外的四种视线',
        proofObject: { kind: 'quadrants', proves: '同一堵墙的四处开口呈现不同可见范围' },
        layoutIntent: '先横读两种开口，再下看遮挡的差别',
        rhythm: 'anchor',
        visualDensity: 'medium',
        objects: [
          { requirement: 'views', kind: 'quadrants', items: ['借景', '框景', '漏景', '障景'] },
          { requirement: 'talk', kind: 'speaker-notes' },
        ],
      },
    ],
  }
}

function prepare(plan, status = 0, prompt = brief, extra = []) {
  const dir = mkdtempSync(join(tmpdir(), 'nova-plan-'))
  const path = join(dir, 'outline.json')
  writeJson(path, plan)
  const result = runNodeStatus(
    [context, '--workflow', 'create', '--brief', prompt, '--outline', path, ...extra],
    status,
  )
  return { dir, report: JSON.parse(result.stdout) }
}

test('Create flags an undeclared quadrant and speaker notes before offering a kit', () => {
  const previous = JSON.parse(
    runNodeStatus([context, '--workflow', 'create', '--brief', brief], 0).stdout,
  )
  assert.ok(previous.candidates.length)
  const plan = outline()
  plan.visualPlan.requirements = []
  Object.assign(plan.slides[0], {
    body,
    proofObject: { kind: 'Pair', proves: body },
    layoutIntent: plan.slides[0].purpose,
    objects: [],
  })
  const { report } = prepare(plan, 1)
  assert.deepEqual(report.candidates, [])
  assert.equal(report.query.scenarioSource, 'unspecified')
  assert.deepEqual(
    report.planning.reviewBrief.map((item) => item.kind),
    ['quadrants', 'speaker-notes'],
  )
  assert.ok(report.planning.errors.some((e) => e.includes('layoutIntent')))
  assert.ok(report.planning.errors.some((e) => e.includes('copies body text')))
})

test('a paragraph naming four techniques cannot satisfy four regions or cover notes', () => {
  const plan = outline()
  plan.slides[0].objects = [{ requirement: 'views', kind: 'paragraph', items: [body] }]
  const { report } = prepare(plan, 1)
  assert.deepEqual(report.candidates, [])
  assert.match(report.planning.errors.join(' '), /views.*quadrants/)
  assert.match(report.planning.errors.join(' '), /talk.*speaker-notes/)
  assert.equal(report.planning.planSha256, undefined)
})

test('valid coverage keeps a pinned kit, leaves combined fit open and rechecks the lock', () => {
  const plan = outline()
  const { dir, report } = prepare(plan, 0, brief, ['--deckkit', 'editorial-photo'])
  assert.deepEqual(
    report.candidates.map((c) => c.id),
    ['editorial-photo'],
  )
  assert.deepEqual(report.planning.trials, [
    { page: 1, kinds: ['quadrants', 'speaker-notes'], status: 'needs-trial' },
  ])
  assert.deepEqual(report.planning.reviewBrief, [])
  assert.match(report.planning.planSha256, /^[0-9a-f]{64}$/)
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'studio',
    canvas: { format: 'ppt169' },
    deckkit: { id: 'editorial-photo' },
    artDirection: {
      audience: plan.visualPlan.audience,
      mode: 'experience',
      idea: '同墙对读',
      visualAnchor: 'Editorial Photo paired spread',
      intentionalRestraint: '去掉装饰边框',
    },
    outlinePath: 'outline.json',
    visualPlanSha256: report.planning.planSha256,
    slides: [{ ...plan.slides[0], title: '墙怎样改变视线？' }],
  }
  const lockPath = join(dir, 'deck_lock.json')
  const contentPath = join(dir, 'content.json')
  function validate(data, status) {
    writeJson(lockPath, lock)
    writeJson(contentPath, { slides: [data] })
    const result = runNodeStatus(
      [check, '--lock', lockPath, '--content', contentPath, '--json'],
      status,
    )
    return JSON.parse(result.stdout)
  }
  assert.equal(validate({ data: { body } }, 0).summary.planning.status, 'planned')
  delete lock.visualPlanSha256
  assert.match(validate({}, 1).errors[0].message, /visualPlanSha256/)
  lock.outline = plan
  delete lock.outlinePath
  assert.match(validate({}, 1).errors[0].message, /visualPlanSha256/)
  delete lock.outline
  lock.outlinePath = 'legacy.json'
  assert.equal(validate({}, 0).summary.planning, undefined)
  writeJson(join(dir, lock.outlinePath), { slides: plan.slides })
  assert.equal(validate({}, 0).summary.planning, undefined)
  lock.outlinePath = 'outline.json'
  lock.visualPlanSha256 = report.planning.planSha256
  lock.artDirection.mode = 'unknown'
  assert.match(validate({}, 1).errors[0].message, /artDirection.mode/)
  lock.artDirection.mode = 'experience'
  const copies = validate(
    { data: { body: plan.slides[0].proofObject.proves }, layoutId: plan.slides[0].layoutIntent },
    1,
  )
  assert.match(copies.errors[0].message, /copies body text.*copies a layout name/)
  lock.slides[0].purpose = '只读一段话'
  assert.match(validate({}, 1).errors[0].message, /purpose changed/)
  plan.visualPlan.requirements.pop()
  plan.slides[0].objects.pop()
  writeJson(join(dir, 'outline.json'), plan)
  assert.match(validate({}, 1).errors[0].message, /Outline changed/)
})

test('short brief can lead with a question and a continuous observation without importing long-brief data', () => {
  const short = '介绍苏州园林，合适处使用动画与 Morph'
  const plan = outline()
  plan.visualPlan.requirements = []
  plan.slides = [
    ['找到墙边的树枝', '枝条伸出墙头，树干被挡住', '先看墙脚，再沿墙向上'],
    ['在窗内寻找同一枝条', '窗格内露出一段树干', '从枝梢追到窗格后面'],
    ['解释为何只见一部分', '展开全树，标出前两次看见的部分', '先回看窗口，再比全景'],
  ].map(([purpose, proves, layoutIntent], i) => ({
    purpose,
    proofObject: { kind: 'diagram', proves },
    layoutIntent,
    rhythm: ['anchor', 'dense', 'breathing'][i],
    visualDensity: 'low',
  }))
  const { report } = prepare(plan, 0, short)
  assert.equal(report.planning.status, 'planned')
  assert.deepEqual(report.planning.trials, [])
  assert.deepEqual(report.planning.reviewSequence, [])
  plan.slides[1].purpose = plan.slides[0].purpose
  assert.deepEqual(prepare(plan, 0, short).report.planning.reviewSequence, [[1, 2]])
  plan.visualPlan.answer = ' '
  assert.match(prepare(plan, 1, short).report.planning.errors.join(' '), /answer/)
})

test('a factory handoff needs three distinct steps and notes on both pages', () => {
  const prompt = 'Show a 3-step sequence with speaker notes. Export PDF.'
  const plan = outline()
  plan.visualPlan = {
    schemaVersion: plan.visualPlan.schemaVersion,
    audience: 'operators',
    setting: 'handoff',
    question: 'Where does the shift change?',
    answer: 'After the inspection.',
    facts: ['SOP §2 assigns inspection to the outgoing operator.'],
    choices: ['Keep the inspection mark aligned across pages.'],
    requirements: [
      {
        id: 'steps',
        kind: 'sequence',
        quote: '3-step sequence',
        scope: [1],
        count: 3,
        verify: 'trace arrows',
      },
      {
        id: 'talk',
        kind: 'speaker-notes',
        quote: 'speaker notes',
        scope: 'all',
        verify: 'read notes',
      },
      { id: 'pdf', kind: 'deliverable', quote: 'Export PDF', scope: 'deck', verify: 'open PDF' },
    ],
  }
  const talk = { requirement: 'talk', kind: 'speaker-notes' }
  const steps = { requirement: 'steps', kind: 'sequence', items: ['inspect', 'sign', 'transfer'] }
  plan.slides = [
    {
      purpose: 'Locate handoff',
      proofObject: { kind: 'sequence', proves: 'Signature follows inspection' },
      rhythm: 'anchor',
      visualDensity: 'low',
      layoutIntent: 'Trace the line to the signature',
      objects: [steps, talk],
    },
    {
      purpose: 'Identify the signer',
      proofObject: { kind: 'form', proves: 'The outgoing shift signs' },
      rhythm: 'dense',
      visualDensity: 'medium',
      layoutIntent: 'Read the box under the mark',
      objects: [talk],
    },
  ]
  assert.equal(prepare(plan, 0, prompt).report.planning.coverage.length, 3)
  for (const [change, message] of [
    [(p) => p.slides[1].objects.pop(), /Slide 2.*talk/],
    [(p) => (p.slides[0].objects[0].items[1] = 'INSPECT'), /3 distinct/],
    [(p) => (p.visualPlan.requirements[0].scope = [0]), /scope/],
    [(p) => (p.visualPlan.requirements[1].scope = 'deck'), /deck scope/],
    [(p) => (p.visualPlan.requirements[1].verify = ' '), /verify/],
    [(p) => (p.visualPlan.requirements[0].quote = 'invented'), /verbatim/],
    [(p) => p.visualPlan.requirements.push(steps), /unique id/],
    [(p) => (p.visualPlan.schemaVersion = 'v2'), /schemaVersion/],
  ]) {
    const broken = structuredClone(plan)
    change(broken)
    assert.match(prepare(broken, 1, prompt).report.planning.errors.join(' '), message)
  }
})

test('brief cues are advisory and outline validation is Create-only', () => {
  const plan = outline()
  plan.visualPlan.requirements = []
  plan.slides[0].objects = []
  const { dir, report } = prepare(plan, 0, 'No speaker notes.')
  assert.equal(report.planning.reviewBrief[0].kind, 'speaker-notes')
  const path = join(dir, 'outline.json')
  for (const workflow of ['edit', 'refurbish'])
    runNodeStatus([context, '--workflow', workflow, '--outline', path, '--brief', brief], 1)
  runNodeStatus([context, '--workflow', 'create', '--outline', path], 1)
})
