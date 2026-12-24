import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/cerulean-note/cerulean-note.kit.mjs'
import { checkDesignPatch } from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

const GOLDEN = JSON.parse(
  readFileSync(
    new URL(
      '../../../pptx-nova/assets/deckkits/cerulean-note/examples/content.json',
      import.meta.url,
    ),
    'utf8',
  ),
)

const clone = (v) => structuredClone(v)

function collectVisibleStrings(patch) {
  const out = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string') out.push(op.text)
    if (op.op === 'add-table' && Array.isArray(op.data)) {
      for (const row of op.data) for (const cell of row) out.push(String(cell))
    }
    if (op.op === 'add-chart' && op.data) {
      for (const c of op.data.categories ?? []) out.push(String(c))
      for (const sr of op.data.series ?? []) out.push(String(sr.name))
    }
  }
  return out
}

test('cerulean-note golden content validates, builds 12 slides, and passes checkDesignPatch', () => {
  const report = validateDeckkitContent(GOLDEN, { deckkit: 'cerulean-note', mode: 'delivery' })
  assert.equal(report.valid, true)
  assert.deepEqual(report.errors, [])
  assert.equal(report.designDiversity.uniqueCompositions, 12)

  const built = createDeck(GOLDEN)
  assert.equal(built.patch.ops.filter((o) => o.op === 'add-slide').length, 12)
  assert.equal(built.patch.ops.filter((o) => o.op === 'add-chart').length, 3)
  assert.equal(built.patch.ops.filter((o) => o.op === 'add-table').length, 3)
  assert.equal(built.patch.ops.filter((o) => o.op === 'add-image').length, 0)

  const fillShapes = built.patch.ops.filter(
    (o) => o.op === 'add-shape' && /_Picture\d+_Fill_/.test(o.name ?? ''),
  )
  assert.equal(fillShapes.length, 3)

  const check = checkDesignPatch(DESIGN, built.patch)
  assert.equal(check.status, 'pass', JSON.stringify(check.issues))
})

test('every registered cerulean-note slide type supports both distinct layouts on the same content', () => {
  for (const [idx, slide] of GOLDEN.slides.entries()) {
    const family = DESIGN.note.families[slide.type]
    const ids = Object.keys(family.variants)
    assert.equal(ids.length, 2, `${slide.type} should have 2 variants`)

    const first = createDeck({
      meta: { deckkit: 'cerulean-note', designScope: 'excerpt', photoMode: 'placeholder' },
      slides: [{ ...clone(slide), layoutId: ids[0] }],
    })
    const second = createDeck({
      meta: { deckkit: 'cerulean-note', designScope: 'excerpt', photoMode: 'placeholder' },
      slides: [{ ...clone(slide), layoutId: ids[1] }],
    })
    assert.equal(checkDesignPatch(DESIGN, first.patch).status, 'pass', `${slide.type}:${ids[0]}`)
    assert.equal(checkDesignPatch(DESIGN, second.patch).status, 'pass', `${slide.type}:${ids[1]}`)
    assert.notEqual(
      first.designPlan.layouts[0].fingerprint,
      second.designPlan.layouts[0].fingerprint,
      `Slide ${idx + 1} (${slide.type}) variants must produce distinct geometry fingerprints`,
    )
    assert.notDeepEqual(first.patch.ops, second.patch.ops)
  }
})

test('photoMode omitted renders artOnly without transparent pictureFill overlay', () => {
  const artOnly = clone(GOLDEN)
  delete artOnly.meta.photoMode
  const built = createDeck(artOnly)
  const fillShapes = built.patch.ops.filter(
    (o) => o.op === 'add-shape' && /_Picture\d+_Fill_/.test(o.name ?? ''),
  )
  assert.equal(fillShapes.length, 0)
  assert.equal(checkDesignPatch(DESIGN, built.patch).status, 'pass')
})

test('optional Tabler semantic icons work on noteSectionSlide and noteDecisionSlide and reject invalid names', () => {
  const withIcons = clone(GOLDEN)
  withIcons.slides[1].data.questions[0].icon = 'target'
  withIcons.slides[1].data.questions[1].icon = 'gauge'
  withIcons.slides[1].data.questions[2].icon = 'shield-check'
  withIcons.slides[11].data.reviews[0].icon = 'calendar-check'
  withIcons.slides[11].data.reviews[1].icon = 'clipboard-check'
  withIcons.slides[11].data.reviews[2].icon = 'chart-line'
  withIcons.slides[11].data.reviews[3].icon = 'coins'

  const report = validateDeckkitContent(withIcons, { deckkit: 'cerulean-note', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const built = createDeck(withIcons)
  const images = built.patch.ops.filter((o) => o.op === 'add-image')
  assert.equal(images.length, 7)
  assert.equal(checkDesignPatch(DESIGN, built.patch).status, 'pass')

  const badIcon = clone(GOLDEN)
  badIcon.slides[1].data.questions[0].icon = 'nonexistent-tabler-xyz'
  const badReport = validateDeckkitContent(badIcon, { deckkit: 'cerulean-note', mode: 'delivery' })
  assert.equal(badReport.valid, false)
})

test('non-reference bioprocess domain and mixed EN/ZH text build with zero reference content leakage', () => {
  const bio = clone(GOLDEN)
  bio.slides[0].data.eyebrow = 'BIOPROCESS INFRASTRUCTURE · 季度研报'
  bio.slides[0].data.title = 'Modular Filtration & Cleanroom Memo'
  bio.slides[0].data.subtitle = '单克隆抗体下游纯化与模块化洁净室产能复盘—从试产走向规模化交付。'
  bio.slides[0].data.metricValue = 'USD 480m'
  bio.slides[0].data.agenda = [
    'Core View',
    '产能格局',
    'Unit Cost',
    'Vendors',
    'Milestones',
    'Risks',
    'Action',
  ]
  bio.slides[2].data.title = '模块化洁净室与耗材贡献 64% 利润池与稳定复购'
  bio.slides[2].data.chart.seriesName = 'Filtration spend'
  bio.slides[3].data.rows[0].segment = 'Single-use filters 一次性滤芯'
  bio.slides[9].data.title = '模块化洁净室能否在临床波动周期保持 90%+ 利用率？'
  bio.slides[11].data.actionRule = '建议超配一次性滤芯与洁净室运维；谨慎配置通用不锈钢罐体。'

  const report = validateDeckkitContent(bio, { deckkit: 'cerulean-note', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const built = createDeck(bio)
  assert.equal(checkDesignPatch(DESIGN, built.patch).status, 'pass')

  const allText = collectVisibleStrings(built.patch).join('\n')
  assert.match(allText, /Modular Filtration/)
  assert.match(allText, /模块化洁净室/)
  for (const forbidden of [
    /heat\s*pump/i,
    /compressors/i,
    /heat\s*exchangers/i,
    /COP\s*3\.32/i,
    /RMB\s*100m/i,
    /Industry\s*Research/i,
    /lake-blue-memo/i,
  ]) {
    assert.doesNotMatch(allText, forbidden, `Unexpected reference leak: ${forbidden}`)
  }
})

test('kit sources and examples do not reference one-off reference bitmap filenames', () => {
  const dir = new URL('../../../pptx-nova/assets/deckkits/cerulean-note/', import.meta.url).pathname
  const files = [
    'cerulean-note.kit.mjs',
    'components.mjs',
    'layouts.mjs',
    'registry.mjs',
    'design.json',
    'examples/content.json',
    'examples/build.mjs',
  ]
  for (const rel of files) {
    const text = readFileSync(join(dir, rel), 'utf8')
    assert.doesNotMatch(text, /lake-blue-memo\.jpg/i, `${rel} must not reference source bitmap`)
  }
  const schemaFiles = readdirSync(join(dir, 'schemas'))
  assert.equal(schemaFiles.length, 12)
})

test('negative counterexamples are rejected by validation and checkDesignPatch', () => {
  // 1. Whitespace-only required string
  const blankTitle = clone(GOLDEN)
  blankTitle.slides[2].data.title = '   '
  assert.equal(
    validateDeckkitContent(blankTitle, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 2. Non-reconciling waterfall bridge
  const badBridge = clone(GOLDEN)
  badBridge.slides[4].data.waterfall.items[3].value = 9999
  assert.equal(
    validateDeckkitContent(badBridge, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 3. Duplicate chart category
  const dupCat = clone(GOLDEN)
  dupCat.slides[9].data.chart.categories = ['2024', '2024', '2025', '2026E']
  assert.equal(
    validateDeckkitContent(dupCat, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 4. Out-of-bounds risk coordinate
  const badRisk = clone(GOLDEN)
  badRisk.slides[7].data.risks[0].probability = 99
  assert.equal(
    validateDeckkitContent(badRisk, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 5. Excessive item count (no silent truncation)
  const tooManyAgenda = clone(GOLDEN)
  tooManyAgenda.slides[0].data.agenda.push('Extra')
  assert.equal(
    validateDeckkitContent(tooManyAgenda, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 6. Complete deck missing cover opener
  const badOpen = clone(GOLDEN)
  badOpen.slides.shift()
  assert.equal(
    validateDeckkitContent(badOpen, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 7. Unsupported imageSlots rejected
  const badImageSlots = clone(GOLDEN)
  badImageSlots.slides[10].imageSlots = { plate1: 'a1' }
  assert.equal(
    validateDeckkitContent(badImageSlots, { deckkit: 'cerulean-note', mode: 'delivery' }).valid,
    false,
  )

  // 8. checkDesignPatch rejects forbidden styles (rounded card, italic, vertical border, 3D, non-white ground)
  const badPatch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: '072535' } },
      {
        op: 'add-shape',
        slide: 0,
        name: 'S0_Card',
        kind: 'rounded-rectangle',
        x: '1in',
        y: '1in',
        w: '2in',
        h: '1in',
      },
      {
        op: 'set-run',
        slide: 0,
        shape: { name: 'S0_T' },
        paragraph: 0,
        run: 0,
        font: { name: 'Inter', size: '9pt', italic: true, color: '072535' },
      },
      {
        op: 'add-chart',
        slide: 0,
        name: 'S0_Pie',
        kind: 'pie',
        x: '1in',
        y: '1in',
        w: '3in',
        h: '2in',
        data: { categories: ['A'], series: [{ name: 'S', values: [1] }] },
      },
      {
        op: 'set-table',
        slide: 0,
        shape: { name: 'S0_Tbl' },
        style: { horizontalBanding: true },
        cells: [
          { row: 0, column: 0, style: { borders: { left: { color: 'CBD4DE', width: '1pt' } } } },
        ],
      },
    ],
  }
  const check = checkDesignPatch(DESIGN, badPatch)
  assert.equal(check.status, 'fail')
  assert.ok(check.issues.length >= 5)
})
