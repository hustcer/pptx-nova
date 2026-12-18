import { test } from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync } from 'node:fs'
import { fixture, png, jpeg, rasterAvailable } from '../helpers/image-inputs.mjs'
import { makeTasks } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { compile, presets } from '../../../pptx-nova/scripts/lib/images/prompt.mjs'
import { decode, header } from '../../../pptx-nova/scripts/lib/images/raster.mjs'
import { measure, subjectCrop, mapPoint } from '../../../pptx-nova/scripts/lib/images/geometry.mjs'
import {
  createAssetContext,
  ASSETS_MANIFEST_SCHEMA_VERSION,
} from '../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs'

test('image plan uses actual kit inner frames, captions, locked layouts and unambiguous slide keys', (t) => {
  for (const pulse of [false, true]) {
    const { plan, content } = fixture(t, 'manual', pulse)
    const tasks = () => makeTasks(plan, content, { mode: 'host-native' })
    const p = tasks()[0].placements[0]
    assert.deepEqual(p.frame, pulse ? [8.66, 1.11, 3.83, 5.13] : [0.61, 1.58, 5.64, 4.34])
    assert.equal(p.captionOverlay, pulse)
    assert.throws(() => measure(p, { width: 640, height: 480 }), /PPI/)
    if (pulse) {
      plan.items[0].placements[0].layoutId = 'widePhoto'
      assert.throws(tasks, /feasible/)
    } else {
      content.slides.push(content.slides[0])
      assert.throws(tasks, /ambiguous/)
    }
  }
})
test('preflight rejects unsafe routing, blank intent, references, identity sources and bad slots', (t) => {
  const { plan, content } = fixture(t)
  for (const change of [
    { baseUrl: 'http://other' },
    { prompt: ' ' },
    { references: ['wind'] },
    { sourcePolicy: 'logo' },
    { placements: [{ ...plan.items[0].placements[0], slotId: 'contact.qr' }] },
  ]) {
    assert.throws(() =>
      makeTasks({ ...plan, items: [{ ...plan.items[0], ...change }] }, content, { mode: 'manual' }),
    )
  }
})
test('rendering presets compile clean scoped prompts in both languages', (t) => {
  const { plan, content } = fixture(t)
  plan.style.palette = ['#FF0000']
  assert.equal(Object.keys(presets).length, 8)
  for (const preset in presets) {
    plan.style.preset = preset
    const { request } = makeTasks(plan, content, { mode: 'host-native' })[0]
    for (const part of ['Face right', 'red', '4:3', 'HEX', 'No letters'])
      assert.ok(request.prompt.includes(part))
    assert.ok(!request.prompt.includes(content.slides[0].data.title))
    const item = { ...plan.items[0], prompt: '检修船' }
    assert.match(compile(plan, item, '4:3', [{ layoutId: 'image-right' }]), /朝左/)
    assert.throws(() => compile({ ...plan, promptLanguage: 'en' }, item, '4:3', []), /translation/)
  }
})
test('translated prompts preserve named subjects and allow only explicit internal labels', (t) => {
  const { plan, content } = fixture(t)
  const item = plan.items[0]
  plan.preserveTerms = ['Argo']
  plan.promptLanguage = 'en'
  item.prompt = '两艘 Argo 船'
  item.translations = { en: 'Two Argo vessels at dawn.' }
  item.textPolicy = 'figure-internal'
  item.allowedText = ['A', 'B']
  const make = () => makeTasks(plan, content, { mode: 'host-native' })[0]
  const first = make()
  assert.match(first.request.prompt, /Two Argo vessels/)
  assert.match(first.request.prompt, /Only these exact labels: A, B/)
  assert.equal(make().requestHash, first.requestHash)
  item.allowedText = ['A']
  assert.notEqual(make().requestHash, first.requestHash)
  item.translations.en = 'Two vessels.'
  assert.throws(make, /preserved term/)
})
test('protected crops handle impossible windows, default centers and annotation visibility', () => {
  assert.deepEqual(subjectCrop(2, 1), { left: 0.25, right: 0.25 })
  assert.deepEqual(subjectCrop(1, 2, { mode: 'focal', focalPoint: [0, 0] }), {
    top: 0,
    bottom: 0.5,
  })
  const crop = subjectCrop(2, 1, { mode: 'subject-safe', protectedRegions: [[0.7, 0.1, 0.2, 0.5]] })
  assert.deepEqual(crop, { left: 0.4, right: 0.1 })
  assert.deepEqual(mapPoint([0.4, 0.25], { x: 3, y: 2, w: 4, h: 4, crop }), [3, 3])
  assert.throws(() => mapPoint([0.1, 0.25], { crop }))
  assert.throws(() =>
    subjectCrop(2, 1, {
      mode: 'subject-safe',
      protectedRegions: [
        [0, 0, 0.2, 0.2],
        [0.8, 0.8, 0.2, 0.2],
      ],
    }),
  )
})
test('raster headers and real source dimensions preserve legacy allowlist boundaries', (t) => {
  const { file } = fixture(t)
  const entry = {
    id: 'a',
    kind: 'image',
    path: 'a.png',
    pptxUse: { sourcePixels: { width: 1376, height: 768 } },
  }
  const get = () =>
    createAssetContext(
      { schemaVersion: ASSETS_MANIFEST_SCHEMA_VERSION, entries: [entry] },
      file('manifest.json'),
    ).get('a')
  writeFileSync(file('a.png'), png(1376, 768))
  assert.equal(get().ratio, '1376:768')
  entry.pptxUse.ratio = '16:9'
  assert.throws(get, /mismatch/)
  delete entry.pptxUse.ratio
  entry.pptxUse.sourcePixels.width = 1
  assert.throws(get, /mismatch/)
  writeFileSync(file('a.png'), png(1024, 1536))
  entry.pptxUse.sourcePixels = { width: 1024, height: 1536 }
  assert.equal(get().ratio, '1024:1536')
  for (const order of [true, false])
    for (let i = 1; i <= 8; i++) assert.equal(header(jpeg(i, order)).exif, i)
  assert.throws(() => header(jpeg(9)), /EXIF/)
  const bad = jpeg(1)
  bad.writeUInt32LE(65535, 16)
  assert.throws(() => header(bad))
  assert.throws(() => header(png().subarray(0, -4)))
})
test(
  'xdoc decodes EXIF orientation 1–8 and distinguishes usable alpha from empty or opaque planes',
  { skip: !rasterAvailable },
  () => {
    for (let i = 1; i <= 8; i++) {
      const f = decode(jpeg(i), { allowNormalize: true })
      assert.equal(f.sourcePixels.width, i >= 5 ? 1 : 2)
      assert.equal(f.format, i === 1 ? 'jpeg' : 'png')
    }
    assert.throws(() => decode(jpeg(6)), /requires approved/)
    for (const mode of ['solid', 'clear', 'haze'])
      assert.throws(
        () => decode(png(32, 32, 0, mode), { transparent: true }),
        /visible and transparent/,
      )
    assert.equal(decode(png(32, 32, 0, 'partial'), { transparent: true }).format, 'png')
  },
)
