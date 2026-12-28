import { diagramSchema } from '../../../scripts/lib/create/diagram-schema.mjs'
import { isSemanticIconOp } from '../shared/semantic-icons.mjs'
import {
  resolvePhoto,
  compose,
  budget,
  chartLabelFrames,
  photoColors,
  photoPalettes,
} from './layouts.mjs'
const layouts = {
  cover: ['hero-full', 'hero-split', 'hero-right', 'hero-wide', 'hero-fade'],
  chapter: ['chapter-scene'],
  story: [
    'editorial-left',
    'editorial-right',
    'vertical-rail',
    'panoramic-band',
    'panoramic-dark',
    'portrait-left',
    'feature-left',
    'feature-right',
    'scene-fade',
    'cutout-stage',
    'inset-left',
    'inset-right',
  ],
  stat: ['image-stat'],
  pair: ['paired-contrast'],
  grid: ['image-grid'],
  statement: ['statement', 'interlude'],
  chart: ['chart'],
  table: ['table', 'illustrated-table'],
}
function assertPhoto(design, { assertFrame }) {
  for (const palette of photoPalettes) photoColors(design, palette)
  const b = design.photo
  if (Object.keys(b.families).length !== Object.keys(layouts).length)
    throw Error('Incomplete journal families')
  for (const [type, f] of Object.entries(b.families)) {
    const role = type.slice(5, -5).toLowerCase()
    if (
      !layouts[role] ||
      role !== f.role ||
      Object.keys(f.variants).length !== layouts[role].length
    )
      throw Error('Unknown journal family ' + type)
    for (const id of layouts[role]) {
      const r = f.variants[id]?.regions
      const { fade } = f.variants[id] ?? {}
      if (['hero-fade', 'scene-fade'].includes(id)) {
        const [start, hold, end] = fade?.stops ?? []
        if (
          !end ||
          fade.angle !== (id === 'hero-fade' ? 0 : 180) ||
          start.position !== 0 ||
          end.position !== 1 ||
          start.alpha < 0.9 ||
          hold.alpha < 0.88 ||
          hold.position < 0.81 ||
          hold.position >= 1 ||
          end.alpha !== 0
        )
          throw Error('Invalid title fade')
      } else if (fade) throw Error('Unexpected title fade')
      const expected = [
        'title',
        'body',
        ...({
          grid: ['image', 'image2', 'image3'],
          pair: ['image', 'image2'],
          stat: ['image', 'layer', 'metric', 'unit'],
          chart: ['chart'],
          table: id === 'illustrated-table' ? ['table', 'artwork'] : ['table'],
          statement: [],
        }[role] ?? ['image']),
        ...(['hero-full', 'hero-right', 'hero-fade', 'scene-fade'].includes(id) ? ['plate'] : []),
      ]
      if (id === 'cutout-stage') expected.push('layer')
      if (!r || Object.keys(r).length !== expected.length) throw Error('Invalid regions for ' + id)
      for (const key of expected) assertFrame(design, r[key], id + '.' + key)
      if (r.chart) {
        const frames = chartLabelFrames(design, r.chart[2])
        for (const [label, frame] of Object.entries(frames))
          assertFrame(design, frame, id + '.' + label)
      }
    }
  }
}
function projectedBudgets(design, family) {
  const [id, { regions: r }] = Object.entries(family.variants)[0]
  const dummy = { captions: ['x', 'x', 'x'], rows: [], source: r.chart || r.metric ? 'x' : null }
  const fields = {}
  for (const c of compose(design, id, r, dummy, 0).components)
    if (c.path) fields[c.path] = budget(design, c.key, c.frame)
  if (r.chart) {
    const frames = chartLabelFrames(design, r.chart[2])
    fields['chart.categories[]'] = budget(design, 'data', frames.category)
    fields['chart.series[].name'] = budget(design, 'data', frames.legend)
  }
  if (r.table)
    for (const key of ['item', 'start', 'duration'])
      fields['rows[].' + key] = budget(design, 'data', [
        0,
        0,
        r.table[2] * (key === 'item' ? 0.46 : 0.27) - 0.32,
        0.54,
      ])
  return fields
}
export const PHOTO_FAMILY = {
  key: 'photo',
  name: 'photo-journal/v1',
  resolve: resolvePhoto,
  assert: assertPhoto,
  groups: {
    anchor: ['cover', 'chapter'],
    statement: ['statement'],
    narrative: ['story', 'pair', 'grid'],
    evidence: ['stat', 'chart', 'table'],
  },
  checks: {
    'photo-language'(design, op, fail) {
      if (
        op.op === 'add-image' &&
        !isSemanticIconOp(design, op) &&
        !/^S\d+_(?:Picture[123]|DiagramPhoto)$/.test(op.name)
      )
        fail('Unregistered picture')
      if (op.op === 'add-chart' && op.kind !== 'column') fail('Unsupported chart')
      if (
        op.op === 'set-slide-background' &&
        !Object.entries(design.colors).some(
          ([key, value]) => /^(?:\w+_)?(ink|paper)$/.test(key) && value === op.fill?.color,
        )
      )
        fail('Unsupported surface')
    },
  },
  projectedBudgets,
  projectedProperties(design, { role }) {
    if (!['cover', 'story', 'table'].includes(role)) return {}
    const identifier = {
      type: 'string',
      pattern: '^[A-Za-z][A-Za-z0-9_-]{0,39}$',
      'x-slotRole': 'control',
    }
    return {
      ...(role === 'story' ? { diagram: diagramSchema } : {}),
      artwork: {
        type: 'array',
        minItems: 1,
        maxItems: 40,
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['id', 'tone', 'points'],
          properties: {
            id: { ...identifier, 'x-slotProbeSequence': ['left', 'right'] },
            restsOn: { ...identifier, 'x-slotProbeOmit': true },
            tone: {
              type: 'string',
              enum: ['ink', 'body', 'line', 'sea', 'mint', 'accent', 'signal', 'mist'],
              'x-slotRole': 'control',
            },
            label: {
              type: 'string',
              pattern: '\\S',
              'x-slotBudget': budget(design, 'data', [0, 0, 1.8, 0.34]),
            },
            points: {
              type: 'array',
              minItems: 3,
              maxItems: 128,
              'x-slotRole': 'control',
              'x-slotProbeSequence': [
                [
                  [10, 900],
                  [240, 100],
                  [420, 900],
                ],
                [
                  [550, 900],
                  [800, 100],
                  [990, 900],
                ],
              ],
              items: {
                type: 'array',
                minItems: 2,
                maxItems: 2,
                items: { type: 'number', minimum: 0, maximum: 1000, multipleOf: 1 },
              },
            },
          },
        },
      },
    }
  },
  projectedCapacities(design, { role }) {
    const { chartPoints, rows } = design.photo.capacity
    if (role === 'chart')
      return { 'chart.categories': chartPoints, 'chart.series[].values': chartPoints }
    if (role === 'table') return { rows }
    return {}
  },
}
