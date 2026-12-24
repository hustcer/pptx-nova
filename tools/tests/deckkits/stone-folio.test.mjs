import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DESIGN,
  createDeck,
} from '../../../pptx-nova/assets/deckkits/stone-folio/stone-folio.kit.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import {
  assertDesignContract,
  checkDesignPatch,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'

const read = (file) =>
  JSON.parse(
    readFileSync(
      new URL('../../../pptx-nova/assets/deckkits/stone-folio/' + file, import.meta.url),
    ),
  )
const example = () => read('examples/content.json')
const excerpt = (...slides) => ({ meta: { deckkit: DESIGN.id, designScope: 'excerpt' }, slides })
const ops = (content) => createDeck(content).patch.ops
const build = (slide) => ops(excerpt(slide))
function specimen(s, max) {
  if (s.type === 'array')
    return Array.from({ length: max ? s.maxItems : s.minItems }, () => specimen(s.items, max))
  if (s.type === 'object')
    return Object.fromEntries(s.required.map((k) => [k, specimen(s.properties[k], max)]))
  return s.type === 'number' ? s.minimum : '实验 Lab'
}
for (const [type, family] of Object.entries(DESIGN.folio.families)) {
  test('stone-folio: topic, bounds and explicit geometry / ' + type, () => {
    const schema = read('schemas/' + type + '.schema.json')
    for (const max of [false, true]) {
      const data = specimen(schema, max)
      for (const g of data.groups ?? [data])
        g.points?.forEach((p, i) => {
          p.label = '站' + i
          p.value = (max ? [50, 30, 20] : [60, 40])[i]
        })
      if (data.part) data.rest = 'Other'
      const seen = new Set()
      for (const layoutId of Object.keys(family.variants)) {
        const slide = { type, data, layoutId },
          result = validateDeckkitContent(excerpt(slide), { mode: 'delivery' })
        assert.equal(result.valid, true, JSON.stringify(result.errors))
        const a = build(slide)
        assert.deepEqual(a, build(slide))
        assert.doesNotMatch(
          JSON.stringify(a),
          /Qilan|Eastern Scent|North Hall|July|2025|RMB|library/i,
        )
        assert.match(JSON.stringify(a), /实验/)
        seen.add(JSON.stringify(a.filter((o) => o.x).map((o) => [o.x, o.y, o.w, o.h])))
      }
      assert.equal(seen.size, Object.keys(family.variants).length)
      assert.doesNotThrow(() => build({ type, data }))
      for (const key of schema.required) {
        const copy = structuredClone(data)
        delete copy[key]
        assert.throws(() => build({ type, data: copy }), /missing/)
        if (Array.isArray(data[key])) {
          const a = structuredClone(data)
          if (max) a[key].push(a[key][0])
          else a[key].pop()
          assert.throws(() => build({ type, data: a }), /too (few|many)/)
        }
      }
      assert.throws(() => build({ type, data: { ...data, title: '   ' } }), /invalid format/)
      assert.throws(() => build({ type, data: { ...data, unused: 'x' } }), /unknown field/)
      assert.throws(() => build({ type, data, layoutId: 'unknown' }), /No layout/)
    }
  })
}
test('stone-folio: content capacity and design invariants', () => {
  const [cover, thesis, timeline, mix, trend, , pair, table, plan] = example().slides
  cover.data.title = 'A long architectural survey of the city and its new schools'
  assert.throws(() => build({ ...cover, layoutId: 'fold' }), /exceed/)
  assert.equal(createDeck(excerpt(cover)).designPlan.layouts[0].layoutId, 'panorama')
  assert.throws(() => ops(excerpt(thesis, thesis, thesis)), /repeated/)
  assert.throws(() => build({ ...cover, imageSlots: { view0: 'ignored' } }), /Shape Fill/)
  for (const n of [0, -1, 1.1, Infinity, 100000]) {
    trend.data.points[0].value = n
    assert.throws(() => build(trend), /minimum|maximum|whole|finite/)
  }
  mix.data.groups[0].points[0].value = 47
  assert.throws(() => build(mix), /total 100/)
  pair.data.before = '一'.repeat(20)
  assert.throws(() => build(pair), /exceed/)
  table.data.rows[0].pop()
  assert.throws(() => build(table), /too few/)
  timeline.data.steps[0].date = 'Too many words in a date'
  assert.throws(() => build(timeline), /exceed/)
  plan.data.actions[0].icon = 'tool'
  assert.equal(build(plan).filter((o) => o.op === 'add-image').length, 1)
  for (const change of [
    (d) => d.rules.push({ id: 'bad', check: 'missing' }),
    (d) => (d.colors.gold = '000000'),
    (d) => (d.fonts.body.latin = 'Georgia'),
    (d) => (d.folio.families.folioMixSlide.capacity.groups = [2, 3]),
    (d) => (d.folio.families.folioDriversSlide.capacity['groups[].points'] = [2, 4]),
    (d) => (d.folio.families.folioAuditSlide.capacity['rows[]'] = [4, 5]),
    (d) => delete d.folio.families.folioAuditSlide.capacity.headers,
    (d) =>
      (d.folio.families.folioCoverSlide.variants.panorama =
        d.folio.families.folioCoverSlide.variants.fold),
  ]) {
    const d = structuredClone(DESIGN)
    change(d)
    assert.throws(() => assertDesignContract(d))
  }
  for (const change of [
    { color: DESIGN.colors.gold },
    { name: 'Unknown' },
    { italic: true },
    { color: 'FF0000' },
  ]) {
    const patch = createDeck(example()).patch
    Object.assign(
      patch.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S1_Title').font,
      change,
    )
    assert.equal(checkDesignPatch(DESIGN, patch).status, 'fail')
  }
})
test('stone-folio: guide stacking, reading mode and aligned source series', () => {
  const c = example(),
    a = ops(c)
  assert.equal(a.filter((o) => o.op === 'add-layout-placeholder').length, 0)
  assert.equal(a.filter((o) => o.op === 'add-image').length, 0)
  const frames = a.filter((o) => o.op === 'add-shape' && o.name.includes('_Fill_'))
  assert.equal(frames.length, 9)
  for (const rect of frames) {
    const mat = a.find((o) => o.name === rect.name.split('_Fill_')[0] + 'Mat')
    assert.equal(rect.kind, 'rectangle')
    for (const key of ['x', 'y', 'w', 'h']) assert.equal(rect[key], mat[key])
    const style = a.find((o) => o.shape?.name === rect.name)
    assert.equal(style.fill.type, 'none')
    assert.equal(style.line.noLine, true)
    assert.ok(a.indexOf(rect) > a.indexOf(mat))
  }
  const layer = (name) => a.findIndex((o) => o.name === name)
  assert.ok(
    layer('S0_Picture1Mat') < layer('S0_Picture1Flame') &&
      layer('S0_Picture1Flame') < layer('S0_Picture1Basin') &&
      layer('S0_Picture1Basin') < layer('S0_Picture1_Fill_0.66x1') &&
      layer('S0_Picture1_Fill_0.66x1') < layer('S0_Fold'),
  )
  assert.ok(!a.some((o) => /Vault|Lamp/.test(o.name ?? '')))
  // Film strip runs full-bleed with top-right page number, caption above value,
  // continuous waves across panels, single center flame, and gold tick on the last step.
  assert.equal(a.filter((o) => /^S2_Picture\d+Flame$/.test(o.name ?? '')).length, 1)
  assert.ok(a.some((o) => o.name === 'S2_Picture3Flame'))
  assert.ok(layer('S2_Picture3Core') < layer('S2_Picture3Basin'))
  assert.ok(!a.some((o) => /^S2_Base\d+$/.test(o.name ?? '')))
  assert.ok(parseFloat(a.find((o) => o.name === 'S2_Page').y) < 1)
  assert.ok(
    parseFloat(a.find((o) => o.name === 'S2_Detail0').y) <
      parseFloat(a.find((o) => o.name === 'S2_Result0').y),
  )
  // Ambient scenes (pair, plan) keep full-width text clear of focal flames.
  assert.ok(!a.some((o) => /^S[68]_Picture\d+Flame$/.test(o.name ?? '')))
  assert.equal(a.filter((o) => o.op === 'add-chart').length, 8)
  assert.deepEqual(a.find((o) => o.op === 'add-table').data, [
    c.slides[7].data.headers,
    ...c.slides[7].data.rows,
  ])
  delete c.meta.photoMode
  assert.ok(!ops(c).some((o) => o.op === 'add-layout-placeholder' || o.name?.includes('_Fill_')))
  const trend = c.slides[4]
  trend.data.points[1].share = 0
  const changed = build(trend)
  assert.deepEqual(changed.find((o) => o.name === 'S0_Share1').data.series[0].values, [0, 100])
  assert.ok(changed.some((o) => o.text === '0% Repeat'))
  const columns = changed.find((o) => o.name === 'S0_Volume')
  for (const [i, p] of trend.data.points.entries()) {
    const ring = changed.find((o) => o.name === 'S0_Share' + i)
    assert.ok(
      Math.abs(
        parseFloat(ring.x) +
          parseFloat(ring.w) / 2 -
          parseFloat(columns.x) -
          ((i + 0.5) * parseFloat(columns.w)) / 3,
      ) < 0.001,
    )
    assert.equal(columns.data.series[0].values[i], p.value)
  }
})
