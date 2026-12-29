import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SKILL_ROOT } from '../runtime/skill-paths.mjs'
import { checkedArtworkBounds, drawingHeight } from './region-artwork.mjs'

const design = JSON.parse(
  readFileSync(join(SKILL_ROOT, 'assets/deckkits/editorial-photo/design.json'), 'utf8'),
)
const frames = new Map([
  ['hero-split', design.photo.families.photoCoverSlide.variants['hero-split'].regions.image],
  [
    'panoramic-band',
    design.photo.families.photoStorySlide.variants['panoramic-band'].regions.image,
  ],
  [
    'illustrated-table',
    design.photo.families.photoTableSlide.variants['illustrated-table'].regions.artwork,
  ],
])

// Rounding a sampled disk in a wide frame can turn an edge inwards.
// Keep its convex envelope, including the four axis extrema. A band has
// an intentionally concave inner edge and must never go through this step.
function diskEnvelope(points) {
  const sorted = points.slice().sort(([x, y], [u, v]) => x - u || y - v)
  function chain(sequence) {
    const side = []
    for (const p of sequence) {
      while (side.length >= 2) {
        const [x, y] = side.at(-2)
        const [u, v] = side.at(-1)
        if ((u - x) * (p[1] - y) > (v - y) * (p[0] - x)) break
        side.pop()
      }
      side.push(p)
    }
    return side.slice(0, -1)
  }
  return [...chain(sorted), ...chain(sorted.reverse())]
}

// Radius and band thickness use thousandths of the shorter physical side.
// The center stays in the same local coordinates as every other contour.
export function radialPoints({
  layout,
  center,
  radius,
  thickness,
  start = 0,
  sweep = 360,
  labels = false,
}) {
  const frame = frames.get(layout)
  if (!frame) throw Error('Expected a registered Editorial Photo artwork layout')
  if (
    typeof labels !== 'boolean' ||
    !Array.isArray(center) ||
    center.length !== 2 ||
    !Number.isInteger(center[0]) ||
    !Number.isInteger(center[1]) ||
    center.some((v) => v < 0 || v > 1000)
  )
    throw Error('Expected a local integer center and boolean labels')
  const band = thickness !== undefined
  if (
    !Number.isFinite(radius) ||
    radius <= 0 ||
    !Number.isFinite(start) ||
    !Number.isFinite(sweep) ||
    !sweep ||
    Math.abs(sweep) > 360
  )
    throw Error('Invalid radius or angular range')
  const full = Math.abs(sweep) === 360
  if (
    band === full ||
    (band && (!Number.isFinite(thickness) || thickness <= 0 || thickness >= radius))
  )
    throw Error(
      'Use a full disk or a partial band with 0 < thickness < radius; split a ring into two bands',
    )
  const w = frame[2],
    h = drawingHeight(frame[3], labels)
  const scale = Math.min(w, h)
  // Include quadrant extrema so the tight frame also covers partial arcs.
  const a = band ? start % 360 : 0,
    b = a + sweep,
    sign = Math.sign(sweep)
  const angles = [a]
  // A small round marker in a wide band can have only a few grid cells
  // across its narrow axis. Oversampling would repeat rounded vertices.
  const inner = band ? radius - thickness : radius
  const gridRadius = (inner * scale) / Math.max(w, h)
  const quarter = Math.min(band ? 15 : 30, Math.floor((gridRadius * Math.PI) / 4))
  if (quarter < 3) throw Error('Radial contour too small for the integer grid')
  const step = 90 / quarter
  function extend(end) {
    const from = angles.at(-1)
    const count = Math.ceil(Math.abs(end - from) / step)
    for (let i = 1; i <= count; i++) angles.push(from + ((end - from) * i) / count)
  }
  for (let q = (Math.floor((a * sign) / 90) + 1) * 90; q < b * sign; q += 90) extend(sign * q)
  extend(b)
  if (!band) angles.pop()
  function edge(r) {
    const samples = angles.map((degrees) => {
      const angle = (degrees * Math.PI) / 180
      return [
        Math.round(center[0] + ((r * scale) / w) * Math.cos(angle)),
        Math.round(center[1] + ((r * scale) / h) * Math.sin(angle)),
      ]
    })
    if (!band) return samples
    // A quadrant can round onto a nearby endpoint. Coalesce only within
    // one edge so a collapsed thickness or closed band still fails below.
    const distinct = samples.filter(
      ([x, y], i) => !i || x !== samples[i - 1][0] || y !== samples[i - 1][1],
    )
    if (distinct.length < 2) throw Error('Radial edge collapses on the integer grid')
    return distinct
  }
  let points = edge(radius)
  if (band) points.push(...edge(radius - thickness).reverse())
  else {
    // In a wide band several angles can round to the same outer column.
    // Sample the ellipse at the actual integer columns near its sides.
    // This keeps the rim from flattening into a long vertical segment.
    if (w > 2 * h) {
      const rx = Math.round((radius * h) / w)
      for (const p of points) {
        const x = Math.abs(p[0] - center[0])
        if (x > rx * 0.7) {
          const y = Math.round(radius * Math.sqrt(1 - (x / rx) ** 2))
          p[1] = center[1] + Math.sign(p[1] - center[1]) * y
        }
      }
    }
    points = diskEnvelope(points)
  }
  if (points.some((p) => p.some((v) => v < 0 || v > 1000)))
    throw Error('Radial contour outside the drawing region')
  if (
    points.length < 3 ||
    points.length > 128 ||
    new Set(points.map((p) => p.join(','))).size !== points.length
  )
    throw Error(
      'Radial contour exceeds vertex budget or collapses on the integer grid; enlarge or simplify it',
    )
  checkedArtworkBounds(points, w, h, 'radial')
  return points
}
