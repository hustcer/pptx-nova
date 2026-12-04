const paintModes = new Set(['generated', 'non-painting', 'paint-mode', 'unknown'])

function finiteTuple(value, length) {
  return Array.isArray(value) && value.length === length && value.every(Number.isFinite)
}

function xmlCharacter(codePoint) {
  return (
    codePoint === 9 ||
    codePoint === 10 ||
    codePoint === 13 ||
    (codePoint >= 0x20 && codePoint <= 0xd7ff) ||
    (codePoint >= 0xe000 && codePoint <= 0xfffd) ||
    (codePoint >= 0x10000 && codePoint <= 0x10ffff)
  )
}

function pixelProjector(transform, { width, height }) {
  if (!finiteTuple(transform, 6)) throw Error('Invalid PDF page transform')
  const [a, b, c, d, e, f] = transform
  const determinant = a * d - b * c
  if (!Number.isFinite(determinant) || determinant === 0) throw Error('Singular PDF page transform')
  if (![width, height].every((size) => Number.isSafeInteger(size) && size > 0))
    throw Error('Missing PDF raster dimensions')
  return ([x, y]) => {
    const point = [width * (a * x + c * y + e), height * (b * x + d * y + f)]
    if (!point.every(Number.isFinite)) throw Error('Invalid PDF pixel projection')
    return point
  }
}

function projectBounds(bounds, project, { width, height }) {
  if (bounds === null) return null
  if (!finiteTuple(bounds, 4)) throw Error('Invalid PDF character bounds')
  const [left, bottom, right, top] = bounds
  if (left > right || bottom > top) throw Error('Reversed PDF character bounds')
  const points = [
    [left, bottom],
    [left, top],
    [right, bottom],
    [right, top],
  ].map(project)
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  const x0 = Math.max(0, Math.min(...xs))
  const y0 = Math.max(0, Math.min(...ys))
  const x1 = Math.min(width, Math.max(...xs))
  const y1 = Math.min(height, Math.max(...ys))
  return x0 < x1 && y0 < y1 ? [x0, y0, x1, y1] : null
}

function projectFragment(fragment, page, index, project, raster) {
  const {
    id,
    sourceRange,
    rawText,
    codePoint,
    paint,
    unicodeMapError,
    hyphenHint,
    bounds,
    origin,
    angleRadians,
  } = fragment
  if (
    id !== `p${page}-c${index}` ||
    !finiteTuple(sourceRange, 2) ||
    sourceRange[0] !== index ||
    sourceRange[1] !== index + 1
  )
    throw Error('Invalid PDF character source identity')
  if (
    !Number.isSafeInteger(codePoint) ||
    codePoint < 0 ||
    !paintModes.has(paint) ||
    typeof unicodeMapError !== 'boolean' ||
    typeof hyphenHint !== 'boolean' ||
    (rawText !== null &&
      (typeof rawText !== 'string' ||
        Array.from(rawText).length !== 1 ||
        rawText.codePointAt(0) !== codePoint)) ||
    (origin !== null && !finiteTuple(origin, 2)) ||
    (angleRadians !== null && (!Number.isFinite(angleRadians) || angleRadians < 0))
  )
    throw Error(`Invalid PDF character observation: ${id}`)
  const pixelBounds = projectBounds(bounds, project, raster)
  let disposition = 'ocr'
  if (!unicodeMapError && rawText !== null && xmlCharacter(codePoint)) {
    if (paint === 'generated') disposition = 'layout-only'
    else if (paint === 'paint-mode' && pixelBounds) disposition = 'needs-visible-check'
  }
  return {
    id,
    sourceRange,
    rawText,
    codePoint,
    paint,
    unicodeMapError,
    hyphenHint,
    angleRadians,
    pixelBounds,
    pixelOrigin: origin === null ? null : project(origin),
    disposition,
  }
}

export function locatePdfText(report, pageNumber, raster) {
  if (
    report?.schemaVersion !== 'pdf-text-geometry/v1' ||
    report.backend !== 'pdfium' ||
    !Number.isSafeInteger(report.pageCount) ||
    !Number.isSafeInteger(pageNumber) ||
    pageNumber < 1 ||
    pageNumber > report.pageCount ||
    !Array.isArray(report.pages)
  )
    throw Error('Invalid PDF text geometry report')
  const matches = report.pages.filter(({ page }) => page === pageNumber)
  if (matches.length !== 1 || !Array.isArray(matches[0].fragments))
    throw Error(`Expected one PDF geometry record for page ${pageNumber}`)
  const { pdfToNormalized, fragments } = matches[0]
  const project = pixelProjector(pdfToNormalized, raster)
  return fragments.map((fragment, index) =>
    projectFragment(fragment, pageNumber, index, project, raster),
  )
}
