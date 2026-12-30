import { spawnSync } from 'node:child_process'
import { resolvePhoto } from '../../../pptx-nova/assets/deckkits/editorial-photo/layouts.mjs'
import { estimateSlotBudgetTextFit } from '../../../pptx-nova/assets/deckkits/shared/core-primitives.kit.mjs'
import { assertDesignContract } from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { subjectCrop } from '../../../pptx-nova/scripts/lib/images/geometry.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { skillPath, writeJson } from '../helpers/common.mjs'
import {
  DESIGN,
  createDeck,
} from '../../../pptx-nova/assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { makeTasks, checkCandidate } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { storyboard } from '../../../pptx-nova/scripts/lib/images/storyboard.mjs'
import { version, json, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { verifyInputs } from '../../../pptx-nova/scripts/lib/images/binding.mjs'

const kit = 'editorial-photo'
const sample = json(skillPath('assets/deckkits/editorial-photo/examples/content.json'))
test('chart unit is emitted once with or without a headline metric', () => {
  const content = structuredClone(sample)
  const index = content.slides.findIndex((s) => s.type === 'photoChartSlide')
  const data = content.slides[index].data
  data.unit = '万元'
  for (const metric of [undefined, '42']) {
    if (metric) data.metric = metric
    const { patch } = createDeck(content)
    const text = patch.ops.filter((op) => op.slide === index && op.op === 'set-text-frame')
    assert.equal(text.filter((op) => op.text === data.unit).length, 1)
    assert.equal(
      text.some((op) => op.shape.name.endsWith('_Metric')),
      Boolean(metric),
    )
  }
})

const cases = new Map(sample.slides.map((s) => [s.layoutId, s]))
for (const layoutId of [
  'inset-left',
  'inset-right',
  'hero-fade',
  'scene-fade',
  'cutout-stage',
  'hero-right',
  'hero-wide',
  'portrait-left',
  'feature-left',
  'feature-right',
]) {
  const source = cases.get(layoutId.startsWith('hero') ? 'hero-split' : 'editorial-left')
  cases.set(layoutId, {
    ...source,
    layoutId,
    data: {
      ...source.data,
      title: '潮间带调查',
      body: '在退潮前记录样带上的物种。',
      label: 'Field notes',
      captions: ['Low tide'],
    },
  })
}
function setup(id) {
  const slide = structuredClone(cases.get(id)),
    content = { meta: { deckkit: kit, designScope: 'excerpt' }, slides: [slide] }
  const items = (slide.data.captions ?? []).map((purpose, j) => ({
    id: 'img' + j,
    purpose,
    sourcePolicy: 'manual',
    priority: 'required',
    requestRatio: '4:3',
    placements: [
      {
        placementId: 'view' + j,
        slideKey: 'spread',
        slideType: slide.type,
        layoutId: id,
        slotId: 'photo.' + (j + 1),
        maxCropFraction: 0.8,
        maxEmptyFraction: 0.6,
      },
    ],
  }))
  return { slide, content, plan: { schemaVersion: version('plan'), deckkit: kit, items }, items }
}
const route = { mode: 'manual' }
test('chart reserves must leave positive label widths', () => {
  for (const key of ['axisReserveIn', 'legendReserveIn']) {
    const design = structuredClone(DESIGN)
    design.photo.chartLabels[key] =
      design.photo.families.photoChartSlide.variants.chart.regions.chart[2]
    assert.throws(() => assertDesignContract(design), /frame outside canvas/)
  }
})
test('chart label budgets agree with six-category layout and emitted type sizes', () => {
  const { slide, content } = setup('chart')
  const schema = json(
    skillPath('assets/deckkits/editorial-photo/schemas/photoChartSlide.schema.json'),
  )
  const fields = schema.properties.chart.properties
  const category = fields.categories.items['x-slotBudget']
  const legend = fields.series.items.properties.name['x-slotBudget']
  const { categories, series } = slide.data.chart
  categories.splice(0, categories.length, '甲乙丙丁戊', 'B', 'C', 'D', 'E', 'F')
  series[0].values = [1, 2, 3, 4, 5, 6]
  const op = createDeck(content).patch.ops.find((o) => o.op === 'set-chart')
  assert.equal(op.legend.font.size, legend.fontPt + 'pt')
  assert.equal(op.axes[0].ticks.font.size, category.fontPt + 'pt')
  for (const [field, budget, valid, invalid] of [
    [categories, category, '甲乙丙丁戊', '甲乙丙丁戊己'],
    [categories, category, 'Spring', 'SpringtimeForecast'],
    [series[0], legend, '甲'.repeat(30), '甲'.repeat(33)],
  ]) {
    const key = field === categories ? 0 : 'name'
    const original = field[key]
    field[key] = valid
    assert.equal(estimateSlotBudgetTextFit(valid, budget).estimatedLines, 1)
    resolvePhoto(DESIGN, content)
    field[key] = invalid
    assert.ok(estimateSlotBudgetTextFit(invalid, budget).estimatedLines > budget.maxLines)
    assert.throws(() => resolvePhoto(DESIGN, content), /data label exceeds frame/)
    field[key] = original
  }
  categories.splice(3)
  series[0].values.splice(3)
  categories[0] = '甲乙丙丁戊己'
  resolvePhoto(DESIGN, content)
})
for (const id of cases.keys())
  test('Editorial Photo ' + id + ' enforces capacity and preserves editable content', () => {
    const { slide, content, plan, items } = setup(id)
    const patch = createDeck(content).patch
    assert.equal(patch.ops.filter((o) => o.op === 'add-image').length, 0)
    if (items.length) {
      const tasks = makeTasks(plan, content, route)
      const slots = tasks.map((t) => t.placements[0].slotId)
      slide.imageSlots = Object.fromEntries(slots.map((k) => [k, k]))
      const paths = () =>
        createDeck(content, {
          assets: {
            resolveImageSlot: (s, key) => ({
              path: s.imageSlots[key] + '.png',
              mime: 'image/png',
              ratio: '4:3',
              fitPolicy: tasks[slots.indexOf(key)].placements[0].fitPolicy,
            }),
          },
        })
          .patch.ops.filter((o) => o.op === 'add-image')
          .map((o) => o.assetSource.path)
      const before = paths()
      assert.equal(before.length, items.length)
      for (const [j, key] of slots.entries()) {
        slide.imageSlots[key] = 'replaced'
        assert.deepEqual(
          paths(),
          before.map((v, i) => (i === j ? 'replaced.png' : v)),
        )
        slide.imageSlots[key] = key
      }
      if (items.length > 1) {
        delete slide.imageSlots[slots[0]]
        assert.throws(() => createDeck(content), /every registered/)
      }
      delete slide.imageSlots
      slide.data.captions.push('overflow')
      assert.throws(() => createDeck(content))
      slide.data.captions.pop()
    }
    if (slide.data.chart) {
      assert.ok(patch.ops.some((o) => o.op === 'add-chart'))
      slide.data.chart.categories.pop()
      assert.throws(() => createDeck(content))
      slide.data.chart.series[0].values.pop()
      createDeck(content)
    }
    if (slide.data.rows) {
      assert.ok(patch.ops.some((o) => o.op === 'add-table'))
      slide.data.rows.push(slide.data.rows[0])
      assert.throws(() => createDeck(content))
      slide.data.rows.length = 3
    }
    slide.data.title = 'X'
    createDeck(content)
    for (const title of ['  ', 'long '.repeat(200)]) {
      slide.data.title = title
      assert.throws(() => createDeck(content))
    }
  })
test('Editorial Photo maps quiet areas, caption order and semantic icons', () => {
  const { content, plan, items } = setup('hero-full')
  plan.style = { preset: 'editorial-photography' }
  Object.assign(items[0], { sourcePolicy: 'generate', prompt: 'A sailboat on the right.' })
  const tasks = makeTasks(plan, content, route)
  const p = tasks[0].placements[0]
  assert.match(tasks[0].request.prompt, /quiet left/)
  assert.equal(p.scrim.opacity, 1)
  assert.ok(p.quietZone[2] < 0.5)
  const story = structuredClone(cases.get('editorial-right'))
  story.data.icons = ['book']
  content.slides.push(story)
  const pages = storyboard(content, tasks)
  assert.equal(pages.length, 2)
  assert.deepEqual(pages[1].placements, [])
  assert.ok(createDeck(content).patch.ops.some((o) => o.name?.includes('SemanticIcon')))
})
test('Editorial Photo rejects mixed page keys, partial multi-slot plans and unintended repetitions', () => {
  const { plan, items, content } = setup('paired-contrast')
  const p = items[1].placements[0]
  p.slideKey = 'other'
  assert.throws(() => makeTasks(plan, content, route), /slideKey/)
  p.slideKey = 'spread'
  p.distinctFrom = ['view0']
  const tasks = makeTasks(plan, content, route)
  for (const t of tasks) t.candidate = { contentHash: 'same' }
  const [page] = storyboard(content, tasks.reverse())
  assert.equal(page.placements[0].slot, 'photo.1')
  assert.equal(page.warnings.length, 2)
  p.slotId = 'photo.1'
  assert.throws(() => makeTasks(plan, content, route), /Duplicate/)
  items.pop()
  assert.throws(() => makeTasks(plan, content, route), /every picture/)
})
test('Editorial Photo protects measured subjects and restricts L1 to authorized known pixels', () => {
  const { plan, items, content } = setup('editorial-left')
  const p = items[0].placements[0],
    contentHash = 'a'.repeat(64)
  items[0].requestRatio = '2:1'
  const file = {
    contentHash,
    source: { kind: 'licensed' },
    sourcePixels: { width: 2400, height: 1200 },
  }
  const run = () => checkCandidate(makeTasks(plan, content, route)[0], file)
  p.crop = { mode: 'subject-safe', contentHash, protectedRegions: [[0.01, 0.2, 0.1, 0.3]] }
  assert.ok(run()[0].fit.crop.left <= 0.01)
  p.crop = { mode: 'focal', contentHash, focalPoint: [0.2, 0.5] }
  assert.equal(run()[0].fit.crop.left, 0)
  p.callout = { point: [0.3, 0.5], label: 'Valve', basis: 'Drawing 1', contentHash }
  assert.throws(run, /authorized/)
  items[0].sourcePolicy = 'licensed'
  run()
  p.callout.point = [0.95, 0.5]
  assert.throws(run, /feasible/)
  p.callout.point = [0.3, 0.5]
  p.callout.contentHash = 'b'.repeat(64)
  assert.throws(run, /source/)
  delete p.callout
  file.contentHash = 'c'.repeat(64)
  assert.throws(run, /Stale crop/)
})

test(
  'Editorial Photo rebinds one grid cell without losing sibling approvals',
  { skip: !rasterAvailable },
  async (t) => {
    const f = fixture(t)
    const { content, plan, items } = setup('image-grid')
    Object.assign(f.content, content)
    f.lock.deckkit.id = kit
    f.lock.slides[0].type = content.slides[0].type
    Object.assign(f.plan, plan)
    f.save()
    const submit = async (expected, n) => {
      const { items } = json(f.file('run/requests.json'))
      assert.equal(items.length, expected)
      for (const { taskId, requestHash } of items) {
        const data = png(1200, 900, ++n)
        const file = f.file('photo.png'),
          receipt = f.file('receipt.json')
        writeFileSync(file, data)
        writeJson(receipt, {
          schemaVersion: version('receipt'),
          taskId,
          requestHash,
          contentHash: digest(data),
          source: { kind: 'user', licenseRisk: 'none', licenseNote: 'Synthetic grid' },
        })
        await execute('import', { ...f.resume, file, receipt })
      }
      const r = json(f.file('run/review.json'))
      assert.equal(r.entries.length, expected)
      for (const e of r.entries)
        Object.assign(e, {
          decision: 'approved',
          reviewer: 'vision',
          observations: 'Synthetic grid',
        })
      writeJson(f.file('review.json'), r)
      const dir = expected === 3 ? 'bound' : 'changed'
      const result = await execute('run', {
        ...f.resume,
        review: f.file('review.json'),
        out: f.file(dir),
      })
      assert.equal(result.status, 'bound')
      return verifyInputs({
        content: f.file(dir + '/content.json'),
        assets: f.file(dir + '/assets_manifest.json'),
        lock: f.file(dir + '/deck_lock.json'),
        imageBinding: f.file(dir + '/image_binding.json'),
      }).rows.map((r) => r.contentHash)
    }
    await execute('run', f.args)
    const first = await submit(3, 0)
    items[1].variant = 1
    writeJson(f.file('new.json'), plan)
    const delta = await execute('diff', {
      ...f.resume,
      plan: f.file('new.json'),
      placement: 'view1',
    })
    assert.deepEqual(delta.reused, ['img0', 'img2'])
    await execute('resolve', { ...f.resume, only: 'view1', change: delta.change })
    const second = await submit(1, 3)
    assert.notEqual(first[1], second[1])
    assert.deepEqual(second, [first[0], second[1], first[2]])
  },
)

test('Subject review metadata stays local and changes placement identity without changing the generation request', () => {
  const { content, items, plan } = setup('hero-full')
  const candidate = { contentHash: 'a'.repeat(64), sourcePixels: { width: 2400, height: 1800 } }
  plan.subjects = [{ id: 'car', invariants: ['Blue doors'] }]
  plan.style = { preset: 'editorial-photography' }
  Object.assign(items[0], { sourcePolicy: 'generate', prompt: 'A blue car', subjectIds: ['car'] })
  const task = () => makeTasks(plan, content, route)[0]
  const before = task()
  plan.subjects[0].invariants = ['Blue doors and roof']
  const after = task()
  assert.equal(before.requestHash, after.requestHash)
  assert.notEqual(
    checkCandidate(before, candidate)[0].placementHash,
    checkCandidate(after, candidate)[0].placementHash,
  )
  items[0].placements[0].crop = {
    mode: 'subject-safe',
    contentHash: candidate.contentHash,
    protectedRegions: [[0.16, 0.35, 0.1, 0.1]],
  }
  assert.throws(task, /feasible/)
})

test('Editorial Photo preflights unpictured pages and enforces full bleed with direct assets', () => {
  const { content, plan, slide } = setup('hero-full')
  const statement = structuredClone(cases.get('statement'))
  statement.data.title = ' '
  content.slides.push(statement)
  assert.throws(() => makeTasks(plan, content, route))
  content.slides.pop()
  slide.imageSlots = { 'photo.1': 'asset' }
  assert.throws(
    () =>
      createDeck(content, {
        assets: {
          resolveImageSlot: () => ({ path: 'a.png', ratio: '16:9', fitPolicy: 'contain' }),
        },
      }),
    /fit policy/,
  )
})

test('Editorial Photo uses one palette across theme, plate, native pages and storyboard', () => {
  const { content, plan, slide } = setup('hero-full')
  content.slides.push(structuredClone(cases.get('statement')))
  const colors = new Set()
  for (const [title, palette] of [
    ['New hardware', 'graphite'],
    ['公共卫生护理', 'azure'],
    ['陶艺工作室', 'clay'],
    ['绘本', 'iris'],
    ['A survey', 'saffron'],
  ]) {
    slide.data.title = title
    content.meta.photoPalette = 'auto'
    const tasks = makeTasks(plan, content, route)
    const { patch, designPlan } = createDeck(content)
    const ink = patch.ops.find((o) => o.op === 'set-theme').colors.dk1
    colors.add(ink)
    assert.equal(tasks[0].placements[0].scrim.color, ink)
    assert.ok(designPlan.layouts.every((l) => l.palette === palette))
    assert.ok(storyboard(content, tasks).every((l) => l.palette === palette))
    content.meta.photoPalette = palette
    assert.deepEqual(createDeck(content).patch, patch)
  }
  assert.equal(colors.size, 5)
  plan.style = { preset: 'editorial-photography' }
  Object.assign(plan.items[0], { sourcePolicy: 'generate', prompt: 'A study in stillness.' })
  assert.match(makeTasks(plan, content, route)[0].request.prompt, /#26241F/)
  assert.equal(plan.style.palette, undefined)
  plan.style.palette = ['ochre']
  const prompt = makeTasks(plan, content, route)[0].request.prompt
  assert.match(prompt, /ochre/)
  assert.doesNotMatch(prompt, /#26241F/)
  content.meta.photoPalette = 'unknown'
  assert.throws(() => makeTasks(plan, content, route), /photoPalette/)
  delete content.meta.photoPalette
  assert.equal(createDeck(content).patch.ops[0].colors.dk1, '26241F')
  content.meta.photoPalette = 'indigo'
  assert.equal(createDeck(content).patch.ops[0].colors.dk1, '171D40')
})
test('Editorial Photo balances bilingual and CJK titles without losing source characters', () => {
  const { slide, content } = setup('hero-split')
  for (const expected of ['夜间观测 \nNight Watch', '小鼹鼠的\n地下旅行', '季节\n更替']) {
    slide.data.title = expected.startsWith('季节') ? expected : expected.replace('\n', '')
    const { designPlan } = createDeck(content)
    assert.equal(designPlan.layouts[0].components.find((c) => c.name === 'Title').value, expected)
  }
})
test('Editorial Photo resolves statement rhythm and stable mirrored ties in slide order', () => {
  const { content, slide, plan, items } = setup('editorial-right')
  const statement = { ...cases.get('statement'), layoutId: 'auto' }
  slide.layoutId = 'auto'
  content.slides = [slide, statement, structuredClone(slide), structuredClone(statement)]
  plan.slideMap = { spread: 0, next: 2 }
  items[0].placements[0].layoutId = 'auto'
  const second = structuredClone(items[0])
  second.id = 'other'
  Object.assign(second.placements[0], { placementId: 'view2', slideKey: 'next' })
  items.unshift(second)
  const layouts = () => storyboard(content, makeTasks(plan, content, route)).map((p) => p.layout)
  assert.deepEqual(layouts(), ['editorial-left', 'statement', 'editorial-right', 'interlude'])
  plan.style = { preset: 'editorial-photography' }
  for (const item of items)
    Object.assign(item, { sourcePolicy: 'generate', prompt: 'A wide reading room.' })
  assert.deepEqual(layouts(), ['editorial-left', 'statement', 'editorial-right', 'interlude'])
  content.slides[2].layoutId = 'editorial-left'
  content.slides[3].layoutId = 'statement'
  assert.deepEqual(layouts(), ['editorial-left', 'statement', 'editorial-left', 'statement'])
})

test('directed layouts preserve safe text margins on both picture and reading spreads', () => {
  for (const id of ['hero-right', 'hero-wide', 'portrait-left', 'feature-left', 'feature-right']) {
    const { slide, content } = setup(id)
    for (const bound of [false, true]) {
      if (bound) slide.imageSlots = { 'photo.1': 'test' }
      const { patch } = createDeck(content, {
        assets: {
          resolveImageSlot: () => ({
            path: 'art.png',
            mime: 'image/png',
            ratio: '3:2',
            fitPolicy: 'cover',
          }),
        },
      })
      for (const o of patch.ops.filter((o) => o.op === 'add-text-box')) {
        const [x, y, w, h] = [o.x, o.y, o.w, o.h].map(parseFloat)
        assert.ok(Math.min(x, y, 13.333 - x - w, 7.5 - y - h) >= 0.39999, id + ' ' + o.name)
      }
    }
  }
})

test('fades preserve editable picture and title and reserve the correct side', () => {
  for (const id of ['hero-fade', 'scene-fade']) {
    const { slide, content, plan, items } = setup(id)
    plan.style = { preset: 'editorial-photography' }
    Object.assign(items[0], { sourcePolicy: 'generate', prompt: 'A glass bottle' })
    const [task] = makeTasks(plan, content, route)
    const [p] = task.placements
    assert.match(task.request.prompt, id === 'hero-fade' ? /quiet left/ : /quiet right/)
    assert.equal(p.scrim.stops.at(-1).alpha, 0)
    slide.imageSlots = { 'photo.1': 'asset' }
    const { ops } = createDeck(content, {
      assets: {
        resolveImageSlot: () => ({
          path: 'a.png',
          mime: 'image/png',
          ratio: '4:3',
          fitPolicy: 'cover',
        }),
      },
    }).patch
    const mask = ops.findIndex((o) => o.fill?.type === 'gradient')
    assert.ok(mask > ops.findIndex((o) => o.op === 'add-image'))
    assert.ok(mask < ops.findIndex((o) => o.name === 'S0_Title'))
    assert.equal(ops[mask].fill.angle, id === 'hero-fade' ? 0 : 180)
  }
})
test('magnified detail stays within protected bounds and pays the actual crop and resolution cost', () => {
  const { content, plan, items } = setup('paired-contrast')
  const contentHash = 'a'.repeat(64)
  const p = items[1].placements[0]
  p.crop = {
    mode: 'subject-safe',
    contentHash,
    focalPoint: [0.8, 0.5],
    zoom: 2,
    protectedRegions: [[0.75, 0.45, 0.12, 0.1]],
  }
  p.maxCropFraction = 0.9
  const file = { contentHash, sourcePixels: { width: 2400, height: 1800 } }
  const actual = () => checkCandidate(makeTasks(plan, content, route)[1], file)[0]
  assert.ok(actual().cropped > 0.8)
  assert.equal(actual().fit.crop.left, 0.5)
  p.minEffectivePpi = 220
  assert.throws(actual, /PPI/)
  p.minEffectivePpi = 125
  p.crop.protectedRegions.push([0, 0.4, 0.1, 0.1])
  assert.throws(actual, /feasible/)
})

test('zoom keeps the minimum subject area across both rounded crop axes', () => {
  const crop = (size, minRetention) =>
    subjectCrop(1, 1, {
      mode: 'subject-safe',
      zoom: 2,
      focalPoint: [0.9, 0.9],
      subjectBoxes: [{ rect: [0.25, 0.25, size, size], minRetention }],
    })
  const { left, top } = crop(0.2, 0.9)
  assert.ok((0.45 - left) * (0.45 - top) >= 0.04 * 0.9 - 1e-12)
  assert.throws(() => crop(0.56, 0.85), /fit|feasible/)
})

test('bound essays group short copy, preserve author breaks and fall back for dense captions', () => {
  const { slide, content } = setup('editorial-left')
  slide.imageSlots = { 'photo.1': 'img' }
  slide.data.title = '一座桥'
  slide.data.body = '沿岸穿行。'
  slide.data.captions = ['两岸']
  content.slides.push(structuredClone(cases.get('statement')))
  const resolve = () => resolvePhoto(DESIGN, content).layouts
  const part = (layout, name) => layout.components.find((c) => c.name === name)
  const [story, pause] = resolve()
  const title = part(story, 'Title'),
    body = part(story, 'Body')
  assert.ok(DESIGN.photo.styles[title.key].bold)
  assert.ok(DESIGN.photo.styles[body.key].sizePt > 18)
  assert.ok(DESIGN.photo.styles[part(story, 'Caption1').key].sizePt > 12)
  assert.ok(body.frame[1] - title.frame[1] - title.requiredHeight < 0.55)
  assert.ok(part(pause, 'Body').frame[1] < 4.85)
  slide.data.captions = ['沿岸'.repeat(17)]
  slide.data.title = '短句\n换行'
  const [dense] = resolve()
  assert.equal(part(dense, 'Caption1').key, 'caption')
  assert.equal(part(dense, 'Title').value, slide.data.title)
})

const template = json(
  skillPath('assets/deckkits/editorial-photo/examples/placeholder-content.json'),
)

test('the statement divider stays between the title and body after copy grouping', () => {
  for (const content of [sample, template]) {
    const statement = resolvePhoto(DESIGN, content).layouts.find((l) => l.layoutId === 'statement')
    const frame = (name) => statement.components.find((c) => c.name === name).frame
    const title = frame('Title')
    const divider = frame('Divider')
    assert.ok(title[1] + title[3] < divider[1])
    assert.ok(divider[1] + divider[3] < frame('Body')[1])
  }
})

test('picture templates are opt-in and never mask image bindings', () => {
  assert.deepEqual(template.slides, sample.slides)
  const content = structuredClone(sample)
  content.meta.photoMode = 'auto'
  assert.deepEqual(createDeck(content).patch, createDeck(sample).patch)
  content.meta.photoMode = 'preview'
  assert.throws(() => createDeck(content), /Unknown photoMode/)
  content.meta.photoMode = 'placeholder'
  content.slides[7].imageSlots = { 'photo.1': 'test' }
  assert.throws(() => createDeck(content), /before binding imageSlots/)
})

test('all picture templates share the bound composition and use native layout slots', () => {
  for (const [id, slide] of cases) {
    if (!slide.data.captions) continue
    const { content } = setup(id)
    const bound = structuredClone(content)
    bound.slides[0].imageSlots = Object.fromEntries(
      slide.data.captions.map((_, i) => ['photo.' + (i + 1), 'asset' + i]),
    )
    content.meta.photoMode = 'placeholder'
    const { patch, designPlan } = createDeck(content)
    const actual = designPlan.layouts[0].components
    const expected = resolvePhoto(DESIGN, bound).layouts[0].components
    assert.deepEqual(
      actual.map((c) => (c.kind === 'placeholder' ? { ...c, kind: 'image' } : c)),
      expected,
      id,
    )
    const slots = patch.ops.filter((o) => o.op === 'add-layout-placeholder')
    assert.equal(slots.length, slide.data.captions.length)
    const guides = patch.ops.filter((o) => o.op === 'set-shape' && o.shape?.placeholder === 'pic')
    assert.equal(guides.length, slots.length)
    for (const guide of guides) {
      assert.equal(guide.fill.type, 'none')
      assert.equal(guide.line.noLine, true)
    }
    assert.ok(!patch.ops.some((o) => ['add-image', 'add-placeholder'].includes(o.op)))
    for (const [i, slot] of slots.entries()) {
      assert.equal(slot.type, 'pic')
      assert.equal(slot.idx, i + 1)
      assert.deepEqual(
        [slot.x, slot.y, slot.w, slot.h].map(parseFloat),
        expected.find((c) => c.slotId === 'photo.' + slot.idx).frame,
      )
    }
  }
})

test('bundled template has 14 empty native picture placeholders above their guides', (t) => {
  const result = spawnSync(
    'xdoc',
    ['pptx', 'inspect', skillPath('assets/examples/deckkits/editorial-photo/deck.pptx'), '--json'],
    { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
  if (result.error?.code === 'ENOENT') return t.skip('xdoc unavailable')
  assert.equal(result.status, 0, result.stderr)
  const { slides } = JSON.parse(result.stdout)
  assert.equal(slides.length, 15)
  const { layouts } = resolvePhoto(DESIGN, template)
  let count = 0
  for (const [s, slide] of slides.entries()) {
    const slots = layouts[s].components.filter((c) => c.kind === 'placeholder')
    const pictures = slide.shapes.filter((o) => o.placeholder?.type === 'pic')
    assert.equal(pictures.length, slots.length)
    for (const [i, pic] of pictures.entries()) {
      count++
      assert.equal(pic.placeholder.idx, i + 1)
      assert.equal(pic.shapeType, 'placeholder')
      assert.equal(pic.fillType, 'none')
      assert.equal(pic.name, 'S' + s + '_' + slots[i].name)
      const guide = slide.shapes.find((o) => o.name === pic.name + 'Guide')
      assert.match(guide.textPreview, /^PHOTO 0[123]\s+\/\s+[\d.]+:\d+$/)
      assert.ok(slide.shapes.indexOf(guide) < slide.shapes.indexOf(pic))
      assert.deepEqual(
        ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k) => Number(pic.bbox[k])),
        slots[i].frame.map((n) => Math.round(n * 914400)),
      )
    }
  }
  assert.equal(count, 14)
})

test('all photo palettes preserve Saffron geometry, drawing order and guide typography', () => {
  const render = (photoPalette) => {
    const { patch } = createDeck({ ...template, meta: { ...template.meta, photoPalette } })
    return JSON.stringify(patch.ops, (_, value) =>
      typeof value === 'string' && /^[A-F0-9]{6}$/.test(value) ? 'COLOR' : value,
    )
  }
  const reference = render('saffron')
  for (const palette of ['iris', 'indigo', 'clay', 'azure', 'graphite']) {
    assert.equal(render(palette), reference, palette)
  }
})

test('saffron prints stay inside the slot and meet across paired and triptych gutters', () => {
  const { patch, designPlan } = createDeck({
    ...template,
    meta: { ...template.meta, photoPalette: 'saffron' },
  })
  for (const layout of designPlan.layouts) {
    const s = layout.slideIndex
    const slots = layout.components.filter((c) => c.kind === 'placeholder')
    const objects = patch.ops.filter(
      (o) => o.slide === s && ['add-shape', 'add-freeform', 'add-text-box'].includes(o.op),
    )
    const edges = new Map()
    for (const slot of slots) {
      const [x, y, w, h] = slot.frame
      const prefix = 'S' + s + '_' + slot.name
      for (const op of objects.filter((o) => o.name.startsWith(prefix))) {
        const [a, b, c, d] = [op.x, op.y, op.w, op.h].map(parseFloat)
        assert.ok(a >= x && b >= y && a + c <= x + w + 1e-6 && b + d <= y + h + 1e-6, op.name)
        if (op.op !== 'add-freeform') continue
        const key = op.name.slice(prefix.length)
        const [start, curve] = op.path.commands
        if (edges.has(key)) assert.equal(start.y, edges.get(key))
        edges.set(key, curve.y)
      }
    }
    if (slots.length > 1) {
      assert.equal(objects.filter((o) => o.name.endsWith('Sun')).length, 1)
      assert.equal(objects.filter((o) => o.op === 'add-freeform').length, slots.length * 2)
    }
  }
  assert.ok(!createDeck(sample).patch.ops.some((o) => o.op === 'add-freeform'))
})

test('registered artwork stays editable on a cover, a sequence and a table without touching the data', () => {
  const artwork = [
    {
      id: 'bench',
      tone: 'ink',
      label: '装配 Assembly',
      points: [
        [0, 700],
        [1000, 700],
        [1000, 900],
        [0, 900],
      ],
    },
    {
      id: 'gear',
      tone: 'accent',
      restsOn: 'bench',
      points: [
        [400, 700],
        [320, 500],
        [500, 250],
        [680, 500],
        [600, 700],
      ],
    },
  ]
  const slides = ['hero-split', 'panoramic-band', 'table'].map((layoutId) => {
    const slide = structuredClone(cases.get(layoutId))
    slide.data.artwork = artwork
    if (layoutId === 'table') {
      slide.layoutId = 'illustrated-table'
      slide.data.rows = slide.data.rows.slice(0, 4)
      slide.data.body = 'Verify the fixture before assembly.'
    }
    return slide
  })
  const content = { meta: { deckkit: kit }, slides }
  const { patch, designPlan } = createDeck(content)
  const paths = patch.ops.filter((op) => op.op === 'add-freeform')
  assert.equal(paths.length, 6)
  for (const op of paths) {
    const [x, y, w, h] = designPlan.layouts[op.slide].artworkRegion
    assert.ok(parseFloat(op.x) >= x && parseFloat(op.y) >= y)
    assert.ok(parseFloat(op.x) + parseFloat(op.w) <= x + w + 1e-6)
    assert.ok(parseFloat(op.y) + parseFloat(op.h) <= y + h + 1e-6)
    assert.equal(op.path.commands.at(-1).type, 'close')
  }
  assert.equal(paths[5].name, 'S2_Art_gear')
  assert.deepEqual(
    patch.ops.find((op) => op.op === 'add-table').data,
    slides[2].data.rows.map((r) => [r.item, r.start, r.duration]),
  )
  assert.ok(!patch.ops.some((op) => op.op === 'add-image'))
  assert.doesNotMatch(JSON.stringify(patch), /园林|高远|深远|平远/)
  const before = structuredClone(patch.ops)
  artwork[1].points[2][0] = 600
  const fixed = (ops) => ops.filter((op) => !op.name?.endsWith('_gear'))
  assert.deepEqual(fixed(createDeck(content).patch.ops), fixed(before))
})

test('artwork rejects unsupported regions, missed contacts, bad contours, labels and excess rows', () => {
  const sample = structuredClone(cases.get('table'))
  sample.data.rows = sample.data.rows.slice(0, 3)
  sample.data.body = 'Check support.'
  sample.layoutId = 'auto'
  sample.data.artwork = [
    {
      id: 'base',
      tone: 'line',
      points: [
        [0, 600],
        [1000, 600],
        [1000, 900],
        [0, 900],
      ],
    },
    {
      id: 'part',
      tone: 'ink',
      restsOn: 'base',
      points: [
        [400, 600],
        [500, 30],
        [600, 600],
      ],
    },
  ]
  const build = (page) => createDeck({ meta: { deckkit: kit }, slides: [page] })
  assert.equal(build(sample).designPlan.layouts[0].layoutId, 'illustrated-table')
  for (const [change, expected] of [
    [
      (s) => {
        s.layoutId = 'table'
      },
      /No layout fits/,
    ],
    [
      (s) => {
        s.imageSlots = { 'photo.1': 'x' }
      },
      /slot|unbound/,
    ],
    [
      (s, a) => {
        a[1].points[0][1] = 570
        a[1].points[2][1] = 570
      },
      /must touch/,
    ],
    [
      (s, a) => {
        a[1].points[1][0] = 1001
      },
      /maximum/,
    ],
    [
      (s, a) => {
        a[1].points[1][0] = 0.5
      },
      /integer/,
    ],
    [
      (s, a) => {
        a[0].points = [
          [0, 0],
          [1, 1],
          [2, 2],
        ]
      },
      /Degenerate/,
    ],
    [
      (s, a) => {
        a[1].id = 'base'
      },
      /Duplicate/,
    ],
    [
      (s, a) => {
        a[0].customOps = []
      },
      /unknown field/,
    ],
    [
      (s, a) => {
        a[1].label = ' '
      },
      /format/,
    ],
    [
      (s, a) => {
        a[1].label = '长'.repeat(30)
      },
      /exceeds frame/,
    ],
    [
      (s, a) => {
        a[0].label = 'A'
        a[1].label = 'B'
      },
      /Overlapping/,
    ],
    [
      (s, a) => {
        s.data.artwork = Array(41).fill(a[0])
      },
      /too many/,
    ],
    [
      (s) => {
        s.data.rows.push(s.data.rows[1], s.data.rows[2])
      },
      /four rows/,
    ],
  ]) {
    const page = structuredClone(sample)
    change(page, page.data.artwork)
    assert.throws(() => build(page), expected)
  }
  const original = structuredClone(cases.get('table'))
  assert.equal(build(original).designPlan.layouts[0].layoutId, 'table')
})

test('panoramic-dark, chart KPI anchor and statement pillars compile cleanly across palettes', () => {
  const darkStory = {
    type: 'photoStorySlide',
    layoutId: 'panoramic-dark',
    data: {
      label: '01 / Architecture',
      title: 'Dark panoramic diagram',
      body: 'High-contrast dark editorial stage for native diagrams.',
      captions: ['Dark diagram'],
      diagram: {
        kind: 'process',
        steps: ['Ingest', 'Route', 'Switch', 'Deliver'],
        branches: [
          { from: 'Route', steps: ['Reroute'], mergeTo: 'Deliver' },
          { from: 'Switch', steps: ['Audit'] },
        ],
        emphasis: ['Reroute'],
      },
    },
  }
  const chartSlide = structuredClone(cases.get('chart'))
  chartSlide.data.metric = '10.2K+'
  chartSlide.data.unit = 'Active units'
  const closingSlide = structuredClone(cases.get('statement'))
  closingSlide.layoutId = 'auto'
  closingSlide.data.pillars = [
    { title: '01 · Core', body: 'First roadmap pillar.' },
    { title: '02 · Scale', body: 'Second roadmap pillar.' },
  ]
  for (const photoPalette of ['saffron', 'azure', 'graphite']) {
    const content = {
      meta: { deckkit: kit, photoPalette },
      slides: [darkStory, chartSlide, closingSlide],
    }
    const { patch, designPlan, designCheck } = createDeck(content)
    assert.equal(designCheck.status, 'pass', photoPalette)
    assert.equal(designPlan.layouts[0].layoutId, 'panoramic-dark')
    assert.equal(designPlan.layouts[0].dark, true)
    // Two-branch process centers main track between upper branch 0 and lower branch 1.
    const yOf = (name) =>
      parseFloat(patch.ops.find((o) => o.op === 'add-shape' && o.name === name).y)
    assert.ok(yOf('S0_DiagramBranch0Step0') < yOf('S0_DiagramStep0'))
    assert.ok(yOf('S0_DiagramStep0') < yOf('S0_DiagramBranch1Step0'))
    // Chart emits value data labels and KPI anchor.
    const setChart = patch.ops.find((o) => o.op === 'set-chart' && o.slide === 1)
    assert.equal(setChart.dataLabels[0].showValue, true)
    assert.ok(patch.ops.some((o) => o.op === 'add-text-box' && o.name === 'S1_Metric'))
    // Statement with pillars never falls back to interlude even after a dark slide.
    assert.equal(designPlan.layouts[2].layoutId, 'statement')
    assert.equal(
      patch.ops.filter((o) => o.op === 'add-shape' && /^S2_PillarBg\d+$/.test(o.name)).length,
      2,
    )
  }
})
