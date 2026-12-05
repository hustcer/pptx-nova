import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  verifyPdfPlate,
  verifyPdfPlateRetention,
} from '../../../pptx-nova/scripts/lib/reconstruction/build-evidence.mjs'
import {
  compareBoundRegions,
  createBuildWorkBudget,
} from '../../../pptx-nova/scripts/lib/reconstruction/build.mjs'
import {
  compareOpaqueRegions,
  readInkPixels,
} from '../../../pptx-nova/scripts/lib/reconstruction/ink.mjs'
import { materializePdfMasks } from '../../../pptx-nova/scripts/lib/reconstruction/pdf-mask.mjs'
import { locatePdfText } from '../../../pptx-nova/scripts/lib/reconstruction/pdf-text.mjs'
import { validatePlan } from '../../../pptx-nova/scripts/lib/reconstruction/plan.mjs'

test('regional comparisons require an opaque grid and agree with the whole-image count', () => {
  const grid = (pixels) => ({ width: 3, height: 2, pixel: (x, y) => pixels[y * 3 + x] })
  const source = grid([1, 2, 3, 4, 5, 6])
  const candidate = grid([1, 8, 3, 9, 5, 6])
  const rects = [
    [0, 0, 2, 2],
    [1, 0, 1, 1],
    [2, 0, 1, 2],
  ]
  assert.deepEqual(compareOpaqueRegions(source, candidate, 2, rects), [
    { selectedPixels: 4, changedInside: 2, changedOutside: 0 },
    { selectedPixels: 1, changedInside: 1, changedOutside: 1 },
    { selectedPixels: 2, changedInside: 0, changedOutside: 2 },
  ])
  assert.equal(compareOpaqueRegions(source, candidate, 1, rects), null)
  assert.equal(compareOpaqueRegions(source, grid([1, -1, 3, 4, 5, 6]), 1, rects), null)
  assert.equal(compareOpaqueRegions(source, { ...candidate, height: 1 }, 2, rects), null)
})

function budgetPage(width, height, rect, scale = 1) {
  return {
    source: { frame: { width, height }, placement: { xPt: 0, yPt: 0, scale } },
    objects: Array.from({ length: 100 }, () => ({ rect })),
  }
}

test('native regional comparisons share the cumulative budget across pages', () => {
  const grid = { width: 4000, height: 2100 }
  const page = budgetPage(grid.width, grid.height, [0, 0, 40, 40])
  const budget = createBuildWorkBudget(Array(4).fill(page), grid, 72)
  assert.equal(budget.pixelWork, 169_280_000)
  budget.reserveNativeRegions(grid, 100)
  budget.reserveNativeRegions(grid, 100)
  assert.equal(budget.pixelWork, 3_529_280_000)
  assert.throws(
    () => budget.reserveNativeRegions(grid, 100),
    /Native regional comparison exceeds the cumulative build pixel budget/,
  )
  assert.equal(budget.pixelWork, 3_529_280_000)
})

test('native regional comparison batches by pixel and item limits, preserving the evidence order', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'nova-compare-regions-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const frame = (path) => {
    writeFileSync(join(root, path), path)
    return { path, sha256: createHash('sha256').update(path).digest('hex'), width: 3, height: 2 }
  }
  const source = frame('source.png')
  const candidate = frame('candidate.png')
  const rects = [
    [0, 0, 2, 2],
    [1, 0, 2, 2],
    [0, 0, 1, 1],
    [1, 0, 1, 1],
  ]
  const calls = []
  const charges = []
  const diff = (width, height) => ({
    selectedPixels: width * height,
    changedInside: 1,
    changedOutside: 0,
  })
  const whole = diff(3, 2)
  let invalid = false
  let legacy = false
  const xdoc = {
    commandOptions: () => (legacy ? [] : [{ name: 'regions', maxItems: 2, maxRegionPixels: 6 }]),
    json(args) {
      const single = args.indexOf('--rect')
      const batch = single === -1 ? JSON.parse(args.at(-1)) : [args.at(-1).split(',').map(Number)]
      calls.push(batch)
      return {
        schemaVersion: 'image-raster/v1',
        action: 'compare',
        sources: { input: source.sha256, with: candidate.sha256 },
        difference: single === -1 ? whole : diff(...batch[0].slice(2)),
        regions: batch.map(([x, y, width, height]) => ({
          rect: { x: invalid ? x + 1 : x, y, width, height },
          difference: diff(width, height),
        })),
      }
    },
  }
  const budget = { reserveNativeRegions: (_grid, count) => charges.push(count) }
  const compare = () =>
    compareBoundRegions(root, xdoc, source, candidate, rects, whole, budget, [null, null])
  const expected = rects.map((rect) => diff(...rect.slice(2)))
  assert.deepEqual(compare(), expected)
  assert.deepEqual(calls, [[rects[0]], rects.slice(1, 3), [rects[3]]])
  assert.deepEqual(charges, [3])
  invalid = true
  assert.throws(compare, /does not match the requested rectangle/)
  legacy = true
  assert.deepEqual(compare(), expected)
  assert.equal(charges.at(-1), 4)
})

test('regional preflight charges upscaled rectangles on the output grid', () => {
  const page = budgetPage(1000, 1000, [0, 0, 1000, 1000], 1.4)
  const grid = { width: 2800, height: 2800 }
  const budget = createBuildWorkBudget([page], grid, 144)
  assert.equal(budget.pixelWork, 1_600_360_000)
  assert.throws(
    () => createBuildWorkBudget(Array(4).fill(page), grid, 144),
    /Plan exceeds the cumulative build pixel budget/,
  )
})

const fragment = {
  id: 'p2-c0',
  sourceRange: [0, 1],
  codePoint: 65,
  rawText: 'A',
  paint: 'paint-mode',
  unicodeMapError: false,
  hyphenHint: false,
  bounds: [36, 130, 46, 150],
  origin: [36, 140],
  angleRadians: 0,
}

function report(...changes) {
  return {
    schemaVersion: 'pdf-text-geometry/v1',
    backend: 'pdfium',
    pageCount: 2,
    pages: [
      {
        page: 2,
        pdfToNormalized: [0, 1 / 300, 1 / 180, 0, -30 / 180, -16 / 300],
        fragments: changes.map((patch, index) => ({
          ...fragment,
          id: `p2-c${index}`,
          sourceRange: [index, index + 1],
          ...patch,
        })),
      },
    ],
  }
}

test('map cropped rotated glyph bounds to the actual render grid', () => {
  const [item] = locatePdfText(report({}), 2, { width: 360, height: 600 })
  assert.equal(item.id, fragment.id)
  assert.deepEqual(item.pixelBounds.map(Math.round), [200, 40, 240, 60])
  assert.deepEqual(item.pixelOrigin.map(Math.round), [220, 40])
  assert.equal(item.disposition, 'needs-visible-check')
})

test('map opt-in PDF baseline direction without applying the translation or replacing font evidence', () => {
  const style = {
    fontName: 'ABCDEF+Helvetica-Bold',
    fontFlags: 32,
    fontWeight: 700,
    nominalFontSizePt: 1,
    fontSizePt: 20,
    textTransform: [20, 0, 0, 20],
    renderMode: 0,
    fillRgba: [255, 0, 0, 255],
    strokeRgba: null,
    baselineDirection: [1, 0],
  }
  const raster = { width: 360, height: 600 }
  const [item, missing, legacy] = locatePdfText(report({ style }, { style: null }, {}), 2, raster)
  assert.deepEqual(item.style, { ...style, pixelBaselineDirection: [0, 1] })
  assert.equal(missing.style, null)
  assert.equal(Object.hasOwn(legacy, 'style'), false)
  assert.throws(
    () => locatePdfText(report({ style: { ...style, fillRgba: [0, 0, 0, 256] } }), 2, raster),
    /Invalid PDF text style/,
  )
})

test('keep invalid and hidden source observations for regional fallback', () => {
  const items = locatePdfText(
    report(
      { paint: 'non-painting' },
      { rawText: '\uFFFE', codePoint: 0xfffe },
      { paint: 'generated', bounds: null, origin: null, rawText: '\n', codePoint: 10 },
      { bounds: null },
      { unicodeMapError: true },
    ),
    2,
    { width: 360, height: 600 },
  )
  assert.deepEqual(
    items.map(({ disposition }) => disposition),
    ['ocr', 'ocr', 'layout-only', 'ocr', 'ocr'],
  )
  assert.equal(items[1].codePoint, 0xfffe)
  assert.equal(items[1].rawText, '\uFFFE')
  assert.equal(items[3].pixelBounds, null)
})

test('reject a singular transform or an incoherent source identity', () => {
  const source = report({})
  source.pages[0].pdfToNormalized = [0, 0, 0, 0, 0, 0]
  assert.throws(() => locatePdfText(source, 2, { width: 360, height: 600 }), /transform/)
  assert.throws(
    () => locatePdfText(report({ id: 'p1-c0' }), 2, { width: 360, height: 600 }),
    /source identity/,
  )
})

test('a PDF plate plan can remove only complete independent objects bound to this PDF page', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pdf-plate-plan-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const frame = { width: 360, height: 600 }
  const observations = locatePdfText(
    report(
      { independentTextObject: 7 },
      { independentTextObject: 7 },
      { independentTextObject: 7, codePoint: 32, rawText: ' ', bounds: null },
    ),
    2,
    frame,
  )
  const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')
  const entry = (path, bytes) => {
    writeFileSync(join(root, path), bytes)
    return { path, sha256: sha(bytes) }
  }
  const header = Buffer.alloc(33)
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).copy(header)
  header.write('IHDR', 12)
  header.writeUInt32BE(frame.width, 16)
  header.writeUInt32BE(frame.height, 20)
  Object.assign(frame, entry('source.png', header))
  const mask = entry('mask.png', header)
  const text = entry(
    'text.json',
    JSON.stringify({
      pageId: 'prepared',
      imageSha256: frame.sha256,
      pdf: { page: 2, sourceSha256: 'source-pdf', observations },
      ocr: { regions: [] },
    }),
  )
  const manifest = {
    schemaVersion: 'reconstruction-source-pages/v1',
    sources: [{ file: { path: 'source.pdf', sha256: 'source-pdf' } }],
    pages: [{ pageId: 'prepared', sourcePage: 2, sourceOrdinal: 0, frame, text }],
  }
  const item = {
    objectId: 'label',
    kind: 'text',
    box: [195, 35, 60, 25],
    text: 'AA',
    sourceIds: ['p2-c0'],
    basis: 'Confirmed from the page',
    repair: { method: 'pdf-text', rect: [195, 35, 60, 25], basis: 'Whole PDF text object' },
  }
  const page = {
    pageId: 'prepared',
    surface: 'source-raster',
    objects: [item],
    pdfPlate: { mask, basis: 'Reviewed glyph selection' },
  }
  const plan = {
    schemaVersion: 'reconstruction-plan/v1',
    sourcePagesSha256: 'manifest',
    pages: [page],
  }
  assert.throws(() => validatePlan(root, manifest, 'manifest', plan), /without an approved repair/)
  item.sourceIds.push('p2-c1')
  assert.throws(() => validatePlan(root, manifest, 'manifest', plan), /approved repair: p2-c2/)
  item.sourceIds.push('p2-c2')
  assert.deepEqual(validatePlan(root, manifest, 'manifest', plan).pages[0].pdfPlate.indexes, [7])

  const prepared = entry('source-pages.json', JSON.stringify(manifest))
  const working = structuredClone(plan)
  working.sourcePagesSha256 = prepared.sha256
  delete working.pages[0].pdfPlate.mask
  working.pages[0].pdfPlate.protect = mask
  const { path: draft } = entry('plan.json', JSON.stringify(working))
  const args = { runDir: root, planPath: join(root, draft), output: join(root, 'plan-masked.json') }
  assert.deepEqual(materializePdfMasks(args), { status: 'prepared', maskCount: 1 })
  const result = JSON.parse(readFileSync(args.output))
  const filled = result.pages[0].pdfPlate
  const generated = readFileSync(join(root, filled.mask.path))
  assert.equal(filled.mask.sha256, sha(generated))
  assert.deepEqual(filled.protect, mask)
  assert.equal(filled.basis, 'Reviewed glyph selection')
  const pixels = readInkPixels(generated)
  assert.equal(pixels.pixel(195, 35), 0xffffff)
  assert.equal(pixels.pixel(254, 59), 0xffffff)
  assert.equal(pixels.pixel(255, 59), 0)
  assert.equal(pixels.pixel(195, 34), 0)
  assert.throws(() => materializePdfMasks(args), /fresh output plan path/)
  assert.deepEqual(JSON.parse(readFileSync(args.planPath)), working)

  if (process.platform !== 'win32') {
    mkdirSync(join(root, 'inner'))
    mkdirSync(join(root, 'outer'))
    symlinkSync(join(root, 'inner'), join(root, 'outer', 'link'))
    const physicalParent = `${root}/outer/link/..`
    assert.deepEqual(
      materializePdfMasks({
        runDir: physicalParent,
        planPath: `${physicalParent}/${draft}`,
        output: `${physicalParent}/plan-traversal.json`,
      }),
      { status: 'prepared', maskCount: 1 },
    )
    assert.ok(existsSync(join(root, 'plan-traversal.json')))
    assert.ok(!existsSync(join(root, 'outer', 'plan-traversal.json')))
  }

  manifest.pages[0].sourcePage = 3
  assert.throws(() => validatePlan(root, manifest, 'manifest', plan), /prepared PDF observations/)
})

test('PDF plate evidence covers the union of approved areas and rejects pixels in the gaps', () => {
  const frame = { width: 144, height: 100, sha256: 'reference' }
  const page = {
    source: { frame, sourcePage: 1 },
    pdfPlate: {
      pdf: { sha256: 'source' },
      mask: { sha256: 'mask' },
      basis: 'Two separate native text regions',
      indexes: [0, 1],
      regions: [
        [10, 10, 20, 25],
        [100, 10, 20, 25],
      ],
    },
  }
  const region = (changedInside) => ({
    selectedPixels: 500,
    changedInside,
    changedOutside: 330 - changedInside,
  })
  const proof = {
    basis: page.pdfPlate.basis,
    file: { ...frame, sha256: 'output' },
    report: {
      schemaVersion: 'pdf-text-plate/v1',
      backend: 'pdfium',
      page: 1,
      dpi: 72,
      width: frame.width,
      height: frame.height,
      textObjects: [0, 1],
      outputSha256: 'output',
      sources: { pdf: 'source', reference: frame.sha256, mask: 'mask' },
      difference: { selectedPixels: 1000, changedInside: 330, changedOutside: 0 },
    },
    regions: [region(165), region(165)],
    retention: {
      schemaVersion: 'image-raster/v1',
      action: 'compare',
      sources: { input: 'output', with: 'final-background', changedFrom: 'reference' },
      difference: { selectedPixels: 330, changedInside: 0, changedOutside: 300 },
    },
  }
  verifyPdfPlate(proof, page, 72)
  verifyPdfPlateRetention(proof, frame, { sha256: 'final-background' })
  const missingFrame = structuredClone(proof)
  delete missingFrame.retention.sources.with
  assert.throws(
    () => verifyPdfPlateRetention(missingFrame, frame, null),
    /later repair changes pixels cleared by the approved PDF text plate/,
  )
  proof.retention.difference.changedInside = 1
  assert.throws(
    () => verifyPdfPlateRetention(proof, frame, { sha256: 'final-background' }),
    /later repair changes pixels cleared by the approved PDF text plate/,
  )
  assert.throws(() => verifyPdfPlate(null, page, 72), /incomplete PDF text plate evidence/)
  proof.regions[1] = region(0)
  assert.throws(() => verifyPdfPlate(proof, page, 72), /outside the approved text regions/)
})

test('bind a non-layout PDF hyphen to a nearby visible fragment and require an explicit disposition', (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pdf-source-hyphen-')))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const frame = { sha256: 'source', width: 360, height: 600 }
  const observations = locatePdfText(
    report(
      {},
      {
        codePoint: 0xfffe,
        rawText: '\uFFFE',
        bounds: null,
        hyphenHint: true,
      },
    ),
    2,
    frame,
  )
  const bytes = Buffer.from(
    JSON.stringify({
      pageId: 'page',
      imageSha256: frame.sha256,
      pdf: { observations },
      ocr: { regions: [] },
    }),
  )
  writeFileSync(join(root, 'text.json'), bytes)
  const manifest = {
    pages: [
      {
        pageId: 'page',
        frame,
        text: { path: 'text.json', sha256: createHash('sha256').update(bytes).digest('hex') },
      },
    ],
  }
  const object = {
    objectId: 'product',
    kind: 'text',
    box: [195, 35, 60, 25],
    sourceIds: ['p2-c0', 'p2-c1'],
    basis: 'Verified the source preserves the product-name hyphen',
    text: 'TUB-40',
  }
  const plan = {
    schemaVersion: 'reconstruction-plan/v1',
    sourcePagesSha256: 'manifest',
    pages: [{ pageId: 'page', surface: 'native', background: 'FFFFFF', objects: [object] }],
  }
  assert.throws(() => validatePlan(root, manifest, 'manifest', plan), /recorded disposition/)
  object.sourceEdits = [
    { sourceId: 'p2-c1', action: 'keep-hyphen', replacement: '\uFFFE', basis: 'Verified source' },
  ]
  assert.throws(() => validatePlan(root, manifest, 'manifest', plan), /invalid XML character/i)
  object.sourceEdits[0].replacement = '-'
  const validated = validatePlan(root, manifest, 'manifest', plan)
  assert.deepEqual(validated.pages[0].objects[0].sourceEdits, object.sourceEdits)
})
