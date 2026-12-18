import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { skillPath, writeJson } from '../helpers/common.mjs'
import { createDeck } from '../../../pptx-nova/assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { makeTasks, checkCandidate } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { storyboard } from '../../../pptx-nova/scripts/lib/images/storyboard.mjs'
import { version, json, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { verifyInputs } from '../../../pptx-nova/scripts/lib/images/binding.mjs'

const kit = 'editorial-photo'
const sample = json(skillPath('assets/deckkits/editorial-photo/examples/content.json'))
const cases = new Map(sample.slides.map((s) => [s.layoutId, s]))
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
