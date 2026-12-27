// Study-only inputs to the existing Cartesian exhibit layouts. All dimensions
// are fractions of the stage. The four caption strips also mark its boundaries.
import { need, same } from './study-evidence.mjs'

export function bottleViews({ frames, offset, brand, mark }) {
  need(frames.length === 4 && new Set(frames).size === 4, 'Expected four views')
  need(
    Number.isFinite(offset) && offset >= 0.2 && offset <= 0.8 && Math.abs(offset - 0.5) >= 0.1,
    'Unclear framing offset',
  )
  const bodies = [],
    caps = [],
    labels = []
  for (const [i, text] of frames.entries()) {
    const left = (i % 2) * 0.52,
      y = Math.floor(i / 2) * 0.51
    const center = left + 0.48 * (i === 1 ? offset : 0.5)
    const size = [1, 1, 2 / 3, 1.3][i]
    const base = y + 0.379
    const w = 0.133 * size,
      h = 0.193 * size
    bodies.push({
      text: brand,
      x: center - w / 2,
      y: base - h,
      w,
      h,
      fill: 'bg2',
      size: i === 2 ? 11 : 15,
      display: true,
      shape: 'rectangle',
    })
    caps.push({
      text: mark,
      x: center - w * 0.27,
      y: base - h - 0.09 * size,
      w: w * 0.54,
      h: 0.09 * size,
      fill: 'line',
      size: 10,
      shape: 'rectangle',
    })
    labels.push({
      text,
      x: left,
      y: base + 0.013,
      w: 0.48,
      h: 0.09,
      fill: 'card',
      size: 12,
      shape: 'rectangle',
    })
  }
  return [...bodies, ...caps, ...labels]
}

// Inspect the resulting native objects independently of their input coordinates.
// Position and scale must still be identifiable if every text run is hidden.
export function checkBottleViews(shapes, source) {
  const parts = Array.from({ length: 12 }, (_, i) => {
    const found = shapes.filter((s) => s.name.endsWith('_ExhibitNode' + i))
    need(found.length === 1, 'Missing bottle part ' + i)
    return found[0]
  })
  const center = (b) => b.xEmu + b.wEmu / 2
  const widths = []
  for (const [i, label] of source.frames.entries()) {
    const [body, cap, strip] = [parts[i], parts[i + 4], parts[i + 8]]
    same(
      [body.textPreview, cap.textPreview, strip.textPreview],
      [source.brand, source.mark, label],
      'Changed framing label',
    )
    const b = body.bbox,
      c = cap.bbox,
      s = strip.bbox
    const offset = (center(b) - s.xEmu) / s.wEmu
    need(Math.abs(offset - (i === 1 ? source.offset : 0.5)) < 0.002, 'Wrong framing offset')
    need(
      Math.abs(center(b) - center(c)) < 3 &&
        Math.abs(c.yEmu + c.hEmu - b.yEmu) < 3 &&
        Math.abs(c.wEmu / b.wEmu - 0.54) < 0.002 &&
        // The gap is 0.013 of the stage, relative to a 0.09-high caption strip.
        Math.abs(s.yEmu - b.yEmu - b.hEmu - (s.hEmu * 13) / 90) < 3 &&
        (i < 2 || c.yEmu >= parts[i + 6].bbox.yEmu + parts[i + 6].bbox.hEmu) &&
        b.xEmu >= s.xEmu &&
        b.xEmu + b.wEmu <= s.xEmu + s.wEmu,
      'Detached bottle part',
    )
    const first = parts[0].bbox
    need(
      Math.abs((b.hEmu + c.hEmu) / b.wEmu - (first.hEmu + parts[4].bbox.hEmu) / first.wEmu) < 0.002,
      'Distorted bottle',
    )
    widths.push(b.wEmu)
  }
  need(
    Math.abs(widths[0] - widths[1]) < 3 &&
      widths[2] < widths[0] * 0.8 &&
      widths[3] > widths[0] * 1.2,
    'Wrong scale contrast',
  )
  return widths
}

export function focusSteps(steps, focus) {
  const pitch = 1 / steps.length
  need(
    steps.length >= 3 &&
      steps.length <= 6 &&
      steps.includes(focus) &&
      new Set(steps).size === steps.length,
    'Invalid sequence',
  )
  return steps.map((name, i) => {
    const active = name === focus
    return {
      text: String(i + 1) + '  ' + name,
      x: active ? 0.14 : 0.23,
      y: i * pitch,
      w: active ? 0.72 : 0.54,
      h: pitch - 0.027,
      fill: active ? 'line' : 'card',
      size: 14,
      shape: 'rectangle',
    }
  })
}
