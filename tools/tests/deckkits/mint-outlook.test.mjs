import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  checkDesignPatch,
  loadDesignContract,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import {
  DESIGN,
  createDeck,
} from '../../../pptx-nova/assets/deckkits/mint-outlook/mint-outlook.kit.mjs'

const contentPath = fileURLToPath(
  new URL('../../../pptx-nova/assets/deckkits/mint-outlook/examples/content.json', import.meta.url),
)
const golden = JSON.parse(readFileSync(contentPath, 'utf8'))
const clone = (v) => structuredClone(v)

function collectVisibleStrings(patch) {
  const out = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string' && op.text.trim()) out.push(op.text)
    if (op.op === 'add-table' && Array.isArray(op.data)) {
      for (const row of op.data)
        for (const cell of row) if (typeof cell === 'string') out.push(cell)
    }
    if (op.op === 'add-chart' && op.data) {
      for (const c of op.data.categories ?? []) out.push(String(c))
      for (const s of op.data.series ?? []) if (s?.name) out.push(String(s.name))
    }
  }
  return out.join('\n')
}

test('mint-outlook design contract loads and passes golden example cleanly', () => {
  const loaded = loadDesignContract('mint-outlook')
  assert.equal(loaded.id, 'mint-outlook')
  assert.equal(loaded.outlook.family, 'mint-outlook/v1')
  assert.equal(Object.keys(loaded.outlook.families).length, 12)

  const validation = validateDeckkitContent(golden, { deckkit: 'mint-outlook', mode: 'delivery' })
  assert.equal(validation.valid, true)
  assert.deepEqual(validation.errors, [])
  assert.equal(validation.designDiversity.uniqueCompositions, 12)

  const built = createDeck(golden)
  assert.equal(built.designCheck.status, 'pass')
  assert.equal(built.designPlan.layouts.length, 12)
  assert.equal(checkDesignPatch(DESIGN, built.patch).status, 'pass')
})

test('every registered slide type builds minimal excerpt and supports two geometrically distinct layouts', () => {
  const pairs = [
    ['executive-cover', 'plate-right'],
    ['navy-mosaic', 'mint-band'],
    ['bridge-left', 'bridge-top'],
    ['chart-left', 'chart-right'],
    ['chart-right', 'chart-left'],
    ['bars-inline', 'summary-rail'],
    ['readout-rail', 'readout-band'],
    ['four-columns', 'focus-panel'],
    ['fan-left', 'fan-wide'],
    ['rule-top', 'rule-rail'],
    ['triptych-plates', 'feature-split'],
    ['gates-bottom', 'gates-right'],
  ]
  for (const [i, slide] of golden.slides.entries()) {
    const [v1, v2] = pairs[i]
    const buildVariant = (layoutId) => {
      const excerpt = {
        meta: { deckkit: 'mint-outlook', designScope: 'excerpt', photoMode: 'placeholder' },
        slides: [{ ...clone(slide), layoutId }],
      }
      const val = validateDeckkitContent(excerpt, { deckkit: 'mint-outlook', mode: 'delivery' })
      assert.equal(val.valid, true, `${slide.type}/${layoutId}: ${JSON.stringify(val.errors)}`)
      const out = createDeck(excerpt)
      assert.equal(out.designCheck.status, 'pass', `${slide.type}/${layoutId} design check`)
      return out
    }
    const a = buildVariant(v1)
    const b = buildVariant(v2)
    assert.notEqual(
      a.designPlan.layouts[0].fingerprint,
      b.designPlan.layouts[0].fingerprint,
      `${slide.type} must produce genuinely different geometry between ${v1} and ${v2}`,
    )
    assert.notDeepEqual(
      a.patch.ops.map((o) => [o.op, o.x, o.y, o.w, o.h]),
      b.patch.ops.map((o) => [o.op, o.x, o.y, o.w, o.h]),
    )
  }
})

test('optional semantic icons work on bridge drivers and fourcol pillars and preserve no-icon tables', () => {
  const noIcons = clone(golden)
  for (const dr of noIcons.slides[2].data.drivers) delete dr.icon
  for (const pl of noIcons.slides[7].data.pillars) delete pl.icon
  const withoutOut = createDeck(noIcons)
  const withOut = createDeck(golden)
  const svgOpsWith = withOut.patch.ops.filter((o) => o.op === 'add-image')
  const svgOpsWithout = withoutOut.patch.ops.filter((o) => o.op === 'add-image')
  assert.equal(svgOpsWith.length, 8)
  assert.equal(svgOpsWithout.length, 0)
  // Native tables have zero icons in both modes
  const tableSlides = [5, 8, 9, 11]
  for (const si of tableSlides) {
    assert.equal(withOut.patch.ops.filter((o) => o.slide === si && o.op === 'add-image').length, 0)
  }

  // Invalid icon name is rejected
  const badIcon = clone(golden)
  badIcon.slides[2].data.drivers[0].icon = 'definitely-not-a-tabler-icon'
  const val = validateDeckkitContent(badIcon, { deckkit: 'mint-outlook', mode: 'delivery' })
  assert.equal(val.valid, false)
})

test('pictureFill placeholder mode emits fillable rectangles and rejects imageSlots', () => {
  const withFill = createDeck(golden)
  const fillShapes = withFill.patch.ops.filter(
    (o) => o.op === 'add-shape' && /_Fill_\d+\.\d+x1$/.test(o.name ?? ''),
  )
  assert.equal(fillShapes.length, 3)

  const artMode = clone(golden)
  artMode.meta.photoMode = 'auto'
  const withoutFill = createDeck(artMode)
  assert.equal(
    withoutFill.patch.ops.filter(
      (o) => o.op === 'add-shape' && /_Fill_\d+\.\d+x1$/.test(o.name ?? ''),
    ).length,
    0,
  )

  const badSlots = clone(golden)
  badSlots.slides[10].imageSlots = { plate1: 'a1' }
  const val = validateDeckkitContent(badSlots, { deckkit: 'mint-outlook', mode: 'delivery' })
  assert.equal(val.valid, false)
})

test('content leak and reference asset regression on non-reference domain', () => {
  const alt = clone(golden)
  alt.slides[0].data.titleLine1 = '2028: Maritime Cold-Chain Logistics'
  alt.slides[0].data.titleLine2Prefix = 'From Regional Depots to '
  alt.slides[0].data.titleLine2Accent = 'Reefer Scale'
  const out = createDeck(alt)
  const allText = collectVisibleStrings(out.patch)
  for (const banned of [
    'Global Smart Manufacturing',
    'Scale-Up Window',
    'GIM-2026-OUTLOOK',
    'Global Industry Research',
    'Industrial software',
    'Automation hardware',
    'workstation ASP',
    'Manufacturing SMEs',
    'prospect-annual',
  ]) {
    assert.equal(allText.includes(banned), false, `unexpected reference leak: ${banned}`)
  }
  // Ensure no bundled reference raster images exist in kit source or patch
  assert.equal(
    out.patch.ops.some((o) => o.op === 'add-image' && o.mimeType && o.mimeType !== 'image/svg+xml'),
    false,
  )
})

test('rejects invalid inputs, blank strings, inconsistent math, and style contract violations', () => {
  // 1. Whitespace-only required string
  const blank = clone(golden)
  blank.slides[0].data.titleLine1 = '   '
  assert.equal(
    validateDeckkitContent(blank, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 2. Unreconciled waterfall total
  const badBridge = clone(golden)
  badBridge.slides[2].data.items[5].value = 9999
  assert.equal(
    validateDeckkitContent(badBridge, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 3. Non-monotonic scenario values (downside > base)
  const badScenario = clone(golden)
  badScenario.slides[8].data.downside.value = 9500
  assert.equal(
    validateDeckkitContent(badScenario, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 4. Out-of-range risk progressPct
  const badRisk = clone(golden)
  badRisk.slides[9].data.risks[0].progressPct = 140
  assert.equal(
    validateDeckkitContent(badRisk, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 5. Non-increasing execution gates
  const badGates = clone(golden)
  badGates.slides[11].data.gates[0].pos = 0.8
  badGates.slides[11].data.gates[1].pos = 0.5
  assert.equal(
    validateDeckkitContent(badGates, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 6. Complete deck without cover slide
  const noCover = clone(golden)
  noCover.slides = [golden.slides[2], golden.slides[11]]
  assert.equal(
    validateDeckkitContent(noCover, { deckkit: 'mint-outlook', mode: 'delivery' }).valid,
    false,
  )

  // 7. Style rule checker blocks italic runs, off-palette backgrounds, and vertical table borders
  const badPatch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'add-slide' },
      { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: '1EFF8F' } },
      {
        op: 'set-run',
        slide: 0,
        shape: { name: 'S0_T' },
        paragraph: 0,
        run: 0,
        font: { name: 'Inter', size: '12pt', italic: true, color: '000533' },
      },
      {
        op: 'set-table',
        slide: 0,
        shape: { name: 'S0_Tbl' },
        cells: [
          {
            row: 0,
            column: 0,
            style: { borders: { left: { color: '000533', width: '1pt' } } },
          },
        ],
      },
    ],
  }
  const checked = checkDesignPatch(DESIGN, badPatch)
  assert.equal(checked.status, 'fail')
  assert.ok(checked.issues.length >= 3)
})
