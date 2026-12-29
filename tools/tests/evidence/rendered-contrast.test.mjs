import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import { png } from '../helpers/image-inputs.mjs'
import { drawingFixture } from '../helpers/pptx-package.mjs'
import { attachTextFreeContrast } from '../helpers/text-free-contrast.mjs'
import { imagePolicy } from '../../../pptx-nova/scripts/lib/images/binding.mjs'
import {
  evaluateVisualEvidence,
  validateManifest,
  fileSha256,
} from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  contrastModes,
  selectContrast,
} from '../../../pptx-nova/scripts/lib/review/rendered-contrast.mjs'
import { renderContextForDate } from '../../../pptx-nova/scripts/lib/review/render-context.mjs'
import { canonicalCreatePreview } from '../../../pptx-nova/scripts/lib/create/create-delivery.mjs'
import {
  deckEvidence,
  reviewForm,
  assessDeck,
} from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
import { acceptScopedEditVisuals } from '../../../pptx-nova/scripts/lib/edit/visual-acceptance.mjs'

const id = 'rendered-contrast'
const gate = skillPath('scripts/cli/review/visual-evidence-gate.mjs')
function fixture(risk = 'none', create = false) {
  const dir = mkdtempSync(join(tmpdir(), 'nova-contrast-'))
  const candidate = join(dir, 'deck.pptx')
  const manifest = join(dir, 'manifest.json')
  const slide = create ? 1 : 7
  const bytes = drawingFixture()
  writeFileSync(candidate, bytes)
  const unknown = risk === 'unknown'
  const weak = risk !== 'none' && !unknown
  const blocked = risk === 'high'
  const outcome = blocked ? 'fail' : risk === 'none' ? 'pass' : 'inconclusive'
  const region = { x: 0.2, y: 0.4, width: 0.3, height: 0.1 }
  const source = unknown
    ? null
    : {
        subjectId: 'candidate',
        slide,
        shapeId: '8',
        shapeName: '<Title>',
        kind: 'element-text',
        region,
        basis: 'same-render-source-mark',
        elementKey: 1,
        confidence: 1,
      }
  const renderedContrast = {
    pdfPage: 1,
    risk,
    source,
    reason: unknown ? 'no-measurable-text' : null,
    ...(unknown
      ? { unresolvedFragments: 0 }
      : {
          pdfObject: 0,
          fontSizePt: 18,
          threshold: 3,
          pixels: 100,
          minimum: weak ? 1 : 6,
          median: blocked ? 1 : 6,
          p05: weak ? 1 : 6,
          belowRatio: { none: 0, low: 0.01, medium: 0.05, high: 0.5 }[risk],
          weakRegion: weak ? region : null,
        }),
  }
  const subjects = (create ? ['candidate'] : ['candidate', 'reference']).map((id) => ({
    id,
    slideCount: slide,
    selectedSlides: [slide],
    byteLength: bytes.length,
    sha256: fileSha256(candidate),
  }))
  const evidence = [
    {
      id: 'e',
      checkId: id,
      subjectId: 'candidate',
      referenceId: null,
      slide,
      region: unknown ? null : region,
      class: 'rendered-text-contrast',
      relation: 'same-render-pass',
      provenanceIds: ['render', 'raster', 'contrast'],
      metrics: { renderedContrast },
    },
  ]
  const findings =
    risk === 'none'
      ? []
      : [
          {
            id: 'f',
            subjectId: 'candidate',
            checkId: id,
            slide,
            region: evidence[0].region,
            disposition: 'observed',
            kind: unknown ? 'rendered-contrast-unverified' : 'rendered-text-low-contrast',
            severity: unknown ? 'review' : risk,
            evidenceIds: ['e'],
            candidates: source ? [source] : [],
          },
        ]
  const checks = [
    'input-integrity',
    'static-layout',
    'pdf-final-layout',
    'pdfium-raster',
    'pixel-diff',
    'ocr-overflow',
    'font-resolution',
    'region-attribution',
    'independent-reference',
    id,
    'policy',
  ].map((key, i) => ({
    id: key,
    required: i < 4 || i >= 9 || (!create && i === 4),
    outcome: i >= 9 ? outcome : i >= 5 || (create && i === 4) ? 'skipped' : 'pass',
    ...(key === id ? { evidenceIds: ['e'], findingIds: findings.map((f) => f.id) } : {}),
  }))
  const artifacts = subjects.flatMap(({ id: subjectId }) =>
    ['pdf', 'png'].map((ext) => {
      const path = subjectId + '.' + ext,
        file = join(dir, path)
      const content = ext === 'png' ? png(2, 2) : bytes
      writeFileSync(file, content)
      return {
        id: path,
        path,
        subjectId,
        mimeType: ext === 'png' ? 'image/png' : 'application/pdf',
        slide: ext === 'png' ? slide : null,
        byteLength: content.length,
        sha256: fileSha256(file),
      }
    }),
  )
  const raw = {
    schemaVersion: 'pptx-visual-evidence/v1',
    status: 'success',
    policyId: create ? 'pptx-visual-oracle-create/v1' : 'pptx-visual-oracle-default/v1',
    renderContext: {
      ...renderContextForDate(),
      authorizationClock: 'independent',
      bitmapCacheBinding: 'pdf-sha256',
    },
    subjects,
    checks,
    evidence,
    findings,
    artifacts,
    provenance: [
      { id: 'render', stage: 'pdf-render' },
      { id: 'raster', stage: 'pdfium-raster', parameters: { dpi: 144 } },
      {
        id: 'contrast',
        stage: id,
        relation: 'candidate-only',
        parameters: {
          mode: 'standard',
          dpi: 144,
          pdfArtifactId: 'candidate.pdf',
          normalThreshold: 4.5,
          largeThreshold: 3,
          largeTextPt: 18,
          measuredObjects: +!unknown,
          high: +blocked,
          medium: +(risk === 'medium'),
          low: +(risk === 'low'),
          gaps: +unknown,
        },
      },
    ],
    decision: {
      action: blocked ? 'stop' : risk === 'none' ? 'proceed' : 'require-human-confirmation',
      assurance: blocked
        ? 'content-blocked'
        : risk === 'none' && !create
          ? 'same-renderer-regression'
          : risk !== 'none' && create
            ? 'candidate-only'
            : 'candidate-checks',
    },
  }
  writeJson(manifest, raw)
  return { dir, manifest, candidate, raw }
}

test('text-free slides still need raster evidence and cannot hide unmeasured text', () => {
  const { raw } = fixture('none', true)
  const check = raw.checks.find((c) => c.id === id)
  check.outcome = 'skipped'
  check.reason = 'No text to audit on the selected slides.'
  assert.ok(validateManifest(raw).length)
  raw.checks.splice(-2, 1)
  attachTextFreeContrast(raw)
  assert.deepEqual(validateManifest(raw), [])
  const [raster] = raw.evidence
  for (const change of [
    (m) => m.evidence.pop(),
    (m) => (m.evidence[0].metrics.valid = false),
    (m) => m.evidence[0].metrics.byteLength++,
    (m) => (m.evidence[0].provenanceIds = ['other']),
    (m) => (m.checks[3].evidenceIds = []),
  ]) {
    const broken = structuredClone(raw)
    change(broken)
    assert.ok(validateManifest(broken).length)
  }
  raw.evidence.push({ ...raster, class: 'rendered-font-use', checkId: 'font-resolution' })
  assert.ok(validateManifest(raw).length)
  const mixed = fixture('none', true).raw
  mixed.subjects[0].slideCount = 2
  mixed.subjects[0].selectedSlides.push(2)
  mixed.checks[3].evidenceIds = ['page']
  mixed.artifacts.push({ ...raw.artifacts[1], id: 'second', slide: 2 })
  mixed.evidence.push({ ...raster, slide: 2, metrics: { ...raster.metrics, expectedSlide: 2 } })
  assert.deepEqual(validateManifest(mixed), [])
})

test('select contrast from disclosed modes, with no silent downgrade of explicit requests', () => {
  assert.equal(selectContrast(contrastModes({})), 'off')
  const available = contrastModes({ options: [{ name: id, enum: ['off', 'standard', 'strict'] }] })
  assert.equal(selectContrast(available), 'standard')
  assert.equal(selectContrast(available, 'strict'), 'strict')
  assert.equal(selectContrast(available, 'off'), 'off')
  assert.throws(() => selectContrast([], 'strict'), /unavailable/)
  const repairs = [{ renderedContrast: 'strict' }, { action: 'native' }]
  const policy = imagePolicy({ route: { studio: {} }, state: { repairs } })
  assert.equal(selectContrast(available, 'auto', policy.renderedContrast), 'strict')
  assert.throws(() => selectContrast(available, 'off', policy.renderedContrast), /repair/)
  assert.throws(() => selectContrast(['standard'], 'auto', policy.renderedContrast), /unavailable/)
})

test('contrast gate preserves original slide identity and genuine unchanged-pixel review outcomes', () => {
  for (const [risk, exit] of Object.entries({ none: 0, low: 5, medium: 5, high: 4, unknown: 5 })) {
    const { manifest, candidate } = fixture(risk)
    const args = [
      gate,
      '--manifest',
      manifest,
      '--candidate',
      candidate,
      '--rendered-contrast',
      'standard',
      '--json',
    ]
    const result = JSON.parse(runNodeStatus(args, exit).stdout)
    assert.equal(result.deliveryAuthorized, exit === 0)
    assert.equal(result.renderedContrast.targets.length, exit === 0 ? 0 : 1)
    if (exit) {
      const [target] = result.renderedContrast.targets
      assert.equal(target.slide, 7)
      assert.equal(target.risk, risk)
      assert.equal(target.source?.shapeId, risk === 'unknown' ? undefined : '8')
      assert.throws(
        () => acceptScopedEditVisuals({ candidate, manifest, contract: manifest }),
        /blocked|rendered-contrast/,
      )
      const translated = JSON.parse(
        runNodeStatus([...args, '--translation-evidence', manifest], exit).stdout,
      )
      assert.equal(translated.deliveryAuthorized, false)
    }
  }
})

test('reject mode downgrades, wrong source, fabricated pass, missing artifacts and duplicate coverage', () => {
  const { manifest, candidate, raw } = fixture()
  assert.equal(
    evaluateVisualEvidence(manifest, { candidate, expectedMode: 'strict' }).status,
    'invalid',
  )
  assert.equal(evaluateVisualEvidence(manifest).status, 'invalid')
  for (const mutate of [
    (m) => m.checks.splice(-2, 1),
    (m) => m.checks.reverse(),
    (m) => (m.checks.at(-2).required = false),
    (m) => (m.checks.at(-2).evidenceIds = []),
    (m) => (m.evidence[0].subjectId = 'reference'),
    (m) => (m.evidence[0].metrics.renderedContrast.source.slide = 1),
    (m) => (m.evidence[0].metrics.renderedContrast.belowRatio = 0.8),
    (m) => (m.evidence[0].metrics.renderedContrast.threshold = 1),
    (m) => (m.evidence[0].metrics.renderedContrast.minimum = 1),
    (m) => (m.evidence[0].provenanceIds = ['contrast']),
    (m) => (m.evidence[0].metrics.renderedContrast.pdfPage = 7),
    (m) => m.evidence.push(m.evidence[0]),
    (m) => (m.provenance.at(-1).parameters.pdfArtifactId = 'reference.pdf'),
    (m) => (m.provenance.at(-1).parameters.dpi = 72),
    (m) => m.subjects.pop(),
    (m) => (m.checks.find((c) => c.id === 'pixel-diff').required = false),
    (m) => (m.provenance.at(-1).parameters.high = 1),
    (m) => m.subjects[0].selectedSlides.push(8),
    (m) => (m.decision.assurance = 'candidate-checks'),
  ]) {
    const broken = structuredClone(raw)
    mutate(broken)
    assert.ok(validateManifest(broken).length, mutate.toString())
  }
  const legacy = structuredClone(raw)
  legacy.checks.splice(-2, 1)
  legacy.provenance.pop()
  legacy.evidence = []
  assert.deepEqual(validateManifest(legacy), [])
  assert.match(validateManifest(legacy, 'standard').join(), /missing/)
  writeFileSync(join(manifest, '..', 'candidate.pdf'), 'changed')
  assert.equal(evaluateVisualEvidence(manifest, { candidate }).status, 'invalid')
})

test('blocked Create retains safe target diagnostics and queues Studio repair even on a clean review form', () => {
  const { dir, candidate, manifest } = fixture('high', true)
  const summary = {
    contrastMode: 'standard',
    phases: [],
    review: {},
    slideCount: 1,
    artifacts: {},
    imageBinding: { sha256: 'images' },
  }
  const artifacts = {
    candidate,
    canonicalManifest: manifest,
    canonicalDir: dir,
    reviewGallery: join(dir, 'review.html'),
    binding: join(dir, 'binding.json'),
    visualGate: join(dir, 'gate.json'),
  }
  assert.throws(
    () =>
      canonicalCreatePreview(summary, { xdocBin: 'fake' }, artifacts, (_, phase) => {
        assert.equal(phase.args[phase.args.indexOf('--rendered-contrast') + 1], 'standard')
        summary.phases.push({ name: phase.name })
      }),
    /blocked/,
  )
  assert.equal(existsSync(artifacts.binding), false)
  assert.equal(summary.imageBinding.manifest, fileSha256(manifest))
  assert.deepEqual(summary.renderedContrast.affectedSlides, [1])
  assert.match(readFileSync(artifacts.reviewGallery, 'utf8'), /&lt;Title&gt;/)
  const deck = deckEvidence(
    artifacts,
    { candidate: fileSha256(candidate), media: { violations: [] }, binding: 'images' },
    [],
  )
  const review = reviewForm(deck)
  review.reviewer = 'vision'
  review.overview = 'Fixture'
  for (const key in review.pages[0].checks) review.pages[0].checks[key] = 'Checked'
  const result = assessDeck(deck, review)
  assert.equal(result.status, 'needs-repair')
  assert.equal(result.diagnostics[0].code, 'legibility')
  assert.equal(result.diagnostics[0].renderedContrast.evidenceId, 'e')
})
