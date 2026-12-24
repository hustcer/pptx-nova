import { readFileSync } from 'node:fs'
import { assertDesignValue } from '../shared/design-contract.mjs'
import { compose, resolveDeck } from './layouts.mjs'
const schemaFor = (type) =>
  JSON.parse(readFileSync(new URL('./schemas/' + type + '.schema.json', import.meta.url)))
const variants = {
  cover: ['estuary'],
  reach: ['channel'],
  phases: ['duration'],
  field: ['left', 'right'],
  outcomes: ['ledger'],
  journey: ['axis'],
  mix: ['balance'],
  plan: ['targets'],
}
function validate(type, data, path) {
  assertDesignValue(data, schemaFor(type), undefined, path)
  const check = (v, p) => {
    if (typeof v === 'number' && !Number.isInteger(v)) throw Error(p + ': whole units required')
    if (typeof v === 'object') for (const [k, a] of Object.entries(v)) check(a, p + '.' + k)
  }
  check(data, path)
}
function assert(d, { assertFrame }) {
  const b = d.aqua
  if (
    d.colors.paper !== 'FAF7F0' ||
    d.colors.blue !== '5493D3' ||
    d.colors.accent !== 'FFC907' ||
    d.colors.ink !== '222520'
  )
    throw Error('Aqua Civic palette mismatch')
  if (
    d.fonts.display.latin !== 'Georgia' ||
    d.fonts.body.latin !== 'Arial' ||
    d.fonts.display.eastAsian !== 'Songti SC' ||
    d.fonts.body.eastAsian !== 'Microsoft YaHei'
  )
    throw Error('Aqua Civic font mismatch')
  if (Object.keys(b.families).length !== Object.keys(variants).length)
    throw Error('Missing responsibilities')
  for (const [role, ids] of Object.entries(variants)) {
    const f = b.families['aqua' + role[0].toUpperCase() + role.slice(1) + 'Slide']
    if (f?.role !== role || Object.keys(f.variants).join() !== ids.join())
      throw Error(role + ': unexpected layout registration')
    for (const [id, v] of Object.entries(f.variants))
      for (const [key, frame] of Object.entries(v.regions)) assertFrame(d, frame, id + '.' + key)
  }
  for (const [key, frame] of Object.entries(b.chrome)) assertFrame(d, frame, key)
  for (const [key, s] of Object.entries(b.styles))
    if (!d.fonts[s.role] || !d.colors[s.color] || s.italic || !(s.sizePt >= 10.5))
      throw Error(key + ': invalid type style')
}
function language(d, op, fail) {
  if (
    op.op === 'add-chart' &&
    (op.kind !== 'doughnut' || op.data?.series?.length !== 1 || op.data.categories.length !== 4)
  )
    fail('Expected a four-part native ring')
  if (op.op === 'set-chart' && op.view3D) fail('Flat chart required')
  if (
    op.op === 'add-shape' &&
    !['rectangle', 'ellipse'].includes(op.kind) &&
    !(op.kind === 'oval' && /_Picture[12]Sun$/.test(op.name))
  )
    fail('Only square fields and round markers')
  if (
    op.op === 'add-freeform' &&
    !/^S\d+_(Mat|Edge|Channel|Tide[0-2]|Picture[12](Bank|Surf|Water|Wake))$/.test(op.name)
  )
    fail('Unregistered civic contour')
  if (op.op === 'add-image' && !/^S\d+_(Water|Scene[01])$/.test(op.name))
    fail('Unexpected photograph')
  if (op.op === 'set-table' && (op.style?.horizontalBanding || op.style?.verticalBanding))
    fail('Open rules required')
  if (op.font?.italic || op.fill?.type === 'gradient') fail('Upright type and flat colors required')
}
function specimen(s) {
  if (s.type === 'object')
    return Object.fromEntries(s.required.map((k) => [k, specimen(s.properties[k])]))
  if (s.type === 'array') return Array.from({ length: s.maxItems }, () => specimen(s.items))
  return s.type === 'number' ? s.minimum : 'x'
}
function projectedBudgets(design, f) {
  const type = Object.keys(design.aqua.families).find((t) => design.aqua.families[t] === f)
  const schema = schemaFor(type),
    out = {}
  for (const v of Object.values(f.variants)) {
    for (const c of compose(design, f.role, v.regions, specimen(schema))) {
      for (const bind of c.bindings ?? (c.style ? [c] : []))
        for (const path of bind.paths) {
          const key = path.slice(5).replace(/\[\d+\]/g, '[]')
          let s = schema
          for (const k of key.replaceAll('[]', '.[]').split('.'))
            s = k === '[]' ? s.items : s.properties[k]
          if (s.type !== 'string') continue
          const { sizePt: fontPt, lineHeight } = bind.style,
            [, , widthIn, heightIn] = bind.allocatedFrame ?? bind.frame,
            // Match fitTextPlan's display-type leading and height tolerance.
            lineIn = (fontPt * (fontPt >= 23 ? 1.18 : 1.5)) / 72
          if (!out[key] || widthIn < out[key].widthIn)
            out[key] = {
              fontPt,
              lineHeight,
              widthIn,
              heightIn,
              maxLines: Math.max(1, Math.floor((heightIn + 0.002 - 0.025) / lineIn)),
            }
        }
    }
  }
  return out
}
export const AQUA_FAMILY = {
  key: 'aqua',
  name: 'aqua-civic/v1',
  assert,
  resolve: (d, c) => resolveDeck(d, c, validate),
  checks: { 'aqua-language': language },
  groups: {
    anchor: ['cover', 'plan'],
    evidence: ['reach', 'field', 'outcomes', 'mix'],
    process: ['journey', 'phases'],
  },
  projectedBudgets,
  projectedCapacities: (d, f) => f.capacity,
}
