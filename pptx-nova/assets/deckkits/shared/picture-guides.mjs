import { designFont } from './design-contract.mjs'

export function pictureMode(content) {
  const mode = content.meta?.photoMode
  if (mode === undefined || mode === 'auto') return false
  if (mode !== 'placeholder') throw Error('Unknown photoMode')
  if (content.slides.some((slide) => Object.keys(slide.imageSlots ?? {}).length))
    throw Error('Remove photoMode placeholder before binding imageSlots')
  return true
}

// Template art lives in frame-local coordinates. Geometry and colors belong to the suite.
export function pictureSlot(slotId, frame, mat, ink, layers, mirror = false, idx = 1) {
  return {
    kind: 'placeholder',
    name: 'Picture' + idx,
    idx,
    slotId,
    frame,
    mat,
    ink,
    layers,
    mirror,
  }
}

export function addPictureSlide(p, s, layout, background) {
  const slots = layout.components.filter((c) => c.kind === 'placeholder' && c.slotId)
  if (!slots.length) return p.addSlide(s, background)
  // Each of these picture pages owns its layout, even for repeated variants
  // with different caption heights. add-slide instantiates the empty controls.
  const name = 'Picture ' + (s + 1)
  p.ops.push({ op: 'add-layout', name, type: 'cust' })
  for (const slot of slots) {
    const [x, y, w, h] = slot.frame.map((v) => v + 'in')
    p.ops.push({
      op: 'add-layout-placeholder',
      layout: name,
      name: slot.name,
      type: 'pic',
      idx: slot.idx,
      x,
      y,
      w,
      h,
    })
  }
  p.ops.push(
    { op: 'add-slide', layout: name },
    { op: 'set-slide-background', slide: s, fill: { type: 'solid', color: background } },
  )
}

export function drawPicture(p, design, s, slot) {
  const { frame, mat, ink, layers, idx, mirror } = slot
  const [x, y, w, h] = frame
  const C = design.colors
  const name = 'S' + s + '_' + slot.name
  p.box(s, name + 'Mat', 'rectangle', ...frame, C[mat])
  for (const [key, color, kind, ...args] of layers) {
    const id = name + key
    if (kind === 'path') {
      // A point pair is a vertex, six coordinates describe a cubic segment.
      const commands = args.map((point, i) => {
        if (
          !Array.isArray(point) ||
          !(point.length === 2 || (i > 0 && point.length === 6)) ||
          !point.every(Number.isFinite)
        )
          throw Error(`${id}: invalid picture path point ${i}`)
        const [u, v, a, b, end, bottom] = point
        return point.length === 2
          ? { type: i ? 'line' : 'move', x: u, y: v }
          : { type: 'cubic', x1: u, y1: v, x2: a, y2: b, x: end, y: bottom }
      })
      commands.push({ type: 'close' })
      if (mirror)
        for (const point of commands)
          for (const axis of ['x', 'x1', 'x2']) if (axis in point) point[axis] = 1000 - point[axis]
      p.ops.push({
        op: 'add-freeform',
        slide: s,
        name: id,
        x: x + 'in',
        y: y + 'in',
        w: w + 'in',
        h: h + 'in',
        path: { width: 1000, height: 1000, commands },
      })
      p.fill(s, id, C[color])
      p.noLine(s, id)
    } else if (kind === 'circle') {
      const [cx, cy, scale] = args
      const d = Math.min(w, h) * scale
      p.box(
        s,
        id,
        'oval',
        x + (mirror ? 1 - cx : cx) * w - d / 2,
        y + cy * h - d / 2,
        d,
        d,
        C[color],
      )
    } else {
      const [u, v, a, b] = args
      p.box(s, id, kind, x + (mirror ? 1 - u - a : u) * w, y + v * h, a * w, b * h, C[color])
    }
  }
  if (slot.artOnly) return
  const guide = name + 'Guide'
  p.tx(
    s,
    guide,
    x + 0.12,
    y + 0.08,
    0.86,
    0.25,
    (w / h).toFixed(2) + ':1',
    designFont(design, 'body', 11, { color: C[ink], bold: true }),
    'center',
  )
  p.fill(s, guide, C[mat])
  p.ops.push(
    {
      op: 'set-shape',
      slide: s,
      shape: { placeholder: 'pic', idx },
      name,
      fill: { type: 'none' },
      line: { noLine: true },
    },
    { op: 'reorder-shape', slide: s, shape: { name }, anchor: { name: guide }, placement: 'after' },
  )
}
