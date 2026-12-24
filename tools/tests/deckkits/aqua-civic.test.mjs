import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/aqua-civic/aqua-civic.kit.mjs'
import {
  assertDesignContract,
  checkDesignPatch,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

const read = (file) =>
  JSON.parse(
    readFileSync(new URL('../../../pptx-nova/assets/deckkits/aqua-civic/' + file, import.meta.url)),
  )
const example = () => read('examples/content.json')
const excerpt = (...slides) => ({ meta: { deckkit: DESIGN.id, designScope: 'excerpt' }, slides })
const build = (c) => createDeck(c).patch.ops
const valid = (c) => validateDeckkitContent(c, { mode: 'delivery' })
function sample(schema, maximum) {
  if (schema.type === 'object')
    return Object.fromEntries(
      schema.required.map((k) => [k, sample(schema.properties[k], maximum)]),
    )
  if (schema.type === 'array')
    return Array.from({ length: maximum ? schema.maxItems : schema.minItems }, () =>
      sample(schema.items, maximum),
    )
  if (schema.type === 'number') return schema.minimum
  return 'Lab'
}
for (const [type, f] of Object.entries(DESIGN.aqua.families)) {
  test('aqua-civic capacity, leakage and layouts / ' + type, () => {
    const schema = read('schemas/' + type + '.schema.json')
    for (const maximum of [false, true]) {
      const data = sample(schema, maximum)
      data.title = 'Opera 剧团'
      const frames = new Set()
      for (const layoutId of Object.keys(f.variants)) {
        const c = excerpt({ type, data, layoutId }),
          report = valid(c)
        assert.equal(report.valid, true, JSON.stringify(report.errors))
        const ops = build(c)
        const text = JSON.stringify(ops)
        assert.match(text, /Opera/)
        assert.doesNotMatch(
          text,
          /Lifelines|Wetlands|River survey|North Bridge|Living Rivers|2025|Project Code U|RMB/i,
        )
        frames.add(JSON.stringify(ops.filter((o) => o.x).map((o) => [o.name, o.x, o.y, o.w, o.h])))
        assert.deepEqual(build(c), ops)
      }
      assert.equal(frames.size, Object.keys(f.variants).length)
      assert.doesNotThrow(() => build(excerpt({ type, data })))
      for (const key of schema.required) {
        const copy = structuredClone(data)
        delete copy[key]
        assert.throws(() => build(excerpt({ type, data: copy })), /missing/)
      }
      for (const [key, def] of Object.entries(schema.properties)) {
        if (def.type === 'array') {
          const copy = structuredClone(data)
          copy[key] = Array.from({ length: def.maxItems + 1 }, () => data[key][0])
          assert.throws(() => build(excerpt({ type, data: copy })), /too many/)
        }
      }
    }
  })
}
test('aqua-civic guide placement, no-image fallback and real photo replacement', () => {
  const c = example(),
    base = build(c)
  const slots = base.filter((o) => o.op === 'add-layout-placeholder')
  assert.deepEqual(
    slots.map((o) => [o.type, o.idx]),
    [
      ['pic', 1],
      ['pic', 1],
      ['pic', 2],
    ],
  )
  assert.equal(
    base.some((o) => o.op === 'add-image'),
    false,
  )
  const edge = base.find((o) => o.name === 'S0_Edge')
  assert.equal(edge.path.commands[1].type, 'cubic')
  assert.equal(edge.h, base.find((o) => o.name === 'S0_summary').y)
  const node = base.find((o) => o.name === 'S7_Node0')
  assert.equal(node.kind, 'ellipse')
  assert.equal(node.w, node.h)
  assert.equal(node.text, 'A')
  c.slides[3].layoutId = 'right'
  const other = build(c)
  assert.notEqual(
    other.find((o) => o.name === 'S3_Caption0').x,
    base.find((o) => o.name === 'S3_Caption0').x,
  )
  assert.deepEqual(
    other.filter((o) => o.text).map((o) => o.text),
    base.filter((o) => o.text).map((o) => o.text),
  )
  c.slides[3].imageSlots = { 'field.before': 'a' }
  assert.throws(() => build(c), /photoMode/)
  delete c.meta.photoMode
  assert.throws(() => build(c), /complete registered/)
  c.slides[3].imageSlots['field.after'] = 'b'
  assert.throws(() => build(c), /approved/)
  const ops = createDeck(c, {
    assets: {
      resolveImageSlot: (s, id) => ({
        ratio: '16:9',
        fitPolicy: 'cover',
        path: s.imageSlots[id] + '.png',
        mime: 'image/png',
      }),
    },
  }).patch.ops
  assert.equal(ops.filter((o) => o.op === 'add-image').length, 2)
  assert.equal(ops.filter((o) => o.op === 'set-image').length, 2)
  assert.ok(!ops.some((o) => o.op === 'add-layout-placeholder'))
  delete c.slides[3].imageSlots
  assert.ok(build(c).some((o) => o.name === 'S3_Reading0'))
})
test('aqua-civic cover title budget matches the resolved line limit', () => {
  const { maxLines } = read('schemas/aquaCoverSlide.schema.json').properties.title['x-slotBudget']
  const slide = example().slides[0]
  slide.data.title = 'Behind the\nCurtain'
  assert.equal(maxLines, 2)
  assert.doesNotThrow(() => build(excerpt(slide)))
  slide.data.title += '\nEncore'
  assert.throws(() => build(excerpt(slide)), /3 lines/)
})
test('aqua-civic rejects invalid photo bindings before asset resolution', () => {
  for (const imageSlots of [null, [], false, { 'cover.photo': '  ' }, { 'cover.photo': 1 }]) {
    const c = excerpt({ ...example().slides[0], imageSlots })
    assert.equal(valid(c).valid, false)
    assert.throws(() => build(c), /imageSlots|complete registered/)
  }
})
test('aqua-civic native evidence and single-source geometry', () => {
  const c = example(),
    ops = build(c),
    parts = c.slides[6].data.parts
  const chart = ops.find((o) => o.op === 'add-chart')
  assert.deepEqual(
    chart.data.series[0].values,
    parts.map((v) => v.value),
  )
  assert.deepEqual(
    chart.data.categories,
    parts.map((v) => v.label),
  )
  const { columns, rows } = c.slides[4].data
  assert.deepEqual(ops.find((o) => o.op === 'add-table').data, [columns, ...rows])
  const width = (ops, name) => parseFloat(ops.find((o) => o.name === name).w)
  assert.equal(width(ops, 'S2_Phase1'), 2 * width(ops, 'S2_Phase0'))
  c.slides[7].data.parts[2].value = 180
  const changed = build(c)
  assert.deepEqual(
    ops.filter((o) => o.slide !== 7),
    changed.filter((o) => o.slide !== 7),
  )
  assert.ok(Math.abs(width(changed, 'S7_Allocation2') - (11.73 * 180) / 1020) < 1e-6)
  assert.ok(changed.some((o) => o.text?.includes('180 h')))
  parts[2].value = 540
  parts[0].value = 150
  assert.equal(
    build(c).find((o) => o.op === 'set-chart').series[0].points[2].fill.color,
    DESIGN.colors.accent,
  )
})
test('aqua-civic rejects incompatible input and protects the contract', () => {
  const c = example()
  for (const [i, change, reason] of [
    [0, (d) => (d.source = '  '), /format/],
    [1, (d) => (d.title = 'W'.repeat(150)), /width|lines/],
    [2, (d) => (d.phases[0].duration = 99), /phase too short/],
    [3, (d) => (d.views[0].reading = ' '), /format/],
    [4, (d) => d.rows[0].pop(), /too few/],
    [5, (d) => (d.steps[1].unknown = 'bad'), /unknown/],
    [6, (d) => (d.parts[1].value = 0), /minimum/],
    [6, (d) => (d.parts[1].value = 1), /segment/],
    [6, (d) => (d.sources[1].value = 1), /segment/],
    [6, (d) => (d.parts[0].value = 12.5), /whole units/],
    [7, (d) => (d.parts[0].value = -3), /minimum/],
    [7, (d) => (d.parts[0].value = NaN), /finite/],
    [7, (d) => (d.unit = ''), /empty/],
  ]) {
    const slide = structuredClone(c.slides[i])
    change(slide.data)
    assert.throws(() => build(excerpt(slide)), reason)
    assert.equal(valid(excerpt(slide)).valid, false)
  }
  assert.throws(() => build(excerpt({ ...c.slides[2], layoutId: 'unknown' })), /No layout/)
  assert.throws(() => build(excerpt(...Array(3).fill(c.slides[1]))), /repeated/)
  for (const change of [
    (d) => (d.colors.blue = 'FF0000'),
    (d) => (d.fonts.body.latin = 'Impact'),
    (d) => (d.rules[0].check = 'unknown'),
    (d) => (d.aqua.styles.body.italic = true),
    (d) => delete d.aqua.styles.hero,
    (d) => (d.aqua.styles.body.lineHeight = 0),
  ]) {
    const d = structuredClone(DESIGN)
    change(d)
    assert.throws(() => assertDesignContract(d))
  }
  const patch = createDeck(c).patch
  patch.ops.find((o) => o.op === 'set-chart').view3D = {}
  assert.equal(checkDesignPatch(DESIGN, patch).status, 'fail')
  c.slides[7].data.notes[0].icon = 'map'
  assert.ok(build(c).some((o) => o.op === 'add-image' && o.name.includes('SemanticIcon')))
})
