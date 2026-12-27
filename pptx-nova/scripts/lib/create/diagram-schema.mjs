// One discriminated contract for author discovery, slot probes and registered hosts.
const text = { type: 'string', pattern: '\\S' }
const list = (items, minItems, maxItems = minItems) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
})
const record = (properties) => ({
  type: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties,
})
const amounts = list(record({ label: text, value: { type: 'number', exclusiveMinimum: 0 } }), 2, 5)
const pair = list(text, 2)
const positions = ['nw', 'n', 'ne', 'w', 'center', 'e', 'sw', 's', 'se']
const definitions = {
  process: ['Ordered handoffs', { steps: list(text, 2, 6) }],
  comparison: [
    'Compare two options by the same criteria',
    {
      columns: pair,
      rows: list(record({ label: text, values: pair }), 2, 4),
    },
  ],
  matrix: [
    'Four quadrants in row-major order',
    { columns: pair, rows: pair, cells: list(text, 4) },
  ],
  architecture: [
    'Layer membership, top to bottom or left to right',
    {
      layers: list(record({ label: text, nodes: list(text, 1, 4) }), 2, 4),
    },
    { direction: { type: 'string', enum: ['vertical', 'horizontal'] } },
  ],
  timeline: [
    'Ordered milestones at equal intervals',
    {
      events: list(record({ date: text, label: text }), 2, 6),
    },
  ],
  cycle: ['Feedback returning to the first step', { steps: list(text, 3, 6) }],
  hierarchy: ['One parent and its direct children', { root: text, children: list(text, 2, 5) }],
  funnel: ['Non-increasing counts with a common unit', { unit: text, stages: amounts }],
  decomposition: ['Additive contributions in the same unit', { unit: text, parts: amounts }],
  spatial: [
    'Relative locations on a nine-position schematic, not to scale',
    {
      places: list(
        record({
          label: text,
          position: {
            type: 'string',
            enum: positions,
            'x-slotRole': 'control',
            'x-slotProbeSequence': positions,
          },
        }),
        2,
        9,
      ),
    },
  ],
  mechanism: [
    'Inputs converge on one transformation and its output',
    {
      inputs: list(text, 1, 3),
      action: text,
      output: text,
    },
  ],
  annotated: [
    'Stacked parts with individual callouts, in physical order',
    {
      parts: list(record({ label: text, note: text }), 2, 4),
    },
  ],
}
export const diagramSchema = {
  type: 'object',
  oneOf: Object.entries(definitions).map(([kind, [description, required, optional]]) => {
    const branch = record({ kind: { type: 'string', const: kind }, ...required })
    branch.description = description
    Object.assign(branch.properties, optional, {
      emphasis: {
        ...list(text, 1, 3),
        'x-slotRole': 'control',
        'x-slotProbeOmit': true,
        description: 'Exact, unambiguous primary labels to highlight.',
      },
    })
    return branch
  }),
}

export function diagramBranch(kind) {
  const branch = diagramSchema.oneOf.find((b) => b.properties.kind.const === kind)
  if (!branch) throw Error('Unknown diagram kind. Choose ' + Object.keys(definitions).join(', '))
  return branch
}
