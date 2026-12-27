import { withoutSemanticIcons } from '../helpers/semantic-icons.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import {
  createDeck,
  DESIGN,
} from '../../../pptx-nova/assets/deckkits/teal-journal/teal-journal.kit.mjs'
import { journalSpecimen } from '../../../pptx-nova/assets/deckkits/teal-journal/registry.mjs'
import { chartNumberFormat } from '../../../pptx-nova/assets/deckkits/teal-journal/layouts.mjs'
import {
  assertDesignContract,
  checkDesignPatch,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
const file = (p) =>
  withoutSemanticIcons(
    'teal-journal',
    JSON.parse(
      readFileSync(
        new URL(`../../../pptx-nova/assets/deckkits/teal-journal/${p}`, import.meta.url),
      ),
    ),
  )
const fixture = () => file('examples/content.json')
const excerpt = (slides) => ({ meta: { deckkit: 'teal-journal', designScope: 'excerpt' }, slides })
test('teal-journal: cover image regions contain editable native artwork by default', () => {
  for (const layoutId of ['angular', 'inset']) {
    const slide = structuredClone(fixture().slides[0])
    slide.layoutId = layoutId
    const built = createDeck(excerpt([slide]))
    const art = built.patch.ops.filter((o) => o.op === 'add-freeform' && /_Artwork/.test(o.name))
    assert.ok(art.length >= 3, 'A caption and empty field are not a finished illustration')
    assert.equal(built.designCheck.status, 'pass')
    assert.equal(
      built.patch.ops.some((o) => o.op === 'add-image'),
      false,
    )
  }
})
test('teal-journal: cover artwork choices are bounded, content-independent native compositions', () => {
  for (const layoutId of ['angular', 'inset']) {
    const signatures = []
    for (const artwork of ['contours', 'documents', 'connections']) {
      const slide = structuredClone(fixture().slides[0])
      Object.assign(slide, { layoutId })
      Object.assign(slide.data, {
        artwork,
        title: 'Shared repair tools',
        assetCaption: 'LOCAL REPAIR',
      })
      const content = excerpt([slide])
      assert.equal(validateDeckkitContent(content, { mode: 'delivery' }).valid, true)
      const built = createDeck(content)
      assert.equal(built.designCheck.status, 'pass')
      const paths = built.designPlan.layouts[0].components.filter((c) =>
        c.name.startsWith('Artwork'),
      )
      assert.ok(paths.length >= 3)
      for (const c of paths) {
        assert.equal(c.kind, 'path')
        for (const cmd of c.path.commands)
          for (const key of ['x', 'y', 'x1', 'y1', 'x2', 'y2'])
            if (key in cmd) assert.ok(cmd[key] >= 0 && cmd[key] <= 100000)
      }
      const serialized = JSON.stringify(built.patch)
      assert.doesNotMatch(serialized, /PPTX ROADSHOW|HUSTCER|BUILD WITH|IMAGE SHELL/)
      signatures.push(JSON.stringify(paths.map((c) => c.path)))
      slide.data.artwork = 'unregistered-photo'
      assert.equal(validateDeckkitContent(content, { mode: 'delivery' }).valid, false)
    }
    assert.equal(new Set(signatures).size, 3)
  }
})
test('teal-journal: both anatomy image regions use shared artwork and preserve caption capacity', () => {
  for (const layoutId of ['center', 'offset']) {
    const slide = structuredClone(fixture().slides.find((s) => s.type === 'journalAnatomySlide'))
    slide.layoutId = layoutId
    const built = createDeck(excerpt([slide]))
    const cs = built.designPlan.layouts[0].components
    assert.ok(cs.filter((c) => c.name.startsWith('Artwork') && c.kind === 'path').length >= 3)
    const caption = cs.find((c) => c.name === 'SampleImage')
    assert.ok(caption.paths.some((p) => p.endsWith('.data.sample.imageCaption')))
    assert.equal(caption.frame[2], 3.65 - 0.26)
    assert.equal(caption.frame[3], 0.62)
    assert.equal(built.designCheck.status, 'pass')
  }
})
test('teal-journal: qualitative narrative needs no invented numeric evidence', () => {
  const data = {
    title: 'Repair library',
    subtitle: 'A qualitative service plan',
    eyebrow: 'COMMUNITY',
    verdict: 'Priorities are not budget allocations',
    source: 'Workshop notes',
    lead: { heading: 'Shared tools', body: 'Borrow, repair and return household equipment.' },
    sections: [
      { heading: 'Volunteer support', body: 'Provide training and supervised repair sessions.' },
      { heading: 'Local access', body: 'Accept requests from residents and neighbourhood groups.' },
    ],
  }
  for (const layoutId of ['leadLeft', 'columns']) {
    const c = excerpt([{ type: 'journalNarrativeSlide', layoutId, data }])
    const v = validateDeckkitContent(c, { mode: 'delivery' })
    assert.equal(v.valid, true, JSON.stringify(v.errors))
    const b = createDeck(c)
    assert.equal(b.designCheck.status, 'pass')
    assert.equal(
      b.patch.ops.some((o) => ['add-chart', 'add-table'].includes(o.op)),
      false,
    )
    for (const text of [
      data.lead.heading,
      data.lead.body,
      ...data.sections.flatMap((s) => [s.heading, s.body]),
    ])
      assert.ok(
        b.patch.ops.some((o) => o.text === text),
        text,
      )
    for (const mutate of [
      (d) => {
        d.sections[0].body = '   '
      },
      (d) => {
        d.sections.push(...Array(4).fill(d.sections[0]))
      },
      (d) => {
        d.sections[0].body = 'unbounded content '.repeat(400)
      },
    ]) {
      const bad = structuredClone(c)
      mutate(bad.slides[0].data)
      assert.equal(validateDeckkitContent(bad, { mode: 'delivery' }).valid, false)
    }
  }
})
test('teal-journal: narrative text capacity preserves multiline input and selects a fitting layout', () => {
  const c = file('examples/narrative-content.json')
  const slide = structuredClone(c.slides[3])
  const body = Array(9).fill('Repair 工具').join('\n')
  for (const section of slide.data.sections) section.body = body
  slide.layoutId = 'auto'
  const content = excerpt([slide])
  assert.equal(validateDeckkitContent(content, { mode: 'delivery' }).valid, true)
  const built = createDeck(content)
  assert.equal(built.designPlan.layouts[0].layoutId, 'columns')
  assert.equal(
    built.designPlan.layouts[0].components.filter(
      (c) => c.name.startsWith('NarrativeBody') && c.text === body,
    ).length,
    4,
  )
  const rows = structuredClone(content)
  rows.slides[0].layoutId = 'leadLeft'
  assert.equal(validateDeckkitContent(rows, { mode: 'delivery' }).valid, false)
  const overflow = structuredClone(content)
  overflow.slides[0].data.sections[0].body += '\nExtra 内容'
  assert.equal(validateDeckkitContent(overflow, { mode: 'delivery' }).valid, false)
})
test('teal-journal: registered source signatures and native evidence remain editable', () => {
  const b = createDeck(fixture())
  assert.equal(b.designCheck.status, 'pass')
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-slide').length, 8)
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-chart').length, 1)
  assert.equal(b.patch.ops.filter((o) => o.op === 'add-table').length, 1)
  assert.equal(
    b.patch.ops.some((o) => ['add-image', 'add-group'].includes(o.op)),
    false,
  )
  for (const name of [
    'CoverAngularField',
    'CoverCoralEdge',
    'CoverSquare',
    'SeasonSquare3',
    'CalendarEndTick',
    'PhaseDot3Inner',
    'JourneySegment2',
    'LeaderDot5',
    'SampleCTA',
    'KPIField',
    'RoadmapSection2',
    'AllocationSegment3',
  ])
    assert.ok(
      b.patch.ops.some((o) => o.name?.endsWith(name)),
      name,
    )
  for (const [slide, layout] of b.designPlan.layouts.entries()) {
    for (const c of layout.components.filter((item) => item.kind === 'owned')) {
      const name = `S${slide}_${c.name}`
      const shape = b.patch.ops.find((o) => o.op === 'add-shape' && o.name === name)
      assert.equal(shape.text, c.text)
      assert.ok(!b.patch.ops.some((o) => o.shape?.name === name && o.text !== undefined))
    }
  }
  const cta = b.patch.ops.find(
    (o) => o.op === 'set-text-frame' && o.frame && o.shape.name.endsWith('SampleCTA'),
  )
  assert.equal(cta.frame.verticalAnchor, 'middle')
  assert.equal(cta.frame.marginLeft, '0.12in')
})
for (const [type, f] of Object.entries(DESIGN.journal.families))
  test(`teal-journal ${type}: minimum/maximum, nonreference and distinct real layouts`, () => {
    for (const max of [false, true]) {
      const data =
          type === 'journalDiagramSlide'
            ? {
                label: 'SYSTEM',
                title: 'Flow',
                body: 'Two steps.',
                source: 'Internal note',
                diagram: max
                  ? {
                      kind: 'architecture',
                      layers: [
                        { label: 'L1', nodes: ['A', 'B'] },
                        { label: 'L2', nodes: ['C', 'D'] },
                      ],
                    }
                  : { kind: 'process', steps: ['A', 'B'] },
              }
            : journalSpecimen(file(`schemas/${type}.schema.json`), 0, max),
        fingerprints = []
      for (const layoutId of Object.keys(f.variants)) {
        const c = excerpt([{ type, layoutId, data }]),
          v = validateDeckkitContent(c, { mode: 'delivery' })
        assert.equal(v.valid, true, JSON.stringify(v.errors))
        const b = createDeck(c)
        assert.equal(b.designCheck.status, 'pass')
        assert.deepEqual(b, createDeck(structuredClone(c)))
        assert.doesNotMatch(JSON.stringify(b.patch), /Jiangnan|overnight|merchant|canal|RMB|2026/i)
        fingerprints.push(b.designPlan.layouts[0].fingerprint)
      }
      assert.equal(new Set(fingerprints).size, 2, 'layout geometry must differ')
    }
  })
test('teal-journal: alternate and mixed community inputs preserve every supplied string', () => {
  for (const name of ['content', 'alternate-content', 'community-content']) {
    const c = file(`examples/${name}.json`),
      v = validateDeckkitContent(c, { mode: 'delivery' })
    assert.equal(v.valid, true, JSON.stringify(v.errors))
    const text = JSON.stringify(createDeck(c).patch)
    const collect = (v) => {
      if (typeof v === 'string') return [v]
      if (Array.isArray(v)) return v.flatMap(collect)
      if (v && typeof v === 'object')
        return Object.entries(v)
          .filter(([k]) => !['align', 'status'].includes(k))
          .flatMap(([, x]) => collect(x))
      return []
    }
    for (const s of c.slides)
      for (const value of collect(s.data))
        assert.ok(
          text.includes(JSON.stringify(value).slice(1, -1)) ||
            text
              .replaceAll('\\n', '')
              .includes(JSON.stringify(value).slice(1, -1).replaceAll('\\n', '')),
          value,
        )
  }
  const other = JSON.stringify(createDeck(file('examples/community-content.json')).patch)
  assert.doesNotMatch(other, /Jiangnan|overnight|merchant|canal|RMB/i)
})
test('teal-journal: malformed, missing, excess and cadence counterexamples fail closed', () => {
  const mutations = [
    (c) => delete c.slides[0].data.source,
    (c) => delete c.slides[1].data.unit,
    (c) => delete c.slides[4].data.unit,
    (c) => delete c.slides[5].data.sample.cta,
    (c) => c.slides[2].data.rows[0].pop(),
    (c) => c.slides[2].data.rows.push(...Array(3).fill(c.slides[2].data.rows[0])),
    (c) => (c.slides[2].data.focusColumn = 9),
    (c) => c.slides[3].data.allocation.forEach((v) => (v.value = 0)),
    (c) => (c.slides[3].data.allocation[0].value = -1),
    (c) => (c.slides[3].data.phases[1].start = 1),
    (c) => (c.slides[4].data.steps[0].end = 6),
    (c) => (c.slides[4].data.steps[2].end = 25),
    (c) => c.slides[5].data.annotations.pop(),
    (c) => c.slides[5].data.comparison.forEach((v) => (v.value = 0)),
    (c) => (c.slides[1].data.points[0].value = null),
    (c) => (c.slides[0].data.title = '界'.repeat(150)),
    (c) => (c.slides[0].data.markers[0] = '预约登记'),
    (c) => (c.slides[0].customOps = [{ op: 'add-shape', name: 'SecondFocus' }]),
    (c) => (c.slides[0].data.businessPolicy = 'reference policy'),
    (c) => (c.slides[7].data.actions[0].owner = ' '),
    (c) => (c.slides[0].layoutId = 'unknown'),
    (c) => (c.slides = Array.from({ length: 3 }, () => structuredClone(c.slides[1]))),
  ]
  for (const mutate of mutations) {
    const c = fixture()
    mutate(c)
    const v = validateDeckkitContent(c, { mode: 'delivery' })
    assert.equal(v.valid, false, String(mutate))
    assert.ok(v.errors.length)
  }
})
test('teal-journal: rules, palette, font, shapes and source photo leakage are guarded', () => {
  for (const mutate of [
    (d) => d.rules.push({ id: 'unregistered', check: 'unknown-check' }),
    (d) => (d.colors.paper = 'FFFFFF'),
    (d) =>
      (d.journal.families.journalCoverSlide.variants.extra =
        d.journal.families.journalCoverSlide.variants.inset),
  ]) {
    const d = structuredClone(DESIGN)
    mutate(d)
    assert.throws(() => assertDesignContract(d))
  }
  const b = createDeck(fixture())
  for (const extra of [
    {
      op: 'add-text-box',
      slide: 0,
      name: 'Rogue',
      x: '1in',
      y: '1in',
      w: '1in',
      h: '1in',
      font: { name: 'Comic Sans MS', size: '5pt', color: 'FF0000' },
    },
    { op: 'set-slide-background', slide: 0, fill: { type: 'solid', color: 'FFFFFF' } },
    {
      op: 'add-shape',
      slide: 0,
      name: 'Card',
      kind: 'roundRect',
      x: '1in',
      y: '1in',
      w: '1in',
      h: '1in',
    },
  ])
    assert.equal(
      checkDesignPatch(DESIGN, { ...b.patch, ops: [...b.patch.ops, extra] }).status,
      'fail',
    )
  for (const name of [
    'teal-journal.kit.mjs',
    'components.mjs',
    'layouts.mjs',
    'registry.mjs',
    'examples/content.json',
    'examples/community-content.json',
  ])
    assert.doesNotMatch(
      readFileSync(
        new URL(`../../../pptx-nova/assets/deckkits/teal-journal/${name}`, import.meta.url),
        'utf8',
      ),
      /travel-green-handbook\.jpg|3562cb89fb6f3d26|\/Users\//,
    )
})
test('teal-journal: outlook chart choices preserve raw data and the default bar', () => {
  for (const layoutId of ['leadLeft', 'leadRight']) {
    const slide = fixture().slides[1]
    slide.layoutId = layoutId
    slide.data.points = [
      { label: 'Apr', value: -1.25 },
      { label: 'May', value: 0 },
      { label: 'Jun', value: 3.75 },
    ]
    const content = excerpt([slide])
    const original = createDeck(content).patch
    for (const kind of ['bar', 'column', 'line']) {
      slide.data.chartKind = kind
      const validation = validateDeckkitContent(content, { mode: 'delivery' })
      assert.ok(validation.valid, JSON.stringify(validation.errors))
      const built = createDeck(content)
      assert.equal(built.designCheck.status, 'pass')
      const { ops } = built.patch
      const charts = ops.filter((o) => o.op === 'add-chart')
      assert.equal(charts.length, 1)
      assert.equal(charts[0].kind, kind)
      assert.deepEqual(charts[0].data.categories, ['Apr', 'May', 'Jun'])
      assert.deepEqual(charts[0].data.series[0].values, [-1.25, 0, 3.75])
      if (kind === 'bar') assert.deepEqual(built.patch, original)
      if (kind === 'line') {
        assert.equal(charts[0].variant, 'markers')
        assert.equal(ops.find((o) => o.op === 'set-chart').series[0].points[0].point, 2)
      }
    }
    slide.data.chartKind = 'pie'
    assert.equal(validateDeckkitContent(content, { mode: 'delivery' }).valid, false)
    const invalid = structuredClone(original)
    invalid.ops.find((o) => o.op === 'add-chart').kind = 'pie'
    assert.equal(checkDesignPatch(DESIGN, invalid).status, 'fail')
  }
})
test('teal-journal: finite raw values, zero/negative/tiny signs and proportional geometry', () => {
  const c = fixture()
  c.slides[1].data.points = [
    { label: 'negative', value: -2 },
    { label: 'zero', value: 0 },
    { label: 'tiny', value: 1e-7 },
    { label: 'positive', value: 5 },
  ]
  const b = createDeck(c),
    chart = b.patch.ops.find((o) => o.op === 'add-chart')
  assert.deepEqual(chart.data.series[0].values, [-2, 0, 1e-7, 5])
  assert.equal(chartNumberFormat([-2, 0, 1e-7, 5]), '0.00E+00')
  const chartStyle = b.patch.ops.find((o) => o.op === 'set-chart')
  assert.equal(chartStyle.dataLabels[0].numberFormat, '0.00E+00')
  assert.ok(chartStyle.axes.find((a) => a.axis === 'value').scale.min < -2)
  assert.equal(chartNumberFormat([48, 64]), '0')
  const p = b.designPlan.layouts[3].components.filter((c) => /^AllocationSegment/.test(c.name))
  assert.ok(Math.abs(p[1].frame[2] / p[0].frame[2] - 5.25 / 4.2) < 1e-9)
  c.slides[3].data.allocation[0].value = 0
  assert.doesNotThrow(() => createDeck(c))
  c.slides[5].data.comparison[0].value = -6.8
  const negative = createDeck(c).designPlan.layouts[5].components.find(
    (c) => c.name === 'ComparisonBar0',
  )
  assert.ok(negative.frame[2] > 0)
})
