import { execFileSync } from 'node:child_process'
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { ensureRenderContext } from '../review/render-context.mjs'
import { cliPath } from '../runtime/skill-paths.mjs'
import { locatePdfText } from './pdf-text.mjs'
import {
  assetEntry,
  checkRect,
  checkedAsset,
  digest,
  jsonFile,
  limits,
  openXdoc,
  readBounded,
  requireRecord,
  writeJson,
} from './io.mjs'

const probe = cliPath('runtime/probe.mjs')
const schema = 'reconstruction-source-pages/v1'

function readRequest(path) {
  const bytes = readBounded(path, limits.jsonBytes)
  const value = requireRecord(
    JSON.parse(bytes.toString('utf8')),
    ['schemaVersion', 'sources', 'canvas', 'dpi', 'languages', 'pdfTextStyle'],
    'request',
  )
  if (
    value.schemaVersion !== 'reconstruction-request/v1' ||
    !Array.isArray(value.sources) ||
    !value.sources.length ||
    value.sources.length > limits.pages
  )
    throw new Error('Expected a bounded reconstruction-request/v1 source list')
  const dpi = value.dpi ?? 144
  if (!Number.isSafeInteger(dpi) || dpi < 72 || dpi > 288)
    throw new Error('dpi must be an integer in 72..288')
  const languages = value.languages ?? ['zh-Hans', 'en-US']
  if (
    !Array.isArray(languages) ||
    languages.length < 1 ||
    languages.length > 4 ||
    new Set(languages).size !== languages.length ||
    !languages.every(
      (language) => typeof language === 'string' && /^[a-zA-Z0-9-]{2,32}$/.test(language),
    )
  )
    throw new Error('Invalid ordered OCR language list')
  const canvas = value.canvas
  if (canvas !== undefined) {
    requireRecord(canvas, ['widthPt', 'heightPt'], 'canvas')
    if (![canvas.widthPt, canvas.heightPt].every((n) => Number.isFinite(n) && n >= 72 && n <= 2016))
      throw new Error('Canvas dimensions must be in 72..2016 points')
  }
  const pdfTextStyle = value.pdfTextStyle === undefined ? false : value.pdfTextStyle
  if (typeof pdfTextStyle !== 'boolean') throw new Error('pdfTextStyle must be a boolean')
  return { sources: value.sources, digest: digest(bytes), dpi, canvas, languages, pdfTextStyle }
}

function verifyLocalCapability(root, xdocName, xdoc) {
  const discovered = JSON.parse(
    execFileSync(
      process.execPath,
      [probe, '--xdoc-bin', xdocName, '--output', join(root, 'xdoc-capabilities.json'), '--json'],
      { encoding: 'utf8', timeout: limits.timeoutMs, maxBuffer: limits.jsonBytes },
    ),
  )
  if (
    !discovered.capabilities?.commands?.includes('image') ||
    !discovered.capabilities.patchOperations?.includes('set-slide-background')
  )
    throw new Error('The current xdoc has not disclosed local image reconstruction primitives')
  const actual = xdoc.json(['image', 'capabilities'])
  if (
    actual.schemaVersion !== 'image-capabilities/v1' ||
    actual.status !== 'success' ||
    !actual.formats?.includes('image/png') ||
    !actual.formats?.includes('image/jpeg')
  )
    throw new Error('platform-unsupported: this workflow requires the macOS arm64 raster backend')
  return actual
}

function positioned(page, canvas) {
  const scale = Math.min(canvas.widthPt / page.width, canvas.heightPt / page.height)
  const widthPt = page.width * scale
  const heightPt = page.height * scale
  return {
    scale,
    widthPt,
    heightPt,
    xPt: (canvas.widthPt - widthPt) / 2,
    yPt: (canvas.heightPt - heightPt) / 2,
  }
}

function pdfPages(xdoc, frozen, source, dpi, pageBudget) {
  const inspect = xdoc.json(['pdf', 'inspect', frozen, '--json'])
  if (!Array.isArray(inspect.pages) || inspect.schemaVersion !== 'pdf-inspect/v1')
    throw new Error('PDF did not provide a page geometry report')
  const selected = source.pages ?? inspect.pages.map((page) => page.page)
  if (
    !Array.isArray(selected) ||
    !selected.length ||
    selected.length > pageBudget ||
    new Set(selected).size !== selected.length ||
    !selected.every((page) => Number.isSafeInteger(page) && page > 0 && page <= inspect.pageCount)
  )
    throw new Error('Invalid or out-of-budget PDF page selection')
  const physical = new Map(inspect.pages.map((page) => [page.page, page]))
  let pixels = 0
  for (const number of selected) {
    const page = physical.get(number)
    const width = Math.round((page.width / 72) * dpi)
    const height = Math.round((page.height / 72) * dpi)
    if (
      ![width, height].every((n) => Number.isSafeInteger(n) && n > 0 && n <= limits.imageEdge) ||
      width * height > limits.framePixels
    )
      throw new Error(`PDF page ${number} exceeds raster limits`)
    pixels += width * height
  }
  return { selected, physical, pixels }
}

function saveImage(xdoc, root, command, input, output, flags = []) {
  const facts = xdoc.json(['image', command, input, ...flags, '--output', output])
  const file = assetEntry(root, output, { image: true })
  if (
    facts.schemaVersion !== 'image-raster/v1' ||
    facts.action !== command ||
    facts.outputSha256 !== file.sha256 ||
    facts.width !== file.width ||
    facts.height !== file.height ||
    facts.sources?.input !== digest(readBounded(input))
  )
    throw new Error('Image output does not bind its actual source and normalized bytes')
  return { file, facts }
}

function ocrRegions(pdf, frame) {
  if (!pdf?.some((fragment) => fragment.disposition === 'needs-visible-check')) return [null]
  const candidates = pdf.filter(
    (fragment) =>
      fragment.disposition === 'ocr' &&
      !fragment.hyphenHint &&
      !/^\s+$/u.test(fragment.rawText ?? ''),
  )
  // Visible PDF glyphs can coexist with a scan or outlined text. Retain a
  // full-frame OCR observation even when the native glyphs look healthy.
  if (!candidates.length) return [null]
  if (candidates.some((fragment) => fragment.pixelBounds === null)) return [null]
  const bands = []
  const boxes = candidates
    .map((fragment) => fragment.pixelBounds)
    .sort((a, b) => a[1] - b[1] || a[0] - b[0])
  for (const [l, t, r, b] of boxes) {
    let pending = [l, t, r, b]
    for (let i = bands.length - 1; i >= 0; i--) {
      const box = bands[i]
      if (
        pending[0] <= box[2] + 24 &&
        pending[2] >= box[0] - 24 &&
        pending[1] <= box[3] + 4 &&
        pending[3] >= box[1] - 4
      ) {
        pending = [
          Math.min(pending[0], box[0]),
          Math.min(pending[1], box[1]),
          Math.max(pending[2], box[2]),
          Math.max(pending[3], box[3]),
        ]
        bands.splice(i, 1)
      }
    }
    bands.push(pending)
    if (bands.length >= 8) return [null]
  }
  const local = bands.map(([l, t, r, b]) => {
    const x = Math.max(0, Math.floor(l) - 4)
    const y = Math.max(0, Math.floor(t) - 4)
    return [
      x,
      y,
      Math.min(frame.width, Math.ceil(r) + 4) - x,
      Math.min(frame.height, Math.ceil(b) + 4) - y,
    ]
  })
  return [...local, null]
}

function readOcr(xdoc, root, frame, pdf, requested, languages, capabilities) {
  const regions = requested ?? ocrRegions(pdf, frame)
  if (!Array.isArray(regions) || regions.length > 8)
    throw new Error('OCR regions exceed page budget')
  if (!regions.length) return { status: 'not-required', regions: [] }
  if (capabilities.ocr?.status !== 'success') return { status: 'ocr-unavailable', regions: [] }
  const resolved = join(root, frame.path)
  const results = regions.map((rect, index) => {
    const report = xdoc.json([
      'image',
      'ocr',
      resolved,
      '--languages',
      languages.join(','),
      ...(rect ? ['--rect', checkRect(rect, frame, 'OCR').join(',')] : []),
    ])
    if (
      report.schemaVersion !== 'image-ocr/v1' ||
      report.inputSha256 !== frame.sha256 ||
      JSON.stringify(
        report.rect ? [report.rect.x, report.rect.y, report.rect.width, report.rect.height] : null,
      ) !== JSON.stringify(rect)
    )
      throw new Error('OCR did not bind the selected image and ROI')
    const [x, y, w, h] = rect ?? [0, 0, frame.width, frame.height]
    const observations =
      report.observations?.map((item) => {
        const bounds = item.bounds
        if (
          !Array.isArray(bounds) ||
          bounds.length !== 4 ||
          !bounds.every(Number.isFinite) ||
          !Array.isArray(item.quad) ||
          item.quad.length !== 8 ||
          !item.quad.every(Number.isFinite) ||
          bounds[2] <= 0 ||
          bounds[3] <= 0 ||
          !Number.isSafeInteger(item.index)
        )
          throw new Error('Invalid OCR observation geometry')
        return {
          ...item,
          id: `ocr-${index}-${item.index}`,
          pixelQuad: item.quad.map((value, i) => (i % 2 === 0 ? x + value * w : y + value * h)),
          pixelBounds: [
            x + bounds[0] * w,
            y + bounds[1] * h,
            x + (bounds[0] + bounds[2]) * w,
            y + (bounds[1] + bounds[3]) * h,
          ],
        }
      }) ?? []
    return {
      rect,
      status: report.status,
      revision: report.revision,
      granularity: report.granularity,
      recognitionLanguages: report.recognitionLanguages,
      observations,
    }
  })
  const available = results.filter((result) => result.status === 'success').length
  return {
    status: available === results.length ? 'observed' : available ? 'partial' : 'ocr-unavailable',
    regions: results,
  }
}

function createPage(
  root,
  xdoc,
  source,
  normalized,
  geometry,
  physical,
  key,
  capabilities,
  request,
  occurrence = null,
) {
  const pageId = digest(
    JSON.stringify([source.ordinal, source.file.sha256, key, occurrence]),
  ).slice(0, 24)
  const pageDir = join(root, 'pages', pageId)
  mkdirSync(pageDir, { mode: 0o700 })
  const output = join(pageDir, 'source.png')
  const frameRect = Array.isArray(key) ? key : null
  const { file, facts } = saveImage(
    xdoc,
    root,
    frameRect ? 'crop' : 'normalize',
    normalized,
    output,
    frameRect ? ['--rect', frameRect.join(',')] : [],
  )
  const pdf = geometry ? locatePdfText(geometry, key, file) : null
  const text = {
    schemaVersion: 'reconstruction-text-evidence/v1',
    pageId,
    imageSha256: file.sha256,
    pdf: pdf ? { page: key, sourceSha256: source.file.sha256, observations: pdf } : null,
    ocr: readOcr(xdoc, root, file, pdf, source.ocrRegions, request.languages, capabilities),
  }
  const textPath = join(pageDir, 'text-evidence.json')
  writeJson(textPath, text)
  return {
    pageId,
    sourceOrdinal: source.ordinal,
    frameRect,
    sourcePage: typeof key === 'number' ? key : null,
    frame: file,
    ...(physical ? { physicalCanvas: { widthPt: physical.width, heightPt: physical.height } } : {}),
    normalization: {
      inputMimeType: facts.inputMimeType,
      exifOrientation: facts.exifOrientation,
      pixelFormat: facts.pixelFormat,
    },
    text: {
      path: textPath.slice(root.length + 1),
      sha256: digest(readBounded(textPath, limits.jsonBytes)),
    },
  }
}

export function prepareReconstruction({ spec, runDir, executable, resume = false }) {
  const requestFile = resolve(spec)
  const request = readRequest(requestFile)
  const xdocName = executable ?? 'xdoc'
  const xdoc = openXdoc(xdocName)
  if (resume) {
    const root = realpathSync(resolve(runDir))
    const manifest = jsonFile(join(root, 'source-pages.json'))
    if (
      manifest.schemaVersion !== schema ||
      manifest.requestSha256 !== request.digest ||
      JSON.stringify(manifest.runtime) !== JSON.stringify(xdoc.identity) ||
      JSON.stringify(manifest.capabilities) !== JSON.stringify(xdoc.json(['image', 'capabilities']))
    )
      throw new Error('Prepared input binding changed; create a fresh run')
    ensureRenderContext(root)
    for (const [index, source] of manifest.sources.entries()) {
      checkedAsset(root, source.file)
      if (
        digest(readBounded(resolve(dirname(requestFile), request.sources[index].path))) !==
        source.file.sha256
      )
        throw new Error('Original source bytes changed; create a fresh run')
    }
    for (const page of manifest.pages) {
      checkedAsset(root, page.frame)
      checkedAsset(root, page.text, limits.jsonBytes)
    }
    return manifest
  }
  const uniqueInputs = new Map()
  let sourceBytes = 0
  const inputs = request.sources.map((value) => {
    const options = requireRecord(value, ['path', 'pages', 'frames', 'ocrRegions'], 'source')
    if (typeof options.path !== 'string' || !options.path.trim())
      throw new Error('Empty source path')
    if (/^[A-Za-z][A-Za-z0-9+.-]*:\/\//u.test(options.path))
      throw new Error('Reconstruction requires a local source path')
    const data = readBounded(resolve(dirname(requestFile), options.path))
    const sha256 = digest(data)
    if (!uniqueInputs.has(sha256)) {
      sourceBytes += data.length
      if (sourceBytes > limits.runInputBytes)
        throw new Error('Run compressed input budget exceeded')
      uniqueInputs.set(sha256, data)
    }
    return { options, sha256 }
  })
  mkdirSync(resolve(runDir), { mode: 0o700 })
  const root = realpathSync(resolve(runDir))
  const render = ensureRenderContext(root)
  const capabilities = verifyLocalCapability(root, xdocName, xdoc)
  mkdirSync(join(root, 'pages'), { mode: 0o700 })
  mkdirSync(join(root, 'sources'), { mode: 0o700 })
  const sources = []
  const pages = []
  let pixels = 0
  const copies = new Map()
  for (const [ordinal, { options, sha256 }] of inputs.entries()) {
    const input = uniqueInputs.get(sha256)
    const isPDF = input.subarray(0, 5).toString('ascii') === '%PDF-'
    const own = join(root, 'sources', String(ordinal))
    mkdirSync(own, { mode: 0o700 })
    const frozen = copies.get(sha256) ?? join(own, isPDF ? 'input.pdf' : 'input.img')
    if (!copies.has(sha256)) {
      writeFileSync(frozen, input, { flag: 'wx', mode: 0o600 })
      copies.set(sha256, frozen)
    }
    const source = {
      ordinal,
      file: assetEntry(root, frozen),
      originalName: options.path.split(sep).at(-1),
      kind: isPDF ? 'pdf' : 'image',
      ocrRegions: options.ocrRegions,
    }
    sources.push(source)
    if (isPDF) {
      if (options.frames !== undefined) throw new Error('PDF page selection uses pages')
      const admitted = pdfPages(xdoc, frozen, options, request.dpi, limits.pages - pages.length)
      pixels += admitted.pixels
      if (pixels > limits.pixels) throw new Error('Run raster budget exceeded')
      const selector = admitted.selected.join(',')
      const geometry = xdoc.json([
        'pdf',
        'text-geometry',
        frozen,
        '--pages',
        selector,
        ...(request.pdfTextStyle ? ['--text-style'] : []),
      ])
      const rendered = join(own, 'render')
      xdoc.run([
        'pdf',
        'render',
        frozen,
        '--pages',
        selector,
        '--dpi',
        String(request.dpi),
        '--output',
        rendered,
      ])
      const listing = jsonFile(join(rendered, 'manifest.json'))
      if (
        !Array.isArray(listing.pagesSelected) ||
        listing.outputs?.png?.length !== listing.pagesSelected.length
      )
        throw new Error('Missing PDF render page mapping')
      const rasterPaths = new Map(listing.pagesSelected.map((n, i) => [n, listing.outputs.png[i]]))
      for (const number of admitted.selected) {
        const name = rasterPaths.get(number)
        if (typeof name !== 'string' || !/^page-\d+\.png$/.test(name))
          throw new Error('PDF render page missing')
        pages.push(
          createPage(
            root,
            xdoc,
            source,
            join(rendered, name),
            geometry,
            admitted.physical.get(number),
            number,
            capabilities,
            request,
          ),
        )
      }
    } else {
      if (options.pages !== undefined) throw new Error('Image contact-sheet selection uses frames')
      const normalized = join(own, 'normalized.png')
      const { file, facts } = saveImage(xdoc, root, 'normalize', frozen, normalized)
      source.normalization = {
        inputMimeType: facts.inputMimeType,
        exifOrientation: facts.exifOrientation,
        pixelFormat: facts.pixelFormat,
      }
      const frames = options.frames ?? [null]
      if (!Array.isArray(frames) || !frames.length || frames.length + pages.length > limits.pages)
        throw new Error('Image frame count exceeds the run budget')
      for (const [frameIndex, frame] of frames.entries()) {
        if (frame !== null) checkRect(frame, file, 'source frame')
        pixels += frame ? frame[2] * frame[3] : file.width * file.height
        if (pixels > limits.pixels) throw new Error('Run raster budget exceeded')
        // A repeated or identical frame still has a distinct manifest entry.
        pages.push(
          createPage(
            root,
            xdoc,
            source,
            normalized,
            null,
            null,
            frame,
            capabilities,
            request,
            frameIndex,
          ),
        )
        pages.at(-1).normalization = source.normalization
      }
    }
  }
  const canvas = request.canvas ?? pages[0].physicalCanvas ?? { widthPt: 960, heightPt: 540 }
  const manifest = {
    schemaVersion: schema,
    requestSha256: request.digest,
    runtime: xdoc.identity,
    dpi: request.dpi,
    languages: request.languages,
    render,
    canvas,
    capabilities,
    resourceUse: { sourceBytes, pixels, pageCount: pages.length },
    sources,
    pages: pages.map((page) => ({ ...page, placement: positioned(page.frame, canvas) })),
  }
  writeJson(join(root, 'source-pages.json'), manifest)
  writeJson(join(root, 'reconstruction-plan.draft.json'), {
    schemaVersion: 'reconstruction-plan/v1',
    sourcePagesSha256: digest(readBounded(join(root, 'source-pages.json'), limits.jsonBytes)),
    pages: manifest.pages.map((page) => ({
      pageId: page.pageId,
      surface: 'source-raster',
      objects: [],
      limits: ['page-not-reviewed'],
    })),
  })
  return manifest
}
