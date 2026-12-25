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
  cover: ['executive-cover', 'plate-right'],
  section: ['navy-mosaic', 'mint-band'],
  bridge: ['bridge-left', 'bridge-top'],
  trend: ['chart-left', 'chart-right'],
  column: ['chart-right', 'chart-left'],
  matrix: ['bars-inline', 'summary-rail'],
  economics: ['readout-rail', 'readout-band'],
  fourcol: ['four-columns', 'focus-panel'],
  scenario: ['fan-left', 'fan-wide'],
  risk: ['rule-top', 'rule-rail'],
  dossier: ['triptych-plates', 'feature-split'],
  resolution: ['gates-bottom', 'gates-right'],
}

const expectedRegions = {
  cover: ['hero', 'kpis', 'decision'],
  section: ['hero', 'questions', 'mosaic'],
  bridge: ['waterfall', 'drivers', 'note'],
  trend: ['chart', 'ranking', 'conclusion', 'note'],
  column: ['argument', 'conclusion', 'chart', 'note'],
  matrix: ['table', 'note', 'conclusion'],
  economics: ['columns', 'readouts', 'synthesis'],
  fourcol: ['pillars', 'panels'],
  scenario: ['fan', 'assumptions', 'sensitivity'],
  risk: ['banner', 'table', 'note'],
  dossier: ['gallery'],
  resolution: ['table', 'cadence', 'trigger'],
}

const limits = {
  cover: { kpis: [2, 2] },
  section: { questions: [2, 3] },
  bridge: { items: [4, 6], drivers: [3, 4] },
  trend: { 'chart.categories': [2, 5], 'chart.series': [2, 4], ranking: [3, 4] },
  column: { 'chart.categories': [3, 6], 'chart.series': [1, 2], arguments: [2, 3] },
  matrix: { rows: [3, 5] },
  economics: { columns: [3, 3], readouts: [3, 4] },
  fourcol: { pillars: [4, 4] },
  scenario: { assumptions: [3, 3], sensitivityRows: [2, 3] },
  risk: { risks: [4, 5] },
  dossier: { plates: [2, 3] },
  resolution: { rows: [3, 4], gates: [2, 3] },
}

function assert(d, { assertFrame }) {
  const f = d.outlook.families
  if (
    d.colors.paper !== 'FFFFFF' ||
    d.colors.navy !== '000533' ||
    d.colors.cobalt !== '001AFF' ||
    d.colors.mint !== '1EFF8F' ||
    d.colors.mintPanel !== 'A5FFD2' ||
    d.colors.mintTint !== 'D2FFE9' ||
    d.colors.lavender !== 'A29AFF' ||
    d.colors.lavTrack !== 'DAD7FF' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Mint Outlook requires its white/navy/cobalt/mint/lavender palette and Inter + Noto Sans SC fonts',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Mint Outlook slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'outlook' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Mint Outlook composition')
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

  if (type === 'outlookBridgeSlide') {
    const items = data.items
    if (items[0].kind !== 'total' || items.at(-1).kind !== 'total')
      throw Error(`${path}.items: first and last items must have kind "total"`)
    let running = 0
    for (const [bi, item] of items.entries()) {
      if (bi === 0) {
        if (!Number.isFinite(item.value) || item.value <= 0)
          throw Error(`${path}.items[0]: opening total must be positive`)
        running = item.value
      } else if (item.kind === 'total') {
        if (Math.abs(running - item.value) > 0.15)
          throw Error(
            `${path}.items[${bi}]: total ${item.value} does not reconcile with running total ${running.toFixed(2)}`,
          )
        running = item.value
      } else {
        running += item.value
      }
    }
    if (data.yMax !== undefined && (!Number.isFinite(data.yMax) || data.yMax <= running * 0.99))
      throw Error(`${path}.yMax: must exceed peak waterfall total`)
  }

  if (type === 'outlookTrendSlide') {
    const cats = data.chart.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.chart.categories: duplicate category`)
    for (const c of cats) {
      if (/[\r\n]/.test(c) || textUnits(c) > 12)
        throw Error(`${path}.chart.categories: shorten category label`)
    }
    for (const sr of data.chart.series) {
      if (sr.values.length !== cats.length)
        throw Error(`${path}.chart.series: values length must match categories`)
      if (sr.values.some((v) => !Number.isFinite(v)))
        throw Error(`${path}.chart.series: finite values required`)
    }
    if (
      data.chart.yMin !== undefined &&
      data.chart.yMax !== undefined &&
      !(data.chart.yMin < data.chart.yMax)
    )
      throw Error(`${path}.chart: yMin must be less than yMax`)
  }

  if (type === 'outlookColumnSlide') {
    const cats = data.chart.categories.map((c) => c.trim())
    if (new Set(cats).size !== cats.length)
      throw Error(`${path}.chart.categories: duplicate category`)
    for (const c of cats) {
      if (/[\r\n]/.test(c) || textUnits(c) > 12)
        throw Error(`${path}.chart.categories: shorten category label`)
    }
    for (const sr of data.chart.series) {
      if (sr.values.length !== cats.length)
        throw Error(`${path}.chart.series: values length must match categories`)
      if (sr.values.some((v) => !Number.isFinite(v)))
        throw Error(`${path}.chart.series: finite values required`)
    }
  }

  if (type === 'outlookMatrixSlide') {
    if (!Number.isFinite(data.barMax) || data.barMax <= 0)
      throw Error(`${path}.barMax: positive maximum required`)
    for (const [ri, row] of data.rows.entries()) {
      if (!Number.isFinite(row.share) || row.share < 0 || row.share > data.barMax)
        throw Error(`${path}.rows[${ri}].share: must lie within 0..barMax (${data.barMax})`)
    }
  }

  if (type === 'outlookScenarioSlide') {
    if (!(data.yMin < data.yMax)) throw Error(`${path}: yMin must be strictly less than yMax`)
    for (const [k, v] of [
      ['startValue', data.startValue],
      ['upside.value', data.upside.value],
      ['base.value', data.base.value],
      ['downside.value', data.downside.value],
    ]) {
      if (v < data.yMin || v > data.yMax)
        throw Error(`${path}.${k}: value ${v} outside declared yMin..yMax`)
    }
    if (!(data.downside.value <= data.base.value && data.base.value <= data.upside.value))
      throw Error(`${path}: require downside.value <= base.value <= upside.value`)
  }

  if (type === 'outlookRiskSlide') {
    for (const [ri, rk] of data.risks.entries()) {
      if (!Number.isFinite(rk.progressPct) || rk.progressPct < 0 || rk.progressPct > 100)
        throw Error(`${path}.risks[${ri}].progressPct: must lie within 0..100`)
    }
  }

  if (type === 'outlookResolutionSlide') {
    let prevPos = 0
    for (const [gi, g] of data.gates.entries()) {
      if (!Number.isFinite(g.pos) || g.pos <= prevPos || g.pos > 1)
        throw Error(`${path}.gates[${gi}].pos: strictly increasing values in (0, 1] required`)
      prevPos = g.pos
    }
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'outlookCoverSlide')
      throw Error(
        'Complete Mint Outlook decks must open with outlookCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (
      !['outlookResolutionSlide', 'outlookRiskSlide', 'outlookScenarioSlide'].includes(
        content.slides.at(-1).type,
      )
    )
      throw Error(
        'Complete Mint Outlook decks must close with outlookResolutionSlide, outlookRiskSlide, or outlookScenarioSlide (or set meta.designScope: "excerpt")',
      )
  }
  const totalPages = String(content.slides.length).padStart(2, '0')
  for (const [s, slide] of content.slides.entries()) {
    const family = design.outlook.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.outlook.families, slide.type))
      throw Error(path + ': unsupported Mint Outlook slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const numStr = String(s + 1).padStart(2, '0')
    const page = slide.type === 'outlookCoverSlide' ? `${numStr} / ${totalPages}` : numStr
    const errors = []
    const candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const bg = family.role === 'section' && layoutId === 'navy-mosaic' ? 'navy' : 'paper'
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
          background: bg,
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
    (op.fill?.type !== 'solid' || ![d.colors.paper, d.colors.navy].includes(op.fill.color))
  )
    fail('Mint Outlook slides allow only crisp white (#FFFFFF) or section-only deep navy (#000533)')
  if (op.op === 'add-chart' && !['column', 'line'].includes(op.kind))
    fail('Mint Outlook native charts are limited to 2D column and line charts')
  if ((op.op === 'set-chart' && op.view3D) || op.fill?.type === 'gradient')
    fail('Flat fills and 2D charts required')
  if ((op.op === 'set-run' || op.op === 'add-run') && op.font?.italic)
    fail('Mint Outlook keeps typography strictly upright for clean Latin/CJK legibility')
  if (
    op.op === 'add-shape' &&
    !['rectangle', 'roundRect', 'oval', 'ellipse', 'rightArrow'].includes(op.kind)
  )
    fail('Only rectangles, rounded panels, data ovals, and section rightArrows are permitted')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline outlook tables cannot use built-in table banding flags')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline outlook tables')
      }
    }
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.outlook.families).find((t) => design.outlook.families[t] === f)
  function specimen(s, path) {
    if (s.type === 'object') {
      const req = s.required ?? []
      return Object.fromEntries(
        req.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    }
    if (s.type === 'array') {
      if (path === 'items' && type === 'outlookBridgeSlide')
        return [
          { label: 'Start', value: 1000, kind: 'total' },
          { label: 'Step1', value: 150, kind: 'step' },
          { label: 'Step2', value: 100, kind: 'step' },
          { label: 'End', value: 1250, kind: 'total' },
        ]
      if (path === 'chart.categories')
        return type === 'outlookTrendSlide' ? ['Y1', 'Y2'] : ['C1', 'C2', 'C3']
      if (path === 'chart.series')
        return [
          { name: 'S1', values: type === 'outlookTrendSlide' ? [80, 95] : [80, 95, 110] },
          { name: 'S2', values: type === 'outlookTrendSlide' ? [60, 72] : [60, 72, 84] },
        ]
      if (path === 'gates')
        return [
          { pos: 0.5, title: 'G1', detail: '50%', stageLabel: 'Stage 1' },
          { pos: 1.0, title: 'G2', detail: '100%', stageLabel: 'Stage 2' },
        ]
      const len = f.capacity[path]?.[1] ?? s.maxItems ?? s.minItems ?? 2
      return Array.from({ length: len }, (_, idx) => {
        const item = specimen(s.items, path + '[]')
        if (path === 'rows' && type === 'outlookMatrixSlide')
          return { ...item, share: 50, highlight: idx === len - 1 }
        if (path === 'risks') return { ...item, progressPct: 50 }
        if (path === 'plates') return { ...item, emphasis: idx === 0 }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') {
      if (path === 'barMax') return 100
      if (path === 'yMin') return 500
      if (path === 'yMax') return 1500
      if (path === 'startValue') return 600
      if (path === 'downside.value') return 800
      if (path === 'base.value') return 1000
      if (path === 'upside.value') return 1300
      return s.minimum ?? 10
    }
    if (s.type === 'boolean') return false
    return 'X'
  }
  const data = specimen(schemaFor(type), '')
  const out = {}
  for (const [layoutId, { regions }] of Object.entries(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '01', false, layoutId).flatMap(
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
            Math.floor(((heightIn - 0.023) * 72) / fontPt / (fontPt >= 23 ? 1.18 : 1.5)),
          ),
        }
    }
  }
  return out
}

export const OUTLOOK_FAMILY = {
  key: 'outlook',
  name: 'mint-outlook/v1',
  assert,
  resolve,
  checks: { 'outlook-language': check },
  groups: {
    anchor: ['cover', 'section', 'resolution'],
    quantitative: ['bridge', 'trend', 'column', 'scenario'],
    diagnostic: ['matrix', 'economics', 'risk'],
    narrative: ['fourcol', 'dossier'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
