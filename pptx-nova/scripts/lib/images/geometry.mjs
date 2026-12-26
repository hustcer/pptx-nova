import { fitImageRect } from '../../../assets/deckkits/shared/core-primitives.kit.mjs'
import { ensure } from './common.mjs'
const unit = (x) => Number.isFinite(x) && x >= 0 && x <= 1

// Fractions removed from either end of one source axis. The caller owns
// aspect ratio, subject retention and any rounding required by its output.
export function focalInterval(focus, span, lo = 0, hi = 1 - span) {
  ensure(unit(focus) && unit(span) && span > 0, 'Invalid focal interval')
  ensure(lo >= 0 && hi <= 1 - span && lo <= hi + 1e-12, 'No feasible crop')
  const start = Math.max(lo, Math.min(focus - span / 2, hi))
  return [start, 1 - span - start]
}

export function box(rect) {
  ensure(
    Array.isArray(rect) &&
      rect.length === 4 &&
      rect.every(unit) &&
      rect[2] > 0 &&
      rect[3] > 0 &&
      rect[0] + rect[2] <= 1 &&
      rect[1] + rect[3] <= 1,
    'Invalid normalized box',
  )
  return rect
}
export function subjectCrop(
  source,
  frame,
  {
    mode = 'center',
    zoom = 1,
    focalPoint = [0.5, 0.5],
    subjectBoxes = [],
    protectedRegions = [],
    minSubjectRetention = 0.98,
  } = {},
) {
  ensure(
    [source, frame].every((x) => Number.isFinite(x) && x > 0) &&
      Number.isFinite(zoom) &&
      zoom >= 1 &&
      zoom <= 8 &&
      ['center', 'focal', 'subject-safe'].includes(mode) &&
      focalPoint.length === 2 &&
      focalPoint.every(unit),
    'Invalid focal crop',
  )
  const axis = source > frame ? 0 : 1
  const constraints =
    mode === 'subject-safe'
      ? [...subjectBoxes, ...protectedRegions.map((rect) => ({ rect, minRetention: 1 }))].map(
          ({ rect, minRetention = minSubjectRetention }) => {
            ensure(unit(minRetention) && minRetention > 0, 'Subject cannot fit')
            return { rect: box(rect), required: minRetention }
          },
        )
      : []
  if (mode === 'subject-safe') ensure(constraints.length, 'Missing subject measurements')
  function edges(axis, v, first = false) {
    let lo = 0,
      hi = 1 - v
    // Retention is an area. Reserve unavoidable loss on the second axis,
    // then charge the actual rounded first-axis loss against each box.
    for (const { rect, required } of constraints) {
      const a = rect[axis],
        size = rect[axis + 2]
      const k = size * required * (first ? Math.max(1, zoom * rect[3 - axis]) : 1)
      ensure(k <= v + 1e-12, 'Subject cannot fit')
      lo = Math.max(lo, a + k - v)
      hi = Math.min(hi, a + size - k)
    }
    const [leading, trailing] = focalInterval(mode === 'center' ? 0.5 : focalPoint[axis], v, lo, hi)
    // Quantize to OOXML's thousandths of a percent. Recheck both edges after rounding.
    const start = Math.round(leading * 1e5) / 1e5,
      end = Math.round(trailing * 1e5) / 1e5
    for (const c of constraints) {
      const a = c.rect[axis],
        size = c.rect[axis + 2]
      const kept = (Math.min(a + size, 1 - end) - Math.max(a, start)) / size
      ensure(kept >= c.required - 1e-12, 'Rounded crop violates protected region')
      c.required = Math.min(1, c.required / kept)
    }
    return axis === 0 ? { left: start, right: end } : { top: start, bottom: end }
  }
  const crop = edges(axis, Math.min(source / frame, frame / source) / zoom, true)
  return zoom === 1 ? crop : { ...crop, ...edges(1 - axis, 1 / zoom) }
}
export function mapPoint([u, v], { x, y, w, h, crop = {} }) {
  const { left: l = 0, right: r = 0, top: t = 0, bottom: b = 0 } = crop
  ensure(
    [x, y, w, h].every(Number.isFinite) &&
      w > 0 &&
      h > 0 &&
      [l, r, t, b, u, v].every(unit) &&
      l + r < 1 &&
      t + b < 1 &&
      u >= l &&
      u <= 1 - r &&
      v >= t &&
      v <= 1 - b,
    'Annotation outside visible image',
  )
  return [x + (w * (u - l)) / (1 - l - r), y + (h * (v - t)) / (1 - t - b)]
}
export function quietZone([x, y, w, h], fit) {
  const { left = 0, top = 0, right = 0, bottom = 0 } = fit.crop ?? {}
  const sx = (1 - left - right) / fit.w,
    sy = (1 - top - bottom) / fit.h
  return box([left + (x - fit.x) * sx, top + (y - fit.y) * sy, w * sx, h * sy])
}
export function calloutEnd(callout, frame, fit) {
  const point = mapPoint(callout.point, fit)
  const units = Array.from(callout.label).reduce(
    (n, ch) => n + (ch.codePointAt(0) > 255 ? 1 : 0.55),
    0,
  )
  ensure(
    callout.point.length === 2 &&
      callout.label.trim() &&
      !/[\r\n]/.test(callout.label) &&
      units <= 8 &&
      point[0] > frame[0] + 2.3,
    'Invalid or occluded callout',
  )
  return point
}
export function measure(p, { width, height }) {
  const [x, y, w, h] = p.frame
  const fit = fitImageRect(x, y, w, h, width + ':' + height, p.fitPolicy)
  if (p.crop) {
    ensure(p.fitPolicy === 'cover', 'Crop requires cover')
    fit.crop = subjectCrop(width / height, w / h, {
      ...p.crop,
      minSubjectRetention: p.minSubjectRetention,
    })
  }
  if (p.callout) calloutEnd(p.callout, p.frame, fit)
  const { left: l = 0, right: r = 0, top: t = 0, bottom: b = 0 } = fit.crop ?? {}
  const visible = (1 - l - r) * (1 - t - b),
    empty = Math.max(0, 1 - (fit.w * fit.h) / (w * h))
  const ppi = Math.min((width * (1 - l - r)) / fit.w, (height * (1 - t - b)) / fit.h)
  const {
    minEffectivePpi = 150,
    maxCropFraction = 0.2,
    maxEmptyFraction = 0.15,
    minSubjectRetention = 0.98,
  } = p
  ensure(
    Number.isFinite(minEffectivePpi) &&
      minEffectivePpi > 0 &&
      [maxCropFraction, maxEmptyFraction, minSubjectRetention].every(unit),
    'Invalid placement limits',
  )
  ensure(
    ppi >= minEffectivePpi - 1e-4 &&
      1 - visible <= maxCropFraction + 1e-6 &&
      empty <= maxEmptyFraction + 1e-6,
    'Image PPI, crop or empty area outside placement limits',
  )
  return { fit, ppi, empty, cropped: 1 - visible }
}
