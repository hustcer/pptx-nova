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
  cover: ['collage-right', 'collage-left'],
  gap: ['bars-left', 'chart-left'],
  blocks: ['four-up', 'staggered-grid'],
  pathway: ['cobalt-columns', 'banded-rows'],
  pace: ['proportional-bars', 'summary-rail'],
  timeline: ['single-line', 'staggered-band'],
  kpi: ['grid-left', 'bar-top'],
  casebook: ['triptych-top', 'feature-split'],
  chart: ['chart-left', 'chart-right'],
  ledger: ['ledger-wide', 'ledger-rail'],
  action: ['checklist-left', 'funnel-left'],
  closing: ['cream-grid', 'dark-cta'],
}

const expectedRegions = {
  cover: ['title', 'collage'],
  gap: ['bars', 'chart', 'band'],
  blocks: ['blocks', 'band'],
  pathway: ['panels'],
  pace: ['tracks', 'note'],
  timeline: ['axis', 'band'],
  kpi: ['kpis', 'proportion', 'band'],
  casebook: ['gallery'],
  chart: ['plot', 'rail'],
  ledger: ['table', 'synthesis'],
  action: ['checklist', 'funnel'],
  closing: ['grid', 'cta'],
}

const limits = {
  cover: { stats: [2, 3] },
  gap: { bars: [2, 2], points: [3, 5] },
  blocks: { blocks: [3, 4] },
  pathway: { pathways: [2, 3] },
  pace: { routes: [3, 4] },
  timeline: { nodes: [4, 7] },
  kpi: { kpis: [4, 4], segments: [2, 2] },
  casebook: { cases: [2, 3] },
  chart: { points: [3, 6], notes: [2, 3] },
  ledger: { headers: [4, 5], rows: [3, 6], 'rows[]': [4, 5] },
  action: { tasks: [3, 4], funnelSteps: [3, 3] },
  closing: { audiences: [4, 4] },
}

function assert(d, { assertFrame }) {
  const f = d.poster.families
  if (
    d.colors.paper !== 'F3E8D4' ||
    d.colors.ink !== '171717' ||
    d.colors.vermilion !== 'F05A39' ||
    d.colors.vermilionBlock !== 'C93E22' ||
    d.colors.vermilionInk !== 'B83319' ||
    d.colors.cobalt !== '2657D7' ||
    d.colors.chartreuse !== 'D9F04A' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Cream Poster requires its cream/ink/vermilion/cobalt/chartreuse palette and Inter + Noto Sans SC',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Cream Poster slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'poster' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Cream Poster composition')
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
  if (type === 'posterGapSlide') {
    const labels = data.points.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate chart category')
    for (const [i, b] of data.bars.entries()) {
      if (!Number.isFinite(b.pct) || b.pct <= 0 || b.pct > 95)
        throw Error(`${path}.bars[${i}].pct: must be between 1 and 95`)
    }
    for (const p of data.points) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 10)
        throw Error(path + ': shorten mini chart category label')
      if (!Number.isFinite(p.value) || p.value < 0)
        throw Error(path + ': non-negative finite chart value required')
    }
  }
  if (type === 'posterPaceSlide') {
    for (const [i, rt] of data.routes.entries()) {
      if (!Number.isFinite(rt.durationValue) || rt.durationValue <= 0)
        throw Error(`${path}.routes[${i}].durationValue: positive finite duration required`)
    }
  }
  if (type === 'posterTimelineSlide') {
    const peaks = data.nodes.filter((n) => n.highlight && n.highlight !== 'none').length
    if (peaks > 3) throw Error(path + ': at most three peak timeline nodes may be highlighted')
  }
  if (type === 'posterKpiSlide') {
    const sum = data.segments.reduce((acc, s) => acc + s.pct, 0)
    if (Math.abs(sum - 100) > 0.01)
      throw Error(`${path}.segments: proportion percentages must total 100 (got ${sum})`)
  }
  if (type === 'posterChartSlide') {
    const labels = data.points.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate chart category')
    for (const p of data.points) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 10)
        throw Error(path + ': shorten chart category label')
      if (!Number.isFinite(p.value)) throw Error(path + ': finite numeric chart value required')
    }
  }
  if (type === 'posterLedgerSlide') {
    const cols = data.headers.length
    for (const [i, row] of data.rows.entries()) {
      if (row.length !== cols)
        throw Error(`${path}.rows[${i}]: expected ${cols} cells to match headers`)
    }
    if (
      data.highlightRow !== undefined &&
      (!Number.isInteger(data.highlightRow) ||
        data.highlightRow < 0 ||
        data.highlightRow >= data.rows.length)
    )
      throw Error(`${path}.highlightRow: must be a valid 0-based row index`)
  }
  if (type === 'posterActionSlide') {
    for (const [i, st] of data.funnelSteps.entries()) {
      if (!Number.isFinite(st.share) || st.share < 20 || st.share > 100)
        throw Error(`${path}.funnelSteps[${i}].share: must be between 20 and 100`)
    }
    if (
      data.funnelSteps[0].share < data.funnelSteps[1].share ||
      data.funnelSteps[1].share < data.funnelSteps[2].share
    )
      throw Error(`${path}.funnelSteps: widths must be monotonically non-increasing`)
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'posterCoverSlide')
      throw Error(
        'Complete Cream Poster decks must open with posterCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (content.slides.at(-1).type !== 'posterClosingSlide')
      throw Error(
        'Complete Cream Poster decks must close with posterClosingSlide (or set meta.designScope: "excerpt")',
      )
  }
  for (const [s, slide] of content.slides.entries()) {
    const family = design.poster.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.poster.families, slide.type))
      throw Error(path + ': unsupported Cream Poster slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page = [s + 1, content.slides.length].map((n) => String(n).padStart(2, '0')).join(' / ')
    const errors = []
    const candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const bg = family.role === 'closing' && layoutId === 'dark-cta' ? 'ink' : 'paper'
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
          fingerprint: designHash({ role: family.role, layoutId, regions, bg }),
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

function check(d, op, fail, { patch }) {
  const allowedBg = new Set([d.colors.paper, d.colors.ink])
  if (
    op.op === 'set-slide-background' &&
    (op.fill?.type !== 'solid' || !allowedBg.has(op.fill.color))
  )
    fail('Cream Poster slides require warm cream paper (#F3E8D4) or dark closing ground (#171717)')
  if (
    op.op === 'add-chart' &&
    (!['column', 'bar'].includes(op.kind) || op.data.series.length !== 1)
  )
    fail('Expected a single-series editorial column or bar chart')
  if ((op.op === 'set-chart' && op.view3D) || op.font?.italic || op.fill?.type === 'gradient')
    fail('Upright sans-serif typography, flat fills, and 2D charts required')
  if (op.op === 'add-shape' && !['rectangle', 'ellipse'].includes(op.kind))
    fail('Only hard-edged rectangles and circular timeline/stamp ellipses are permitted')
  if (
    op.op === 'add-shape' &&
    op.kind === 'ellipse' &&
    !/^S\d+_(NodeDot\d+|TaskStamp\d+)$/.test(op.name ?? '')
  )
    fail('Ellipses are reserved strictly for timeline nodes and circled deadline stamps')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline editorial ledgers cannot use banding')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline ledgers')
      }
    }
  }
  // Restrict chartreuse (#D9F04A) to cover DateBadge and dark-closing CTA only
  if (op.op === 'set-shape' && op.fill?.color === d.colors.chartreuse) {
    const nm = op.shape?.name ?? ''
    if (!/^S\d+_(DateBadge|CloseCta)$/.test(nm))
      fail(
        `Chartreuse (#D9F04A) is restricted to cover DateBadge and dark-closing CTA (found on ${nm})`,
      )
  }
  // Restrict pink (#E9A7B3) to collage art layers only
  if (op.op === 'set-shape' && op.fill?.color === d.colors.pink) {
    const nm = op.shape?.name ?? ''
    if (!/^S\d+_Picture\d+/.test(nm))
      fail(`Pink (#E9A7B3) is restricted to cut-paper collage artwork (found on ${nm})`)
  }
  // Ensure dark ground (#171717) is only used on closing slides
  if (op.op === 'set-slide-background' && op.fill?.color === d.colors.ink) {
    const slideOps = patch.ops.filter((o) => o.slide === op.slide)
    const isClosing = slideOps.some((o) => /^S\d+_CloseCta$/.test(o.name ?? ''))
    if (!isClosing)
      fail('Near-black slide ground (#171717) is reserved for posterClosingSlide dark-cta')
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.poster.families).find((t) => design.poster.families[t] === f)
  function specimen(s, path) {
    if (s.type === 'object') {
      const req = s.required ?? []
      return Object.fromEntries(
        req.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    }
    if (s.type === 'array') {
      const len = f.capacity[path]?.[1] ?? s.maxItems ?? s.minItems ?? 2
      return Array.from({ length: len }, (_, idx) => {
        const item = specimen(s.items, path + '[]')
        if (path === 'bars') return { ...item, pct: idx === 0 ? 18 : 35 }
        if (path === 'points') return { ...item, label: 'C' + idx, value: 15 + idx * 10 }
        if (path === 'routes') return { ...item, durationValue: 3 + idx }
        if (path === 'segments') return { ...item, pct: idx === 0 ? 25 : 75 }
        if (path === 'funnelSteps') return { ...item, share: 100 - idx * 30 }
        if (path === 'nodes') return { ...item, highlight: idx === 0 ? 'vermilion' : 'none' }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 10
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

export const POSTER_FAMILY = {
  key: 'poster',
  name: 'cream-poster/v1',
  assert,
  resolve,
  checks: { 'poster-language': check },
  groups: {
    anchor: ['cover', 'closing'],
    editorial: ['blocks', 'pathway', 'casebook'],
    evidence: ['gap', 'kpi', 'chart', 'ledger'],
    action: ['pace', 'timeline', 'action'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
