import { isDeepStrictEqual } from 'node:util'
import { targetIdentity } from '../animation/animation-choreography.mjs'

// The kit owns the frame and schema. Each closed contour uses its own tight
// PowerPoint bounds so selecting a small subject never selects the whole scene.
export function checkedArtworkBounds(points, w, height, id) {
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const left = Math.min(...xs)
  const top = Math.min(...ys)
  const width = Math.max(...xs) - left
  const depth = Math.max(...ys) - top
  let area = 0
  for (const [i, [u, v]] of points.entries()) {
    const [a, b] = points[(i + 1) % points.length]
    if (!Number.isInteger(u) || !Number.isInteger(v) || (a === u && b === v))
      throw Error('Use distinct successive integer vertices for ' + id)
    area += u * b - v * a
  }
  if (!area || w * width < 10 || height * depth < 10)
    throw Error('Degenerate artwork contour ' + id)
  return [left, top, width, depth]
}

// A split base can have multiple feet with empty space between them.
// Test the upper contour directly below each foot, not the support's box.
function upperEdge(points, x) {
  let surface = Infinity
  for (const [i, [a, b]] of points.entries()) {
    const [c, d] = points[(i + 1) % points.length]
    if (x < Math.min(a, c) || x > Math.max(a, c)) continue
    const y = a === c ? Math.min(b, d) : b + ((d - b) * (x - a)) / (c - a)
    surface = Math.min(surface, y)
  }
  return surface
}

function checkContact(subject, support) {
  const bottom = Math.max(...subject.points.map(([, y]) => y))
  const feet = subject.points.filter(([, y]) => y === bottom)
  if (!support || feet.some(([x]) => Math.abs(upperEdge(support.points, x) - bottom) > 1))
    throw Error(`${subject.id} must touch the upper edge of ${subject.restsOn}`)
}

export function drawingHeight(height, labels) {
  return labels ? height - 0.4 : height
}

export function regionArtwork(objects, region) {
  const [x, y, w, h] = region
  const height = drawingHeight(
    h,
    objects.some((o) => o.label),
  )
  const layers = []
  const labels = []
  const seen = new Map()
  for (const object of objects) {
    const { id, tone, points, restsOn, label } = object
    if (seen.has(id)) throw Error('Duplicate artwork id ' + id)
    if (restsOn) checkContact(object, seen.get(restsOn))
    seen.set(id, object)
    const [left, top, width, depth] = checkedArtworkBounds(points, w, height, id)
    const commands = points.map(([u, v], i) => ({
      type: i ? 'line' : 'move',
      x: u - left,
      y: v - top,
    }))
    commands.push({ type: 'close' })
    const frame = [
      x + (w * left) / 1000,
      y + (height * top) / 1000,
      (w * width) / 1000,
      (height * depth) / 1000,
    ]
    layers.push({
      kind: 'contour',
      name: 'Art_' + id,
      frame,
      color: tone,
      pathData: { width, height: depth, commands },
    })
    if (label) {
      const center = frame[0] + frame[2] / 2
      const start = Math.max(x, Math.min(center - 0.9, x + w - 1.8))
      if (labels.some((other) => Math.abs(other.frame[0] - start) < 1.82))
        throw Error('Overlapping artwork label ' + id)
      labels.push({
        kind: 'text',
        name: 'ArtLabel_' + id,
        key: 'data',
        color: 'ink',
        value: label,
        frame: [start, y + h - 0.34, 1.8, 0.34],
        align: 'center',
        path: 'artwork[].label',
      })
    }
  }
  return [...layers, ...labels]
}

// A matching bounding box cannot prove that the ridge is still under a foot,
// or that a foreground shape is still in front. Check the native drawing in
// paint order against the authored paths before trusting any close-ups.
export function artworkReadback(content, plan, inspect, patch) {
  const pages = []
  for (const [index, slide] of content.slides.entries()) {
    const objects = slide.data?.artwork
    if (!objects) continue
    const region = plan.layouts[index]?.artworkRegion
    if (!region) throw Error('Missing drawing region on slide ' + (index + 1))
    const expected = regionArtwork(objects, region)
    const prefix = 'S' + index + '_Art_'
    const ops = patch.ops.filter((op) => op.slide === index)
    const names = objects.map(({ id }) => {
      const matches = ops.filter((op) => op.op === 'add-freeform' && op.name === prefix + id)
      if (matches.length !== 1) throw Error('Missing or ambiguous contour ' + prefix + id)
      return targetIdentity(ops, matches[0]).name
    })
    // Preserve paint order and still reject unexpected contours in the original namespace.
    const shapes = inspect.slides[index].shapes.filter(
      (s) => s.name?.startsWith(prefix) || names.includes(s.name),
    )
    if (shapes.length !== objects.length)
      throw Error('Artwork count changed on slide ' + (index + 1))
    const contacts = []
    for (const [i, { id, restsOn }] of objects.entries()) {
      const shape = shapes[i]
      const name = names[i]
      if (shape.name !== name) throw Error('Artwork stacking order changed at ' + name)
      if (
        shape.shapeType !== 'freeform' ||
        shape.freeform?.status !== 'supported' ||
        !isDeepStrictEqual(shape.freeform.path, expected[i].pathData)
      )
        throw Error('Native contour changed at ' + name)
      const box = ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k) => {
        const value = shape.bbox?.[k]
        return typeof value === 'string' && /^-?\d+$/.test(value) ? Number(value) : value
      })
      // Decimal inches can be rounded or truncated to whole EMUs by the writer.
      if (
        box.some((v, j) => !Number.isInteger(v) || Math.abs(v - expected[i].frame[j] * 914400) > 1)
      )
        throw Error('Native contour moved at ' + name)
      if (!restsOn) continue
      const [x, y, w, h] = box
      const { width, height, commands } = shape.freeform.path
      const feet = commands.filter((p) => p.y === height).map((p) => x + (w * p.x) / width)
      contacts.push({
        id,
        restsOn,
        bottomEmu: y + h,
        leftEmu: Math.min(...feet),
        rightEmu: Math.max(...feet),
      })
    }
    pages.push({ slide: index + 1, order: objects.map((o) => o.id), contacts })
  }
  return pages
}
