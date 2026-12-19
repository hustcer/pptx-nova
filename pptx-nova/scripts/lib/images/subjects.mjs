import { decode, header } from './raster.mjs'

// Ignore diffuse background texture. Marginal bounds include disconnected
// details (e.g. a handle) without expanding the box for a single speck.
function interval(mass, pad) {
  const total = mass.reduce((a, b) => a + b, 0)
  let lo = 0,
    hi = mass.length,
    left = 0,
    right = 0
  while (left + mass[lo] < total * 0.04) left += mass[lo++]
  while (right + mass[hi - 1] < total * 0.04) right += mass[--hi]
  return [Math.max(0, (lo - pad) / mass.length), Math.min(1, (hi + pad) / mass.length)]
}
function manual(reason) {
  return { method: 'manual', confidence: 'none', reason, regions: [] }
}
const channels = (n) => (n < 0 ? null : [n >> 16, (n >> 8) & 255, n & 255])
const distance = (a, b) => Math.max(...a.map((c, i) => Math.abs(c - b[i])))
export function contrastBox({ width, height, pixel }) {
  const w = Math.min(128, width),
    h = Math.min(128, height)
  const border = []
  const samples = Array.from({ length: w * h }, (_, i) => {
    const x = i % w,
      y = Math.floor(i / w)
    const rgb = channels(
      pixel(Math.floor(((x + 0.5) * width) / w), Math.floor(((y + 0.5) * height) / h)),
    )
    if (rgb && (!x || !y || x === w - 1 || y === h - 1)) border.push(rgb)
    return rgb
  })
  if (!border.length || samples.includes(null)) return manual('Ambiguous partial transparency')
  const bg = [0, 1, 2].map(
    (c) => border.map((p) => p[c]).sort((a, b) => a - b)[Math.floor(border.length / 2)],
  )
  const simple = border.filter((p) => distance(p, bg) < 30).length >= 0.85 * border.length
  // Pool complex scenes before trimming. Dense clusters of edges carry more
  // evidence than isolated outlines across the background.
  const step = simple ? 1 : 8
  const cols = Math.ceil(w / step),
    lines = Math.ceil(h / step)
  const blocks = new Float64Array(cols * lines)
  const columns = new Float64Array(cols),
    rows = new Float64Array(lines)
  let count = 0
  for (const [i, p] of samples.entries()) {
    const x = i % w,
      y = Math.floor(i / w)
    const edge = Math.max(x ? distance(p, samples[i - 1]) : 0, y ? distance(p, samples[i - w]) : 0)
    const strength = simple ? distance(p, bg) : edge
    if (strength < 40) continue
    const weight = strength ** 2
    blocks[Math.floor(y / step) * cols + Math.floor(x / step)] += weight
    count++
  }
  if (count < Math.max(6, w * h * 0.002)) return manual('Insufficient contrast')
  for (const [i, weight] of blocks.entries()) {
    const score = simple ? weight : weight ** 2
    columns[i % cols] += score
    rows[Math.floor(i / cols)] += score
  }
  const [x, u] = interval(columns, simple ? 2 : 1),
    [y, v] = interval(rows, simple ? 2 : 1)
  if ((u - x) * (v - y) > 0.72) return manual('Diffuse detail across the frame')
  return {
    method: simple ? 'border-contrast' : 'edge-density',
    confidence: simple ? 'medium' : 'low',
    regions: [[x, y, u - x, v - y]],
  }
}

export function detectSubjects(bytes) {
  const { width, height } = header(bytes)
  if (width * height > 8_000_000) return manual('Above local analysis limit')
  const { pixels } = decode(bytes, { inspectPixels: true })
  if (!pixels) return manual('Unsupported pixel format')
  let left = width,
    right = 0,
    top = height,
    bottom = 0,
    clear = 0,
    visible = 0
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const a = pixels.alpha(x, y)
      if (a < 32) clear++
      else {
        left = Math.min(left, x)
        right = Math.max(right, x + 1)
        top = Math.min(top, y)
        bottom = y + 1
        visible++
      }
    }
  if (clear >= 0.01 * width * height) {
    if (visible < 0.001 * width * height || (right - left) * (bottom - top) > 0.98 * width * height)
      return manual('Ambiguous alpha extent')
    return {
      method: 'alpha',
      confidence: 'high',
      regions: [[left / width, top / height, (right - left) / width, (bottom - top) / height]],
    }
  }
  return contrastBox(pixels)
}
