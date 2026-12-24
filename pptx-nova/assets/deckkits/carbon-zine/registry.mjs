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
  cover: ['split-left', 'split-right'],
  index: ['index-left', 'kpi-left'],
  feature: ['hero-left', 'hero-right'],
  fullbleed: ['overlay-left', 'overlay-right'],
  mosaic: ['mosaic-left', 'mosaic-right'],
  funnel: ['funnel-left', 'funnel-right'],
  process: ['triptych-right', 'triptych-left'],
  chart: ['chart-left', 'chart-right'],
  mix: ['ring-left', 'ring-right'],
  ledger: ['ledger-wide', 'ledger-rail'],
  statement: ['manifesto-band', 'contrast-split'],
  roadmap: ['roadmap-right-photo', 'roadmap-top-photo'],
}

const expectedRegions = {
  cover: ['photo', 'panel', 'burst'],
  index: ['index', 'kpis'],
  feature: ['hero', 'diptych', 'copy'],
  fullbleed: ['scene', 'copy'],
  mosaic: ['wall', 'metrics'],
  funnel: ['funnel', 'photo'],
  process: ['flow', 'triptych'],
  chart: ['plot', 'rail'],
  mix: ['ring', 'breakdown'],
  ledger: ['table', 'takeaway'],
  statement: ['statement', 'notes', 'cinema'],
  roadmap: ['photo', 'header', 'timeline', 'actions', 'contact'],
}

const limits = {
  cover: {},
  index: { rows: [3, 5], secondaryKpis: [2, 2] },
  feature: { tags: [2, 4] },
  fullbleed: { tags: [2, 4] },
  mosaic: { comparisons: [2, 3] },
  funnel: { tiers: [3, 4], tags: [2, 4] },
  process: { steps: [3, 4], tags: [2, 4] },
  chart: { points: [3, 6], notes: [2, 2] },
  mix: { parts: [4, 5] },
  ledger: { headers: [4, 5], rows: [3, 6], 'rows[]': [4, 5] },
  statement: { notes: [3, 3] },
  roadmap: { waves: [3, 4], actions: [3, 3] },
}

const COVER_BURST_COLORS = new Set(['EF1722', 'F2184B', 'F51873', 'F8199C', 'FA1AC5', 'FD1AEE'])

function assert(d, { assertFrame }) {
  const f = d.carbon.families
  if (
    d.colors.carbon !== '000101' ||
    d.colors.white !== 'FFFFFF' ||
    d.colors.crimson !== 'EF1722' ||
    d.colors.magenta !== 'FD1AEE' ||
    d.fonts.display.latin !== 'Inter' ||
    d.fonts.body.latin !== 'Inter' ||
    d.fonts.body.eastAsian !== 'Noto Sans SC'
  )
    throw Error(
      'Carbon Zine requires its carbon/white/cover-burst palette and Inter + Noto Sans SC',
    )
  if (Object.keys(f).length !== Object.keys(variants).length)
    throw Error('Missing Carbon Zine slide role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'carbon' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered Carbon Zine composition')
    const seen = new Set()
    for (const [id, { regions }] of Object.entries(family.variants)) {
      if (Object.keys(regions).sort().join() !== [...expectedRegions[role]].sort().join())
        throw Error(id + ': invalid regions')
      for (const [key, frame] of Object.entries(regions)) assertFrame(d, frame, id + '.' + key)
      // For fullbleed, overlay-left and overlay-right have distinct copy frames;
      // hash includes region frames so duplicate geometry is caught reliably.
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
  if (type === 'carbonChartSlide') {
    const labels = data.points.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate chart category')
    for (const p of data.points) {
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 9)
        throw Error(path + ': shorten chart category label')
    }
  }
  if (type === 'carbonMixSlide') {
    const labels = data.parts.map((p) => p.label.trim())
    if (new Set(labels).size !== labels.length) throw Error(path + ': duplicate mix category')
    for (const p of data.parts) {
      if (!Number.isInteger(p.value)) throw Error(path + ': whole percentage units required')
    }
    if (data.parts.reduce((sum, p) => sum + p.value, 0) !== 100)
      throw Error(path + ': mix shares must total 100')
  }
  if (type === 'carbonFunnelSlide') {
    for (let i = 0; i < data.tiers.length; i++) {
      if (!Number.isInteger(data.tiers[i].count) || data.tiers[i].count < 1)
        throw Error(path + ': positive whole funnel counts required')
      if (i > 0 && data.tiers[i].count > data.tiers[i - 1].count)
        throw Error(path + ': funnel counts must be non-increasing from top to bottom')
    }
  }
  if (type === 'carbonLedgerSlide') {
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
    if (content.slides[0].type !== 'carbonCoverSlide')
      throw Error(
        'Complete Carbon Zine decks must open with carbonCoverSlide (or set meta.designScope: "excerpt")',
      )
    if (content.slides.at(-1).type !== 'carbonRoadmapSlide')
      throw Error(
        'Complete Carbon Zine decks must close with carbonRoadmapSlide (or set meta.designScope: "excerpt")',
      )
  }
  for (const [s, slide] of content.slides.entries()) {
    const family = design.carbon.families[slide.type]
    const path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.carbon.families, slide.type))
      throw Error(path + ': unsupported Carbon Zine slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on named picture rectangles instead of imageSlots')
    validate(slide.type, slide.data, path + '.data')
    const page = [s + 1, content.slides.length].map((n) => String(n).padStart(2, '0')).join(' / ')
    const errors = []
    const candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const components = compose(design, family.role, regions, slide.data, page, preview)
        candidates.push({
          layoutId,
          components,
          background: 'carbon',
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
  if (
    op.op === 'set-slide-background' &&
    (op.fill?.type !== 'solid' || op.fill.color !== d.colors.carbon)
  )
    fail('Carbon Zine slides require the carbon black ground (#000101)')
  if (
    op.op === 'add-chart' &&
    (!['column', 'bar', 'doughnut'].includes(op.kind) || op.data.series.length !== 1)
  )
    fail('Expected a single-series monochrome column, bar, or doughnut chart')
  if ((op.op === 'set-chart' && op.view3D) || op.font?.italic || op.fill?.type === 'gradient')
    fail('Upright typography, flat fills, and 2D charts required')
  if (op.op === 'add-shape' && !['rectangle', 'rounded-rectangle'].includes(op.kind))
    fail('Only sharp rectangles and outlined pill capsules are permitted')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open hairline tables cannot use banding')
  if (op.op === 'set-table') {
    for (const cell of op.cells ?? []) {
      for (const side of ['left', 'right']) {
        const b = cell.style?.borders?.[side]
        if (b && !b.noLine && parseFloat(b.width ?? '1') > 0)
          fail('Vertical table borders are forbidden in open hairline ledgers')
      }
    }
  }
  // Enforce iron rule: cover crimson->magenta burst is strictly forbidden on body slides!
  if (op.slide !== undefined && op.op !== 'set-theme') {
    const isCoverSlide = patch.ops.some(
      (o) => o.slide === op.slide && o.op === 'add-shape' && /^S\d+_Burst0$/.test(o.name ?? ''),
    )
    const walkBurst = (v, key = '') => {
      if (
        typeof v === 'string' &&
        ['color', 'rgb', 'fill'].includes(key) &&
        COVER_BURST_COLORS.has(v.replace(/^#/, '').toUpperCase())
      ) {
        if (!isCoverSlide || !/^S\d+_Burst\d+$/.test(op.shape?.name ?? op.name ?? ''))
          fail(`Cover-only burst color ${v} is prohibited outside cover equalizer bars`)
      } else if (v && typeof v === 'object') {
        for (const [k, c] of Object.entries(v)) walkBurst(c, k)
      }
    }
    walkBurst(op)
  }
}

function projectedBudgets(design, f) {
  const type = Object.keys(design.carbon.families).find((t) => design.carbon.families[t] === f)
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
        if (path === 'tiers') return { ...item, count: 100 - idx * 20, label: 'T' + idx }
        return item
      })
    }
    if (s.enum) return s.enum[0]
    if (s.type === 'number' || s.type === 'integer') return s.minimum ?? 10
    return 'X'
  }
  const data = specimen(schemaFor(type), '')
  const out = {}
  for (const { regions } of Object.values(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '01 / 12', false).flatMap(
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

export const CARBON_FAMILY = {
  key: 'carbon',
  name: 'carbon-zine/v1',
  assert,
  resolve,
  checks: { 'carbon-language': check },
  groups: {
    anchor: ['cover', 'roadmap'],
    editorial: ['index', 'feature', 'fullbleed', 'statement'],
    visual: ['mosaic', 'funnel', 'process'],
    evidence: ['chart', 'mix', 'ledger'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
