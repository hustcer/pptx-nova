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
  cover: ['fold', 'panorama'],
  thesis: ['register'],
  timeline: ['film'],
  mix: ['rings', 'commentary'],
  trend: ['column'],
  drivers: ['bars', 'commentary'],
  pair: ['shift'],
  audit: ['ledger'],
  plan: ['bands'],
}
// These limits are structural: the renderer divides fixed frames into tracks,
// uses three chart swatches and measures the ledger against five columns.
const chartLimits = { groups: [2, 2], 'groups[].points': [2, 3], notes: [2, 2] }
const limits = {
  cover: {},
  thesis: { facts: [2, 4] },
  timeline: { steps: [4, 5] },
  mix: chartLimits,
  trend: { points: [2, 3], notes: [2, 2] },
  drivers: chartLimits,
  pair: { notes: [3, 3] },
  audit: { headers: [5, 5], rows: [3, 10], 'rows[]': [5, 5] },
  plan: { actions: [3, 4] },
}
function assert(d, { assertFrame }) {
  const f = d.folio.families
  if (
    d.colors.paper !== 'FFFFFF' ||
    d.colors.accent !== '9D5A37' ||
    d.colors.gold !== 'CC9900' ||
    d.fonts.display.latin !== 'Georgia' ||
    d.fonts.body.latin !== 'Tahoma'
  )
    throw Error('Folio requires its white, copper, gold and upright type system')
  if (Object.keys(f).length !== Object.keys(variants).length) throw Error('Missing folio role')
  for (const [type, family] of Object.entries(f)) {
    const role = family.role
    if (
      !Object.hasOwn(variants, role) ||
      type !== 'folio' + role[0].toUpperCase() + role.slice(1) + 'Slide' ||
      Object.keys(family.variants).join() !== variants[role].join()
    )
      throw Error(type + ': unregistered folio composition')
    const seen = new Set()
    const expected = {
      fold: ['portrait', 'title', 'subtitle', 'strip'],
      panorama: ['scene', 'title', 'subtitle', 'strip'],
      register: ['scene', 'facts'],
      film: ['film'],
      rings: ['groups', 'notes'],
      commentary: ['groups', 'notes'],
      column: ['plot', 'notes'],
      bars: ['groups', 'notes'],
      shift: ['scene', 'pair'],
      ledger: ['table'],
      bands: ['scene', 'bands'],
    }
    for (const [id, { regions }] of Object.entries(family.variants)) {
      if (Object.keys(regions).sort().join() !== [...expected[id]].sort().join())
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
  for (const { points } of data.groups ?? (data.points ? [data] : [])) {
    if (new Set(points.map((p) => p.label.trim())).size !== points.length)
      throw Error(path + ': duplicate category')
    for (const p of points) {
      if (!Number.isInteger(p.value) || (p.share !== undefined && !Number.isInteger(p.share)))
        throw Error(path + ': whole units required')
      if (/[\r\n]/.test(p.label) || textUnits(p.label) > 6)
        throw Error(path + ': shorten category label')
    }
    if (type === 'folioMixSlide' && points.reduce((sum, p) => sum + p.value, 0) !== 100)
      throw Error(path + ': shares must total 100')
  }
  if (data.part !== undefined && data.part.trim() === data.rest.trim())
    throw Error(path + ': distinct share labels required')
}
function resolve(design, content) {
  const layouts = [],
    preview = pictureMode(content)
  for (const [s, slide] of content.slides.entries()) {
    const family = design.folio.families[slide.type],
      path = 'slides[' + s + ']'
    if (!Object.hasOwn(design.folio.families, slide.type))
      throw Error(path + ': unsupported folio slide')
    if (slide.imageSlots !== undefined)
      throw Error(path + ': use Shape Fill on the named picture rectangle')
    validate(slide.type, slide.data, path + '.data')
    const page = [s + 1, content.slides.length].map((n) => String(n).padStart(2, '0')).join(' / ')
    const errors = [],
      candidates = []
    for (const [layoutId, { regions }] of Object.entries(family.variants)) {
      try {
        const components = compose(design, family.role, regions, slide.data, page, preview)
        candidates.push({
          layoutId,
          components,
          background: regions.film ? 'black' : 'paper',
          role: family.role,
          fingerprint: designHash({ role: family.role, regions }),
        })
      } catch (e) {
        errors.push(layoutId + ' ' + e.message)
      }
    }
    let selected
    try {
      selected = selectDesignLayout(candidates, slide.layoutId ?? 'auto', layouts, 2)
    } catch (e) {
      throw Error(path + ': ' + e.message + ' ' + errors.join(', '))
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
    op.op === 'add-chart' &&
    (!['column', 'bar', 'doughnut'].includes(op.kind) || op.data.series.length !== 1)
  )
    fail('Expected a single native folio series')
  if ((op.op === 'set-chart' && op.view3D) || op.font?.italic || op.fill?.type === 'gradient')
    fail('Upright type and flat charts required')
  if (op.op === 'add-shape' && !['rectangle', 'oval'].includes(op.kind))
    fail('Unexpected folio shape')
  if (op.op === 'set-run' && op.font?.color === d.colors.gold) {
    const endpoint = patch.ops
      .filter(
        (o) =>
          o.slide === op.slide &&
          o.op === 'add-text-box' &&
          /^S\d+_(Date\d+|Amount1)$/.test(o.name),
      )
      .at(-1)
    if (!endpoint || endpoint.name !== op.shape.name) fail('Reserve gold for the endpoint')
  }
  if (op.fill?.color === d.colors.ice) fail('Ice is restricted to table cells')
}
function projectedBudgets(design, f) {
  const type = Object.keys(design.folio.families).find((t) => design.folio.families[t] === f)
  // Test maximum density for the narrowest text budgets across registered layouts.
  function specimen(s, path) {
    if (s.type === 'object')
      return Object.fromEntries(
        s.required.map((k) => [k, specimen(s.properties[k], path ? path + '.' + k : k)]),
      )
    if (s.type === 'array')
      return Array.from({ length: f.capacity[path][1] }, () => specimen(s.items, path + '[]'))
    return s.type === 'number' ? 1 : 'X'
  }
  const data = specimen(schemaFor(type), ''),
    out = {}
  for (const { regions } of Object.values(f.variants)) {
    for (const c of compose(design, f.role, regions, data, '01 / 09', false).flatMap(
      (c) => c.bindings ?? [c],
    )) {
      if (!c.style || ['structural', 'derived'].includes(c.path)) continue
      const key = c.path.replace(/\[\d+\]/g, '[]'),
        [, , widthIn, heightIn] = c.allocatedFrame,
        fontPt = c.style.sizePt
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
export const FOLIO_FAMILY = {
  key: 'folio',
  name: 'stone-folio/v1',
  assert,
  resolve,
  checks: { 'folio-language': check },
  groups: {
    anchor: ['cover', 'plan'],
    review: ['thesis', 'pair'],
    process: ['timeline'],
    evidence: ['mix', 'drivers', 'trend', 'audit'],
  },
  projectedBudgets,
  projectedCapacities: (_, f) => f.capacity,
}
