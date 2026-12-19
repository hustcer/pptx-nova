import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { fixture } from '../helpers/image-inputs.mjs'
import { writeJson } from '../helpers/common.mjs'
import { json, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
function essay(t) {
  const f = fixture(t)
  const deckkit = 'editorial-photo',
    content = { meta: { deckkit }, slides: [] },
    plan = { schemaVersion: version('plan'), deckkit, items: [], slideMap: {} }
  f.lock.deckkit.id = deckkit
  f.lock.slides = []
  for (let i = 0; i < 12; i++) {
    const type = i === 0 ? 'photoCoverSlide' : i === 4 ? 'photoStatementSlide' : 'photoStorySlide',
      id = 's' + i
    const data = { title: '工艺观察 ' + i, body: '沿杯沿看釉色的变化。', label: '窑口' }
    content.slides.push({ type, data, layoutId: 'auto' })
    f.lock.slides.push({ type, title: data.title })
    if (i === 4) continue
    data.captions = ['釉面']
    plan.slideMap[id] = i
    plan.items.push({
      id,
      purpose: data.title,
      requestRatio: '3:2',
      priority: 'required',
      sourcePolicy: 'manual',
      placements: [
        {
          slideType: type,
          slideKey: id,
          placementId: id,
          slotId: 'photo.1',
          layoutId: i === 3 ? 'editorial-right' : 'auto',
          maxCropFraction: 0.58,
          maxEmptyFraction: 0.24,
        },
      ],
    })
  }
  const args = { ...f.args, direction: 'auto', export: f.file('sequence') }
  delete args['run-dir']
  const save = () => {
    writeJson(args.plan, plan)
    writeJson(args.content, content)
    writeJson(args.lock, f.lock)
  }
  save()
  return { f, plan, content, save, args }
}
test('offline sequence plans a full narrative in slide order and freezes feasible layouts before run', async (t) => {
  const { args, f, plan, save } = essay(t)
  plan.items.reverse()
  save()
  const exportTo = (direction) => execute('plan', { ...args, direction, export: f.file(direction) })
  const result = await exportTo('auto')
  assert.equal(result.status, 'proposed')
  assert.equal(result.intent, 'craft')
  assert.equal(result.pages.length, 12)
  assert.equal(result.pages[0].suggestedShot, 'wide')
  assert.equal(result.pages[3].layoutId, 'editorial-right')
  assert.equal(result.pages[4].beat, 'pause')
  assert.ok(new Set(result.pages.map((p) => p.layoutId)).size >= 6)
  assert.ok(!existsSync(f.file('run')))
  assert.deepEqual(json(args.plan), plan)
  assert.notDeepEqual(
    (await exportTo('travel')).pages.map((p) => p.layoutId),
    result.pages.map((p) => p.layoutId),
  )
  const planned = await execute('plan', {
    ...f.args,
    plan: f.file('auto/plan.json'),
    content: f.file('auto/content.json'),
  })
  assert.equal(planned.attempts, 0)
  await assert.rejects(exportTo('auto'), /exist/i)
})

test('planning refuses incompatible input or review options before writing files', async (t) => {
  const { args, f } = essay(t)
  await assert.rejects(execute('plan', { ...args, scenes: '' }), /direction/)
  const plain = fixture(t)
  await assert.rejects(
    execute('plan', { ...plain.args, export: args.export, direction: 'auto' }),
    /Editorial Photo/,
  )
  assert.ok(!existsSync(f.file('sequence')))
})

test('sequence flags fixed loops through native pauses, respecting a deliberate echo', async (t) => {
  const { plan, save, args, content, f } = essay(t)
  content.meta.photoPalette = 'iris'
  for (const [i, item] of plan.items.entries())
    if (i) item.placements[0].layoutId = i % 2 ? 'editorial-right' : 'editorial-left'
  plan.items[5].placements[0].echoOf = 's1'
  save()
  const report = await execute('plan', args)
  assert.deepEqual(report.pages[5].warnings, ['Alternating layout loop'])
  assert.deepEqual(report.pages[6].warnings, [])
  assert.equal(report.pages[6].beat, 'echo')
  assert.equal(json(f.file('sequence/content.json')).meta.photoPalette, 'iris')
})

test('directed explanatory shots keep context outside measured subjects when width is available', async (t) => {
  const { args, plan, save } = essay(t)
  for (const item of plan.items.slice(1)) {
    const p = item.placements[0]
    p.shot = 'detail'
    p.crop = {
      mode: 'subject-safe',
      contentHash: '1'.repeat(64),
      protectedRegions: [[0.25, 0.05, 0.5, 0.85]],
    }
  }
  save()
  const { pages } = await execute('plan', { ...args, direction: 'documentary' })
  assert.equal(pages[3].layoutId, 'editorial-right')
  assert.ok(pages.some((p) => p.layoutId.startsWith('inset-')))
  for (const p of pages.slice(1))
    if (p.pictures.length && p.slide !== 4) assert.match(p.layoutId, /^(feature|inset)-/)
})

test('documentary preflight uses the opening cues while leaving real-photo review unlocked', async (t) => {
  const { content, save, args, f } = essay(t)
  content.slides[0].data.title = '门诊候诊区'
  f.lock.slides[0].title = content.slides[0].data.title
  save()
  const result = await execute('plan', { ...args, direction: 'documentary' })
  assert.equal(result.palette, 'azure')
  assert.equal(json(f.file('sequence/content.json')).meta.photoPalette, 'auto')
})

test('image-led sequences defer palette choice while respecting a pinned deck', async (t) => {
  const { args, f, content, save } = essay(t)
  const result = await execute('plan', { ...args, direction: 'images' })
  assert.equal(result.intent, 'craft')
  assert.equal(result.paletteSource, 'images')
  assert.equal(json(f.file('sequence/plan.json')).paletteSource, 'images')
  assert.equal(json(f.file('sequence/content.json')).meta.photoPalette, 'auto')
  content.meta.photoPalette = 'iris'
  save()
  await execute('plan', { ...args, direction: 'images', export: f.file('locked') })
  assert.equal(json(f.file('locked/content.json')).meta.photoPalette, 'iris')
})
