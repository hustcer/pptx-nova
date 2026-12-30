// One discriminated contract for author discovery, slot probes and registered hosts.
const text = { type: 'string', pattern: '\\S' }
const list = (items, minItems, maxItems = minItems) => ({
  type: 'array',
  items,
  minItems,
  maxItems,
})
const record = (properties, optional = {}) => ({
  type: 'object',
  required: Object.keys(properties),
  additionalProperties: false,
  properties: { ...properties, ...optional },
})
const amounts = list(record({ label: text, value: { type: 'number', exclusiveMinimum: 0 } }), 2, 5)
const pair = list(text, 2)
const unit = { type: 'number', minimum: 0, maximum: 1 }
const probeControl = { 'x-slotRole': 'control', 'x-slotProbeOmit': true }
const positions = ['nw', 'n', 'ne', 'w', 'center', 'e', 'sw', 's', 'se']
const definitions = {
  process: [
    'Ordered handoffs with optional parallel or conditional branches',
    { steps: list(text, 2, 6) },
    {
      branches: list(
        record(
          { from: { ...text, 'x-slotRole': 'control' }, steps: list(text, 1, 3) },
          { mergeTo: { ...text, 'x-slotRole': 'control' } },
        ),
        1,
        2,
      ),
    },
  ],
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
    'Layer membership with optional cross-layer directed links, top to bottom or left to right',
    {
      layers: list(record({ label: text, nodes: list(text, 1, 4) }), 2, 4),
    },
    {
      direction: { type: 'string', enum: ['vertical', 'horizontal'] },
      links: {
        ...list(record({ from: text, to: text }), 1, 8),
        ...probeControl,
      },
    },
  ],
  timeline: [
    'Ordered milestones at equal intervals',
    {
      events: list(record({ date: text, label: text }), 2, 6),
    },
  ],
  cycle: ['Feedback returning to the first step', { steps: list(text, 3, 6) }],
  hierarchy: [
    'One parent with direct children and optional third-level branches',
    {
      root: text,
      children: list(
        {
          oneOf: [text, record({ label: text, children: list(text, 1, 3) })],
        },
        2,
        5,
      ),
    },
  ],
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
    'Stacked parts with callouts, or a bound photograph with anchored pins and callouts',
    {
      parts: list(
        record({ label: text, note: text }, { pin: { ...list(unit, 2), ...probeControl } }),
        2,
        4,
      ),
    },
    {
      imageSlot: { ...text, ...probeControl },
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
        ...probeControl,
        description: 'Exact, unambiguous primary labels to highlight.',
      },
    })
    return branch
  }),
}

// Hosts without photo placement expose only the schematic form of annotated diagrams.
export const schematicDiagramSchema = {
  type: 'object',
  oneOf: diagramSchema.oneOf.map((branch) => {
    if (branch.properties.kind.const !== 'annotated') return branch
    return {
      ...branch,
      description: 'Stacked parts with callouts',
      properties: {
        kind: branch.properties.kind,
        parts: list(record({ label: text, note: text }), 2, 4),
        emphasis: branch.properties.emphasis,
      },
    }
  }),
}

export function diagramBranch(kind) {
  const branch = diagramSchema.oneOf.find((b) => b.properties.kind.const === kind)
  if (!branch) throw Error('Unknown diagram kind. Choose ' + Object.keys(definitions).join(', '))
  return branch
}
