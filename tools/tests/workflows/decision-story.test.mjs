import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import { checkStory, planStory } from '../../../pptx-nova/scripts/lib/create/decision-story.mjs'
const sample = skillPath('assets/examples/create/decision-story.json')
const read = (f) => JSON.parse(readFileSync(f, 'utf8'))
const roundtrip = (data) => JSON.parse(JSON.stringify(data))
const example = () => roundtrip(planStory(read(sample)))

test('business brief produces a claim spine, aligned measurements and path-ordered handoffs', () => {
  const { lock, content, patch } = example()
  checkStory(lock, content, patch)
  const { slides } = content
  assert.deepEqual(
    lock.slides.map((s) => s.from),
    [undefined, 'opening', 'baseline', 'route', 'check'],
  )
  assert.deepEqual(
    slides[0].data.findings.map((x) => x.body),
    slides.slice(1).map((s) => s.data.title),
  )
  assert.equal(slides[1].data.title, '每单从 180 米 缩短到 120 米')
  assert.deepEqual(slides[0].data.metrics, slides[2].data.metrics)
  assert.deepEqual(
    slides[2].data.steps.map((s) => s.title),
    ['入口领车', '按区拣货', '复核台验货', '出口交接'],
  )
  assert.match(slides[4].data.items[1].ask, /^复核台验货/)
  assert.deepEqual(
    patch.ops.filter((o) => o.op === 'add-chart').map((o) => o.data.series[0].values),
    [
      [180, 150, 120],
      [3, 2, 2],
    ],
  )
  assert.equal(
    patch.ops.filter((o) => o.op === 'add-freeform' && o.name.includes('StepArrow')).length,
    3,
  )
  assert.equal(patch.ops.filter((o) => o.op === 'add-image').length, 0)
  assert.equal(Object.keys(lock.decisionStory.visual.roles).length, 6)
})
test('a revised measure propagates across the opening, chart, process and action pages', () => {
  const b = read(sample)
  b.baseline.points.at(-1).value = 125
  b.decision.items[0].impact = '试走记录为 {{baseline.last}}，复查晚班数据。'
  const {
    content: { slides },
    patch,
  } = planStory(b)
  assert.equal(slides[0].data.metrics[1].value, '125')
  assert.match(slides[0].data.findings[0].body, /125 米/)
  assert.equal(slides[2].data.metrics[1].value, '125')
  assert.equal(patch.ops.find((o) => o.op === 'add-chart').data.series[0].values[2], 125)
  assert.match(slides[4].data.items[0].impact, /125 米/)
})
test('three steps and a single measure close directly on the action page', () => {
  const b = read(sample)
  delete b.check
  b.route.steps.pop()
  b.route.path.splice(2, 1)
  b.decision.items.pop()
  b.baseline.points = [
    { label: 'Jan', value: 0 },
    { label: 'Feb', value: 2.25 },
  ]
  b.baseline.direction = 'increase'
  b.baseline.title = 'Coverage grew to {{baseline.last}}'
  b.baseline.series = 'Coverage'
  b.baseline.unit = 'km'
  const { content, lock, patch } = roundtrip(planStory(b))
  assert.equal(content.slides.length, 4)
  assert.equal(content.slides[1].data.title, 'Coverage grew to 2.25 km')
  assert.equal(lock.slides.at(-1).from, 'route')
  assert.equal(patch.ops.filter((o) => o.op === 'add-chart').length, 1)
  checkStory(lock, content, patch)
})
test('source validation rejects invented references, mismatched categories, stale claims and ambiguous routes', () => {
  for (const [change, pattern] of [
    [(b) => (b.source = ' '), /source/],
    [(b) => (b.route.steps[0].id = 'start'), /distinct/],
    [(b) => (b.route.path[0] = 'ship'), /visit/],
    [(b) => (b.route.path[1] = 'missing'), /visit/],
    [
      (b) => {
        b.route.steps[0].title = '120 米'
        b.route.steps[1].title = '{{baseline.last}}'
      },
      /Step titles/,
    ],
    [(b) => (b.decision.items[0].step = 'missing'), /unknown step/],
    [(b) => (b.decision.items[1].owner = ' '), /owner/],
    [(b) => b.check.points.reverse(), /direction/],
    [(b) => (b.check.points[0].label = 'other'), /categories/],
    [(b) => (b.baseline.points[0].value = '40'), /numeric/],
    [(b) => (b.baseline.points[0].value = 40), /direction/],
    [(b) => (b.route.bridge = '{{check.first}}'), /Unavailable/],
    [(b) => (b.decision.bridge = '{{baseline.maximum}}'), /Unknown/],
    [(b) => (b.opening.title = b.route.title), /distinct/],
    [(b) => (b.opening.color = 'blue'), /unsupported/],
    [(b) => (b.decision.title = '试'.repeat(300)), /fit|capacity|overflow|limit|layout|exceed/i],
  ]) {
    const b = read(sample)
    change(b)
    assert.throws(() => planStory(b), pattern)
  }
})
test('lock replay detects visual, evidence and narrative drift while preserving standard choreography', () => {
  const initial = example()
  for (const change of [
    (x) => delete x.lock.decisionStory,
    (x) => (x.lock.slides[3].from = 'opening'),
    (x) => (x.content.slides[1].data.unit = 'km'),
    (x) => (x.patch.ops.find((o) => o.op === 'set-run').font.color = '445566'),
    (x) => x.patch.ops.find((o) => o.op === 'add-chart').data.series[0].values.reverse(),
    (x) => (x.patch.ops.find((o) => o.op === 'add-freeform').x = '2in'),
    (x) => x.patch.ops.push({ op: 'add-slide', layout: 'blank' }),
  ]) {
    const x = structuredClone(initial)
    change(x)
    assert.throws(() => checkStory(x.lock, x.content, x.patch))
  }
  const { lock, content, patch } = initial
  patch.ops.push({ op: 'set-slide-transition', kind: 'fade', slide: 1 })
  checkStory(lock, content, patch)
  assert.throws(() => checkStory(lock, content, null), /patch/)
  checkStory({ slides: [] }, null, null)
})
test('Create CLI uses a fresh directory and check-lock blocks changed title typography', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'decision-story-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const cli = (name) => skillPath('scripts/cli/create/' + name + '.mjs')
  const dir = join(root, 'trial')
  const command = [cli('story'), sample, dir]
  runNode(command)
  runNodeStatus(command, 1)
  const content = join(dir, 'content.json'),
    lock = join(dir, 'deck_lock.json'),
    patch = join(dir, 'patch.json')
  assert.deepEqual(read(join(dir, 'outline.json')), read(lock).slides)
  runNode([cli('build'), '--deckkit', 'clear-impact', content, '-o', patch])
  const args = [cli('check-lock'), '--lock', lock, '--content', content, '--patch', patch, '--json']
  const report = JSON.parse(runNode(args).stdout)
  assert.equal(report.valid, true)
  assert.deepEqual(report.summary.decisionStory, {
    handoffs: 4,
    nativeCharts: 2,
    routeSteps: 4,
    actions: 2,
    sharedRoles: 6,
  })
  const copy = read(patch)
  copy.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S2_Title').font.size = '17pt'
  writeJson(patch, copy)
  assert.ok(
    JSON.parse(runNodeStatus(args, 1).stdout).errors.some(
      (e) => e.code === 'decision-story-drift' && e.message.includes('S2_Title'),
    ),
  )
})
