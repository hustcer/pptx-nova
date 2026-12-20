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
    ['A survey', 'indigo'],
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
  assert.match(makeTasks(plan, content, route)[0].request.prompt, /#252843/)
  assert.equal(plan.style.palette, undefined)
  plan.style.palette = ['ochre']
  const prompt = makeTasks(plan, content, route)[0].request.prompt
  assert.match(prompt, /ochre/)
  assert.doesNotMatch(prompt, /#252843/)
  content.meta.photoPalette = 'unknown'
  assert.throws(() => makeTasks(plan, content, route), /photoPalette/)
  delete content.meta.photoPalette
  assert.equal(createDeck(content).patch.ops[0].colors.dk1, '252843')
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
