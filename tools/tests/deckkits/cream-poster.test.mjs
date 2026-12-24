import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/cream-poster/cream-poster.kit.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import { checkDesignPatch } from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'

const ROOT = dirname(fileURLToPath(import.meta.url))
const GOLDEN_PATH = join(
  ROOT,
  '../../../pptx-nova/assets/deckkits/cream-poster/examples/content.json',
)
const GOLDEN = JSON.parse(readFileSync(GOLDEN_PATH, 'utf8'))

const ALL_SLIDE_TYPES = [
  'posterCoverSlide',
  'posterGapSlide',
  'posterBlocksSlide',
  'posterPathwaySlide',
  'posterPaceSlide',
  'posterTimelineSlide',
  'posterKpiSlide',
  'posterCasebookSlide',
  'posterChartSlide',
  'posterLedgerSlide',
  'posterActionSlide',
  'posterClosingSlide',
]

function minimalSlide(type, layoutId = 'auto') {
  const map = {
    posterCoverSlide: {
      organizer: 'Alpine Rail Lab',
      venue: 'Zurich Depot',
      dateBadge: 'Q4 2027',
      titleLine1: 'Alpine',
      titleLine2: 'Transit Brief',
      subtitle: 'Regional rail timetable and depot upgrade review.',
      stats: [
        { value: '18', label: 'stations' },
        { value: '94%', label: 'on-time' },
      ],
      presenter: 'Prepared by Alpine Rail Engineering',
    },
    posterGapSlide: {
      title: '120k riders — 21% use off-peak passes',
      subtitle: 'Peak crowding strains rolling stock while midday capacity stays open.',
      leftEyebrow: 'Commuter mix',
      heroValue: '120k',
      heroUnit: 'riders / day',
      bars: [
        { label: 'Off-peak share', pct: 21, note: '(current)' },
        { label: 'Target mix', pct: 40, note: '(2028)' },
      ],
      gapHighlight: '19-point gap',
      gapNote: 'midday coaches run below half load',
      chartEyebrow: 'Peak load · %',
      seriesName: 'Peak load',
      unit: '%',
      points: [
        { label: '2024', value: 88 },
        { label: '2025', value: 91 },
        { label: '2026', value: 95 },
      ],
      chartCaption: 'Up three years: 88 -> 91 -> 95%',
      takeaway: 'Flexible fare bundles shift 19 points of peak demand into midday trains.',
      source: 'Source: Synthetic Transit Metering Log (2026).',
    },
    posterBlocksSlide: {
      title: 'Three depot upgrades unlock regional capacity',
      subtitle: 'Phased works protect weekday commuter service.',
      blocks: [
        {
          value: '12',
          unit: 'bays',
          title: 'Track apron',
          body: 'New turnouts and power feeds.',
          tag: 'Build',
        },
        {
          value: '8',
          unit: 'trains',
          title: 'Battery sets',
          body: 'Zero-diesel coastal units.',
          tag: 'Electrify',
        },
        {
          value: '4',
          unit: 'hubs',
          title: 'Wayfinding',
          body: 'Unified platform boards.',
          tag: 'Guide',
        },
      ],
      takeaway: 'All three depots finish before the winter timetable cutover.',
    },
    posterPathwaySlide: {
      title: 'Two commuter pass tiers simplify regional fares',
      subtitle: 'Clear fare structure removes zone confusion.',
      pathways: [
        {
          num: '01',
          title: 'Weekday flex',
          body1: 'Covers three peak days weekly.',
          body2: 'Auto-caps monthly spend.',
          meta: '48k riders',
        },
        {
          num: '02',
          title: 'Off-peak explorer',
          body1: 'Unlimited midday and weekend trips.',
          body2: 'Includes bike carriage.',
          meta: '31k riders',
        },
      ],
    },
    posterPaceSlide: {
      title: 'Three corridor runtimes establish headway rhythm',
      subtitle: 'Express, local, and night freight windows stay separated.',
      routes: [
        {
          title: 'Express loop',
          durationLabel: '35 min',
          durationValue: 35,
          action: 'Non-stop hub link',
          capacity: '12 trains/hr',
          audience: 'Daily commuters',
        },
        {
          title: 'Coastal local',
          durationLabel: '62 min',
          durationValue: 62,
          action: '11 town stops',
          capacity: '6 trains/hr',
          audience: 'Regional towns',
        },
        {
          title: 'Night cargo',
          durationLabel: '48 min',
          durationValue: 48,
          action: 'Depot freight run',
          capacity: '4 slots/night',
          audience: 'Port logistics',
        },
      ],
      footnote: 'Freight runs stay strictly inside the 00:30–04:30 maintenance window.',
    },
    posterTimelineSlide: {
      title: 'Four quarterly milestones govern depot cutover',
      subtitle: 'Two major switchover dates concentrate engineering crews.',
      nodes: [
        { date: 'Q1', label: 'Civil prep', detail: '3 depots', highlight: 'vermilion' },
        { date: 'Q2', label: 'Substation fit' },
        { date: 'Q3', label: 'Signal tests', detail: 'Live trials', highlight: 'cobalt' },
        { date: 'Q4', label: 'Full launch' },
      ],
      takeaway: 'Q1 civil handover and Q3 live signal trials gate winter revenue service.',
    },
    posterKpiSlide: {
      title: 'Capital plan balances fleet renewal and station access',
      subtitle: '70% of funding targets rolling stock and traction batteries.',
      kpis: [
        { eyebrow: 'Budget', value: '$42M', caption: 'Approved 2027 capex' },
        { eyebrow: 'Peak cut', value: '38%', caption: 'Rush-hour diesel reduction' },
        { eyebrow: 'On-time', value: '96%', caption: 'Target arrival reliability' },
        { eyebrow: 'New riders', value: '22k', unit: 'daily', caption: 'Projected modal shift' },
      ],
      proportionEyebrow: 'Funding mix · grant / fare',
      segments: [
        { label: 'Public grant', pct: 30, detail: '$12.6M' },
        { label: 'Fare reserve', pct: 70, detail: '$29.4M' },
      ],
      proportionNote: 'Audited municipal allocation for FY27',
      estimateEyebrow: 'Operating savings',
      estimateBody: 'Lower peak tariffs save $4.1M per year across four corridors.',
      takeaway: 'Combined grants and fare reserves fully fund Phase 1 with zero debt.',
    },
    posterCasebookSlide: {
      title: 'Two pilot depots prove midday turnarounds',
      subtitle: 'Measured before-and-after metrics confirm reliability.',
      cases: [
        {
          tag: '01 · NORTH',
          title: 'North Bay Yard',
          metric: '-34% dwell',
          context: 'Legacy fueling slowed midday shifts.',
          action: 'Installed dual fast chargers.',
          implication: 'Added two extra afternoon loops.',
        },
        {
          tag: '02 · SOUTH',
          title: 'South Pier Hub',
          metric: '+28% riders',
          context: 'Unclear platform signage deterred transfers.',
          action: 'Unified timetable boards and audio cues.',
          implication: 'Cut missed connections by half.',
        },
      ],
    },
    posterChartSlide: {
      title: 'Corridor punctuality rose across every upgraded line',
      subtitle: 'Comparing audited arrival deltas before and after signal retrofit.',
      chartEyebrow: 'Punctuality change · percentage points (synthetic)',
      kind: 'column',
      seriesName: 'Delta (pp)',
      unit: 'pp',
      points: [
        { label: 'North', value: -2 },
        { label: 'East', value: 0 },
        { label: 'South', value: 9 },
        { label: 'West', value: 14 },
      ],
      notes: [
        {
          value: '+14pp',
          heading: 'West line lead',
          body: 'New interlocking cleared junction bottlenecks.',
        },
        { value: '0pp', heading: 'East line flat', body: 'Scheduled for Phase 2 battery upgrade.' },
      ],
      source: 'Source: Synthetic Corridor Operations Log (2026).',
    },
    posterLedgerSlide: {
      title: 'Depot budget directs 65% to traction upgrades',
      subtitle: 'Open hairline table tracks capital commitments by site.',
      headers: ['Depot', 'Scope', 'Window', 'Budget'],
      rows: [
        ['North Bay', 'Fast chargers', 'Q1–Q2', '$14M'],
        ['South Pier', 'Signaling & signage', 'Q2–Q3', '$11M'],
        ['West Spur', 'Track turnouts', 'Q3–Q4', '$9M'],
      ],
      synthesis: 'All three depots remain within approved capital envelopes.',
    },
    posterActionSlide: {
      title: 'Engineering teams lock Q3 sign-off deadlines',
      subtitle: 'Three stakeholder deliverables align with the procurement funnel.',
      tasks: [
        {
          role: 'Civil',
          title: 'Deliver substation foundation drawings',
          detail: 'Owner: Civil desk',
          deadline: '06.15',
          circled: true,
          stampTone: 'vermilion',
        },
        {
          role: 'Fleet',
          title: 'Confirm battery rack delivery slots',
          detail: 'Owner: Fleet ops',
          deadline: 'Due · 06.28',
          circled: false,
        },
        {
          role: 'Safety',
          title: 'Complete corridor signal certification',
          detail: 'Owner: Safety board',
          deadline: '07.12',
          circled: true,
          stampTone: 'cobalt',
        },
      ],
      funnelEyebrow: 'Procurement funnel · 3 steps',
      funnelSteps: [
        { label: '24 bids', share: 100 },
        { label: '9 shortlisted', share: 62 },
        { label: '3 awarded', share: 35 },
      ],
      funnelConversions: ['↓ technical pass 38%', '↓ final award 33%'],
      funnelFootnote: 'Widths illustrative; labels reflect bid log',
    },
    posterClosingSlide: {
      title: 'Approve, Procure, Build, Verify',
      subtitle: 'Four workstreams launch the 2028 clean-rail rollout.',
      audiences: [
        { num: '01 Board', action: 'Approve', detail: 'Release $42M capex tranche by May 15.' },
        { num: '02 Supply', action: 'Procure', detail: 'Lock battery rack vendors by June 1.' },
        { num: '03 Civil', action: 'Build', detail: 'Start North Bay apron works in July.' },
        { num: '04 Audit', action: 'Verify', detail: 'Publish quarterly reliability scorecards.' },
      ],
      tagline: 'Finalize approvals before winter tariff lock-in.',
      ctaLabel: 'Approve Phase 1',
      nextYear: '2028',
      nextDirection: 'Expand to 6 depots · 98% electric fleet',
    },
  }
  return { type, layoutId, data: map[type] }
}

function collectVisibleText(patch) {
  const texts = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string') texts.push(op.text)
    if (op.op === 'add-table' && Array.isArray(op.data)) {
      for (const row of op.data) for (const cell of row) texts.push(String(cell))
    }
    if (op.op === 'add-chart' && op.data) {
      for (const cat of op.data.categories ?? []) texts.push(String(cat))
      for (const s of op.data.series ?? []) texts.push(String(s.name))
    }
  }
  return texts.join('\n')
}

test('cream-poster golden example validates cleanly and passes design checks', () => {
  const report = validateDeckkitContent(GOLDEN, { deckkit: 'cream-poster', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const out = createDeck(GOLDEN)
  assert.equal(out.designCheck.status, 'pass', JSON.stringify(out.designCheck.issues))
  assert.equal(out.designPlan.layouts.length, 12)
  // Verify editable pictureFill layers on Cover (1) and Casebook (3)
  const fills = out.patch.ops.filter(
    (op) => op.op === 'add-shape' && /_Picture\d+_Fill_/.test(op.name ?? ''),
  )
  assert.equal(fills.length, 4)
})

test('cream-poster minimal valid delivery content builds for all 12 slide types and both registered layouts with distinct geometry', () => {
  for (const type of ALL_SLIDE_TYPES) {
    const variantIds = Object.keys(DESIGN.poster.families[type].variants)
    assert.equal(variantIds.length, 2, `${type} must register 2 layouts`)
    const fingerprints = new Set()
    for (const layoutId of variantIds) {
      const deck = {
        meta: { deckkit: 'cream-poster', designScope: 'excerpt' },
        slides: [minimalSlide(type, layoutId)],
      }
      const val = validateDeckkitContent(deck, { deckkit: 'cream-poster', mode: 'delivery' })
      assert.equal(val.valid, true, `${type}/${layoutId}: ${JSON.stringify(val.errors)}`)
      const out = createDeck(deck)
      assert.equal(
        out.designCheck.status,
        'pass',
        `${type}/${layoutId}: ${JSON.stringify(out.designCheck.issues)}`,
      )
      fingerprints.add(out.designPlan.layouts[0].fingerprint)
    }
    assert.equal(
      fingerprints.size,
      2,
      `${type}: variants must produce distinct geometry fingerprints`,
    )
  }
})

test('cream-poster non-reference deck has zero reference/golden content leak and zero reference image paths', () => {
  const nonRefDeck = {
    meta: { deckkit: 'cream-poster' },
    slides: ALL_SLIDE_TYPES.map((t) => minimalSlide(t)),
  }
  const out = createDeck(nonRefDeck)
  const allText = collectVisibleText(out.patch)
  const forbidden = [
    'Qingyu',
    'Birding tour',
    'Mudflat workshop',
    'Nature market',
    'partners@qingyu-demo.example',
    'Harbor Craft Guild',
    'Harbor Makers Week',
    'Pier 9',
    'Kiln Yard',
    'cream-collage.jpg',
  ]
  for (const term of forbidden) {
    assert.equal(allText.includes(term), false, `Found leaked reference term: ${term}`)
  }
  // Verify no bundled raster bitmaps in patch ops
  const rasterOps = out.patch.ops.filter(
    (op) => op.op === 'add-image' && op.mimeType !== 'image/svg+xml',
  )
  assert.equal(rasterOps.length, 0)
  // Verify kit source has no reference image filenames
  const kitSrc = [
    'cream-poster.kit.mjs',
    'layouts.mjs',
    'components.mjs',
    'registry.mjs',
    'design.json',
  ]
    .map((f) =>
      readFileSync(join(ROOT, '../../../pptx-nova/assets/deckkits/cream-poster', f), 'utf8'),
    )
    .join('\n')
  for (const term of ['Qingyu', 'cream-collage.jpg', 'Harbor Makers Week']) {
    assert.equal(kitSrc.includes(term), false, `Kit source leaked: ${term}`)
  }
})

test('cream-poster supports negative and zero chart values with uniform series fill and zero default table icons', () => {
  const deck = {
    meta: { deckkit: 'cream-poster', designScope: 'excerpt' },
    slides: [
      minimalSlide('posterChartSlide', 'chart-left'),
      minimalSlide('posterLedgerSlide', 'ledger-wide'),
    ],
  }
  const out = createDeck(deck)
  const chartSet = out.patch.ops.find((op) => op.op === 'set-chart' && op.slide === 0)
  assert.equal(chartSet.series[0].invertIfNegative, false)
  assert.equal(chartSet.series[0].points, undefined, 'Negative chart must omit per-point overrides')
  // Zero images/icons emitted on native ledger table slide
  const tableSlideImages = out.patch.ops.filter((op) => op.slide === 1 && op.op === 'add-image')
  assert.equal(tableSlideImages.length, 0)
})

test('cream-poster semantic icon bindings work when supplied, omit cleanly, and reject invalid names', () => {
  const slideWithIcon = minimalSlide('posterPathwaySlide', 'cobalt-columns')
  slideWithIcon.data.pathways[0].icon = 'compass'
  const withIcon = createDeck({
    meta: { deckkit: 'cream-poster', designScope: 'excerpt' },
    slides: [slideWithIcon],
  })
  const iconOps = withIcon.patch.ops.filter((op) => op.op === 'add-image')
  assert.equal(iconOps.length, 1)
  assert.equal(iconOps[0].mimeType, 'image/svg+xml')

  const withoutIcon = createDeck({
    meta: { deckkit: 'cream-poster', designScope: 'excerpt' },
    slides: [minimalSlide('posterPathwaySlide', 'cobalt-columns')],
  })
  assert.equal(withoutIcon.patch.ops.filter((op) => op.op === 'add-image').length, 0)

  const badIcon = minimalSlide('posterBlocksSlide', 'four-up')
  badIcon.data.blocks[0].icon = 'not-a-real-tabler-icon-xyz'
  const val = validateDeckkitContent(
    { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [badIcon] },
    { deckkit: 'cream-poster', mode: 'delivery' },
  )
  assert.equal(val.valid, false)
})

test('cream-poster rejects invalid inputs and enforces design rules', () => {
  // 1. Blank whitespace required string
  const blankTitle = minimalSlide('posterBlocksSlide')
  blankTitle.data.title = '   '
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [blankTitle] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 2. Proportion segments not summing to 100
  const badProp = minimalSlide('posterKpiSlide')
  badProp.data.segments[0].pct = 40
  badProp.data.segments[1].pct = 40
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [badProp] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 3. More than 3 timeline peaks
  const tooManyPeaks = minimalSlide('posterTimelineSlide')
  tooManyPeaks.data.nodes = [
    { date: 'D1', label: 'A', highlight: 'vermilion' },
    { date: 'D2', label: 'B', highlight: 'cobalt' },
    { date: 'D3', label: 'C', highlight: 'vermilion' },
    { date: 'D4', label: 'D', highlight: 'cobalt' },
  ]
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [tooManyPeaks] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 4. Non-monotonic funnel shares
  const badFunnel = minimalSlide('posterActionSlide')
  badFunnel.data.funnelSteps[1].share = 40
  badFunnel.data.funnelSteps[2].share = 70
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [badFunnel] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 5. Mismatched ledger table row length
  const badRow = minimalSlide('posterLedgerSlide')
  badRow.data.rows[0] = ['Only', 'Three', 'Cols']
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [badRow] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 6. Complete deck missing cover or closing
  assert.equal(
    validateDeckkitContent(
      {
        meta: { deckkit: 'cream-poster' },
        slides: [minimalSlide('posterBlocksSlide'), minimalSlide('posterKpiSlide')],
      },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 7. Reject imageSlots manifest binding
  const withSlots = { ...minimalSlide('posterCoverSlide'), imageSlots: { hero: 'img1' } }
  assert.equal(
    validateDeckkitContent(
      { meta: { deckkit: 'cream-poster', designScope: 'excerpt' }, slides: [withSlots] },
      { deckkit: 'cream-poster', mode: 'delivery' },
    ).valid,
    false,
  )

  // 8. Poster-language rule rejects chartreuse on body shape and rounded-rectangle
  const badPatch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'add-slide', layout: 'blank' },
      { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: DESIGN.colors.paper } },
      {
        op: 'add-shape',
        slide: 0,
        name: 'S0_BadBox',
        kind: 'rounded-rectangle',
        x: '1in',
        y: '1in',
        w: '2in',
        h: '1in',
        cornerRadius: '0.1in',
      },
      {
        op: 'set-shape',
        slide: 0,
        shape: { name: 'S0_BadBox' },
        fill: { type: 'solid', color: DESIGN.colors.chartreuse },
      },
    ],
  }
  const check = checkDesignPatch(DESIGN, badPatch)
  assert.equal(check.status, 'fail')
  assert.ok(check.issues.some((i) => i.message.includes('hard-edged rectangles')))
  assert.ok(check.issues.some((i) => i.message.includes('Chartreuse')))
})
