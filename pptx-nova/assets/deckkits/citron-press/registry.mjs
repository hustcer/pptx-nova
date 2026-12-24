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
  cover: ['split-right', 'split-left'],
  index: ['grid-3x2', 'grid-2x3'],
  metric: ['photo-right', 'photo-left'],
  interval: ['insight-right', 'insight-left'],
  casebook: ['triptych-top', 'rows-split'],
  chart: ['chart-left', 'chart-right'],
  mix: ['ring-left', 'ring-right'],
  voices: ['quote-left', 'quote-right'],
  ledger: ['ledger-wide', 'ledger-rail'],
  timeline: ['waves-horizontal', 'waves-staged'],
  playbook: ['columns-trio', 'band-top'],
  outlook: ['panel-left', 'panel-right'],
}

const expectedRegions = {
  cover: ['panel', 'photo', 'bar'],
  index: ['grid'],
  metric: ['body', 'photo'],
  interval: ['strip', 'insight'],
  casebook: ['gallery'],
  chart: ['plot', 'rail'],
  mix: ['ring', 'breakdown'],
  voices: ['quote', 'pillars'],
  ledger: ['table', 'synthesis'],
  timeline: ['track', 'summary'],
  playbook: ['columns', 'bar'],
  outlook: ['scene', 'panel'],
}

const limits = {
  cover: {},
  index: { items: [4, 6] },
  metric: { rows: [3, 4] },
  interval: { blocks: [3, 5] },
  casebook: { cases: [2, 3] },
  chart: { points: [3, 6], notes: [2, 2] },
  mix: { parts: [4, 5] },
  voices: { pillars: [2, 3] },
  ledger: { headers: [4, 5], rows: [3, 6], 'rows[]': [4, 5] },
  timeline: { waves: [3, 4] },
  playbook: { columns: [3, 3] },
  outlook: { outlooks: [2, 2], metrics: [4, 4] },
}

const CHAPTER_HEX_GROUPS = new Map([
  ['E2FDBE', 'lime'],
  ['F9B3A7', 'peach'],
  ['6E8EBE', 'slate'],
  ['DD5A50', 'coral'],
  ['AE352C', 'coral'],
  ['99BBBD', 'sage'],
])

function assert(d, { assertFrame }) {
  const f = d.citron.families
  if (
    d.colors.paper !== 'E5E3DD' ||
    d.colors.black !== '000000' ||
    d.colors.citron !== 'FFD200' ||
    d.colors.coralInk !== 'AE352C' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Citron Press requires its warm-paper/black/citron editorial palette and Inter + Noto Sans SC',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Citron Press slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'citron' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Citron Press composition')
    const seen = new Set()
    for (const [id, { regions }] of Object.entries(family.variants)) {
      if (Object.keys(regions).sort().join() !== [...expectedRegions[role]].sort().join())
        throw Error(id + ': invalid regions')
      for (const [key, frame] of Object.entries(regions)) assertFrame(d, frame, id + '.' + key)
      const hash = designHash(Object.entries(regions).sort())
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
  if (type === 'citronIntervalSlide') {
    const focuses = data.blocks.filter((b) => b.focus).length
    if (focuses > 1) throw Error(path + ': at most one interval block may be focused')
    for (const [i, b] of data.blocks.entries()) {
      if (!Number.isFinite(b.weight) || b.weight <= 0)
        throw Error(`${path}.blocks[${i}]: positive finite weight required`)
    }
  }
  if (type === 'citronChartSlide') {
    const labels = data.points.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate chart category')
    for (const p of data.points) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 10)
        throw Error(path + ': shorten chart category label')
      if (!Number.isFinite(p.value)) throw Error(path + ': finite numeric chart value required')
    }
  }
  if (type === 'citronMixSlide') {
    const labels = data.parts.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate mix category')
    for (const p of data.parts) {
      if (!Number.isInteger(p.value) || p.value < 1)
        throw Error(path + ': positive whole percentage units required')
    }
    if (data.parts.reduce((sum, p) => sum + p.value, 0) !== 100)
      throw Error(path + ': mix shares must total 100')
  }
  if (type === 'citronLedgerSlide') {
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
  if (type === 'citronTimelineSlide') {
    if (data.waves.filter((w) => w.focus).length > 1)
      throw Error(path + ': at most one wave may be focused')
  }
}

function resolve(design, content) {
  const layouts = []
  const preview = pictureMode(content)
  const scope = content.meta?.designScope ?? 'complete'
  if (scope === 'complete' && content.slides.length >= 2) {
    if (content.slides[0].type !== 'citronCoverSlide')
      throw Error(
        'Complete Citron Press decks must open with citronCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (content.slides.at(-1).type !== 'citronOutlookSlide')
      throw Error(
        'Complete Citron Press decks must close with citronOutlookSlide (or set meta.designScope: "excerpt")',
      )
  }
  for (const [s, slide] of content.slides.entries()) {
    const family = design.citron.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.citron.families, slide.type))
      throw Error(path + ': unsupported Citron Press slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page =
      slide.type === 'citronCoverSlide'
        ? [s + 1, content.slides.length].map((n) => String(n).padStart(2, '0')).join(' / ')
        : [s + 1, content.slides.length].map((n) => String(n).padStart(2, '0')).join('/')
    const bg = family.role === 'voices' ? 'black' : family.role === 'outlook' ? 'inkNight' : 'paper'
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

function check(d, op, fail, { patch }) {
  const allowedBg = new Set([d.colors.paper, d.colors.black, d.colors.inkNight])
  if (
    op.op === 'set-slide-background' &&
    (op.fill?.type !== 'solid' || !allowedBg.has(op.fill.color))
  )
    fail(
      'Citron Press slides require warm-paper (#E5E3DD), pure black (#000000), or dark halftone ground',
    )
  if (
    op.op === 'add-chart' &&
    (!['column', 'bar', 'doughnut'].includes(op.kind) || op.data.series.length !== 1)
  )
    fail('Expected a single-series editorial column, bar, or doughnut chart')
  if ((op.op === 'set-chart' && op.view3D) || op.font?.italic || op.fill?.type === 'gradient')
    fail('Upright sans-serif typography, flat fills, and 2D charts required')
  if (op.op === 'add-shape' && !['rectangle', 'rounded-rectangle'].includes(op.kind))
    fail('Only sharp rectangles and top-left capsule pills are permitted')
  if (
    op.op === 'add-shape' &&
    op.kind === 'rounded-rectangle' &&
    !/^S\d+_(TabPill|TabInset|OutlookTab)$/.test(op.name ?? '')
  )
    fail('Rounded corners are strictly reserved for chapter capsule tabs')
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
  // Enforce single chapter-hue discipline per slide (6-color index & cover seam exempt)
  if (op.op === 'add-slide') {
    const s = patch.ops.filter((o) => o.op === 'add-slide').indexOf(op)
    const slideOps = patch.ops.filter((o) => o.slide === s)
    const isIndex = slideOps.some(
      (o) => o.op === 'add-shape' && /^S\d+_IndexCard0$/.test(o.name ?? ''),
    )
    const isCover = slideOps.some(
      (o) => o.op === 'add-shape' && /^S\d+_ColophonBar$/.test(o.name ?? ''),
    )
    if (!isIndex && !isCover) {
      const hues = new Set()
      const walk = (v, key = '') => {
        if (typeof v === 'string' && ['color', 'rgb', 'fill'].includes(key)) {
          const grp = CHAPTER_HEX_GROUPS.get(v.replace(/^#/, '').toUpperCase())
          if (grp) hues.add(grp)
        } else if (v && typeof v === 'object') {
          for (const [k, child] of Object.entries(v)) walk(child, k)
        }
      }
      for (const sop of slideOps) walk(sop)
      if (hues.size > 1)
        fail(
          `Slide ${s + 1} mixes multiple chapter hues (${[...hues].join(', ')}); at most one chapter hue is permitted per body slide`,
        )
    }
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.citron.families).find((t) => design.citron.families[t] === f)
  function specimen(s, path) {
    if (s.type === 'object')
      return Object.fromEntries(
        s.required.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    if (s.type === 'array') {
      const len = f.capacity[path]?.[1] ?? s.maxItems ?? s.minItems ?? 2
      return Array.from({ length: len }, (_, idx) => {
        const item = specimen(s.items, path + '[]')
        if (path === 'parts')
          return {
            ...item,
            label: 'P' + idx,
            value: Math.floor(100 / len) + (idx === 0 ? 100 % len : 0),
          }
        if (path === 'points') return { ...item, label: 'Q' + idx, value: 10 + idx * 5 }
        if (path === 'blocks') return { ...item, weight: 3, focus: idx === len - 1 }
        if (path === 'waves') return { ...item, focus: idx === len - 1 }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 3
    if (s.type === 'boolean') return false
    return 'X'
  }
  const data = specimen(schemaFor(type), '')
  const out = {}
  for (const [layoutId, { regions }] of Object.entries(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '01/12', false, layoutId).flatMap(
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

export const CITRON_FAMILY = {
  key: 'citron',
  name: 'citron-press/v1',
  assert,
  resolve,
  checks: { 'citron-language': check },
  groups: {
    anchor: ['cover', 'outlook'],
    editorial: ['index', 'metric', 'casebook', 'voices'],
    evidence: ['interval', 'chart', 'mix', 'ledger'],
    action: ['timeline', 'playbook'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
