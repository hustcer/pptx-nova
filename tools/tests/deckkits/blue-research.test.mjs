import { withoutSemanticIcons } from '../helpers/semantic-icons.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/blue-research/blue-research.kit.mjs'
import { researchSpecimen } from '../../../pptx-nova/assets/deckkits/blue-research/registry.mjs'
import { compileResearchLayout } from '../../../pptx-nova/assets/deckkits/blue-research/layouts.mjs'
import {
  assertDesignContract,
  checkDesignPatch,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
const file = (p) =>
  withoutSemanticIcons(
    'blue-research',
    JSON.parse(
      readFileSync(
        new URL(`../../../pptx-nova/assets/deckkits/blue-research/${p}`, import.meta.url),
      ),
    ),
  )
const fixture = () => file('examples/content.json')
const excerpt = (slides) => ({ meta: { deckkit: 'blue-research', designScope: 'excerpt' }, slides })
const valid = (c) => validateDeckkitContent(c, { mode: 'delivery' })
test('blue-research: native signatures, complete contract and no reference images', () => {
  const b = createDeck(fixture())
  assert.equal(b.designCheck.status, 'pass')
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-slide').length, 10)
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-chart').length, 1)
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-table').length, 3)
  assert.ok(!b.patch.ops.some((o) => ['add-image', 'add-group'].includes(o.op)))
  for (const name of [
    'CoverSpine',
    'MetricCapsule2',
    'EvidenceCapsule',
    'HeatMatrix',
    'QuoteMark',
    'BridgeConnector3',
    'TierMicrobar5',
    'EventNumber3',
    'StepTop2',
    'FindingEmphasis2',
  ])
    assert.ok(
      b.patch.ops.some((o) => o.name?.endsWith(name)),
      name,
    )
  for (const o of b.patch.ops.filter((o) => o.op === 'set-run')) assert.equal(o.font.italic, false)
})
for (const [type, f] of Object.entries(DESIGN.research.families))
  test(`blue-research ${type}: distinct compositions, bounded extremes, deterministic content`, () => {
    const schema = file(`schemas/${type}.schema.json`),
      diagramSample = (maximum, label = 'SYSTEM', body = 'Two steps.') => ({
        label,
        title: 'Flow',
        body,
        source: 'Internal note',
        diagram: maximum
          ? {
              kind: 'architecture',
              layers: [
                { label: 'L1', nodes: ['A', 'B'] },
                { label: 'L2', nodes: ['C', 'D'] },
              ],
            }
          : { kind: 'process', steps: ['A', 'B'] },
      }),
      original =
        type === 'researchDiagramSlide'
          ? { type, data: diagramSample(false) }
          : fixture().slides.find((s) => s.type === type),
      fingerprints = []
    for (const id of Object.keys(f.variants)) {
      const c = excerpt([{ ...original, layoutId: id }])
      assert.equal(valid(c).valid, true, JSON.stringify(valid(c).errors))
      const b = createDeck(c)
      fingerprints.push(b.designPlan.layouts[0].fingerprint)
      assert.deepEqual(b, createDeck(structuredClone(c)))
    }
    assert.equal(new Set(fingerprints).size, 2, 'real geometry must differ')
    for (const maximum of [false, true]) {
      const data =
        type === 'researchDiagramSlide'
          ? diagramSample(maximum)
          : researchSpecimen(schema, 0, maximum)
      const c = excerpt([{ type, layoutId: 'auto', data }])
      assert.equal(valid(c).valid, true, JSON.stringify(valid(c).errors))
      const b = createDeck(c)
      assert.doesNotMatch(
        JSON.stringify(b.patch),
        /Hailan|instant.retail|Western County|RMB|crowdsourcing/i,
      )
    }
    // A different subject must reach every page type without renderer policy.
    const alternate =
      type === 'researchDiagramSlide'
        ? { type, data: diagramSample(false, 'MUSEUM', 'Museum conservation steps.') }
        : file('examples/conservation-content.json').slides.find((s) => s.type === type)
    const c = excerpt([alternate])
    assert.equal(valid(c).valid, true, JSON.stringify(valid(c).errors))
    assert.match(JSON.stringify(createDeck(c).patch), /conservation|Museum/i)
  })
test('blue-research: native data retain negatives, zero, tiny values and every stacked series', () => {
  const slide = fixture().slides.find((s) => s.type === 'researchEvidenceSlide')
  delete slide.data.chart.forecastFrom
  slide.data.chart.series[0].values = [-2, 0, 1e-8, 1.25, 3]
  const b = createDeck(excerpt([slide])),
    ch = b.patch.ops.find((o) => o.op === 'add-chart')
  assert.deepEqual(ch.data.series[0].values, [-2, 0, 1e-8, 1.25, 3])
  assert.equal(b.patch.ops.find((o) => o.op === 'set-chart').dataLabels[0].numberFormat, '0.00E+00')
  slide.data.chart.kind = 'stacked'
  slide.data.chart.series = [
    { name: 'Care A', values: [1, 2, 3, 4, 5] },
    { name: 'Care B', values: [5, 4, 3, 2, 1] },
  ]
  const stackedBuild = createDeck(excerpt([slide]))
  const stacked = stackedBuild.patch.ops.find((o) => o.op === 'add-chart')
  assert.equal(stacked.variant, 'stacked')
  assert.equal(stacked.data.series.length, 2)
  const style = stackedBuild.patch.ops.find((o) => o.op === 'set-chart')
  assert.equal(style.plot.overlap, 100)
  assert.ok(style.series.every((s) => s.line.noLine && !s.invertIfNegative))
})
test('blue-research: native table headers and emphasis respect each cell background', () => {
  const slides = fixture().slides
  slides[3].data.rows[0].cells[0].tone = 'deep'
  const tables = createDeck(excerpt([slides[3], slides[5], slides[9]])).patch.ops.filter(
    (op) => op.op === 'set-table',
  )
  assert.equal(tables.length, 3)
  for (const table of tables) {
    for (const { row, column, style } of table.cells) {
      if (!row) assert.equal(style.fill.color, DESIGN.colors.navy)
      const onDark = !row || style.fill.color === DESIGN.colors.deep
      assert.equal(
        style.font.color,
        onDark ? DESIGN.colors.paper : column ? DESIGN.colors.body : DESIGN.colors.navy,
      )
      assert.equal(style.font.bold, !row || !column)
    }
  }
})
test('blue-research: short Chinese matrix headings stay distinct from editable data', () => {
  const matrix = fixture().slides[3]
  matrix.data.eyebrow = '季度概览'
  matrix.data.columns[1].label = '目标额'
  matrix.data.rows[0].cells[0].text = '东区'
  matrix.data.rows[0].cells[1].text = '315'
  const ops = createDeck(excerpt([matrix])).patch.ops
  const { cells } = ops.find((o) => o.op === 'set-table')
  const size = (i, j) => cells.find((c) => c.row === i && c.column === j).style.font.size
  assert.equal(size(0, 1), '12pt')
  assert.equal(size(1, 0), '12pt')
  assert.equal(size(1, 1), '11pt')
  assert.ok(
    ops.find((o) => o.op === 'set-run' && o.shape.name.endsWith('ChapterHeading')).font.bold,
  )
})

test('blue-research: both covers center the edition and mixed mastheads avoid Latin tracking', () => {
  const [cover, overview] = fixture().slides
  overview.data.reportTitle = '社区学习网络  /  SERVICE OUTLOOK'
  for (const layoutId of ['spine', 'split']) {
    const b = createDeck(excerpt([{ ...cover, layoutId }, overview]))
    const frame = (name) => b.designPlan.layouts[0].components.find((c) => c.name === name).frame
    const [x, , w] = frame('EditionPanel')
    for (const name of ['CoverEdition', 'EditionLabel']) {
      const [left, , width] = frame(name)
      assert.ok(Math.abs(left + width / 2 - (x + w / 2)) < 1e-6)
    }
    const masthead = b.patch.ops.find(
      (op) => op.op === 'set-run' && op.shape.name === 'S1_ReportMasthead',
    )
    assert.equal(masthead.font.bold, true)
    assert.equal(masthead.font.letterSpacing, undefined)
  }
})
test('blue-research: source identity depends on hierarchy and relative geometry', () => {
  const b = createDeck(fixture())
  const component = (slide, name) =>
    b.designPlan.layouts[slide].components.find((c) => c.name === name)
  const cover = component(0, 'CoverTitle'),
    spine = component(0, 'CoverSpine')
  assert.equal(cover.style.sizePt, 42)
  assert.ok(spine.frame[0] < cover.frame[0])
  assert.ok(component(0, 'CoverEyebrow').frame[1] < cover.frame[1])
  assert.ok(component(0, 'Masthead').frame[1] < component(0, 'CoverEyebrow').frame[1])
  const tops = [0, 1, 2].map((i) => component(7, 'StepTop' + i).frame[1])
  assert.ok(tops[0] > tops[1] && tops[1] > tops[2], 'stages visibly ascend')
  assert.ok(tops[0] - tops[2] >= 0.75)
  assert.ok(component(7, 'AcceptanceAxis').frame[1] < tops[2])
  assert.ok(component(7, 'AcceptanceContent').frame[0] > component(7, 'StepTop2').frame[0])
  assert.ok(component(8, 'FindingsField'))
  assert.ok(component(8, 'FindingEvidence3'))
  assert.ok(component(9, 'ReaderActionMatrix'))
  assert.ok(component(9, 'DependencyArrow1'))
})
test('blue-research: measured large-title paragraph advance rejects overflow', () => {
  const d = structuredClone(DESIGN)
  d.research.styles.hero.lineHeight = 1.42
  const c = excerpt([fixture().slides[0]])
  const f = d.research.families.researchCoverSlide
  assert.throws(
    () => compileResearchLayout(d, f, 'spine', f.variants.spine, c.slides[0].data),
    /line spacing/i,
  )
})
test('blue-research: timeline text clears both edges without moving proportional markers', () => {
  for (const offsets of [
    [1, 2, 3, 4],
    [0, 1, 2, 4],
    [0, 1, 2, 12],
  ]) {
    const slide = fixture().slides.find((s) => s.type === 'researchTimelineSlide')
    const { data } = slide
    data.start = 0
    data.end = offsets.at(-1)
    data.unit = '周'
    data.events = offsets.map((at, i) => ({
      elapsed: at - (offsets[i - 1] ?? 0),
      label: '查',
      body: '清点',
      gate: '完',
    }))
    const family = DESIGN.research.families[slide.type]
    const [left, , width] = family.variants.horizontal.regions.events
    for (const layoutId of ['horizontal', 'auto']) {
      const ops = createDeck(excerpt([{ ...slide, layoutId }])).patch.ops
      const frame = (role, i) => {
        const op = ops.find((o) => o.name?.endsWith('Event' + role + i))
        return [parseFloat(op.x), parseFloat(op.w)]
      }
      const centres = offsets.map((at) => left + 0.5 + ((width - 1) * at) / data.end)
      for (const role of ['Label', 'Body', 'Gate', 'Date']) {
        let right = 0
        for (const [i] of offsets.entries()) {
          const [x, w] = frame(role, i)
          assert.ok(x > right, role + i + ' overlaps the preceding event')
          right = x + w
          const [mx, mw] = frame('Number', i)
          assert.ok(Math.abs(mx + mw / 2 - centres[i]) < 1e-6)
          if (role === 'Date') {
            assert.ok(
              Math.abs(x + w / 2 - centres[i]) < 1e-6,
              `EventDate${i} drifted off EventNumber${i}`,
            )
            for (const [j, otherCx] of centres.entries()) {
              if (j !== i)
                assert.ok(
                  otherCx < x || otherCx > right,
                  `EventDate${i} sits over adjacent marker EventNumber${j}`,
                )
            }
          } else {
            assert.ok(x >= left - 1e-6 && right <= left + width + 1e-6)
          }
        }
      }
    }
  }
  // When dense markers shrink date boxes below text width, horizontal fails
  // closed instead of shifting a date pill onto a neighbour, and auto falls
  // back to vertical.
  const dense = fixture().slides.find((s) => s.type === 'researchTimelineSlide')
  dense.data.start = 0
  dense.data.end = 20
  dense.data.unit = '季度'
  dense.data.events = [0, 1, 2, 20].map((at, i, arr) => ({
    elapsed: at - (arr[i - 1] ?? 0),
    label: '核',
    body: '核验',
    gate: '通过',
  }))
  assert.throws(() => createDeck(excerpt([{ ...dense, layoutId: 'horizontal' }])))
  const auto = createDeck(excerpt([{ ...dense, layoutId: 'auto' }]))
  assert.equal(auto.designPlan.layouts[0].layoutId, 'vertical')
})

test('blue-research: cross-field and nonblank counterexamples fail before rendering', () => {
  const sample = (type) => structuredClone(fixture().slides.find((s) => s.type === type))
  const bad = (type, mutate, rx) => {
    const s = sample(type)
    mutate(s.data)
    const c = excerpt([s])
    assert.equal(valid(c).valid, false)
    assert.throws(() => createDeck(c), rx)
  }
  bad('researchBridgeSlide', (d) => (d.closing += 1), /must equal closing/)
  bad('researchMatrixSlide', (d) => d.rows[0].cells.pop(), /few items|every column/)
  bad('researchMatrixSlide', (d) => (d.columns[0].weight = 0), /exceed|minimum/)
  bad('researchTimelineSlide', (d) => (d.events[1].elapsed = 0), /ordered distinct/)
  bad('researchTimelineSlide', (d) => (d.events[3].elapsed = 100), /inside positive range/)
  bad('researchEvidenceSlide', (d) => d.chart.series[0].values.pop(), /match every category/)
  bad('researchEvidenceSlide', (d) => (d.chart.forecastFrom = 20), /Forecast boundary/)
  bad('researchEvidenceSlide', (d) => (d.chart.unit = ' '), /format|nonblank/)
  bad('researchEvidenceSlide', (d) => (d.chart.kind = 'combo'), /expected one/)
  bad('researchTiersSlide', (d) => (d.rows[0].value = -1), /minimum|nonnegative/)
  bad('researchScorecardSlide', (d) => (d.steps[0].owner = '   '), /format|nonblank/)
  bad('researchOverviewSlide', (d) => d.claims.push(d.claims[0]), /many items/)
  const missing = sample('researchFindingsSlide')
  delete missing.data.source
  assert.equal(valid(excerpt([missing])).valid, false)
  const long = sample('researchOverviewSlide')
  long.data.title = '长'.repeat(180)
  assert.equal(valid(excerpt([long])).valid, false)
  const op = sample('researchTiersSlide')
  op.customOps = []
  assert.equal(valid(excerpt([op])).valid, false)
  const unknown = sample('researchMatrixSlide')
  unknown.layoutId = 'invented'
  assert.equal(valid(excerpt([unknown])).valid, false)
  assert.throws(() => createDeck(excerpt([unknown])), /No layout fits/)
})
test('blue-research: wrong color, font, rule, effect, second orange focus are blocked', () => {
  const b = createDeck(fixture()),
    mutate = (fn) => {
      const p = structuredClone(b.patch)
      fn(p)
      assert.equal(checkDesignPatch(DESIGN, p).status, 'fail')
    }
  mutate((p) => (p.ops.find((o) => o.op === 'set-run').font.name = 'Unregistered Font'))
  mutate((p) => (p.ops.find((o) => o.op === 'set-shape' && o.fill?.color).fill.color = 'FF00FF'))
  mutate((p) => (p.ops.find((o) => o.op === 'set-run').font.italic = true))
  mutate((p) =>
    p.ops.push({
      op: 'set-shape',
      slide: 6,
      shape: { name: 'S6_EventNumber2' },
      fill: { type: 'solid', color: DESIGN.colors.orange },
    }),
  )
  mutate((p) =>
    p.ops.push({
      op: 'set-shape',
      slide: 2,
      shape: { name: 'S2_Background' },
      fill: { type: 'solid', color: DESIGN.colors.orange },
    }),
  )
  const d = structuredClone(DESIGN)
  d.rules.push({ id: 'unknown', check: 'unregistered-rule' })
  assert.throws(() => assertDesignContract(d), /Unknown design checker/)
})
test('blue-research: numeric-derived zero geometry is honest and composition failures are explicit', () => {
  const slide = fixture().slides.find((s) => s.type === 'researchTiersSlide')
  slide.data.rows.forEach((v) => (v.value = 0))
  const b = createDeck(excerpt([slide]))
  assert.ok(!b.patch.ops.some((o) => o.name?.includes('TierMicrobar')))
  const s = fixture().slides.find((s) => s.type === 'researchScorecardSlide')
  s.layoutId = 'register'
  s.data.steps.forEach((v) => (v.actions = ['One', 'Two', 'Three']))
  assert.equal(valid(excerpt([s])).valid, false)
  s.layoutId = 'steps'
  assert.equal(valid(excerpt([s])).valid, true)
  const t = fixture().slides.find((s) => s.type === 'researchTimelineSlide')
  t.layoutId = 'horizontal'
  t.data.events[1].elapsed = 0.01
  t.data.events[2].elapsed = 0.01
  assert.equal(valid(excerpt([t])).valid, false)
  t.layoutId = 'vertical'
  assert.equal(valid(excerpt([t])).valid, true)
})
