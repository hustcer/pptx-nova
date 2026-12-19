import { ensure, hash } from './common.mjs'
import { decode } from './raster.mjs'

export function checkLocalEdit(spec) {
  const { width, height, editable, protected: anchors } = spec
  ensure(width * height <= 8_000_000, 'Local edit exceeds pixel inspection limit')
  ensure(
    !spec.targets || spec.targets.length === editable.length,
    'Supply one target per editable region',
  )
  const seen = []
  for (const box of [...editable, ...anchors]) {
    const [x, y, w, h] = box
    const min = seen.length < editable.length ? 1 : 16
    ensure(
      w >= min && h >= min && x + w <= width && y + h <= height,
      'Invalid local edit bounds or anchor size',
    )
    ensure(
      seen.every(([u, v, a, b]) => x + w <= u || u + a <= x || y + h <= v || v + b <= y),
      'Overlapping local edit regions',
    )
    seen.push(box)
  }
}

export function localInstructions(spec, en) {
  const { width, height, tolerancePx, editable, protected: anchors } = spec
  const list = (boxes, labels) =>
    boxes.map((b, i) => '[' + b.join(',') + ']' + (labels ? ' → ' + labels[i] : '')).join(' / ')
  return en
    ? `Use the last reference as the fixed ${width}x${height} canvas. In pixels from top left [x,y,width,height], edit only ${list(editable, spec.targets)}. Preserve everything outside. Lock ${list(anchors)} within ${tolerancePx}px. Do not draw guides or coordinates.`
    : `以最后一张参考图为固定画布 ${width}x${height}，从左上角按像素 [横坐标,纵坐标,宽,高] 仅修改 ${list(editable, spec.targets)}。其余区域保持不变，固定 ${list(anchors)}，位移不超过 ${tolerancePx} 像素。不要画辅助线或坐标。`
}

const round = (n) => Math.round(n * 10000) / 10000
function delta(a, b) {
  return Math.max(
    Math.abs((a >> 16) - (b >> 16)),
    Math.abs(((a >> 8) & 255) - ((b >> 8) & 255)),
    Math.abs((a & 255) - (b & 255)),
  )
}

// Compare a fixed grid at every integer translation. Searching the full window
// avoids losing narrow edges and high-frequency textures to a coarse stride.
function track(before, after, [x, y, w, h], tolerance) {
  const samples = []
  let red = 0,
    green = 0,
    blue = 0
  for (let j = 0; j < 16; j++)
    for (let i = 0; i < 16; i++) {
      const u = x + Math.floor(((i + 0.5) * w) / 16),
        v = y + Math.floor(((j + 0.5) * h) / 16)
      const color = before.pixel(u, v)
      samples.push({ u, v, color })
      red += color >> 16
      green += (color >> 8) & 255
      blue += color & 255
    }
  const average =
    (Math.round(red / samples.length) << 16) |
    (Math.round(green / samples.length) << 8) |
    Math.round(blue / samples.length)
  const contrast = samples.reduce((sum, s) => sum + delta(s.color, average), 0) / samples.length
  const scores = []
  let best
  for (let dy = Math.max(-64, -y); dy <= Math.min(64, after.height - y - h); dy++)
    for (let dx = Math.max(-64, -x); dx <= Math.min(64, after.width - x - w); dx++) {
      let error = 0
      for (const { u, v, color } of samples) error += delta(color, after.pixel(u + dx, v + dy))
      const score = { dx, dy, error: error / samples.length, distance: Math.hypot(dx, dy) }
      scores.push(score)
      if (
        !best ||
        score.error < best.error ||
        (score.error === best.error && score.distance < best.distance)
      )
        best = score
    }
  const { dx, dy, error, distance } = best
  const ambiguous = scores.some(
    (s) => s.error <= error + 1 && Math.hypot(s.dx - dx, s.dy - dy) > Math.max(4, tolerance),
  )
  const status =
    contrast < 6 || ambiguous || error > 32 || Math.max(Math.abs(dx), Math.abs(dy)) === 64
      ? 'uncertain'
      : distance > tolerance
        ? 'drift'
        : 'stable'
  return { dx, dy, error: round(error), status }
}

export function assessLocalEdit(spec, before, after) {
  const { width, height, editable, protected: anchors, tolerancePx } = spec
  const uncertain = (reason) => ({ status: 'uncertain', reasons: [reason] })
  if (!before || !after) return uncertain('unsupported-raster')
  if ([before, after].some((p) => p.width !== width || p.height !== height))
    return uncertain('canvas-mismatch')
  const changed = editable.map(() => 0)
  const mask = new Uint8Array(width * height)
  for (const [i, [x, y, w, h]] of editable.entries())
    for (let j = y; j < y + h; j++) mask.fill(i + 1, j * width + x, j * width + x + w)
  let total = 0,
    outside = 0,
    exteriorError = 0
  // Count large changes both globally and locally, so a small new object
  // cannot disappear into the denominator of a full-resolution photograph.
  let worst = { x: 0, y: 0, fraction: 0 }
  for (let y = 0; y < height; y += 64)
    for (let x = 0; x < width; x += 64) {
      let covered = 0,
        hits = 0
      for (let v = y; v < Math.min(height, y + 64); v++)
        for (let u = x; u < Math.min(width, x + 64); u++) {
          const a = before.pixel(u, v),
            b = after.pixel(u, v)
          if (a < 0 || b < 0) return uncertain('alpha')
          const region = mask[v * width + u]
          const error = delta(a, b)
          if (!region) {
            covered++
            exteriorError += error
          }
          if (error > 48) {
            if (region) changed[region - 1]++
            else hits++
          }
        }
      outside += hits
      total += covered
      const fraction = hits / Math.max(1024, covered)
      if (fraction > worst.fraction) worst = { x, y, fraction }
    }
  const tracks = anchors.map((box) => track(before, after, box, tolerancePx))
  const reasons = []
  if (tracks.some((t) => t.status === 'drift')) reasons.push('anchor-drift')
  if (exteriorError / total > 16) reasons.push('outside-color')
  if (outside / total > 0.03 || worst.fraction > 0.4) reasons.push('outside-change')
  const drift = reasons.length > 0
  if (tracks.some((t) => t.status === 'uncertain')) reasons.push('anchor-uncertain')
  if (changed.some((hits, i) => hits < editable[i][2] * editable[i][3] * 0.001))
    reasons.push('target-unconfirmed')
  return {
    status: drift ? 'drift' : reasons.length ? 'uncertain' : 'stable',
    reasons,
    tracks,
    changed,
    outside: round(outside / total),
    outsideMeanError: round(exteriorError / total),
    worst: { ...worst, fraction: round(worst.fraction) },
  }
}

// Reject an unusable baseline before authorizing a new generation.
export function checkLocalSource(spec, bytes) {
  const { pixels } = decode(bytes, { inspectPixels: true })
  ensure(
    pixels && pixels.width === spec.width && pixels.height === spec.height,
    'Expected original local edit dimensions',
  )
  for (let y = 0; y < pixels.height; y++)
    for (let x = 0; x < pixels.width; x++)
      ensure(pixels.alpha(x, y) === 255, 'Local edits require an opaque original')
  for (const box of spec.protected)
    ensure(
      track(pixels, pixels, box, spec.tolerancePx).status === 'stable',
      'Choose a distinctive local edit anchor',
    )
}

export function localReport(checks, original, candidate) {
  const read = (bytes) => decode(bytes, { inspectPixels: true })
  const before = read(original),
    after = read(candidate)
  return {
    evidence: hash([checks.localEdit, before.contentHash, after.contentHash]),
    ...assessLocalEdit(checks.localEdit, before.pixels, after.pixels),
  }
}
