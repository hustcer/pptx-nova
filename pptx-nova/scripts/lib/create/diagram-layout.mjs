// Resolve semantic input into a bounded, slide-independent scene. Hosts own the frame and paint.
import { assertDesignValue, textUnits } from '../../../assets/deckkits/shared/design-contract.mjs'
import { fitImageRect } from '../../../assets/deckkits/shared/core-primitives.kit.mjs'
import { mapPoint } from '../images/geometry.mjs'
import { diagramBranch } from './diagram-schema.mjs'

function distinct(items, path) {
  if (new Set(items).size !== items.length) throw Error(path + ': duplicate entries')
}

export function annotatedPhotoFrame([x, y, w, h]) {
  return [x, y, w * 0.56, h]
}

export function resolveDiagramPhotoFit(diagram, stageFrame, slide, assets) {
  if (diagram?.kind !== 'annotated' || !diagram.imageSlot) return null
  const asset = assets?.resolveImageSlot(slide, diagram.imageSlot)
  if (!asset) throw Error('Annotated photo requires a bound asset for ' + diagram.imageSlot)
  const photoFrame = annotatedPhotoFrame(stageFrame)
  const fit = fitImageRect(...photoFrame, asset.ratio, asset.fitPolicy)
  const use = asset.entry?.pptxUse
  if (use?.resolvedCrop) {
    const { left = 0, top = 0, right = 0, bottom = 0 } = use.resolvedCrop
    const [rw, rh] = asset.ratio.split(':').map(Number)
    if (
      asset.fitPolicy !== 'cover' ||
      ![left, right, top, bottom].every((v) => Number.isFinite(v) && v >= 0 && v < 1) ||
      left + right >= 1 ||
      top + bottom >= 1 ||
      Math.abs(
        (rw * (1 - left - right) * photoFrame[3]) / (rh * (1 - top - bottom) * photoFrame[2]) - 1,
      ) > 0.001
    )
      throw Error('Invalid resolved crop for ' + diagram.imageSlot)
    fit.crop = use.resolvedCrop
  }
  return fit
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
  if (data.links) {
    for (const [i, edge] of data.links.entries()) {
      if (edge.from === edge.to) throw Error(path + '.links[' + i + ']: self-loop is not supported')
    }
    distinct(
      data.links.map((e) => e.from + '\0' + e.to),
      path + '.links',
    )
  }
  if (data.kind === 'hierarchy') {
    const leaves = data.children.reduce(
      (sum, child) => sum + (typeof child === 'object' ? child.children.length : 0),
      0,
    )
    if (leaves > 8)
      throw Error(path + '.children: multi-level hierarchy supports at most 8 third-level leaves')
  }
  if (data.kind === 'annotated') {
    const hasSlot = data.imageSlot !== undefined
    const pins = data.parts.map((p) => p.pin)
    const pinCount = pins.filter(Boolean).length
    if (hasSlot && data.imageSlot.trim() !== data.imageSlot)
      throw Error(path + '.imageSlot: remove surrounding whitespace')
    if (hasSlot && pinCount !== data.parts.length)
      throw Error(path + '.parts: annotated photo requires a normalized [u, v] pin on every part')
    if (!hasSlot && pinCount > 0)
      throw Error(path + '.imageSlot: pin coordinates require a bound imageSlot')
    if (hasSlot) {
      for (let i = 0; i < pins.length; i++) {
        for (let j = i + 1; j < pins.length; j++) {
          const dist = Math.hypot(pins[i][0] - pins[j][0], pins[i][1] - pins[j][1])
          if (dist < 0.06) throw Error(path + '.parts: photo pins are too close and would overlap')
        }
      }
    }
  }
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

function uniqueStepIndex(steps, label, context) {
  const hits = steps.reduce((acc, s, i) => (s === label ? [...acc, i] : acc), [])
  if (hits.length !== 1)
    throw Error('Diagram ' + context + ' needs one matching main step: ' + label)
  return hits[0]
}

function pathDiagram(d, { frame, node, link }) {
  const [x, y, w, h] = frame
  const timeline = d.kind === 'timeline'
  const items = timeline ? d.events : d.steps
  if (!timeline && d.branches?.length) {
    const trackCount = 1 + d.branches.length
    const vGap = Math.max(0.24, h * 0.1)
    const trackH = (h - vGap * (trackCount - 1)) / trackCount
    // With two branches, center the main track between an upper track (branch 0)
    // and a lower track (branch 1) so branches occupy disjoint half-planes and never cross.
    const splitPlanes = d.branches.length === 2
    const mainY = splitPlanes ? y + trackH + vGap : y
    const columns = split(
      [x, mainY, w, trackH],
      items.length,
      Math.min(0.56, (w / items.length) * 0.19),
    )
    const showIndex = d.branches.length === 1 && trackH >= 1.15
    for (const [i, item] of items.entries()) {
      const [left, , width] = columns[i]
      const key = 'Step' + i
      if (showIndex) {
        node(
          'Index' + i,
          String(i + 1).padStart(2, '0'),
          [left, mainY, width, trackH * 0.28],
          'number',
        )
        node(key, item, [left, mainY + trackH * 0.32, width, trackH * 0.68], 'panel', true)
      } else {
        node(key, item, [left, mainY, width, trackH], 'panel', true)
      }
      if (i) link('Step' + (i - 1), key, 3, 1, true)
    }
    for (const [b, branch] of d.branches.entries()) {
      const fromIdx = uniqueStepIndex(items, branch.from, `branches[${b}].from`)
      const mergeIdx =
        branch.mergeTo !== undefined
          ? uniqueStepIndex(items, branch.mergeTo, `branches[${b}].mergeTo`)
          : undefined
      if (mergeIdx !== undefined && mergeIdx <= fromIdx)
        throw Error(`Diagram branches[${b}].mergeTo must follow branches[${b}].from`)
      const above = splitPlanes && b === 0
      const by = splitPlanes
        ? b === 0
          ? y
          : y + 2 * (trackH + vGap)
        : y + (b + 1) * (trackH + vGap)
      const colW = columns[0][2]
      const prefGap = Math.min(0.42, colW * 0.22)
      const naturalW = branch.steps.length * colW + (branch.steps.length - 1) * prefGap
      let bxLeft = columns[fromIdx][0]
      let spanW
      if (mergeIdx !== undefined) {
        const maxRight = Math.min(
          x + w,
          Math.max(bxLeft + 1.0, columns[mergeIdx][0] + columns[mergeIdx][2] * 0.35),
        )
        spanW = Math.min(naturalW, maxRight - bxLeft)
      } else {
        bxLeft = Math.min(bxLeft, Math.max(x, x + w - naturalW))
        spanW = Math.min(naturalW, x + w - bxLeft)
      }
      const bGap = Math.min(prefGap, (spanW / branch.steps.length) * 0.18)
      const boxes = split([bxLeft, by, spanW, trackH], branch.steps.length, bGap)
      branch.steps.forEach((step, j) => {
        const key = 'Branch' + b + 'Step' + j
        node(key, step, boxes[j], 'soft', true)
        if (j === 0) link('Step' + fromIdx, key, above ? 0 : 2, above ? 2 : 0, true)
        else link('Branch' + b + 'Step' + (j - 1), key, 3, 1, true)
      })
      if (mergeIdx !== undefined)
        link(
          'Branch' + b + 'Step' + (branch.steps.length - 1),
          'Step' + mergeIdx,
          3,
          above ? 0 : 2,
          true,
        )
    }
    return
  }
  const columns = split(frame, items.length, Math.min(0.68, (w / items.length) * 0.21))
  for (const [i, item] of items.entries()) {
    const [left, , width] = columns[i]
    const key = 'Step' + i
    if (timeline) {
      const markD = 0.2
      node('Date' + i, item.date, [left, y + h * 0.1, width, h * 0.25], 'heading')
      node(
        'Mark' + i,
        '',
        [left + (width - markD) / 2, y + h * 0.42 - markD / 2, markD, markD],
        'dot',
      )
      node(key, item.label, [left, y + h * 0.56, width, h * 0.38], 'soft', true)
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

function architecture(d, { frame, node, link }) {
  const vertical = d.direction !== 'horizontal'
  const hasLinks = Boolean(d.links?.length)
  const layerGap = hasLinks
    ? vertical
      ? Math.min(0.36, frame[3] * 0.11)
      : Math.min(0.32, frame[2] * 0.05)
    : 0.08
  const byLabel = new Map()
  split(frame, d.layers.length, layerGap, vertical).forEach(([x, y, w, h], i) => {
    const { label, nodes } = d.layers[i]
    const band = vertical ? w * 0.22 : h * 0.2
    node('Layer' + i, label, vertical ? [x, y, band, h] : [x, y, w, band], 'header')
    const body = vertical
      ? [x + band + 0.08, y, w - band - 0.08, h]
      : [x, y + band + 0.08, w, h - band - 0.08]
    split(body, nodes.length, 0.06, !vertical).forEach((box, j) => {
      const key = 'Layer' + i + 'Node' + j
      node(key, nodes[j], box, i % 2 ? 'soft' : 'panel', true)
      const list = byLabel.get(nodes[j]) ?? []
      list.push({ key, layer: i })
      byLabel.set(nodes[j], list)
    })
  })
  for (const [idx, edge] of (d.links ?? []).entries()) {
    const fromHits = byLabel.get(edge.from) ?? []
    const toHits = byLabel.get(edge.to) ?? []
    if (fromHits.length !== 1)
      throw Error(`Diagram architecture.links[${idx}].from needs one matching node: ${edge.from}`)
    if (toHits.length !== 1)
      throw Error(`Diagram architecture.links[${idx}].to needs one matching node: ${edge.to}`)
    if (fromHits[0].layer === toHits[0].layer)
      throw Error(`Diagram architecture.links[${idx}]: links must connect across different layers`)
    const forward = fromHits[0].layer < toHits[0].layer
    const [begin, end] = vertical ? (forward ? [2, 0] : [0, 2]) : forward ? [3, 1] : [1, 3]
    link(fromHits[0].key, toHits[0].key, begin, end, true)
  }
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
    const multiLevel = d.children.some((c) => typeof c === 'object')
    if (!multiLevel) {
      node('Root', d.root, [x + w * 0.3, y, w * 0.4, h * 0.3], 'header', true)
      split([x, y + h * 0.64, w, h * 0.36], d.children.length, 0.15).forEach((box, i) => {
        node('Child' + i, d.children[i], box, 'panel', true)
        link('Root', 'Child' + i, 2, 0, false)
      })
      return
    }
    const entries = d.children.map((c) => (typeof c === 'string' ? { label: c, children: [] } : c))
    const weights = entries.map((e) => Math.max(1, e.children.length))
    const totalWeight = weights.reduce((a, v) => a + v, 0)
    const branchGap = 0.14
    const usableW = w - branchGap * (entries.length - 1)
    node('Root', d.root, [x + w * 0.32, y, w * 0.36, h * 0.22], 'header', true)
    let cursorX = x
    entries.forEach((entry, i) => {
      const colW = (usableW * weights[i]) / totalWeight
      const childKey = 'Child' + i
      node(childKey, entry.label, [cursorX, y + h * 0.37, colW, h * 0.24], 'panel', true)
      link('Root', childKey, 2, 0, false)
      if (entry.children.length) {
        split([cursorX, y + h * 0.74, colW, h * 0.26], entry.children.length, 0.08).forEach(
          (leafBox, j) => {
            const leafKey = childKey + 'Leaf' + j
            node(leafKey, entry.children[j], leafBox, 'soft', true)
            link(childKey, leafKey, 2, 0, false)
          },
        )
      }
      cursorX += colW + branchGap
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
    split([x, y + h * 0.46, w, h * 0.54], items.length, 0.12).forEach(
      ([left, top, width, height], i) => {
        const { label, value } = items[i]
        node('Part' + i, label, [left, top, width, height * 0.48], 'soft', true)
        node(
          'Value' + i,
          value + ' ' + d.unit,
          [left, top + height * 0.54, width, height * 0.46],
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

function annotated(d, { frame, node, link, photoFit, setPhoto }) {
  if (!d.imageSlot) {
    rows(frame, d.parts.length, 0.07).forEach(([x, y, w, h], i) => {
      node('Part' + i, d.parts[i].label, [x, y, w * 0.36, h], i % 2 ? 'panel' : 'header', true)
      node('Note' + i, d.parts[i].note, [x + w * 0.48, y, w * 0.52, h], 'note')
      link('Part' + i, 'Note' + i, 3, 1, false)
    })
    return
  }
  const [x, y, w, h] = frame
  const photoFrame = annotatedPhotoFrame(frame)
  const fit = photoFit ?? {
    x: photoFrame[0],
    y: photoFrame[1],
    w: photoFrame[2],
    h: photoFrame[3],
    crop: {},
  }
  setPhoto({ slotId: d.imageSlot, frame: photoFrame, fit })
  const calloutFrame = [x + w * 0.62, y, w * 0.38, h]
  const slots = rows(calloutFrame, d.parts.length, 0.1)
  // Order callouts top-to-bottom by pin Y so leader lines stay parallel and non-crossing.
  const order = d.parts.map((p, i) => ({ i, y: p.pin[1] })).sort((a, b) => a.y - b.y || a.i - b.i)
  // The inscribed square must fit a 13 pt line (17.16 pt with leading).
  const pinD = 0.36
  const pinBoxes = []
  order.forEach(({ i }, slotIndex) => {
    const part = d.parts[i]
    const [px, py] = mapPoint(part.pin, fit)
    const pinX = Math.max(fit.x, Math.min(fit.x + fit.w - pinD, px - pinD / 2))
    const pinY = Math.max(fit.y, Math.min(fit.y + fit.h - pinD, py - pinD / 2))
    const pinBox = [pinX, pinY, pinD, pinD]
    for (const prev of pinBoxes) {
      if (
        Math.min(pinBox[0] + pinBox[2], prev[0] + prev[2]) - Math.max(pinBox[0], prev[0]) > 1e-6 &&
        Math.min(pinBox[1] + pinBox[3], prev[1] + prev[3]) - Math.max(pinBox[1], prev[1]) > 1e-6
      )
        throw Error('Diagram annotated: photo pin badges overlap on the rendered image')
    }
    pinBoxes.push(pinBox)
    node('Pin' + i, String(slotIndex + 1), pinBox, 'pin', false)
    const [cx, cy, cw, ch] = slots[slotIndex]
    const headH = Math.min(ch * 0.44, 0.38)
    node('Part' + i, part.label, [cx, cy, cw, headH], 'panel', true)
    node('Note' + i, part.note, [cx, cy + headH + 0.04, cw, ch - headH - 0.04], 'note')
    // The oval's rightmost connection site is 6 (rectangles use 3).
    link('Pin' + i, 'Part' + i, 6, 1, false)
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

export function planDiagram(data, frame, options = {}) {
  validateDiagram(data)
  const nodes = [],
    links = []
  let photo = null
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
    let size = 0
    if (text) {
      if (style === 'pin') {
        size = 13
      } else {
        const preferred =
          { number: 30, heading: 21, caption: 15, note: 16, header: 17 }[style] ?? 18
        const units = textUnits(text) + (text.match(/[MW@%]/g)?.length ?? 0) * 0.36
        size = Math.floor(
          Math.min(preferred, height * 44, ((width - (style === 'note' ? 0.2 : 0.1)) * 64) / units),
        )
        if (size < 13)
          throw Error(
            'Diagram ' + key + ' exceeds label capacity. Shorten the label or split the diagram.',
          )
      }
    }
    nodes.push({ key, text, frame: box, style, primary, size })
  }
  function link(from, to, begin = 3, end = 1, arrow = true) {
    links.push({ from, to, begin, end, arrow })
  }
  layouts[data.kind](data, {
    frame,
    node,
    link,
    photoFit: options.photoFit ?? null,
    setPhoto: (value) => {
      photo = value
    },
  })
  for (const label of data.emphasis ?? []) {
    const hits = nodes.filter((n) => n.primary && n.text === label)
    if (hits.length !== 1)
      throw Error('Diagram emphasis needs one matching primary label: ' + label)
    hits[0].focus = true
  }
  // Sync decomposition stacked bar segment tones with emphasized parts so bar and callout encoding agree.
  if (data.kind === 'decomposition' && data.emphasis?.length) {
    let mutedIdx = 0
    for (let i = 0; i < data.parts.length; i++) {
      const partNode = nodes.find((n) => n.key === 'Part' + i)
      const shareNode = nodes.find((n) => n.key === 'Share' + i)
      if (shareNode) shareNode.style = partNode?.focus ? 'bar' : mutedIdx++ % 2 ? 'soft' : 'stripe'
    }
  }
  return {
    kind: 'nativeDiagram',
    name: 'Diagram',
    relation: data.kind,
    frame,
    nodes,
    links,
    ...(data.kind === 'process' && data.branches?.length ? { hasBranches: true } : {}),
    ...(photo ? { photo } : {}),
  }
}
