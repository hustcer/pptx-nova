import { mkdtempSync, writeFileSync, rmSync, statSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { readInkPixels } from '../reconstruction/ink.mjs'
import { digest, ensure } from './common.mjs'

export function checkDimensions({ width, height }) {
  ensure(
    [width, height].every((x) => Number.isInteger(x) && x >= 1 && x <= 8192) &&
      width * height <= 64000000,
    'Invalid sourcePixels',
  )
  return width + ':' + height
}
// Reject ambiguous TIFF directories before decoding. Offsets are relative to TIFF, never to the file.
function orientation(t) {
  const order = t.toString('latin1', 0, 2)
  ensure(order === 'II' || order === 'MM', 'Invalid EXIF order')
  const u16 = (i) => (order === 'II' ? t.readUInt16LE(i) : t.readUInt16BE(i))
  const u32 = (i) => (order === 'II' ? t.readUInt32LE(i) : t.readUInt32BE(i))
  const start = u32(4)
  ensure(u16(2) === 42 && start >= 8, 'Invalid EXIF header')
  const count = u16(start)
  ensure(start + 2 + count * 12 + 4 <= t.length, 'Truncated EXIF')
  let value = null
  for (let i = start + 2; i < start + 2 + count * 12; i += 12) {
    if (u16(i) !== 274) continue
    ensure(value === null && u16(i + 2) === 3 && u32(i + 4) === 1, 'Ambiguous EXIF orientation')
    value = u16(i + 8)
    ensure(value >= 1 && value <= 8, 'Invalid EXIF orientation')
  }
  return value
}

export function header(b, maxBytes = 16 * 1024 ** 2) {
  ensure(b.length > 24 && b.length <= maxBytes, 'Invalid image size')
  let width,
    height,
    exif = null,
    hasExif = false
  function inspect(t) {
    ensure(!hasExif, 'Multiple EXIF records')
    hasExif = true
    exif = orientation(t)
  }
  const png = b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'
  if (png) {
    ensure(
      b.readUInt32BE(8) === 13 && b.toString('latin1', 12, 16) === 'IHDR',
      'Invalid PNG header',
    )
    width = b.readUInt32BE(16)
    height = b.readUInt32BE(20)
    let end = false
    for (let i = 8; i + 12 <= b.length;) {
      const n = b.readUInt32BE(i),
        type = b.toString('latin1', i + 4, i + 8)
      ensure(i + 12 + n <= b.length && type !== 'acTL', 'Invalid or animated PNG')
      if (type === 'eXIf') inspect(b.subarray(i + 8, i + 8 + n))
      i += 12 + n
      if (type === 'IEND') {
        end = !n && i === b.length
        break
      }
    }
    ensure(end, 'Missing PNG end')
  } else {
    ensure(
      b.readUInt16BE(0) === 65496 && b.readUInt16BE(b.length - 2) === 65497,
      'Expected static PNG or JPEG',
    )
    for (let i = 2; i < b.length - 2;) {
      ensure(b[i++] === 255, 'Invalid JPEG marker')
      while (b[i] === 255) i++
      const marker = b[i++],
        n = b.readUInt16BE(i)
      ensure(n >= 2 && i + n <= b.length, 'Truncated JPEG')
      if (marker === 218) break
      if (marker === 225 && b.toString('latin1', i + 2, i + 8) === 'Exif\0\0')
        inspect(b.subarray(i + 8, i + n))
      if ([192, 193, 194].includes(marker)) {
        ensure(!width && n >= 8, 'Invalid JPEG frame')
        height = b.readUInt16BE(i + 3)
        width = b.readUInt16BE(i + 5)
      }
      i += n
    }
  }
  checkDimensions({ width, height })
  return { width, height, exif, format: png ? 'png' : 'jpeg' }
}

export function decode(
  bytes,
  { inspectPixels = false, transparent = false, allowNormalize = false, xdoc = 'xdoc' } = {},
) {
  const h = header(bytes)
  ensure(!transparent || h.format === 'png', 'Transparency requires PNG')
  const normalize = h.exif > 1
  ensure(
    !normalize || allowNormalize,
    'EXIF orientation ' + h.exif + ' requires approved normalization',
  )
  const dir = mkdtempSync(join(tmpdir(), 'nova-raster-'))
  try {
    const input = join(dir, 'input.' + h.format),
      out = join(dir, 'normalized.png')
    writeFileSync(input, bytes)
    let facts
    try {
      facts = JSON.parse(
        execFileSync(xdoc, ['image', 'normalize', input, '--output', out], {
          timeout: 30000,
          stdio: ['ignore', 'pipe', 'pipe'],
        }),
      )
    } catch {
      throw Error('Image decode failed or xdoc image normalize unavailable')
    }
    ensure(statSync(out).size <= 256 * 1024 ** 2, 'Decoded PNG too large')
    const png = readFileSync(out),
      { width, height } = header(png, 256 * 1024 ** 2)
    ensure(
      facts.schemaVersion === 'image-raster/v1' &&
        (facts.exifOrientation ?? 1) === (h.exif ?? 1) &&
        width === (h.exif >= 5 ? h.height : h.width) &&
        height === (h.exif >= 5 ? h.width : h.height),
      'Decoder orientation mismatch',
    )
    if (transparent) {
      const pixels = readInkPixels(png)
      ensure(pixels, 'Unsupported alpha analysis')
      // Host cutouts can have a nearly opaque body (253/254). Require actual
      // coverage on both sides so a stray pixel cannot certify an opaque photo.
      const minimum = Math.ceil((width * height) / 1000)
      let solid = 0,
        clear = 0
      for (let y = 0; y < height && (solid < minimum || clear < minimum); y++)
        for (let x = 0; x < width; x++) {
          const alpha = pixels.alpha(x, y)
          if (alpha === 0) clear++
          if (alpha >= 253) solid++
        }
      ensure(
        solid >= minimum && clear >= minimum,
        'Transparent image needs both visible and transparent pixels',
      )
    }
    const data = normalize ? png : bytes
    ensure(data.length <= 16 * 1024 ** 2, 'Normalized image exceeds size limit')
    return {
      data,
      ...(inspectPixels ? { pixels: readInkPixels(png) } : {}),
      sourcePixels: { width, height },
      format: normalize ? 'png' : h.format,
      contentHash: digest(data),
      originalHash: digest(bytes),
      orientation: h.exif,
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
