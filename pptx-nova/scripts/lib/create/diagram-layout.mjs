// Resolve semantic input into a bounded, slide-independent scene. Hosts own the frame and paint.
import { assertDesignValue, textUnits } from '../../../assets/deckkits/shared/design-contract.mjs'
import { diagramBranch } from './diagram-schema.mjs'

function distinct(items, path) {
  if (new Set(items).size !== items.length) throw Error(path + ': duplicate entries')
}

export function validateDiagram(data, path = 'data.diagram') {
  const schema = diagramBranch(data?.kind)
  assertDesignValue(data, schema, schema, path)
  if (data.unit && data.unit.trim() !== data.unit)
    throw Error(path + '.unit: remove surrounding whitespace')
  if (data.columns) distinct(data.columns, path + '.columns')
  if (data.rows)
    distinct(
      data.rows.map((r) => r.label ?? r),
      path + '.rows',
    )
  if (data.layers)
    distinct(
      data.layers.map((l) => l.label),
      path + '.layers',
    )
  if (data.places)
    distinct(
      data.places.map((p) => p.position),
      path + '.places',
    )
  if (data.stages?.some(({ value }, i) => i && value > data.stages[i - 1].value))
    throw Error(path + '.stages: funnel values must not increase')
  if (data.emphasis) distinct(data.emphasis, path + '.emphasis')
}

// Rows and columns divide the actual host frame. No slide-size constants or user coordinates.
function split([x, y, w, h], n, gap, vertical = false) {
  const span = ((vertical ? h : w) - gap * (n - 1)) / n
  return Array.from({ length: n }, (_, i) =>
    vertical ? [x, y + i * (span + gap), w, span] : [x + i * (span + gap), y, span, h],
  )
}
const rows = (frame, n, gap = 0.08) => split(frame, n, gap, true)
const center = ([x, y, w, h], height, width = w) => [
  x + (w - width) / 2,
  y + (h - height) / 2,
  width,
  height,
]

function pathDiagram(d, { frame, node, link }) {
  const [, y, w, h] = frame
  const timeline = d.kind === 'timeline'
  const items = timeline ? d.events : d.steps
  const columns = split(frame, items.length, Math.min(0.68, (w / items.length) * 0.21))
  for (const [i, item] of items.entries()) {
    const [left, , width] = columns[i]
    const key = 'Step' + i
    if (timeline) {
      node('Date' + i, item.date, [left, y + h * 0.12, width, h * 0.28], 'heading')
      node('Mark' + i, '', center(columns[i], 0.17, 0.17), 'dot')
      node(key, item.label, [left, y + h * 0.58, width, h * 0.35], 'plain', true)
    } else {
      node(
        'Index' + i,
        String(i + 1).padStart(2, '0'),
        [left, y + h * 0.09, width, h * 0.27],
        'number',
      )
      node(key, item, [left, y + h * 0.4, width, h * 0.45], 'panel', true)
    }
    if (i)
      link((timeline ? 'Mark' : 'Step') + (i - 1), timeline ? 'Mark' + i : key, 3, 1, !timeline)
  }
}

function grid(d, { frame, node }) {
  const [x, y, w, h] = frame
  const matrix = d.kind === 'matrix'
  const gutter = w * 0.23
  const head = h * 0.19
  const columns = split([x + gutter, y, w - gutter, head], 2, 0.09)
  d.columns.forEach((value, i) => node('Column' + i, value, columns[i], 'heading'))
  rows([x, y + head + 0.04, w, h - head - 0.04], d.rows.length, 0.06).forEach(
    ([, top, , height], i) => {
      const row = d.rows[i]
      node('Row' + i, row.label ?? row, [x, top, gutter - 0.08, height], 'caption')
      columns.forEach(([left, , width], j) => {
        const index = i * 2 + j
        const label = matrix ? d.cells[index] : row.values[j]
        node(
          'Cell' + index,
          label,
          [left, top, width, height],
          matrix ? (i === j ? 'panel' : 'soft') : i % 2 ? 'plain' : 'soft',
          true,
        )
      })
    },
  )
}

function architecture(d, { frame, node }) {
  const vertical = d.direction !== 'horizontal'
  split(frame, d.layers.length, 0.08, vertical).forEach(([x, y, w, h], i) => {
    const { label, nodes } = d.layers[i]
    const band = vertical ? w * 0.22 : h * 0.2
    node('Layer' + i, label, vertical ? [x, y, band, h] : [x, y, w, band], 'header')
    const body = vertical
      ? [x + band + 0.08, y, w - band - 0.08, h]
      : [x, y + band + 0.08, w, h - band - 0.08]
    split(body, nodes.length, 0.06, !vertical).forEach((box, j) => {
      node('Layer' + i + 'Node' + j, nodes[j], box, i % 2 ? 'soft' : 'panel', true)
    })
  })
}

function cycle(d, { frame, node, link }) {
  const [top, bottom] = rows(frame, 2, frame[3] * 0.3)
  const n = Math.ceil(d.steps.length / 2)
  const a = split(top, n, 0.85)
  const b = split(bottom, d.steps.length - n, 0.85).reverse()
  const boxes = [...a, ...b]
  boxes.forEach((box, i) => {
    const id = 'Step' + i
    node(id, d.steps[i], center(box, box[3], a[0][2]), i < n ? 'panel' : 'soft', true)
    const [begin, end] =
      i === n - 1 ? [2, 0] : i === boxes.length - 1 ? [0, 2] : i < n - 1 ? [3, 1] : [1, 3]
    link(id, 'Step' + ((i + 1) % boxes.length), begin, end)
  })
}

function branch(d, { frame, node, link }) {
  const [x, y, w, h] = frame
  if (d.kind === 'hierarchy') {
    node('Root', d.root, [x + w * 0.3, y, w * 0.4, h * 0.3], 'header', true)
    split([x, y + h * 0.64, w, h * 0.36], d.children.length, 0.15).forEach((box, i) => {
      node('Child' + i, d.children[i], box, 'panel', true)
      link('Root', 'Child' + i, 2, 0, false)
    })
  } else {
    const [inputs, action, output] = split(frame, 3, w * 0.095)
    rows(inputs, d.inputs.length, 0.14).forEach((box, i) => {
      node('Input' + i, d.inputs[i], center(box, Math.min(box[3], h * 0.34)), 'soft', true)
      link('Input' + i, 'Action')
    })
    node('Action', d.action, center(action, h * 0.54), 'header', true)
    node('Output', d.output, center(output, h * 0.34), 'panel', true)
    link('Action', 'Output')
  }
}

function amounts(d, { frame, node, link }) {
  const items = d.stages ?? d.parts
  const peak = Math.max(...items.map((p) => p.value))
  const sum = items.reduce((n, p) => n + p.value, 0)
  if (!Number.isFinite(sum)) throw Error('Diagram value total exceeds numeric range')
  const [x, y, w, h] = frame
  if (d.stages) {
    rows(frame, items.length, 0.07).forEach(([, top, , height], i) => {
      const { label, value } = items[i]
      const width = w * 0.54 * (value / peak)
      node('Stage' + i, label, [x, top, w * 0.21, height], 'caption', true)
      node('Bar' + i, '', [x + w * 0.5 - width / 2, top, width, height], i % 2 ? 'bar' : 'stripe')
      node('Value' + i, value + ' ' + d.unit, [x + w * 0.79, top, w * 0.21, height], 'heading')
    })
  } else {
    let offset = x
    for (const [i, { value }] of items.entries()) {
      const width = w * (value / sum)
      node('Share' + i, '', [offset, y + h * 0.03, width, h * 0.24], i % 2 ? 'stripe' : 'bar')
      offset += width
    }
    split([x, y + h * 0.48, w, h * 0.52], items.length, 0.1).forEach(
      ([left, top, width, height], i) => {
        const { label, value } = items[i]
        node('Part' + i, label, [left, top, width, height * 0.46], 'plain', true)
        node(
          'Value' + i,
          value + ' ' + d.unit,
          [left, top + height * 0.5, width, height * 0.5],
          'heading',
        )
        // Parallel reading order keeps leaders non-crossing even with unequal shares.
        link('Share' + i, 'Part' + i, 2, 0, false)
      },
    )
  }
}

function spatial(d, { frame, node }) {
  const cells = rows(frame, 3, 0.09).flatMap((row) => split(row, 3, 0.09))
  const positions = diagramBranch('spatial').properties.places.items.properties.position.enum
  for (const [i, pos] of positions.entries()) {
    const place = d.places.find((p) => p.position === pos)
    node('Place_' + pos, place?.label ?? '', cells[i], place ? 'panel' : 'empty', Boolean(place))
  }
}

function annotated(d, { frame, node, link }) {
  rows(frame, d.parts.length, 0.07).forEach(([x, y, w, h], i) => {
    node('Part' + i, d.parts[i].label, [x, y, w * 0.36, h], i % 2 ? 'panel' : 'header', true)
    node('Note' + i, d.parts[i].note, [x + w * 0.48, y, w * 0.52, h], 'note')
    link('Part' + i, 'Note' + i, 3, 1, false)
  })
}

const layouts = {
  process: pathDiagram,
  timeline: pathDiagram,
  comparison: grid,
  matrix: grid,
  architecture,
  cycle,
  hierarchy: branch,
  mechanism: branch,
  funnel: amounts,
  decomposition: amounts,
  spatial,
  annotated,
}

export function planDiagram(data, frame) {
  validateDiagram(data)
  const nodes = [],
    links = []
  const [x, y, w, h] = frame
  function node(key, text, box, style, primary = false) {
    const [left, top, width, height] = box
    if (
      !box.every(Number.isFinite) ||
      width < 0.04 ||
      height < 0.04 ||
      left < x - 1e-6 ||
      top < y - 1e-6 ||
      left + width > x + w + 1e-6 ||
      top + height > y + h + 1e-6
    )
      throw Error('Diagram ' + key + ': geometry exceeds frame or is too small to show accurately')
    if (text && (text.trim() !== text || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(text)))
      throw Error(
        'Diagram ' + key + ': use a short, single-line label without surrounding whitespace',
      )
    const preferred = { number: 30, heading: 21, caption: 15, note: 16, header: 17 }[style] ?? 18
    const units = textUnits(text) + (text.match(/[MW@%]/g)?.length ?? 0) * 0.36
    const size = text
      ? Math.floor(
          Math.min(preferred, height * 44, ((width - (style === 'note' ? 0.2 : 0.1)) * 64) / units),
        )
      : 0
    if (text && size < 13)
      throw Error(
        'Diagram ' + key + ' exceeds label capacity. Shorten the label or split the diagram.',
      )
    nodes.push({ key, text, frame: box, style, primary, size })
  }
  function link(from, to, begin = 3, end = 1, arrow = true) {
    links.push({ from, to, begin, end, arrow })
  }
  layouts[data.kind](data, { frame, node, link })
  for (const label of data.emphasis ?? []) {
    const hits = nodes.filter((n) => n.primary && n.text === label)
    if (hits.length !== 1)
      throw Error('Diagram emphasis needs one matching primary label: ' + label)
    hits[0].focus = true
  }
  return { kind: 'nativeDiagram', name: 'Diagram', relation: data.kind, frame, nodes, links }
}
