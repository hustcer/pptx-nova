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

const ACCENTS = new Set(['gold', 'emerald', 'blush', 'lilac', 'rose', 'peach', 'mint'])

const variants = {
  cover: ['art-right', 'art-left'],
  judgment: ['charts-left', 'charts-right'],
  growth: ['column-left', 'column-right'],
  mix: ['plot-left', 'plot-right'],
  ranking: ['table-wide', 'table-rail'],
  gap: ['bars-left', 'conclusion-left'],
  risk: ['register-left', 'register-wide'],
  outlook: ['fan-left', 'fan-right'],
  section: ['navy-stepped', 'paper-stepped'],
  timeline: ['alternating-axis', 'stepped-rail'],
  spotlight: ['triptych-plates', 'dossier-split'],
  decision: ['ledger-pillars', 'stance-rail'],
}

const expectedRegions = {
  cover: ['copy', 'art'],
  judgment: ['charts', 'rail'],
  growth: ['plot', 'profile'],
  mix: ['strip', 'plot', 'notes'],
  ranking: ['table', 'synthesis'],
  gap: ['bars', 'outcomes', 'conclusion'],
  risk: ['register', 'stance'],
  outlook: ['fan', 'actions'],
  section: ['hero', 'steps', 'questions'],
  timeline: ['axis', 'note'],
  spotlight: ['gallery'],
  decision: ['stance', 'table', 'pillars'],
}

const limits = {
  cover: { chapters: [5, 7] },
  judgment: { charts: [2, 2], kpis: [3, 4] },
  growth: { points: [3, 6], segments: [3, 4], multiples: [2, 2] },
  mix: { segments: [3, 4], bubbles: [3, 5], notes: [2, 2] },
  ranking: { rows: [3, 5] },
  gap: { bars: [2, 2], outcomes: [2, 2] },
  risk: { risks: [3, 5] },
  outlook: { actions: [3, 3] },
  section: { questions: [2, 3] },
  timeline: { nodes: [4, 6] },
  spotlight: { cases: [2, 3] },
  decision: { headers: [4, 4], rows: [3, 5], 'rows[]': [4, 4], pillars: [3, 3] },
}

function assert(d, { assertFrame }) {
  const f = d.yearbook.families
  if (
    d.colors.paper !== 'F2EFE6' ||
    d.colors.sand !== 'EAE6D8' ||
    d.colors.black !== '000000' ||
    d.colors.navy !== '05225A' ||
    d.colors.cobalt !== '1058E2' ||
    d.colors.sky !== 'A4C9FE' ||
    d.colors.stone !== 'B8B2A2' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC' ||
    d.fonts.epigraph.latin !== 'Georgia'
  )
    throw Error(
      'Ivory Yearbook requires its rice-paper/navy/highlighter palette and Inter + Noto Sans SC + Georgia epigraph fonts',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Ivory Yearbook slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'yearbook' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Ivory Yearbook composition')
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
  if (data.accent !== undefined && !ACCENTS.has(data.accent))
    throw Error(`${path}.accent: unsupported highlighter accent`)
  if (type === 'yearbookJudgmentSlide') {
    for (const [ci, ch] of data.charts.entries()) {
      if (
        !Number.isFinite(ch.priorValue) ||
        ch.priorValue < 0 ||
        !Number.isFinite(ch.currentValue) ||
        ch.currentValue < 0
      )
        throw Error(`${path}.charts[${ci}]: non-negative finite chart values required`)
      if (
        ch.yMax !== undefined &&
        (!Number.isFinite(ch.yMax) || ch.yMax <= Math.max(ch.priorValue, ch.currentValue))
      )
        throw Error(`${path}.charts[${ci}].yMax: must exceed plotted values`)
    }
  }
  if (type === 'yearbookGrowthSlide') {
    const labels = data.points.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate chart category')
    for (const p of data.points) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 10)
        throw Error(path + ': shorten chart category label')
      if (!Number.isFinite(p.value)) throw Error(path + ': finite numeric value required')
    }
    const segSum = data.segments.reduce((acc, s) => acc + s.pct, 0)
    if (Math.abs(segSum - 100) > 1.01)
      throw Error(`${path}.segments: composition percentages must total 100 (got ${segSum})`)
  }
  if (type === 'yearbookMixSlide') {
    const segSum = data.segments.reduce((acc, s) => acc + s.pct, 0)
    if (Math.abs(segSum - 100) > 1.01)
      throw Error(`${path}.segments: mix percentages must total 100 (got ${segSum})`)
    for (const [bi, b] of data.bubbles.entries()) {
      if (b.x < 0 || b.x > data.xMax || b.y < 0 || b.y > data.yMax || b.size <= 0)
        throw Error(`${path}.bubbles[${bi}]: coordinates must fall inside axis bounds and size > 0`)
    }
  }
  if (type === 'yearbookRankingSlide') {
    for (const [ri, r] of data.rows.entries()) {
      if (!Number.isFinite(r.rankValue) || r.rankValue <= 0)
        throw Error(`${path}.rows[${ri}].rankValue: positive finite rank value required`)
    }
    const focusCount = data.rows.filter((r) => r.focus).length
    if (focusCount > 1) throw Error(`${path}.rows: at most one focus rank row may be highlighted`)
  }
  if (type === 'yearbookGapSlide') {
    for (const [bi, b] of data.bars.entries()) {
      if (
        !Number.isFinite(b.supply) ||
        !Number.isFinite(b.demand) ||
        b.supply <= 0 ||
        b.demand <= b.supply
      )
        throw Error(`${path}.bars[${bi}]: demand must exceed positive supply`)
    }
  }
  if (type === 'yearbookRiskSlide') {
    for (const [ri, r] of data.risks.entries()) {
      if (!Number.isFinite(r.probability) || r.probability <= 0 || r.probability > 100)
        throw Error(`${path}.risks[${ri}].probability: must be between 1 and 100`)
      if (!Number.isInteger(r.impactLevel) || r.impactLevel < 1 || r.impactLevel > 3)
        throw Error(`${path}.risks[${ri}].impactLevel: must be integer 1, 2, or 3`)
    }
  }
  if (type === 'yearbookOutlookSlide') {
    if (data.upside.value <= data.base.value || data.base.value <= data.downside.value)
      throw Error(`${path}: upside > base > downside scenario values required`)
  }
  if (type === 'yearbookTimelineSlide') {
    const focusCount = data.nodes.filter((n) => n.focus).length
    if (focusCount > 2) throw Error(`${path}.nodes: at most two focus timeline nodes allowed`)
  }
  if (type === 'yearbookDecisionSlide') {
    const cols = data.headers.length
    for (const [i, row] of data.rows.entries()) {
      if (row.length !== cols)
        throw Error(`${path}.rows[${i}]: expected ${cols} cells to match headers`)
    }
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'yearbookCoverSlide')
      throw Error(
        'Complete Ivory Yearbook decks must open with yearbookCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (!['yearbookDecisionSlide', 'yearbookOutlookSlide'].includes(content.slides.at(-1).type))
      throw Error(
        'Complete Ivory Yearbook decks must close with yearbookDecisionSlide or yearbookOutlookSlide (or set meta.designScope: "excerpt")',
      )
  }
  for (const [s, slide] of content.slides.entries()) {
    const family = design.yearbook.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.yearbook.families, slide.type))
      throw Error(path + ': unsupported Ivory Yearbook slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page = String(s + 1).padStart(2, '0')
    const errors = []
    const candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const bg = family.role === 'section' && layoutId === 'navy-stepped' ? 'navy' : 'paper'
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
  const allowedBg = new Set([d.colors.paper, d.colors.navy])
  if (
    op.op === 'set-slide-background' &&
    (op.fill?.type !== 'solid' || !allowedBg.has(op.fill.color))
  )
    fail(
      'Ivory Yearbook slides require warm rice paper (#F2EFE6) or dark navy section ground (#05225A)',
    )
  if (op.op === 'set-slide-background' && op.fill?.color === d.colors.navy) {
    const slideOps = patch.ops.filter((o) => o.slide === op.slide)
    const isSection = slideOps.some((o) => /^S\d+_SecNum$/.test(o.name ?? ''))
    if (!isSection)
      fail('Deep navy slide ground (#05225A) is restricted exclusively to yearbookSectionSlide')
  }
  if (
    op.op === 'add-chart' &&
    (op.kind !== 'column' || op.data.series.length < 1 || op.data.series.length > 2)
  )
    fail('Ivory Yearbook native charts must be 1- or 2-series 2D column charts')
  if ((op.op === 'set-chart' && op.view3D) || op.fill?.type === 'gradient')
    fail('Flat fills and 2D charts required')
  if (op.op === 'set-run' && op.font?.italic) {
    const nm = op.shape?.name ?? ''
    if (!/^S\d+_Epigraph$/.test(nm))
      fail(`Italic typography is restricted strictly to Cover Epigraph (found on ${nm})`)
  }
  if (op.op === 'add-shape' && !['rectangle', 'ellipse', 'oval', 'roundRect'].includes(op.kind))
    fail('Only flat rectangles, data/hub ellipses, and rounded conclusion boxes are permitted')
  if (op.op === 'add-shape' && op.kind === 'roundRect') {
    const nm = op.name ?? ''
    if (!/^S\d+_(CardBg\d+|ConcCard|NoteCard|SynthCard)$/.test(nm))
      fail(
        `Rounded corners are restricted exclusively to conclusion/annotation boxes (found on ${nm})`,
      )
  }
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline yearbook tables cannot use banding')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline yearbook tables')
      }
    }
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.yearbook.families).find((t) => design.yearbook.families[t] === f)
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
        if (path === 'charts') return { ...item, priorValue: 100, currentValue: 120 }
        if (path === 'points') return { ...item, label: 'Y' + (22 + idx), value: 100 + idx * 20 }
        if (path === 'segments') {
          const share = idx === len - 1 ? 100 - 25 * (len - 1) : 25
          return { ...item, pct: share }
        }
        if (path === 'bubbles')
          return { ...item, x: 10 + idx * 5, y: 15 + idx * 8, size: 20 + idx * 10 }
        if (path === 'rows' && type === 'yearbookRankingSlide')
          return { ...item, rankValue: 15 + idx * 4, focus: idx === 0 }
        if (path === 'bars') return { ...item, supply: 800, demand: 1000 }
        if (path === 'risks')
          return { ...item, probability: 45 - idx * 5, impactLevel: Math.max(1, 3 - (idx % 3)) }
        if (path === 'nodes') return { ...item, focus: idx === 1 }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') {
      if (path === 'xMax') return 40
      if (path === 'yMax') return 60
      if (path === 'actualValue') return 150
      if (path === 'upside.value') return 210
      if (path === 'base.value') return 180
      if (path === 'downside.value') return 160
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
            Math.floor(((heightIn - 0.023) * 72) / fontPt / (fontPt >= 22 ? 1.18 : 1.5)),
          ),
        }
    }
  }
  return out
}

export const YEARBOOK_FAMILY = {
  key: 'yearbook',
  name: 'ivory-yearbook/v1',
  assert,
  resolve,
  checks: { 'yearbook-language': check },
  groups: {
    anchor: ['cover', 'section', 'decision'],
    quantitative: ['judgment', 'growth', 'mix', 'ranking'],
    diagnostic: ['gap', 'risk', 'outlook'],
    narrative: ['timeline', 'spotlight'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
