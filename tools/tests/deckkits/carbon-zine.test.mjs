import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  DESIGN,
  createDeck,
} from '../../../pptx-nova/assets/deckkits/carbon-zine/carbon-zine.kit.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import {
  assertDesignContract,
  checkDesignPatch,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'

const read = (file) =>
  JSON.parse(
    readFileSync(
      new URL('../../../pptx-nova/assets/deckkits/carbon-zine/' + file, import.meta.url),
    ),
  )
const example = () => read('examples/content.json')
const excerpt = (...slides) => ({ meta: { deckkit: DESIGN.id, designScope: 'excerpt' }, slides })
const ops = (content) => createDeck(content).patch.ops
const build = (slide) => ops(excerpt(slide))

function specimen(s, max, path = '') {
  if (s.type === 'array') {
    const len = max ? s.maxItems : s.minItems
    return Array.from({ length: len }, (_, i) => {
      const item = specimen(s.items, max, path + '[]')
      if (path === 'points') return { ...item, label: '站' + i, value: 20 + i * 15 }
      if (path === 'parts')
        return {
          ...item,
          label: '分项 ' + i,
          value: Math.floor(100 / len) + (i === 0 ? 100 % len : 0),
        }
      if (path === 'tiers') return { ...item, count: 160 - i * 35, label: '层级 ' + i }
      if (path === 'tags') return 'TAG ' + i
      if (path === 'headers') return 'COL ' + i
      if (path === 'rows[]') return 'VAL ' + i
      return item
    })
  }
  if (s.type === 'object') {
    return Object.fromEntries(
      s.required.map((k) => [k, specimen(s.properties[k], max, path ? path + '.' + k : k)]),
    )
  }
  if (s.enum) return s.enum[max ? s.enum.length - 1 : 0]
  if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 10
  if (path.endsWith('issueStamp')) return '11'
  if (/(?:leadKpi\.value|leadValue|deltaValue|centerValue|heroValue)$/.test(path)) return '92%'
  if (/\.code$/.test(path)) return '01'
  if (/\.ref$/.test(path)) return 'P.03'
  return '深海 Lab'
}

const REF_LEAK_RE =
  /Urban Sound|Rust Belt|Rain White Noise|Market Slices|Quiet Wilds|Machine Beats|cityfield\.example|RMB 460M|3,800|217 Field/i

for (const [type, family] of Object.entries(DESIGN.carbon.families)) {
  test('carbon-zine: topic, bounds, and distinct variant geometry / ' + type, () => {
    const schema = read('schemas/' + type + '.schema.json')
    for (const max of [false, true]) {
      const data = specimen(schema, max)
      const seen = new Set()
      for (const layoutId of Object.keys(family.variants)) {
        const slide = { type, data, layoutId }
        const result = validateDeckkitContent(excerpt(slide), { mode: 'delivery' })
        assert.equal(result.valid, true, JSON.stringify(result.errors))
        const a = build(slide)
        assert.deepEqual(a, build(slide))
        assert.doesNotMatch(JSON.stringify(a), REF_LEAK_RE)
        assert.match(JSON.stringify(a), /深海/)
        // Collect actual object geometry (including freeform path coordinates for mirrored fullbleed)
        seen.add(
          JSON.stringify(
            a
              .filter((o) => o.x)
              .map((o) => [o.name, o.x, o.y, o.w, o.h, o.path?.commands?.[0]?.x ?? null]),
          ),
        )
      }
      assert.equal(seen.size, Object.keys(family.variants).length)
      assert.doesNotThrow(() => build({ type, data }))

      for (const key of schema.required) {
        const copy = structuredClone(data)
        delete copy[key]
        assert.throws(() => build({ type, data: copy }), /missing/)
        if (Array.isArray(data[key])) {
          const copyArr = structuredClone(data)
          if (max) copyArr[key].push(copyArr[key][0])
          else copyArr[key].pop()
          assert.throws(() => build({ type, data: copyArr }), /too (few|many)/)
        }
      }
      const blankField = schema.required.find((k) => schema.properties[k]?.type === 'string')
      assert.throws(() => build({ type, data: { ...data, [blankField]: '   ' } }), /invalid format/)
      assert.throws(() => build({ type, data: { ...data, extraUnused: 'x' } }), /unknown field/)
      assert.throws(() => build({ type, data, layoutId: 'nonexistent' }), /No layout/)
    }
  })
}

test('carbon-zine: data invariants, design checks, semantic icons, and picture guides', () => {
  const deck = example()
  assert.equal(deck.slides.length, 12)
  assert.equal(validateDeckkitContent(deck, { mode: 'delivery' }).valid, true)

  // Complete deck requires cover first and roadmap last
  assert.throws(
    () => createDeck({ meta: { deckkit: 'carbon-zine' }, slides: deck.slides.slice(1) }),
    /open with carbonCoverSlide/,
  )
  assert.throws(
    () => createDeck({ meta: { deckkit: 'carbon-zine' }, slides: deck.slides.slice(0, -1) }),
    /close with carbonRoadmapSlide/,
  )

  // Reject imageSlots in favor of Shape Fill on named picture rectangles
  assert.throws(() => build({ ...deck.slides[0], imageSlots: { view1: 'photo' } }), /Shape Fill/)

  // Capsule overflow must fail rather than silently drop tags
  const feature = structuredClone(deck.slides[2])
  feature.data.tags = [
    'VERY LONG TAG ONE',
    'VERY LONG TAG TWO',
    'VERY LONG TAG THREE',
    'VERY LONG TAG FOUR',
  ]
  assert.throws(() => build(feature), /combined width/)

  // Funnel monotonicity & positive counts
  const funnel = structuredClone(deck.slides[5])
  funnel.data.tiers[1].count = 200
  assert.throws(() => build(funnel), /non-increasing/)
  funnel.data.tiers[1].count = 0
  assert.throws(() => build(funnel), /minimum|positive/)

  // Chart duplicate category
  const chart = structuredClone(deck.slides[7])
  chart.data.points[1].label = chart.data.points[0].label
  assert.throws(() => build(chart), /duplicate chart category/)

  // Mix shares must total 100
  const mix = structuredClone(deck.slides[8])
  mix.data.parts[0].value = 50
  assert.throws(() => build(mix), /total 100/)

  // Ledger column mismatch rejected
  const ledger = structuredClone(deck.slides[9])
  ledger.data.rows[0].pop()
  assert.throws(() => build(ledger), /expected 5 cells/)

  // Semantic icons on process & statement slides across all registered layouts
  for (const [slideIdx, itemsKey, iconName, layouts] of [
    [6, 'steps', 'activity', ['triptych-right', 'triptych-left']],
    [10, 'notes', 'compass', ['manifesto-band', 'contrast-split']],
  ]) {
    for (const layoutId of layouts) {
      const s = { ...structuredClone(deck.slides[slideIdx]), layoutId }
      s.data[itemsKey].forEach((item) => (item.icon = iconName))
      const withIcons = build(s)
      assert.equal(withIcons.filter((o) => o.op === 'add-image').length, s.data[itemsKey].length)
    }
  }
  const badIcon = structuredClone(deck.slides[6])
  badIcon.data.steps[0].icon = 'does-not-exist'
  assert.throws(() => build(badIcon), /icon/i)

  // Design contract guards
  for (const mutate of [
    (d) => d.rules.push({ id: 'bad', check: 'missing' }),
    (d) => (d.colors.carbon = 'FFFFFF'),
    (d) => (d.fonts.display.latin = 'Georgia'),
    (d) => (d.carbon.families.carbonMixSlide.capacity.parts = [2, 5]),
    (d) =>
      (d.carbon.families.carbonCoverSlide.variants['split-right'] =
        d.carbon.families.carbonCoverSlide.variants['split-left']),
  ]) {
    const copy = structuredClone(DESIGN)
    mutate(copy)
    assert.throws(() => assertDesignContract(copy))
  }

  // Cover-only burst color is forbidden on body slides; italic/unapproved colors/banding forbidden
  const goldenPatch = createDeck(deck).patch
  for (const mutate of [
    (p) =>
      (p.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S1_Title').font.color =
        DESIGN.colors.crimson),
    (p) =>
      (p.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S1_Title').font.color =
        DESIGN.colors.magenta),
    (p) =>
      (p.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S1_Title').font.italic = true),
    (p) =>
      (p.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S1_Title').font.name =
        'Comic Sans MS'),
    (p) => (p.ops.find((o) => o.op === 'set-table').style.horizontalBanding = true),
    (p) =>
      (p.ops.find((o) => o.op === 'set-slide-background' && o.slide === 2).fill.color =
        DESIGN.colors.white),
  ]) {
    const copy = structuredClone(goldenPatch)
    mutate(copy)
    assert.equal(checkDesignPatch(DESIGN, copy).status, 'fail')
  }

  // Picture guides: placeholder mode emits transparent _Fill_ rectangles strictly after art layers
  const a = goldenPatch.ops
  assert.equal(a.filter((o) => o.op === 'add-layout-placeholder').length, 0)
  assert.equal(a.filter((o) => o.op === 'add-image').length, 0)
  const fills = a.filter((o) => o.op === 'add-shape' && o.name.includes('_Fill_'))
  assert.equal(fills.length, 20)
  for (const rect of fills) {
    const base = rect.name.split('_Fill_')[0]
    const mat = a.find((o) => o.name === base + 'Mat')
    assert.ok(mat, `Missing Mat for ${rect.name}`)
    for (const key of ['x', 'y', 'w', 'h']) assert.equal(rect[key], mat[key])
    const style = a.find((o) => o.shape?.name === rect.name)
    assert.equal(style.fill.type, 'none')
    assert.equal(style.line.noLine, true)
    assert.ok(a.indexOf(rect) > a.indexOf(mat))
  }

  // Reading mode (omitting photoMode) omits _Fill_ shapes cleanly
  const reading = structuredClone(deck)
  delete reading.meta.photoMode
  assert.ok(!ops(reading).some((o) => o.name?.includes('_Fill_')))

  // Native charts and native table preserve literal source data
  assert.equal(a.filter((o) => o.op === 'add-chart').length, 2)
  assert.deepEqual(a.find((o) => o.op === 'add-table').data, [
    deck.slides[9].data.headers,
    ...deck.slides[9].data.rows,
  ])

  // Reference image leakage check (no reference image filenames or hashes in suite)
  assert.doesNotMatch(JSON.stringify(deck), /pine-soot-pictorial|53cade985c2dbb/)
})
