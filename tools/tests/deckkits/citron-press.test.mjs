import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/citron-press/citron-press.kit.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

const ROOT = resolve(import.meta.dirname, '../../..')
const GOLDEN = JSON.parse(
  readFileSync(
    resolve(ROOT, 'pptx-nova/assets/deckkits/citron-press/examples/content.json'),
    'utf8',
  ),
)

const ALT_LAYOUT = {
  citronCoverSlide: 'split-left',
  citronIndexSlide: 'grid-2x3',
  citronMetricSlide: 'photo-left',
  citronIntervalSlide: 'insight-left',
  citronCasebookSlide: 'rows-split',
  citronChartSlide: 'chart-right',
  citronMixSlide: 'ring-right',
  citronVoicesSlide: 'quote-right',
  citronLedgerSlide: 'ledger-rail',
  citronTimelineSlide: 'waves-staged',
  citronPlaybookSlide: 'band-top',
  citronOutlookSlide: 'panel-right',
}

function collectEmittedStrings(patch) {
  const out = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string') out.push(op.text)
    if (Array.isArray(op.data)) {
      for (const row of op.data) if (Array.isArray(row)) out.push(...row.map(String))
    }
    if (op.data && typeof op.data === 'object' && !Array.isArray(op.data)) {
      if (Array.isArray(op.data.categories)) out.push(...op.data.categories.map(String))
      for (const s of op.data.series ?? []) if (typeof s.name === 'string') out.push(s.name)
    }
  }
  return out
}

test('citron-press: golden content passes delivery validation and builds cleanly', () => {
  const v = validateDeckkitContent(GOLDEN, { deckkit: 'citron-press', mode: 'delivery' })
  assert.equal(v.valid, true, JSON.stringify(v.errors))
  const out = createDeck(GOLDEN)
  assert.equal(out.designCheck.status, 'pass', JSON.stringify(out.designCheck.issues))
  assert.equal(out.designPlan.layouts.length, 12)
  // Verify 7 editable pictureFill rectangles in placeholder mode (slides 1, 3, 5x3, 8, 12)
  const fills = out.patch.ops.filter(
    (op) => op.op === 'add-shape' && /^S\d+_Picture\d+_Fill_/.test(op.name ?? ''),
  )
  assert.equal(fills.length, 7)
  // Verify zero table icons and zero banding on ledger slide
  const tableOp = out.patch.ops.find((op) => op.op === 'set-table')
  assert.ok(tableOp)
  assert.equal(tableOp.style.horizontalBanding, false)
  assert.equal(tableOp.style.verticalBanding, false)
  const ledgerIcons = out.patch.ops.filter((op) => op.slide === 8 && op.op === 'add-image')
  assert.equal(ledgerIcons.length, 0)
})

test('citron-press: every registered slide type builds with minimal valid excerpt input', () => {
  for (const slide of GOLDEN.slides) {
    const excerpt = {
      meta: { deckkit: 'citron-press', designScope: 'excerpt' },
      slides: [{ type: slide.type, data: structuredClone(slide.data) }],
    }
    // Strip optional fields to test minimal valid input
    delete excerpt.slides[0].data.accent
    delete excerpt.slides[0].data.folioCode
    delete excerpt.slides[0].data.highlightRow
    delete excerpt.slides[0].data.labels
    if (excerpt.slides[0].data.waves)
      excerpt.slides[0].data.waves.forEach((w) => {
        delete w.icon
        delete w.focus
      })
    if (excerpt.slides[0].data.pillars)
      excerpt.slides[0].data.pillars.forEach((p) => {
        delete p.icon
      })
    if (excerpt.slides[0].data.blocks)
      excerpt.slides[0].data.blocks.forEach((b) => {
        delete b.focus
      })

    const v = validateDeckkitContent(excerpt, { deckkit: 'citron-press', mode: 'delivery' })
    assert.equal(
      v.valid,
      true,
      `${slide.type} failed minimal validation: ${JSON.stringify(v.errors)}`,
    )
    const out = createDeck(excerpt)
    assert.equal(out.designCheck.status, 'pass', `${slide.type} designCheck failed`)
    // auto photoMode emits zero _Fill_ placeholder shells
    const fills = out.patch.ops.filter(
      (op) => op.op === 'add-shape' && /^S\d+_Picture\d+_Fill_/.test(op.name ?? ''),
    )
    assert.equal(fills.length, 0, `${slide.type} should emit no _Fill_ rectangle in auto photoMode`)
  }
})

test('citron-press: all 12 roles produce genuinely distinct geometry across their 2 registered layouts', () => {
  for (const slide of GOLDEN.slides) {
    const primary = createDeck({
      meta: { deckkit: 'citron-press', designScope: 'excerpt' },
      slides: [slide],
    })
    const alt = createDeck({
      meta: { deckkit: 'citron-press', designScope: 'excerpt' },
      slides: [{ ...slide, layoutId: ALT_LAYOUT[slide.type] }],
    })
    assert.equal(alt.designCheck.status, 'pass', `${slide.type} alt layout designCheck failed`)
    assert.notEqual(
      primary.designPlan.layouts[0].layoutId,
      alt.designPlan.layouts[0].layoutId,
      `${slide.type} layoutId should differ`,
    )
    assert.notEqual(
      primary.designPlan.layouts[0].fingerprint,
      alt.designPlan.layouts[0].fingerprint,
      `${slide.type} geometry fingerprint must differ`,
    )
    const primaryFrames = primary.designPlan.objects.map((o) => o.frame.join(',')).join('|')
    const altFrames = alt.designPlan.objects.map((o) => o.frame.join(',')).join('|')
    assert.notEqual(primaryFrames, altFrames, `${slide.type} emitted object frames must differ`)
  }
})

test('citron-press: non-reference maritime theme emits zero leaked reference or golden strings', () => {
  const maritime = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [
      {
        type: 'citronCoverSlide',
        data: {
          kicker: 'NORTH SEA PORT AUDIT',
          titleLine1: 'FREIGHT',
          titleLine2: 'FROM PORT',
          titleAccent: 'TELEMETRY',
          subtitle: 'Schedule shore power before vessels dock.',
          colophon: 'NORDIC MARITIME BRIEF',
          scopeLine: 'Synthetic port sample · 9 docks',
          badge: '140 SHIPS',
        },
      },
      {
        type: 'citronCasebookSlide',
        data: {
          tab: 'TERMINAL CASES',
          labels: { action: 'Intervention', evidence: 'Measured Lift', takeaway: 'Rule' },
          title: 'Two Cold-Chain Terminals Prove Automated Plugs',
          subtitle: 'Custom labels replace default field headers.',
          cases: [
            {
              title: 'Bergen North',
              tag: 'SHORE PLUG',
              action: 'Pre-cool berth bays four hours prior to arrival.',
              evidence: 'Cut diesel idle 38% across 600 containers.',
              takeaway: 'Berth scheduling beats extra generators.',
            },
            {
              title: 'Aarhus East',
              tag: 'SENSOR MESH',
              action: 'Stream pallet temperatures to dock supervisors.',
              evidence: 'Spoilage fell to 0.4% over Q3.',
              takeaway: 'Live alerts prevent excursion cascades.',
            },
          ],
          footer: 'Nordic Maritime Brief',
        },
      },
      {
        type: 'citronChartSlide',
        data: {
          tab: 'SIGNED DELTA',
          title: 'Signed Thermal Excursion Delta Across Ports',
          subtitle: 'Negative, zero, and positive percentage-point shifts.',
          kind: 'bar',
          seriesName: 'Variance (pp)',
          points: [
            { label: 'Bergen', value: -1.4 },
            { label: 'Aarhus', value: 0 },
            { label: 'Rotterdam', value: 4.6 },
          ],
          railBadge: 'DELTA',
          railKpi: '-42%',
          railSummary: 'Automated berths cut excursions across sampled terminals.',
          notes: [
            { tag: 'ZERO', body: 'Aarhus remains at exact zero baseline.' },
            { tag: 'SIGNED', body: 'Bergen shows negative excursion reduction.' },
          ],
          source: 'Source: Synthetic maritime telemetry, Q4 2026.',
          footer: 'Nordic Maritime Brief',
        },
      },
    ],
  }
  const v = validateDeckkitContent(maritime, { deckkit: 'citron-press', mode: 'delivery' })
  assert.equal(v.valid, true, JSON.stringify(v.errors))
  const { patch, designCheck } = createDeck(maritime)
  assert.equal(designCheck.status, 'pass')
  const texts = collectEmittedStrings(patch).join('\n')
  assert.ok(texts.includes('Intervention |'), 'custom casebook labels should render')
  assert.ok(texts.includes('Bergen North'))
  assert.ok(texts.includes('Variance (pp)'))
  const forbidden = [
    'Farshore Observatory',
    'Habitat Commerce',
    'Urban Third Places',
    'North Isle',
    'Rooftop Farm',
    'Midnight Museum',
    'Shen Qiwu',
    'Citron Almanac',
    'Lantern Room',
    'Courtyard Press',
    'Zine Archive',
    'Lin Mei',
  ]
  for (const term of forbidden) {
    assert.ok(!texts.includes(term), `Leaked term found in non-reference output: ${term}`)
  }
})

test('citron-press: semantic icons replace Voices squares and inset Timeline titles cleanly', () => {
  const voicesWithIcons = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [GOLDEN.slides[7]],
  }
  const voicesWithoutIcons = structuredClone(voicesWithIcons)
  voicesWithoutIcons.slides[0].data.pillars.forEach((p) => delete p.icon)

  const withRes = createDeck(voicesWithIcons)
  const withoutRes = createDeck(voicesWithoutIcons)
  assert.equal(withRes.designCheck.status, 'pass')
  assert.equal(withoutRes.designCheck.status, 'pass')
  // With icons: Sq0..2 replaced by 3 SVG semantic icons
  assert.equal(
    withRes.patch.ops.filter((op) => op.op === 'add-image' && /SemanticIcon/.test(op.name)).length,
    3,
  )
  assert.equal(
    withRes.patch.ops.filter((op) => op.op === 'add-shape' && /^S0_Sq\d+$/.test(op.name ?? ''))
      .length,
    0,
  )
  // Without icons: Sq0..2 preserved and 0 SVG icons emitted
  assert.equal(
    withoutRes.patch.ops.filter((op) => op.op === 'add-shape' && /^S0_Sq\d+$/.test(op.name ?? ''))
      .length,
    3,
  )
  assert.equal(withoutRes.patch.ops.filter((op) => op.op === 'add-image').length, 0)
})

test('citron-press: proportional interval widths derive strictly from numeric weights', () => {
  const res = createDeck({
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [GOLDEN.slides[3]],
  })
  const blocks = [0, 1, 2, 3].map((i) =>
    res.patch.ops.find((op) => op.op === 'add-shape' && op.name === `S0_Block${i}`),
  )
  const ws = blocks.map((b) => parseFloat(b.w))
  // Golden weights are [3, 6, 3, 4] -> block 1 must be exact 2x block 0
  assert.ok(Math.abs(ws[1] / ws[0] - 2.0) < 0.005, `expected 2:1 ratio, got ${ws[1] / ws[0]}`)
  assert.ok(Math.abs(ws[3] / ws[0] - 4 / 3) < 0.005, `expected 4:3 ratio, got ${ws[3] / ws[0]}`)
})

test('citron-press: rejects invalid inputs, whitespace-only strings, imageSlots, and bad domain rules', () => {
  // 1. Complete deck missing cover/outlook
  const badComplete = {
    meta: { deckkit: 'citron-press' },
    slides: [GOLDEN.slides[1], GOLDEN.slides[2]],
  }
  assert.equal(
    validateDeckkitContent(badComplete, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 2. Whitespace-only required text rejected
  const blankTitle = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [
      {
        ...structuredClone(GOLDEN.slides[1]),
        data: { ...structuredClone(GOLDEN.slides[1].data), title: '   ' },
      },
    ],
  }
  assert.equal(
    validateDeckkitContent(blankTitle, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 3. Mix shares not totaling 100
  const badMix = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [structuredClone(GOLDEN.slides[6])],
  }
  badMix.slides[0].data.parts[0].value = 50
  assert.equal(
    validateDeckkitContent(badMix, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 4. Multiple focused interval blocks rejected
  const badFocus = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [structuredClone(GOLDEN.slides[3])],
  }
  badFocus.slides[0].data.blocks[0].focus = true
  assert.equal(
    validateDeckkitContent(badFocus, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 5. Ledger column mismatch rejected
  const badLedger = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [structuredClone(GOLDEN.slides[8])],
  }
  badLedger.slides[0].data.rows[0].pop()
  assert.equal(
    validateDeckkitContent(badLedger, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 6. Invalid semantic icon name rejected
  const badIcon = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [structuredClone(GOLDEN.slides[9])],
  }
  badIcon.slides[0].data.waves[0].icon = 'nonexistent-tabler-xyz'
  assert.equal(
    validateDeckkitContent(badIcon, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 7. imageSlots rejected (kit uses Shape Fill on named rectangles)
  const withSlots = {
    meta: { deckkit: 'citron-press', designScope: 'excerpt' },
    slides: [{ ...structuredClone(GOLDEN.slides[0]), imageSlots: { hero: 'img1' } }],
  }
  assert.equal(
    validateDeckkitContent(withSlots, { deckkit: 'citron-press', mode: 'delivery' }).valid,
    false,
  )

  // 8. Reference image leak check on kit source files
  const kitFiles = [
    'citron-press.kit.mjs',
    'components.mjs',
    'layouts.mjs',
    'registry.mjs',
    'design.json',
    'examples/content.json',
  ]
  for (const f of kitFiles) {
    const src = readFileSync(resolve(ROOT, 'pptx-nova/assets/deckkits/citron-press', f), 'utf8')
    assert.ok(
      !src.includes('silk-yellow-magazine.jpg'),
      `${f} must not reference source image path`,
    )
    assert.ok(
      !src.includes('ff7de52a36f0489fcb2146f3744d1870'),
      `${f} must not embed source image hash`,
    )
  }
  assert.equal(DESIGN.id, 'citron-press')
})
