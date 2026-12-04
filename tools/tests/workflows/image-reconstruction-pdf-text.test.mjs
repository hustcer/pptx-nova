import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { locatePdfText } from '../../../pptx-nova/scripts/lib/reconstruction/pdf-text.mjs'
import { validatePlan } from '../../../pptx-nova/scripts/lib/reconstruction/plan.mjs'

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
