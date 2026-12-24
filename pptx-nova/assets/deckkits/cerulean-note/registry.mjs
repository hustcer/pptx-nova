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
  cover: ['memo-index', 'plate-right'],
  section: ['sidebar-right', 'open-split'],
  thesis: ['evidence-left', 'evidence-right'],
  matrix: ['bars-inline', 'summary-rail'],
  bridge: ['side-by-side', 'bridge-wide'],
  positioning: ['scatter-top', 'scatter-left'],
  catalyst: ['timeline-horizontal', 'timeline-rail'],
  risk: ['map-top', 'table-left'],
  tradeoff: ['columns-paired', 'quote-rail'],
  qa: ['chart-right', 'chart-left'],
  dossier: ['triptych-plates', 'feature-split'],
  decision: ['reviews-right', 'reviews-bottom'],
}

const expectedRegions = {
  cover: ['copy', 'agenda', 'metric'],
  section: ['hero', 'questions', 'sidebar'],
  thesis: ['evidence', 'theses'],
  matrix: ['table', 'total', 'synthesis'],
  bridge: ['waterfall', 'scenarios', 'assumptions', 'boundary'],
  positioning: ['scatter', 'strip', 'takeaway'],
  catalyst: ['timeline', 'sequence', 'precondition'],
  risk: ['map', 'redlines', 'table'],
  tradeoff: ['positive', 'negative', 'quote'],
  qa: ['answers', 'quote', 'chart'],
  dossier: ['gallery'],
  decision: ['table', 'reviews', 'action'],
}

const limits = {
  cover: { agenda: [4, 7] },
  section: { questions: [2, 3], scopeNotes: [3, 4] },
  thesis: {
    'chart.categories': [3, 5],
    paybackBars: [2, 3],
    marginBars: [3, 4],
    theses: [2, 3],
  },
  matrix: { rows: [3, 5] },
  bridge: { 'waterfall.items': [4, 6], 'scenarios.items': [3, 4] },
  positioning: { entities: [4, 5], metrics: [4, 4] },
  catalyst: { catalysts: [3, 4] },
  risk: { risks: [3, 4], 'redlines.bullets': [2, 3] },
  tradeoff: { positive: [2, 3], negative: [2, 3] },
  qa: { answers: [2, 2], 'chart.categories': [3, 6], 'chart.series': [1, 2] },
  dossier: { plates: [2, 3] },
  decision: { rows: [3, 4], reviews: [3, 4] },
}

function assert(d, { assertFrame }) {
  const f = d.note.families
  if (
    d.colors.paper !== 'FFFFFF' ||
    d.colors.ice !== 'EEF3F8' ||
    d.colors.navy !== '072535' ||
    d.colors.plum !== '490E5A' ||
    d.colors.cerulean !== '00A1C7' ||
    d.colors.ceruleanDk !== '007696' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Cerulean Note requires its paper-white/cerulean/plum/lake-navy palette and Inter + Noto Sans SC fonts',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Cerulean Note slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'note' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Cerulean Note composition')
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

function validate(type, data, path) {
  assertDesignValue(data, schemaFor(type), undefined, path)

  if (type === 'noteThesisSlide') {
    const cats = data.chart.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.chart.categories: duplicate category`)
    if (data.chart.values.length !== cats.length)
      throw Error(`${path}.chart.values: length must match categories`)
    if (data.chart.values.some((v) => !Number.isFinite(v) || v < 0))
      throw Error(`${path}.chart.values: finite non-negative values required`)
    if (data.paybackBars.some((b) => !Number.isFinite(b.value) || b.value <= 0))
      throw Error(`${path}.paybackBars: positive values required`)
    if (data.marginBars.some((b) => !Number.isFinite(b.value) || b.value <= 0))
      throw Error(`${path}.marginBars: positive values required`)
  }

  if (type === 'noteMatrixSlide') {
    if (!Number.isFinite(data.barMax) || data.barMax <= 0)
      throw Error(`${path}.barMax: positive maximum required`)
    for (const [ri, row] of data.rows.entries()) {
      if (!Number.isFinite(row.barValue) || row.barValue < 0 || row.barValue > data.barMax)
        throw Error(`${path}.rows[${ri}].barValue: must lie within 0..barMax (${data.barMax})`)
    }
  }

  if (type === 'noteBridgeSlide') {
    const items = data.waterfall.items
    if (items[0].kind !== 'total' || items.at(-1).kind !== 'total')
      throw Error(`${path}.waterfall.items: first and last items must have kind "total"`)
    let running = 0
    for (const [bi, item] of items.entries()) {
      if (bi === 0) {
        if (!Number.isFinite(item.value) || item.value <= 0)
          throw Error(`${path}.waterfall.items[0]: opening total must be positive`)
        running = item.value
      } else if (item.kind === 'total') {
        if (Math.abs(running - item.value) > 0.15)
          throw Error(
            `${path}.waterfall.items[${bi}]: total ${item.value} does not reconcile with running total ${running.toFixed(2)}`,
          )
        running = item.value
      } else {
        running += item.value
      }
    }
    const scLabels = data.scenarios.items.map((it) => it.label.trim())
    if (new Set(scLabels).size !== scLabels.length)
      throw Error(`${path}.scenarios.items: duplicate scenario label`)
    if (data.scenarios.items.some((it) => !Number.isFinite(it.value) || it.value < 0))
      throw Error(`${path}.scenarios.items: non-negative scenario values required`)
  }

  if (type === 'notePositioningSlide') {
    const ax = data.axis
    if (!(ax.xMin < ax.thresholdX && ax.thresholdX < ax.xMax))
      throw Error(`${path}.axis: expected xMin < thresholdX < xMax`)
    if (!(ax.yMin < ax.thresholdY && ax.thresholdY < ax.yMax))
      throw Error(`${path}.axis: expected yMin < thresholdY < yMax`)
    for (const [ei, ent] of data.entities.entries()) {
      if (ent.x < ax.xMin || ent.x > ax.xMax || ent.y < ax.yMin || ent.y > ax.yMax)
        throw Error(`${path}.entities[${ei}]: coordinates outside declared axis bounds`)
    }
    for (const [mi, met] of data.metrics.entries()) {
      if (met.values.length !== data.entities.length)
        throw Error(`${path}.metrics[${mi}].values: length must match entities count`)
      if (!Number.isFinite(met.max) || met.max <= 0)
        throw Error(`${path}.metrics[${mi}].max: positive max required`)
      if (met.values.some((v) => !Number.isFinite(v) || v < 0 || v > met.max))
        throw Error(`${path}.metrics[${mi}].values: each value must lie within 0..max`)
    }
  }

  if (type === 'noteRiskSlide') {
    const ax = data.axis
    if (!(ax.xMin < ax.thresholdX && ax.thresholdX < ax.xMax))
      throw Error(`${path}.axis: expected xMin < thresholdX < xMax`)
    if (!(ax.yMin < ax.thresholdY && ax.thresholdY < ax.yMax))
      throw Error(`${path}.axis: expected yMin < thresholdY < yMax`)
    for (const [ri, rk] of data.risks.entries()) {
      if (
        rk.probability < ax.xMin ||
        rk.probability > ax.xMax ||
        rk.impact < ax.yMin ||
        rk.impact > ax.yMax
      )
        throw Error(`${path}.risks[${ri}]: probability/impact outside declared axis bounds`)
    }
  }

  if (type === 'noteQaSlide') {
    const cats = data.chart.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.chart.categories: duplicate category`)
    for (const c of cats) {
      if (/[\r\n]/.test(c) || textUnits(c) > 12)
        throw Error(`${path}.chart.categories: shorten line category label`)
    }
    for (const sr of data.chart.series) {
      if (sr.values.length !== cats.length)
        throw Error(`${path}.chart.series: values length must match categories`)
      if (sr.values.some((v) => !Number.isFinite(v)))
        throw Error(`${path}.chart.series: finite values required`)
    }
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'noteCoverSlide')
      throw Error(
        'Complete Cerulean Note decks must open with noteCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (
      !['noteDecisionSlide', 'noteTradeoffSlide', 'noteThesisSlide'].includes(
        content.slides.at(-1).type,
      )
    )
      throw Error(
        'Complete Cerulean Note decks must close with noteDecisionSlide, noteTradeoffSlide, or noteThesisSlide (or set meta.designScope: "excerpt")',
      )
  }
  const totalPages = String(content.slides.length)
  for (const [s, slide] of content.slides.entries()) {
    const family = design.note.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.note.families, slide.type))
      throw Error(path + ': unsupported Cerulean Note slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page = `${s + 1} / ${totalPages}`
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
    fail('Cerulean Note slides require continuous crisp paper white ground (#FFFFFF)')
  if (op.op === 'add-chart' && !['column', 'line'].includes(op.kind))
    fail('Cerulean Note native charts are limited to 2D column and line charts')
  if ((op.op === 'set-chart' && op.view3D) || op.fill?.type === 'gradient')
    fail('Flat fills and 2D charts required')
  if (op.op === 'set-run' && op.font?.italic)
    fail('Cerulean Note keeps typography strictly upright for clean Latin/CJK legibility')
  if (op.op === 'add-shape' && !['rectangle', 'oval', 'ellipse', 'diamond'].includes(op.kind))
    fail('Only sharp flat rectangles, scatter/marker ovals, and catalyst diamonds are permitted')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline note tables cannot use built-in table banding flags')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline note tables')
      }
    }
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.note.families).find((t) => design.note.families[t] === f)
  function specimen(s, path) {
    if (s.type === 'object') {
      const req = s.required ?? []
      return Object.fromEntries(
        req.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    }
    if (s.type === 'array') {
      if (path === 'chart.categories') return ['Y1', 'Y2', 'Y3']
      if (path === 'chart.values') return [100, 150, 200]
      if (path === 'chart.series')
        return [
          { name: 'S1', values: [80, 85, 90] },
          { name: 'S2', values: [70, 72, 75] },
        ]
      if (path === 'waterfall.items')
        return [
          { label: 'Start', value: 100, kind: 'total' },
          { label: 'Step1', value: -40, kind: 'step' },
          { label: 'Step2', value: -20, kind: 'step' },
          { label: 'End', value: 40, kind: 'total' },
        ]
      if (path === 'scenarios.items')
        return [
          { label: 'Base', value: 200 },
          { label: 'Grant', value: 220 },
          { label: 'Stress', value: 120 },
        ]
      if (path === 'entities')
        return [
          { id: 'A', x: 16, y: 90, highlight: true, legend: 'A | 16%' },
          { id: 'B', x: 15, y: 95, highlight: true, legend: 'B | 15%' },
          { id: 'C', x: 11, y: 88, highlight: false },
          { id: 'D', x: 8, y: 86, highlight: false },
        ]
      if (path === 'metrics')
        return [
          { title: 'M1', max: 100, values: [90, 95, 85, 80] },
          { title: 'M2', max: 100, values: [88, 92, 82, 79] },
          { title: 'M3', max: 20, values: [14, 16, 10, 8] },
          { title: 'M4', max: 10, values: [2.5, 1.8, 4.1, 5.0] },
        ]
      if (path === 'risks')
        return [
          {
            name: 'R1',
            shortLabel: 'R1 35%',
            probability: 35,
            impact: 88,
            probImpactText: '35% · High',
            threshold: 'T1',
            direction: 'up',
            mitigation: 'M1',
            highlight: true,
          },
          {
            name: 'R2',
            shortLabel: 'R2 30%',
            probability: 30,
            impact: 82,
            probImpactText: '30% · High',
            threshold: 'T2',
            direction: 'down',
            mitigation: 'M2',
            highlight: true,
          },
          {
            name: 'R3',
            shortLabel: 'R3 22%',
            probability: 22,
            impact: 60,
            probImpactText: '22% · Med',
            threshold: 'T3',
            direction: 'up',
            mitigation: 'M3',
            highlight: false,
          },
        ]
      const len = f.capacity[path]?.[1] ?? s.maxItems ?? s.minItems ?? 2
      return Array.from({ length: len }, (_, idx) => {
        const item = specimen(s.items, path + '[]')
        if (path === 'rows' && type === 'noteMatrixSlide')
          return { ...item, barValue: 50, highlight: idx === 0 }
        if (path === 'paybackBars' || path === 'marginBars')
          return { ...item, value: 10 + idx * 5, highlight: idx === 0 }
        if (path === 'plates') return { ...item, emphasis: idx === 0 }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') {
      if (path === 'barMax') return 100
      if (path === 'axis.xMin') return type === 'noteRiskSlide' ? 15 : 0
      if (path === 'axis.thresholdX') return type === 'noteRiskSlide' ? 27.5 : 14
      if (path === 'axis.xMax') return type === 'noteRiskSlide' ? 40 : 20
      if (path === 'axis.yMin') return type === 'noteRiskSlide' ? 40 : 84
      if (path === 'axis.thresholdY') return type === 'noteRiskSlide' ? 75 : 92
      if (path === 'axis.yMax') return type === 'noteRiskSlide' ? 100 : 98
      return s.minimum ?? 10
    }
    if (s.type === 'boolean') return false
    return 'X'
  }
  const data = specimen(schemaFor(type), '')
  const out = {}
  for (const [layoutId, { regions }] of Object.entries(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '1 / 12', false, layoutId).flatMap(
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

export const NOTE_FAMILY = {
  key: 'note',
  name: 'cerulean-note/v1',
  assert,
  resolve,
  checks: { 'note-language': check },
  groups: {
    anchor: ['cover', 'section', 'decision'],
    quantitative: ['thesis', 'bridge', 'positioning', 'qa'],
    diagnostic: ['matrix', 'risk', 'catalyst'],
    narrative: ['tradeoff', 'dossier'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
