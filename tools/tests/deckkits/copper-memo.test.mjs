import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/copper-memo/copper-memo.kit.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import { checkDesignPatch } from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'

const ROOT = resolve(import.meta.dirname, '../../..')
const EXAMPLE_PATH = resolve(ROOT, 'pptx-nova/assets/deckkits/copper-memo/examples/content.json')
const EXAMPLE = JSON.parse(readFileSync(EXAMPLE_PATH, 'utf8'))

const clone = (v) => JSON.parse(JSON.stringify(v))

const REF_DENYLIST = [
  /project\s+clearwater/i,
  /\bclearwater\b/i,
  /industrial\s+water\s+o&m/i,
  /IC-2026-V1\.0/i,
  /RMB\s*3\.35bn/i,
  /RMB\s*3\.80bn/i,
  /RMB\s*1\.86bn/i,
  /650m\s*tonnes/i,
  /reagent\s+inflation/i,
  /honey-orange-memo\.jpg/i,
]

function collectVisibleStrings(patch) {
  const out = []
  for (const op of patch.ops) {
    if (typeof op.text === 'string') out.push(op.text)
    if (op.op === 'add-table' && Array.isArray(op.data)) {
      for (const row of op.data)
        for (const cell of row) if (typeof cell === 'string') out.push(cell)
    }
    if (op.op === 'add-chart' && op.data) {
      for (const cat of op.data.categories ?? []) out.push(String(cat))
      for (const sr of op.data.series ?? []) out.push(String(sr.name ?? ''))
    }
  }
  return out.join('\n')
}

test('copper-memo golden 12-slide example validates and builds with 0 design check issues', () => {
  const report = validateDeckkitContent(EXAMPLE, { deckkit: 'copper-memo', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const res = createDeck(EXAMPLE)
  assert.equal(res.designCheck.status, 'pass')
  assert.equal(res.designPlan.layouts.length, 12)
  const chartOps = res.patch.ops.filter((o) => o.op === 'add-chart')
  const tableOps = res.patch.ops.filter((o) => o.op === 'add-table')
  assert.equal(chartOps.length, 4)
  assert.equal(tableOps.length, 3)
  assert.deepEqual(
    chartOps.map((c) => c.kind),
    ['doughnut', 'line', 'column', 'column'],
  )
  // Transparent pictureFill rectangles emitted on memoDossierSlide (3 plates)
  const fills = res.patch.ops.filter(
    (o) => o.op === 'add-shape' && /_Fill_\d+\.\d+x1$/.test(o.name ?? ''),
  )
  assert.equal(fills.length, 3)
})

test('copper-memo resolves all 24 registered layouts with genuinely distinct geometry per role', () => {
  for (const [idx, slide] of EXAMPLE.slides.entries()) {
    const fam = DESIGN.memo.families[slide.type]
    const variantIds = Object.keys(fam.variants)
    assert.equal(variantIds.length, 2, `${slide.type} should expose 2 layouts`)
    const fps = new Set()
    for (const layoutId of variantIds) {
      const excerpt = {
        meta: { deckkit: 'copper-memo', photoMode: 'placeholder', designScope: 'excerpt' },
        slides: [{ ...clone(slide), layoutId }],
      }
      const report = validateDeckkitContent(excerpt, { deckkit: 'copper-memo', mode: 'delivery' })
      assert.equal(
        report.valid,
        true,
        `${slide.type}[${layoutId}]: ${JSON.stringify(report.errors)}`,
      )
      const res = createDeck(excerpt)
      assert.equal(res.designPlan.layouts[0].layoutId, layoutId)
      fps.add(res.designPlan.layouts[0].fingerprint)
      if (slide.type === 'memoCoverSlide' && layoutId === 'plate-right') {
        const coverFills = res.patch.ops.filter(
          (o) => o.op === 'add-shape' && /_Fill_/.test(o.name ?? ''),
        )
        assert.equal(coverFills.length, 1)
      }
    }
    assert.equal(
      fps.size,
      2,
      `${slide.type} (slide ${idx + 1}) variants must have distinct geometry fingerprints`,
    )
  }
})

test('copper-memo supports optional semantic Tabler outline icons on propositions and approval groups', () => {
  const prop = clone(EXAMPLE.slides[9])
  prop.data.items[0].icon = 'shield-check'
  prop.data.items[1].icon = 'chart-line'
  const app = clone(EXAMPLE.slides[11])
  app.data.groups[0].icon = 'gavel'
  app.data.groups[1].icon = 'checklist'
  app.data.groups[2].icon = 'alert-triangle'
  const deck = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [prop, app],
  }
  const report = validateDeckkitContent(deck, { deckkit: 'copper-memo', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const res = createDeck(deck)
  const iconOps = res.patch.ops.filter((o) => o.op === 'add-image')
  assert.equal(iconOps.length, 5)
  assert.equal(res.designCheck.status, 'pass')
})

test('copper-memo renders non-reference medical logistics domain and Chinese/mixed copy with zero reference leakage', () => {
  const zh = clone(EXAMPLE)
  zh.slides[0].data.eyebrow = 'MEDFLOW MEMO / 医疗冷链投委会评审'
  zh.slides[0].data.projectTag = 'PROJECT MEDFLOW'
  zh.slides[0].data.sector = 'Biologics Cold-Chain Diagnostics Network · 生物冷链诊断'
  zh.slides[0].data.title = '冷链诊断网络\n最终评审备忘录'
  zh.slides[0].data.subtitle = '聚焦履约时效、应收账期与资本开支边界'
  zh.slides[0].data.heroValue = 'EUR 260m'
  zh.slides[1].data.nav.steps = ['摘要', '营收', '现金与风险', '估值', '审批']
  zh.slides[1].data.title = '建议推进并购，但企业价值较卖方报价下调 10.2%'
  zh.slides[1].data.subtitle = '口径：经调整企业价值 EUR 260m；卖方报价 EUR 290m（合成测试数据）'
  zh.slides[1].data.docCode = 'MedFlow · MF-2026-V1'

  const report = validateDeckkitContent(zh, { deckkit: 'copper-memo', mode: 'delivery' })
  assert.equal(report.valid, true, JSON.stringify(report.errors))
  const res = createDeck(zh)
  const emitted = collectVisibleStrings(res.patch)
  assert.match(emitted, /冷链诊断网络/)
  assert.match(emitted, /EUR 260m/)
  for (const rx of REF_DENYLIST) {
    assert.doesNotMatch(emitted, rx, `Found reference leak matching ${rx}`)
  }
  // Ensure no bundled reference image path leaks into kit files
  const kitSource = [
    'copper-memo.kit.mjs',
    'layouts.mjs',
    'components.mjs',
    'registry.mjs',
    'design.json',
  ]
    .map((f) => readFileSync(resolve(ROOT, 'pptx-nova/assets/deckkits/copper-memo', f), 'utf8'))
    .join('\n')
  for (const rx of REF_DENYLIST) {
    assert.doesNotMatch(kitSource, rx, `Kit source leaked reference token ${rx}`)
  }
})

test('copper-memo rejects invalid inputs and enforces contract rules strictly', () => {
  // 1. Complete deck must open with cover
  const badOpen = clone(EXAMPLE)
  badOpen.slides = [clone(EXAMPLE.slides[1]), clone(EXAMPLE.slides[11])]
  assert.equal(
    validateDeckkitContent(badOpen, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 2. Blank whitespace string rejected
  const blankTitle = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [clone(EXAMPLE.slides[1])],
  }
  blankTitle.slides[0].data.title = '   '
  assert.equal(
    validateDeckkitContent(blankTitle, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 3. Out-of-range nav.active rejected
  const badNav = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [clone(EXAMPLE.slides[1])],
  }
  badNav.slides[0].data.nav.active = 5
  assert.equal(
    validateDeckkitContent(badNav, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 4. Non-reconciling bridge total rejected
  const badBridge = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [clone(EXAMPLE.slides[5])],
  }
  badBridge.slides[0].data.bridge.items[4].value = 99.9
  assert.equal(
    validateDeckkitContent(badBridge, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 5. Risk group rowCount mismatch rejected
  const badRisk = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [clone(EXAMPLE.slides[6])],
  }
  badRisk.slides[0].data.groups[0].rowCount = 3
  assert.equal(
    validateDeckkitContent(badRisk, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 6. Scenario probabilities != 100 rejected
  const badVal = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [clone(EXAMPLE.slides[7])],
  }
  badVal.slides[0].data.scenarios[1].probability = 30
  assert.equal(
    validateDeckkitContent(badVal, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 7. Forbidden imageSlots rejected
  const badImg = {
    meta: { deckkit: 'copper-memo', designScope: 'excerpt' },
    slides: [{ ...clone(EXAMPLE.slides[10]), imageSlots: { plate1: 'a1' } }],
  }
  assert.equal(
    validateDeckkitContent(badImg, { deckkit: 'copper-memo', mode: 'delivery' }).valid,
    false,
  )

  // 8. Design checker rejects italic runs, rounded shapes, neon orange, and vertical table borders
  const badPatch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'add-slide', layout: 'blank' },
      { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: '000000' } },
      {
        op: 'add-shape',
        slide: 0,
        name: 'S0_Card',
        kind: 'roundRect',
        x: '1in',
        y: '1in',
        w: '2in',
        h: '1in',
      },
      {
        op: 'set-run',
        slide: 0,
        shape: { name: 'S0_Card' },
        paragraph: 0,
        run: 0,
        font: {
          name: 'Inter',
          eastAsian: 'Noto Sans SC',
          size: '11pt',
          italic: true,
          color: 'FF6600',
        },
      },
      {
        op: 'set-table',
        slide: 0,
        shape: { name: 'S0_T' },
        cells: [
          { row: 0, column: 0, style: { borders: { left: { color: '22324B', width: '1pt' } } } },
        ],
      },
    ],
  }
  const check = checkDesignPatch(DESIGN, badPatch)
  assert.equal(check.status, 'fail')
  assert.ok(check.issues.some((i) => /parchment/i.test(i.message)))
  assert.ok(check.issues.some((i) => /upright/i.test(i.message)))
  assert.ok(check.issues.some((i) => /FF6600/i.test(i.message)))
  assert.ok(check.issues.some((i) => /Vertical table borders/i.test(i.message)))
})
