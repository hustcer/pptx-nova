import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/ivory-yearbook/ivory-yearbook.kit.mjs'
import { checkDesignPatch } from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

const KIT_DIR = resolve('pptx-nova/assets/deckkits/ivory-yearbook')
const GOLDEN = JSON.parse(readFileSync(resolve(KIT_DIR, 'examples/content.json'), 'utf8'))

function extractAllVisibleText(patch) {
  const out = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string') out.push(op.text)
    if (op.op === 'add-table' && Array.isArray(op.data)) {
      for (const row of op.data)
        for (const cell of row) if (typeof cell === 'string') out.push(cell)
    }
    if (op.op === 'add-chart' && op.data) {
      for (const cat of op.data.categories ?? []) out.push(String(cat))
      for (const sr of op.data.series ?? []) {
        if (sr.name) out.push(String(sr.name))
      }
    }
  }
  return out.join('\n')
}

test('ivory-yearbook golden example validates, builds cleanly, and passes designCheck', () => {
  const report = validateDeckkitContent(GOLDEN, { deckkit: 'ivory-yearbook', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const res = createDeck(GOLDEN)
  assert.equal(res.designCheck.status, 'pass', JSON.stringify(res.designCheck.issues))
  assert.equal(res.patch.ops.filter((o) => o.op === 'add-slide').length, 12)
  // Editable pictureFill transparent rectangles exist on Cover (slide 0) and Spotlight (slide 10)
  const fills = res.patch.ops.filter(
    (o) => o.op === 'add-shape' && /_Picture\d+_Fill_/.test(o.name ?? ''),
  )
  assert.equal(fills.length, 4, 'Expected 1 cover plate + 3 spotlight pictureFill plates')
  // Zero bundled bitmaps / icons when icons omitted
  assert.equal(res.patch.ops.filter((o) => o.op === 'add-image').length, 0)
  // Native charts (2 on slide 1 + 1 on slide 2) and native tables (1 on slide 4 + 1 on slide 11)
  assert.equal(res.patch.ops.filter((o) => o.op === 'add-chart').length, 3)
  assert.equal(res.patch.ops.filter((o) => o.op === 'add-table').length, 2)
})

test('ivory-yearbook supports all 24 registered layouts with distinct geometries for the same content', () => {
  for (const slide of GOLDEN.slides) {
    const family = DESIGN.yearbook.families[slide.type]
    const layoutIds = Object.keys(family.variants)
    assert.equal(layoutIds.length, 2, `${slide.type} should have 2 registered layouts`)
    const plans = layoutIds.map((layoutId) => {
      const content = {
        meta: { deckkit: 'ivory-yearbook', photoMode: 'placeholder', designScope: 'excerpt' },
        slides: [{ type: slide.type, layoutId, data: slide.data }],
      }
      const v = validateDeckkitContent(content, { deckkit: 'ivory-yearbook', mode: 'delivery' })
      assert.equal(v.valid, true, `${slide.type}/${layoutId}: ${JSON.stringify(v.errors)}`)
      const built = createDeck(content)
      assert.equal(built.designCheck.status, 'pass', `${slide.type}/${layoutId} designCheck failed`)
      return built
    })
    assert.notEqual(
      plans[0].designPlan.layouts[0].fingerprint,
      plans[1].designPlan.layouts[0].fingerprint,
      `${slide.type}: alternate layouts must differ in real geometry`,
    )
    assert.notEqual(
      JSON.stringify(plans[0].patch.ops),
      JSON.stringify(plans[1].patch.ops),
      `${slide.type}: alternate layouts must emit distinct operations`,
    )
  }
})

test('ivory-yearbook cross-domain content renders cleanly with zero reference or golden leakage', () => {
  const crossDomain = {
    meta: { deckkit: 'ivory-yearbook', photoMode: 'placeholder', designScope: 'complete' },
    slides: [
      {
        type: 'yearbookCoverSlide',
        data: {
          accent: 'gold',
          headerBar: 'HARVEST COLD-CHAIN INSTITUTE  /  COLD-2026-V1  /  ANNUAL LOGISTICS REVIEW',
          eyebrow: '01_COLD_CHAIN  /  TEMPERATURE-CONTROLLED AGRI-LOGISTICS · 冷链物流年报',
          title: '2026 COLD-CHAIN\nLOGISTICS YEARBOOK',
          epigraph: '“Fresher Loads. Tighter Hubs.”',
          scope:
            'Scope: Global refrigerated warehouse capacity, reefer fleets, and spoilage metrics',
          coverage:
            'Coverage: summary · warehouse base · mode mix · hubs · bottlenecks · risks · plan',
          thesis:
            'Pre-cooling + IoT sensors / Dock dwell → net yield / Book reefer capacity pre-Q3',
          chapters: [
            { num: '01', label: 'Summary' },
            { num: '02', label: 'Hubs' },
            { num: '03', label: 'Mix' },
            { num: '04', label: 'Corridors' },
            { num: '05', label: 'Plan' },
          ],
          footer: 'Harvest Cold-Chain Institute · Synthetic Cross-Domain Audit · 2026',
        },
      },
      {
        type: 'yearbookRankingSlide',
        data: {
          accent: 'lilac',
          eyebrow: 'REGIONAL HUBS',
          title: 'Coastal ports lead tonnage; inland hubs post higher pallet yield',
          scope: 'Scope: YE2025 pallet volume and annual cold-storage revenue (synthetic audit)',
          headers: [
            'Hub Cluster',
            'Pallets (k)',
            'Storage rev. ($m)',
            'Rev./pallet ($10) · rank',
            'Share',
          ],
          rows: [
            {
              entity: 'Delta Ports',
              col1: '820',
              col2: '142',
              rankValue: 17.3,
              rankDisplay: '17.3',
              share: '46%',
              focus: false,
            },
            {
              entity: 'Central Basin',
              col1: '510',
              col2: '98',
              rankValue: 19.2,
              rankDisplay: '19.2',
              share: '31%',
              focus: false,
            },
            {
              entity: 'Highland Hub',
              col1: '240',
              col2: '71',
              rankValue: 29.6,
              rankDisplay: '29.6',
              share: '23%',
              focus: true,
            },
          ],
          note: 'Note: Highland Hub holds 15% of pallet volume yet leads annual revenue per pallet.',
          drivers: 'Drivers: pre-cooling speed · customs clearance · reefer backhaul.',
          takeaway: 'Prioritize cold-storage expansion by',
          takeawayHighlight: 'pallet margin',
          takeawayAfter: ', not raw volume.',
          source: 'Source: Harvest Cold-Chain Institute synthetic audit dataset (2026)',
        },
      },
      {
        type: 'yearbookDecisionSlide',
        data: {
          accent: 'emerald',
          eyebrow: 'ANNUAL RESOLUTION',
          title: 'Approve pre-cooling expansion and IoT sensor mandates for 2026',
          scope: 'Scope: Board resolution items and cold-chain governance gates (synthetic audit)',
          stanceLabel: 'Board stance:',
          stanceBadge: 'APPROVE · EXPAND',
          stanceNote: 'Focus capex on highland pre-cooling chambers and live thermal telemetry.',
          headers: ['Action Item', 'Target', 'Owner', 'Deadline'],
          rows: [
            ['Expand blast-chill chambers', '+180k pallet slots', 'Hub Engineering', 'Q2 2026'],
            ['Deploy thermal IoT tags', '95% of reefer loads', 'Fleet Telemetry', 'Q3 2026'],
            ['Sign multi-year grower SLAs', '75% contracted load', 'Commercial Ops', 'Q4 2026'],
          ],
          pillars: [
            {
              heading: '01 · Spoilage Audit',
              detail: 'Track thermal excursion rates weekly against the 1.2% ceiling.',
            },
            {
              heading: '02 · Reefer Gate',
              detail: 'Release fleet tranches only after sensor uptime exceeds 98%.',
            },
            {
              heading: '03 · Seasonal Review',
              detail: 'Re-balance hub allocations ahead of peak harvest windows.',
            },
          ],
          source: 'Source: Harvest Cold-Chain Institute synthetic audit board pack (2026)',
        },
      },
    ],
  }
  const v = validateDeckkitContent(crossDomain, { deckkit: 'ivory-yearbook', mode: 'delivery' })
  assert.equal(v.valid, true, JSON.stringify(v.errors))
  const res = createDeck(crossDomain)
  assert.equal(res.designCheck.status, 'pass')
  const emitted = extractAllVisibleText(res.patch)
  // Must contain cross-domain strings
  assert.match(emitted, /COLD-CHAIN/)
  assert.match(emitted, /Highland Hub/)
  assert.match(emitted, /Spoilage Audit/)
  // Must NOT leak reference offshore-wind terms or golden rail terms
  for (const forbidden of [
    /Offshore\s+Industry\s+Research/i,
    /Farther\s+Offshore/i,
    /offshore\s+wind/i,
    /vessel-days/i,
    /turbines/i,
    /Civic\s+Mobility/i,
    /bogie/i,
    /farebox/i,
  ]) {
    assert.doesNotMatch(emitted, forbidden, `Unexpected content leak matching ${forbidden}`)
  }
})

test('ivory-yearbook optional semantic icons compile cleanly and reject invalid icon names', () => {
  const withIcons = structuredClone(GOLDEN.slides[11])
  withIcons.data.pillars[0].icon = 'shield-check'
  withIcons.data.pillars[1].icon = 'gauge'
  withIcons.data.pillars[2].icon = 'calendar-event'
  const validContent = {
    meta: { deckkit: 'ivory-yearbook', designScope: 'excerpt' },
    slides: [withIcons],
  }
  const v = validateDeckkitContent(validContent, { deckkit: 'ivory-yearbook', mode: 'delivery' })
  assert.equal(v.valid, true, JSON.stringify(v.errors))
  const built = createDeck(validContent)
  assert.equal(built.designCheck.status, 'pass')
  assert.equal(built.patch.ops.filter((o) => o.op === 'add-image').length, 3)

  const badIcon = structuredClone(validContent)
  badIcon.slides[0].data.pillars[0].icon = 'not-a-real-tabler-icon-xyz'
  const vBad = validateDeckkitContent(badIcon, { deckkit: 'ivory-yearbook', mode: 'delivery' })
  assert.equal(vBad.valid, false)
})

test('ivory-yearbook rejects invalid inputs, boundary violations, and design-rule breaches', () => {
  // 1. Whitespace-only required field
  const blankTitle = structuredClone(GOLDEN)
  blankTitle.slides[1].data.title = '   '
  assert.equal(
    validateDeckkitContent(blankTitle, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 2. Unsupported accent
  const badAccent = structuredClone(GOLDEN)
  badAccent.slides[1].data.accent = 'neon-pink'
  assert.equal(
    validateDeckkitContent(badAccent, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 3. imageSlots forbidden
  const withSlots = structuredClone(GOLDEN)
  withSlots.slides[0].imageSlots = { hero: 'img1' }
  assert.equal(
    validateDeckkitContent(withSlots, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 4. Growth segments not totaling 100
  const badSum = structuredClone(GOLDEN)
  badSum.slides[2].data.segments[0].pct = 10
  assert.equal(
    validateDeckkitContent(badSum, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 5. Gap demand <= supply
  const badGap = structuredClone(GOLDEN)
  badGap.slides[5].data.bars[0].supply = 40000
  assert.equal(
    validateDeckkitContent(badGap, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 6. Risk impactLevel out of bounds
  const badImpact = structuredClone(GOLDEN)
  badImpact.slides[6].data.risks[0].impactLevel = 4
  assert.equal(
    validateDeckkitContent(badImpact, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 7. Outlook upside <= base
  const badFan = structuredClone(GOLDEN)
  badFan.slides[7].data.upside.value = 170
  assert.equal(
    validateDeckkitContent(badFan, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 8. Complete deck not starting with Cover or not ending with Decision/Outlook
  const noCover = {
    meta: { deckkit: 'ivory-yearbook', designScope: 'complete' },
    slides: [GOLDEN.slides[1], GOLDEN.slides[11]],
  }
  assert.equal(
    validateDeckkitContent(noCover, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )
  const badClose = {
    meta: { deckkit: 'ivory-yearbook', designScope: 'complete' },
    slides: [GOLDEN.slides[0], GOLDEN.slides[1]],
  }
  assert.equal(
    validateDeckkitContent(badClose, { deckkit: 'ivory-yearbook', mode: 'delivery' }).valid,
    false,
  )

  // 9. Hard design check rejects dark navy on body slide, italic outside epigraph, roundRect outside cards, vertical table borders
  const badPatch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'add-slide', layout: 'blank' },
      { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: DESIGN.colors.navy } },
      {
        op: 'add-shape',
        slide: 0,
        name: 'S0_BadRound',
        kind: 'roundRect',
        x: '1in',
        y: '1in',
        w: '2in',
        h: '1in',
        cornerRadius: '0.1in',
      },
      {
        op: 'set-run',
        slide: 0,
        shape: { name: 'S0_Title' },
        paragraph: 0,
        run: 0,
        font: {
          name: 'Inter',
          eastAsian: 'Noto Sans SC',
          size: '12pt',
          italic: true,
          color: '000000',
        },
      },
      {
        op: 'set-table',
        slide: 0,
        shape: { name: 'S0_Tbl' },
        style: { horizontalBanding: true },
        cells: [
          { row: 0, column: 0, style: { borders: { left: { color: '000000', width: '1pt' } } } },
        ],
      },
    ],
  }
  const chk = checkDesignPatch(DESIGN, badPatch)
  assert.equal(chk.status, 'fail')
  assert.ok(
    chk.issues.length >= 4,
    `Expected >=4 design check violations, got ${chk.issues.length}`,
  )
})

test('ivory-yearbook contains zero reference image asset paths or filenames', () => {
  const files = [
    resolve(KIT_DIR, 'ivory-yearbook.kit.mjs'),
    resolve(KIT_DIR, 'layouts.mjs'),
    resolve(KIT_DIR, 'components.mjs'),
    resolve(KIT_DIR, 'registry.mjs'),
    resolve(KIT_DIR, 'design.json'),
    resolve(KIT_DIR, 'examples/content.json'),
    ...readdirSync(resolve(KIT_DIR, 'schemas')).map((f) => resolve(KIT_DIR, 'schemas', f)),
  ]
  for (const file of files) {
    const src = readFileSync(file, 'utf8')
    assert.doesNotMatch(src, /rice-paper-annual\.jpg/i, `${file} references source image`)
    assert.doesNotMatch(src, /b88251ea911b1cc6/i, `${file} references source image hash`)
  }
})
