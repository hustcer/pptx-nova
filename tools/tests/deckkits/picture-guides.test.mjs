import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

const kits = {
  broadside: [['image.split', 'image-right', 'image-left']],
  cartesian: [['image.editorial', 'image-left', 'image-right']],
  'midnight-pulse': [['cover.photo', 'widePhoto', 'photoRail']],
  'warm-clay': [['portrait', 'portrait', 'editorial', 'statement']],
  'editorial-forest': [['visual', 'left', 'right']],
  'paper-scholar': [['case.photo', 'portrait', 'resultFirst']],
  monochrome: [['image', 'left', 'right']],
  'teal-journal': [
    ['cover.field', 'angular', 'inset'],
    ['sample.image', 'center', 'offset'],
  ],
  'swiss-grid': [
    ['grid.1', 'quadrants'],
    ['grid.2', 'quadrants'],
    ['grid.3', 'quadrants'],
    ['grid.4', 'quadrants'],
    ['system.diagram', 'annotated', 'reversed'],
  ],
}

for (const [id, entries] of Object.entries(kits)) {
  const root = new URL(`../../../pptx-nova/assets/deckkits/${id}/`, import.meta.url)
  const { createDeck } = await import(new URL(id + '.kit.mjs', root))
  const sample = () => JSON.parse(readFileSync(new URL('examples/placeholder-content.json', root)))
  const slots = (patch) => patch.ops.filter((o) => o.op === 'add-layout-placeholder')
  test(id + ' keeps picture guides opt-in and rejects mixed bindings', () => {
    const c = sample()
    assert.equal(validateDeckkitContent(c).valid, true)
    const { patch, designPlan } = createDeck(c)
    assert.equal(slots(patch).length, entries.length)
    const pages = entries.map(([slotId]) =>
      designPlan.layouts.findIndex((l) => l.components.some((o) => o.slotId === slotId)),
    )
    assert.ok(pages.every((page) => page >= 0))
    delete c.meta.photoMode
    const plain = createDeck(c).patch
    assert.equal(slots(plain).length, 0)
    const otherPages = (p) =>
      p.ops.filter((o) => Number.isInteger(o.slide) && !pages.includes(o.slide))
    assert.deepEqual(otherPages(patch), otherPages(plain))
    const original = JSON.parse(readFileSync(new URL('examples/content.json', root)))
    assert.equal(slots(createDeck(original).patch).length, 0)
    c.meta.photoMode = 'auto'
    assert.deepEqual(createDeck(c).patch, plain)
    c.meta.photoMode = 'preview'
    assert.throws(() => createDeck(c), /photoMode/)
    c.meta.photoMode = 'placeholder'
    c.slides[pages[0]].imageSlots = { [entries[0][0]]: 'photo' }
    assert.throws(() => createDeck(c), /photoMode/)
    assert.equal(validateDeckkitContent(c).valid, false)
  })

  test(
    id + ' creates one transparent editable picture above the artwork in every composition',
    () => {
      for (const [slotId, ...variants] of entries) {
        const c = sample()
        const s = createDeck(c).designPlan.layouts.findIndex((l) =>
          l.components.some((o) => o.slotId === slotId),
        )
        const slide = c.slides[s]
        const key = ['imageLabel', 'assetLabel', 'assetCaption'].find((k) => slide.data[k])
        if (key) slide.data[key] = '茶园 Tea'
        else if (slide.data.sample?.imageCaption) slide.data.sample.imageCaption = '茶园 Tea'
        else if (slide.data.subtitle) slide.data.subtitle = '茶园 Tea'
        for (const layoutId of ['auto', ...variants]) {
          slide.layoutId = layoutId
          const { patch, designPlan } = createDeck(c)
          const layout = designPlan.layouts[s]
          if (layoutId !== 'auto') assert.equal(layout.layoutId, layoutId)
          if (id === 'cartesian') {
            const label = layout.components.find((o) => o.name === 'ImageLabel')
            assert.equal(label.path, `slides[${s}].data.imageLabel`)
            assert.equal(label.estimatedLines, 1)
            assert.ok(label.requiredHeight <= label.frame[3])
          }
          const [{ frame, idx }] = layout.components.filter((o) => o.slotId === slotId)
          const slot = slots(patch).find((o) => o.layout === `Picture ${s + 1}` && o.idx === idx)
          assert.equal(slot.type, 'pic')
          assert.equal(slot.idx, idx)
          assert.deepEqual([slot.x, slot.y, slot.w, slot.h].map(parseFloat), frame)
          const ops = patch.ops.filter((o) => o.slide === s)
          assert.ok(ops.some((o) => o.text === '茶园 Tea'))
          assert.ok(
            !ops.some(
              (o) =>
                o.op === 'add-placeholder' ||
                (o.op === 'add-image' && o.mimeType !== 'image/svg+xml'),
            ),
          )
          const empty = ops.find((o) => o.shape?.placeholder === 'pic' && o.shape.idx === idx)
          assert.equal(empty.fill.type, 'none')
          const order = ops.find((o) => o.op === 'reorder-shape' && o.shape.name === empty.name)
          assert.equal(order.placement, 'after')
          assert.equal(order.anchor.name, empty.name + 'Guide')
          const art = ops.filter((o) => o.name?.startsWith(empty.name) && o.op.startsWith('add-'))
          assert.ok(art.length >= 4)
          assert.equal(art.at(-1).name, order.anchor.name)
          const [x, y, w, h] = frame
          for (const o of art) {
            const [a, b, u, v] = [o.x, o.y, o.w, o.h].map(parseFloat)
            assert.ok(
              a >= x - 1e-6 && b >= y - 1e-6 && a + u <= x + w + 1e-6 && b + v <= y + h + 1e-6,
              o.name,
            )
            for (const point of o.path?.commands ?? [])
              for (const [key, value] of Object.entries(point))
                if (key !== 'type') assert.ok(value >= 0 && value <= 1000)
          }
        }
      }
    },
  )
}

test('picture paths reject malformed vertices and non-finite control points', async () => {
  const { drawPicture, pictureSlot } =
    await import('../../../pptx-nova/assets/deckkits/shared/picture-guides.mjs')
  const { createOps } =
    await import('../../../pptx-nova/assets/deckkits/shared/core-primitives.kit.mjs')
  const { DESIGN } = await import('../../../pptx-nova/assets/deckkits/warm-clay/warm-clay.kit.mjs')
  for (const point of [
    [1, 2, 3, 4],
    [0, 0, NaN, 500, 600, 700],
  ]) {
    const slot = pictureSlot('portrait', [1, 1, 2, 2], 'paper', 'ink', [
      ['Curve', 'clay', 'path', [0, 0], point],
    ])
    assert.throws(() => drawPicture(createOps(), DESIGN, 0, slot), /invalid picture path point 1/)
  }
})
