import { readFileSync } from 'node:fs'
import {
  assertDesignValue,
  designHash,
  selectDesignLayout,
  textUnits,
} from '../shared/design-contract.mjs'
import { pictureMode } from '../shared/picture-guides.mjs'
import { compose } from './layouts.mjs'

const schemaFor = (type) =>
  JSON.parse(readFileSync(new URL('./schemas/' + type + '.schema.json', import.meta.url)))

const variants = {
  cover: ['slash-right', 'plate-right'],
  summary: ['rail-right', 'rail-left'],
  section: ['slash-right', 'rail-index'],
  composition: ['charts-left', 'charts-right'],
  segment: ['matrix-top', 'economics-rail'],
  bridge: ['stack-left', 'bridge-top'],
  risk: ['table-full', 'table-split'],
  valuation: ['stack-classic', 'matrix-left'],
  benchmark: ['chart-left', 'chart-top'],
  proposition: ['pillar-left', 'pillar-right'],
  dossier: ['triptych-plates', 'feature-split'],
  approval: ['timeline-bottom', 'timeline-rail'],
}

const expectedRegions = {
  cover: ['copy', 'accent'],
  summary: ['ledger', 'mix', 'rail'],
  section: ['hero', 'questions', 'accent'],
  composition: ['charts', 'split', 'rail'],
  segment: ['board', 'unit'],
  bridge: ['trend', 'progression', 'bridge', 'notes'],
  risk: ['table', 'synthesis'],
  valuation: ['range', 'scenarios', 'sensitivity', 'assumptions'],
  benchmark: ['chart', 'table', 'note'],
  proposition: ['pillar', 'items'],
  dossier: ['gallery'],
  approval: ['groups', 'timeline'],
}

const limits = {
  cover: {},
  summary: { rows: [3, 4], mix: [3, 3], 'rail.statuses': [3, 4] },
  section: { questions: [2, 3] },
  composition: { donutSlices: [3, 4], linePoints: [3, 6], kpis: [2, 2] },
  segment: { segments: [3, 4] },
  bridge: { 'trend.categories': [3, 5], 'bridge.items': [5, 7], 'bridge.notes': [3, 4] },
  risk: { rows: [3, 4], groups: [2, 2] },
  valuation: {
    scenarios: [3, 3],
    'sensitivity.rows': [3, 3],
    'sensitivity.colHeaders': [3, 3],
    assumptions: [3, 4],
  },
  benchmark: { 'chart.categories': [3, 5], peers: [3, 4] },
  proposition: { items: [4, 5] },
  dossier: { plates: [2, 3] },
  approval: { groups: [3, 3], milestones: [3, 4] },
}

function assert(d, { assertFrame }) {
  const f = d.memo.families
  if (
    d.colors.paper !== 'F4F0E7' ||
    d.colors.rail !== 'A9472C' ||
    d.colors.copper !== 'B14E31' ||
    d.colors.copperInk !== '9A3D22' ||
    d.colors.blush !== 'EBDDD4' ||
    d.colors.navy !== '22324B' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Copper Memo requires its warm-parchment/burnt-copper/deep-navy palette and Inter + Noto Sans SC fonts',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Copper Memo slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'memo' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Copper Memo composition')
    const seen = new Set()
    for (const [id, { regions }] of Object.entries(family.variants)) {
      if (Object.keys(regions).sort().join() !== [...expectedRegions[role]].sort().join())
        throw Error(id + ': invalid regions')
      for (const [key, frame] of Object.entries(regions)) assertFrame(d, frame, id + '.' + key)
      const hash = designHash({ id, regions: Object.entries(regions).sort() })
      if (seen.has(hash)) throw Error(type + ': duplicate geometry')
      seen.add(hash)
    }
    const bounds = limits[role]
    if (Object.keys(family.capacity).length !== Object.keys(bounds).length)
      throw Error(type + ': missing or extra capacity')
    for (const [key, [min, max]] of Object.entries(family.capacity)) {
      if (
        !Object.hasOwn(bounds, key) ||
        !Number.isInteger(min) ||
        !Number.isInteger(max) ||
        min > max ||
        min < bounds[key][0] ||
        max > bounds[key][1]
      )
        throw Error(key + ': invalid capacity')
    }
  }
}

function validateNav(nav, path) {
  if (!nav) return
  if (!Number.isInteger(nav.active) || nav.active < 0 || nav.active >= nav.steps.length)
    throw Error(`${path}.nav.active: must be an integer index within nav.steps`)
}

function validate(type, data, path) {
  assertDesignValue(data, schemaFor(type), undefined, path)
  validateNav(data.nav, path)

  if (type === 'memoCompositionSlide') {
    const sliceSum = data.donutSlices.reduce((acc, s) => acc + s.value, 0)
    if (sliceSum <= 0) throw Error(`${path}.donutSlices: positive slice values required`)
    if (data.donutSlices.some((s) => !Number.isFinite(s.value) || s.value <= 0))
      throw Error(`${path}.donutSlices: every slice must be > 0`)
    const lineCats = data.linePoints.map((p) => p.label.trim())
    if (new Set(lineCats).size !== lineCats.length)
      throw Error(`${path}.linePoints: duplicate category label`)
    for (const p of data.linePoints) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 10)
        throw Error(`${path}.linePoints: shorten line category label`)
    }
    if (
      data.splitBar.leftCount <= 0 ||
      data.splitBar.rightCount <= 0 ||
      !Number.isFinite(data.splitBar.leftCount) ||
      !Number.isFinite(data.splitBar.rightCount)
    )
      throw Error(`${path}.splitBar: positive leftCount and rightCount required`)
  }

  if (type === 'memoSegmentSlide') {
    for (const [si, seg] of data.segments.entries()) {
      if (seg.revenue <= 0 || seg.grossPct <= 0 || seg.grossPct > 100)
        throw Error(`${path}.segments[${si}]: positive revenue and grossPct (0..100] required`)
      if (seg.retentionPct <= 0 || seg.retentionPct > 100)
        throw Error(`${path}.segments[${si}]: retentionPct must be in (0..100]`)
    }
    if (
      data.unitEconomics.costPct <= 0 ||
      data.unitEconomics.costPct >= 100 ||
      !Number.isFinite(data.unitEconomics.costPct)
    )
      throw Error(`${path}.unitEconomics.costPct: must be strictly between 0 and 100`)
  }

  if (type === 'memoBridgeSlide') {
    const cats = data.trend.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.trend.categories: duplicate category`)
    for (const sr of data.trend.series) {
      if (sr.values.length !== cats.length)
        throw Error(`${path}.trend.series: values length must match categories`)
    }
    if (data.bridge.items[0].kind !== 'total' || data.bridge.items.at(-1).kind !== 'total')
      throw Error(`${path}.bridge.items: first and last items must have kind "total"`)
    let running = 0
    for (const [bi, item] of data.bridge.items.entries()) {
      if (bi === 0) {
        if (item.value <= 0) throw Error(`${path}.bridge.items[0]: opening total must be positive`)
        running = item.value
      } else if (item.kind === 'total') {
        if (Math.abs(running - item.value) > 0.15)
          throw Error(
            `${path}.bridge.items[${bi}]: subtotal/total ${item.value} does not reconcile with running total ${running.toFixed(2)}`,
          )
        running = item.value
      } else {
        running += item.value
      }
    }
  }

  if (type === 'memoRiskSlide') {
    const totalGrouped = data.groups.reduce((acc, g) => acc + g.rowCount, 0)
    if (totalGrouped !== data.rows.length)
      throw Error(
        `${path}.groups: rowCount sum (${totalGrouped}) must equal rows length (${data.rows.length})`,
      )
  }

  if (type === 'memoValuationSlide') {
    const rg = data.range
    if (!(rg.axisMin < rg.low && rg.low < rg.high && rg.high < rg.axisMax))
      throw Error(`${path}.range: expected axisMin < low < high < axisMax`)
    if (
      rg.recommended < rg.axisMin ||
      rg.recommended > rg.axisMax ||
      rg.ask < rg.axisMin ||
      rg.ask > rg.axisMax
    )
      throw Error(`${path}.range: recommended and ask markers must lie inside axisMin..axisMax`)
    const probSum = data.scenarios.reduce((acc, s) => acc + s.probability, 0)
    if (Math.abs(probSum - 100) > 1.01)
      throw Error(`${path}.scenarios: probabilities must total 100 (got ${probSum})`)
    if (
      data.sensitivity.baseRow < 0 ||
      data.sensitivity.baseRow >= data.sensitivity.rows.length ||
      data.sensitivity.baseCol < 0 ||
      data.sensitivity.baseCol >= data.sensitivity.colHeaders.length
    )
      throw Error(`${path}.sensitivity: baseRow/baseCol out of matrix bounds`)
    for (const [ri, row] of data.sensitivity.rows.entries()) {
      if (row.values.length !== data.sensitivity.colHeaders.length)
        throw Error(`${path}.sensitivity.rows[${ri}]: values count must match colHeaders`)
    }
  }

  if (type === 'memoBenchmarkSlide') {
    const cats = data.chart.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.chart.categories: duplicate category`)
    for (const sr of data.chart.series) {
      if (sr.values.length !== cats.length)
        throw Error(`${path}.chart.series: values length must match categories`)
    }
    const focusCount = data.peers.filter((p) => p.focus).length
    if (focusCount > 1) throw Error(`${path}.peers: at most one focus peer row allowed`)
  }

  if (type === 'memoApprovalSlide') {
    const totalRows = data.groups.reduce((acc, g) => acc + g.rows.length, 0)
    if (totalRows > 10)
      throw Error(`${path}.groups: at most 10 total checklist rows fit cleanly above the timeline`)
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'memoCoverSlide')
      throw Error(
        'Complete Copper Memo decks must open with memoCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (
      !['memoApprovalSlide', 'memoSummarySlide', 'memoPropositionSlide'].includes(
        content.slides.at(-1).type,
      )
    )
      throw Error(
        'Complete Copper Memo decks must close with memoApprovalSlide, memoPropositionSlide, or memoSummarySlide (or set meta.designScope: "excerpt")',
      )
  }
  const totalPages = String(content.slides.length).padStart(2, '0')
  for (const [s, slide] of content.slides.entries()) {
    const family = design.memo.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.memo.families, slide.type))
      throw Error(path + ': unsupported Copper Memo slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page = `${String(s + 1).padStart(2, '0')} / ${totalPages}`
    const errors = []
    const candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const components = compose(
          design,
          family.role,
          regions,
          slide.data,
          page,
          preview,
          layoutId,
        )
        candidates.push({
          layoutId,
          components,
          background: 'paper',
          role: family.role,
          fingerprint: designHash({ role: family.role, layoutId, regions }),
        })
      } catch (e) {
        errors.push(layoutId + ': ' + e.message)
      }
    }
    let selected
    try {
      selected = selectDesignLayout(candidates, slide.layoutId ?? 'auto', layouts, 2)
    } catch (e) {
      throw Error(path + ': ' + e.message + (errors.length ? ' (' + errors.join('; ') + ')' : ''))
    }
    if (selected.repeated) throw Error(path + ': repeated composition')
    layouts.push({
      ...selected,
      slideIndex: s,
      slideType: slide.type,
      candidates: candidates.map((c) => c.layoutId),
      reason: slide.layoutId && slide.layoutId !== 'auto' ? 'explicit' : 'fit-and-rhythm',
    })
  }
  return { layouts, warnings: [] }
}

function check(d, op, fail) {
  if (
    op.op === 'set-slide-background' &&
    (op.fill?.type !== 'solid' || op.fill.color !== d.colors.paper)
  )
    fail('Copper Memo slides require continuous warm parchment ground (#F4F0E7)')
  if (op.op === 'add-chart' && !['column', 'line', 'doughnut'].includes(op.kind))
    fail('Copper Memo native charts are limited to 2D column, line, and doughnut charts')
  if ((op.op === 'set-chart' && op.view3D) || op.fill?.type === 'gradient')
    fail('Flat fills and 2D charts required')
  if (op.op === 'set-run' && op.font?.italic)
    fail('Copper Memo keeps typography strictly upright for clean Latin/CJK legibility')
  if (
    op.op === 'add-shape' &&
    !['rectangle', 'chevron', 'oval', 'ellipse', 'diamond'].includes(op.kind)
  )
    fail('Only flat rectangles, chevrons, data/number ovals, and valuation diamonds are permitted')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline memo tables cannot use banding')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline memo tables')
      }
    }
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.memo.families).find((t) => design.memo.families[t] === f)
  function specimen(s, path) {
    if (s.type === 'object') {
      const req = s.required ?? []
      return Object.fromEntries(
        req.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    }
    if (s.type === 'array') {
      if (path === 'nav.steps') return ['S1', 'S2', 'S3', 'S4', 'S5']
      if (path === 'groups' && type === 'memoRiskSlide')
        return [
          { label: 'G1', tone: 'navy', rowCount: 2 },
          { label: 'G2', tone: 'steel', rowCount: 2 },
        ]
      if (path === 'bridge.items') {
        return [
          { label: 'Start', value: 50, kind: 'total' },
          { label: 'Step1', value: -10, kind: 'step' },
          { label: 'Mid', value: 40, kind: 'total' },
          { label: 'Step2', value: -10, kind: 'step' },
          { label: 'End', value: 30, kind: 'total' },
        ]
      }
      if (path === 'groups' && type === 'memoApprovalSlide') {
        return [
          {
            title: 'I. A',
            tone: 'navy',
            rows: [{ text: 'X', state: 'OK', due: '—', owner: 'IC', statusTone: 'navy' }],
          },
          {
            title: 'II. B',
            tone: 'steel',
            rows: [{ text: 'X', state: '—', due: 'Aug 1', owner: 'Ops', statusTone: 'muted' }],
          },
          {
            title: 'III. C',
            tone: 'copper',
            rows: [{ text: 'X', state: 'OPEN', due: '—', owner: 'Risk', statusTone: 'copperInk' }],
          },
        ]
      }
      if (path === 'scenarios') {
        return [
          { label: 'Down', valueText: '360', probability: 25, focus: false },
          { label: 'Base', valueText: '420', probability: 50, focus: true },
          { label: 'Up', valueText: '490', probability: 25, focus: false },
        ]
      }
      if (path === 'sensitivity.colHeaders') return ['C1', 'C2', 'C3']
      if (path === 'sensitivity.rows') {
        return [
          { label: 'R1', values: ['10', '20', '30'] },
          { label: 'R2', values: ['15', '25', '35'] },
          { label: 'R3', values: ['20', '30', '40'] },
        ]
      }
      if (path === 'trend.categories' || path === 'chart.categories') return ['Y1', 'Y2', 'Y3']
      if (path === 'trend.series' || path === 'chart.series') {
        return [
          { name: 'S1', values: [20, 22, 24] },
          { name: 'S2', values: [80, 75, 65] },
        ]
      }
      if (path === 'linePoints') {
        return [
          { label: '2023', value: 88 },
          { label: '2024', value: 90 },
          { label: '2025', value: 92 },
        ]
      }
      if (path === 'donutSlices') {
        return [
          { label: 'A', value: 70 },
          { label: 'B', value: 20 },
          { label: 'C', value: 10 },
        ]
      }
      const len = f.capacity[path]?.[1] ?? s.maxItems ?? s.minItems ?? 2
      return Array.from({ length: len }, (_, idx) => {
        const item = specimen(s.items, path + '[]')
        if (path === 'segments')
          return { ...item, revenue: 100 - idx * 20, grossPct: 30, retentionPct: 90 }
        if (path === 'peers') return { ...item, focus: idx === 0 }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') {
      if (path === 'nav.active') return 0
      if (path === 'range.axisMin') return 300
      if (path === 'range.low') return 350
      if (path === 'range.recommended') return 420
      if (path === 'range.ask') return 460
      if (path === 'range.high') return 500
      if (path === 'range.axisMax') return 550
      if (path === 'sensitivity.baseRow' || path === 'sensitivity.baseCol') return 1
      if (path === 'unitEconomics.costPct') return 68
      if (path === 'splitBar.leftCount') return 45
      if (path === 'splitBar.rightCount') return 19
      return s.minimum ?? 10
    }
    if (s.type === 'boolean') return false
    return 'X'
  }
  const data = specimen(schemaFor(type), '')
  const out = {}
  for (const [layoutId, { regions }] of Object.entries(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '01 / 12', false, layoutId).flatMap(
      (c) => c.bindings ?? [c],
    )) {
      if (!c.style || ['structural', 'derived'].includes(c.path)) continue
      const key = c.path.replace(/\[\d+\]/g, '[]')
      const [, , widthIn, heightIn] = c.allocatedFrame
      const fontPt = c.style.sizePt
      if (!out[key] || widthIn < out[key].widthIn)
        out[key] = {
          fontPt,
          widthIn,
          heightIn,
          lineHeight: c.style.lineHeight,
          maxLines: Math.max(
            1,
            Math.floor(((heightIn - 0.023) * 72) / fontPt / (fontPt >= 22 ? 1.18 : 1.5)),
          ),
        }
    }
  }
  return out
}

export const MEMO_FAMILY = {
  key: 'memo',
  name: 'copper-memo/v1',
  assert,
  resolve,
  checks: { 'memo-language': check },
  groups: {
    anchor: ['cover', 'section', 'approval'],
    quantitative: ['composition', 'bridge', 'benchmark', 'valuation'],
    diagnostic: ['summary', 'segment', 'risk'],
    narrative: ['proposition', 'dossier'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
