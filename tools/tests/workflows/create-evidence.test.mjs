import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { designReviewFixture } from '../helpers/design-review-fixtures.mjs'
import { drawingFixture } from '../helpers/pptx-package.mjs'
import {
  recordCreateInputs,
  verifyCreateInputs,
  canonicalCreatePreview,
} from '../../../pptx-nova/scripts/lib/create/create-delivery.mjs'
import { renderContextForDate } from '../../../pptx-nova/scripts/lib/review/render-context.mjs'
import {
  fileSha256,
  captureVisualBinding,
  evaluateVisualEvidence,
  REVIEW_CHECKS,
} from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

test('canonical Create refuses a matching manifest for a broken drawing group', () => {
  const f = fixture('<p:grpSp><p:grpSpPr/></p:grpSp>')
  const report = evaluateVisualEvidence(f.manifestPath, { candidate: f.candidate })
  assert.equal(report.deliveryAuthorized, false)
  assert.match(report.errors.join(' '), /Empty drawing group/)
})

function fixture(shapes = '') {
  const root = mkdtempSync(join(tmpdir(), 'create-canonical-'))
  const candidate = join(root, 'candidate.pptx')
  const manifestPath = join(root, 'manifest.json')
  writeFileSync(candidate, drawingFixture(shapes))
  writeFileSync(
    join(root, 'slide.png'),
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfXkAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  writeFileSync(join(root, 'candidate.pdf'), 'synthetic test PDF')
  const manifest = {
    schemaVersion: 'pptx-visual-evidence/v1',
    status: 'success',
    policyId: 'pptx-visual-oracle-create/v1',
    subjects: [
      {
        id: 'candidate',
        sha256: fileSha256(candidate),
        byteLength: readFileSync(candidate).length,
        slideCount: 1,
        selectedSlides: [1],
      },
    ],
    checks: [
      'input-integrity',
      'static-layout',
      'pdf-final-layout',
      'pdfium-raster',
      'pixel-diff',
      'ocr-overflow',
      'font-resolution',
      'region-attribution',
      'independent-reference',
      'policy',
    ].map((id, i) => ({
      id,
      required: i < 4 || id === 'policy',
      outcome: i < 4 || id === 'policy' ? 'pass' : 'skipped',
    })),
    findings: [],
    decision: { action: 'proceed', assurance: 'candidate-checks', reasons: [] },
    artifacts: [
      ['slide.png', 'image/png', 1],
      ['candidate.pdf', 'application/pdf', null],
    ].map(([path, mimeType, slide]) => ({
      id: path,
      path,
      mimeType,
      slide,
      subjectId: 'candidate',
      sha256: fileSha256(join(root, path)),
      byteLength: readFileSync(join(root, path)).length,
    })),
  }
  writeFileSync(manifestPath, JSON.stringify(manifest))
  return { root, candidate, manifestPath, manifest }
}

for (const [label, candidates, owner] of [
  ['named shape', [{ shapeName: 'CoverMarker', shapeId: '42', elementKey: 0 }], 'CoverMarker'],
  ['unnamed shape', [{ shapeName: null, shapeId: '42', elementKey: 0 }], 'shape 42'],
  ['element key', [{ shapeName: null, shapeId: null, elementKey: 0 }], 'element 0'],
]) {
  test(`Create retains rendered review diagnostics when a canonical finding blocks acceptance (${label})`, () => {
    const f = fixture()
    f.manifest.renderContext = {
      ...renderContextForDate(),
      authorizationClock: 'independent',
      bitmapCacheBinding: 'pdf-sha256',
    }
    f.manifest.findings = [
      {
        id: 'finding:label',
        checkId: 'static-layout',
        kind: 'text-unexpected-wrap',
        severity: 'low',
        slide: 1,
        disposition: 'observed',
        message: 'Label may wrap',
        candidates,
      },
    ]
    f.manifest.decision = {
      action: 'require-human-confirmation',
      assurance: 'candidate-only',
      reasons: ['Candidate findings require review'],
    }
    f.manifest.checks.find((check) => check.id === 'policy').outcome = 'inconclusive'
    writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
    const artifacts = {
      candidate: f.candidate,
      canonicalDir: f.root,
      canonicalManifest: f.manifestPath,
      visualGate: join(f.root, 'gate.json'),
      reviewGallery: join(f.root, 'review.html'),
      previewReport: join(f.root, 'preview.json'),
      binding: join(f.root, 'binding.json'),
    }
    const summary = { slideCount: 1, phases: [], artifacts: {}, review: {} }
    assert.throws(
      () =>
        canonicalCreatePreview(summary, { xdocBin: 'fake' }, artifacts, () =>
          summary.phases.push({ name: 'preview-render' }),
        ),
      (error) => {
        assert.match(error.message, /text-unexpected-wrap/)
        assert.match(error.message, /slide 1/)
        assert.ok(error.message.includes(owner))
        assert.ok(error.message.includes(f.manifestPath))
        return true
      },
    )
    assert.ok(readFileSync(artifacts.reviewGallery, 'utf8').includes('slide.png'))
    assert.equal(summary.phases[0].slideCount, 1)
    assert.equal(summary.phases[0].estimatedRenderedPixels, 1)
    assert.equal(summary.artifacts.previews, f.root)
    assert.match(summary.review.instructions, /fresh run directory/)
    assert.doesNotMatch(summary.review.instructions, /--finalize/)
    assert.equal(existsSync(artifacts.binding), false)
    assert.equal(JSON.parse(readFileSync(artifacts.visualGate)).deliveryAuthorized, false)
  })
}

test('Create binds referenced picture bytes even when the manifest and filename stay unchanged', () => {
  const { root } = fixture()
  const args = { assets: join(root, 'assets.json') }
  const artifacts = { patch: join(root, 'patch.json'), binding: join(root, 'binding.json') }
  const photo = join(root, 'view.jpg')
  writeFileSync(args.assets, '{"entries":[]}')
  writeFileSync(photo, 'first view')
  const picture = { op: 'add-image', assetSource: { path: 'view.jpg' } }
  writeFileSync(artifacts.patch, JSON.stringify({ ops: [picture, picture] }))
  const binding = recordCreateInputs(args, artifacts)
  assert.equal(binding.files.filter((f) => f.path === photo).length, 1)
  writeFileSync(artifacts.binding, JSON.stringify(binding))
  writeFileSync(join(root, 'unused.jpg'), 'different unused photo')
  verifyCreateInputs(args, artifacts)
  writeFileSync(photo, 'second view')
  assert.throws(() => verifyCreateInputs(args, artifacts), /inputs.*changed/)
})

test('Create input binding rejects edited or omitted choreography and a changed DeckKit patch', () => {
  const f = fixture()
  const choreography = join(f.root, 'choreography.json')
  const deckkitPatch = join(f.root, 'deckkit.patch.json')
  writeFileSync(choreography, '{"ops":[]}')
  writeFileSync(deckkitPatch, '{"ops":[{"op":"add-slide"}]}')
  const args = { choreography, output: join(f.root, 'final.pptx') }
  const artifacts = { candidate: f.candidate, deckkitPatch, binding: join(f.root, 'binding.json') }
  writeFileSync(artifacts.binding, JSON.stringify(recordCreateInputs(args, artifacts)))
  verifyCreateInputs(args, artifacts)
  assert.throws(
    () => verifyCreateInputs({ ...args, choreography: '' }, artifacts),
    /inputs.*changed/,
  )
  for (const file of [choreography, deckkitPatch]) {
    const original = readFileSync(file)
    writeFileSync(file, 'changed')
    assert.throws(() => verifyCreateInputs(args, artifacts), /inputs.*changed/)
    writeFileSync(file, original)
  }
})

function review(f, expectedStatus = 0) {
  const path = join(f.root, 'visual_review.json')
  const designPath = join(f.root, 'design_review.json')
  writeFileSync(
    designPath,
    JSON.stringify(designReviewFixture(captureVisualBinding(f.manifestPath, f.candidate))),
  )
  const result = spawnSync(
    process.execPath,
    [
      resolve('pptx-nova/scripts/cli/review/visual-review.mjs'),
      '--output',
      path,
      '--mode',
      'create',
      '--design-review',
      designPath,
      '--candidate',
      f.candidate,
      '--manifest',
      f.manifestPath,
      '--previews',
      f.root,
      '--slides-reviewed',
      '1',
      ...REVIEW_CHECKS.flatMap((c) => ['--check', `${c}=pass`]),
    ],
    { encoding: 'utf8' },
  )
  assert.equal(result.status, expectedStatus, result.stderr || result.stdout)
  return path
}

test('Create static advisories still require a completed review and cannot mask other findings', () => {
  const f = fixture()
  const options = { candidate: f.candidate, requireCreate: true, expectedDesignMode: 'read' }
  const advisories = [
    'font-too-small',
    'arrangement-imbalance',
    'geometry-overlap',
    'text-unexpected-wrap',
  ].map((kind) => ({
    checkId: 'static-layout',
    disposition: 'observed',
    severity: 'low',
    slide: 1,
    kind,
  }))
  f.manifest.findings = advisories
  writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
  const pending = evaluateVisualEvidence(f.manifestPath, options)
  assert.equal(pending.status, 'needs-visual-review')
  assert.equal(pending.deliveryAuthorized, false)
  const approved = evaluateVisualEvidence(f.manifestPath, { ...options, review: review(f) })
  assert.equal(approved.deliveryAuthorized, true)
  for (const change of [
    { severity: 'medium' },
    { severity: 'high' },
    { checkId: 'pdf-final-layout' },
    { disposition: undefined },
    { kind: 'low-contrast-text' },
    { kind: 'unknown' },
  ]) {
    f.manifest.findings = [...advisories, { ...advisories[0], ...change }]
    writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
    const gate = evaluateVisualEvidence(f.manifestPath, options)
    assert.equal(gate.status, 'invalid')
    assert.match(gate.errors.join(' '), /unresolved findings/)
  }
})

test('a completed Create review cannot override canonical stop or pending confirmation', () => {
  for (const [action, assurance, outcome] of [
    ['stop', 'content-blocked', 'fail'],
    ['require-human-confirmation', 'candidate-only', 'inconclusive'],
  ]) {
    const f = fixture()
    f.manifest.decision = { action, assurance, reasons: ['Review required'] }
    f.manifest.checks.find((c) => c.id === 'policy').outcome = outcome
    f.manifest.checks.find((c) => c.id === 'pdf-final-layout').outcome = outcome
    f.manifest.findings = [
      ...Array.from({ length: 6 }, () => ({ severity: 'low', kind: 'arrangement-imbalance' })),
      {
        severity: 'high',
        kind: 'rendered-text-frame-overflow',
        slide: 1,
        candidates: [{ shapeName: 'Cover' }],
      },
    ]
    writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
    const report = JSON.parse(readFileSync(review(f, 1)))
    assert.equal(report.status, 'fail')
    assert.equal(report.errors[0].code, 'create-evidence-blocked')
    assert.ok(report.errors[0].message.includes(action))
    assert.match(report.errors[0].message, /rendered-text-frame-overflow .*slide 1 .*Cover/)
  }
})

test('create requires a completed review and binds candidate plus exact PDF/PNG evidence', () => {
  const f = fixture()
  const pending = evaluateVisualEvidence(f.manifestPath, { candidate: f.candidate })
  assert.equal(pending.status, 'needs-visual-review')
  assert.equal(pending.deliveryAuthorized, false)
  const path = review(f)
  assert.equal(
    evaluateVisualEvidence(f.manifestPath, {
      candidate: f.candidate,
      review: path,
      expectedDesignMode: 'read',
    }).deliveryAuthorized,
    true,
  )
  for (const file of [f.candidate, join(f.root, 'slide.png'), join(f.root, 'candidate.pdf')]) {
    const bytes = readFileSync(file)
    writeFileSync(file, 'changed')
    assert.equal(
      evaluateVisualEvidence(f.manifestPath, {
        candidate: f.candidate,
        review: path,
        expectedDesignMode: 'read',
      }).status,
      'invalid',
    )
    writeFileSync(file, bytes)
  }
  const failed = JSON.parse(readFileSync(path))
  failed.checks[0].status = 'fail'
  writeFileSync(path, JSON.stringify(failed))
  assert.equal(
    evaluateVisualEvidence(f.manifestPath, {
      candidate: f.candidate,
      review: path,
      expectedDesignMode: 'read',
    }).deliveryAuthorized,
    false,
  )
})

test('all mechanical visual passes cannot publish without current, substantive design observations', () => {
  const f = fixture()
  const path = review(f)
  const valid = JSON.parse(readFileSync(path))
  for (const change of [
    (r) => {
      delete r.designReview
    },
    (r) => {
      r.designReview.criteria[0].observation = ''
    },
    (r) => {
      r.designReview.criteria[0].verdict = 'fail'
    },
    (r) => {
      r.designReview.candidateSha256 = '0'.repeat(64)
    },
    (r) => {
      r.designReview.unresolvedIssues.push('Empty cover; needs redesign')
    },
  ]) {
    const value = structuredClone(valid)
    change(value)
    writeFileSync(path, JSON.stringify(value))
    const gate = evaluateVisualEvidence(f.manifestPath, {
      candidate: f.candidate,
      review: path,
      expectedDesignMode: 'read',
    })
    assert.equal(gate.deliveryAuthorized, false)
    assert.equal(gate.status, 'invalid')
  }
})

test('canonical Create authorization requires a locked mode in both API and standalone CLI', () => {
  const f = fixture()
  const path = review(f)
  const unbound = evaluateVisualEvidence(f.manifestPath, { candidate: f.candidate, review: path })
  assert.equal(unbound.deliveryAuthorized, false)
  assert.ok(unbound.errors.some((e) => e.includes('deck_lock.artDirection.mode')))
  const lock = join(f.root, 'deck_lock.json')
  const args = [
    resolve('pptx-nova/scripts/cli/review/visual-evidence-gate.mjs'),
    '--manifest',
    f.manifestPath,
    '--candidate',
    f.candidate,
    '--review',
    path,
    '--json',
  ]
  for (const mode of [undefined, null, '', 'invalid', 'persuade', 'read']) {
    writeFileSync(lock, JSON.stringify({ artDirection: { mode } }))
    const result = spawnSync(process.execPath, [...args, '--lock', lock], { encoding: 'utf8' })
    assert.equal(result.status, mode === 'read' ? 0 : 3, result.stderr || result.stdout)
    const gate = JSON.parse(result.stdout)
    assert.equal(gate.deliveryAuthorized, mode === 'read')
    if (mode !== 'read')
      assert.ok(gate.errors.some((e) => e.includes('deck_lock.artDirection.mode')))
  }
  const missing = spawnSync(process.execPath, args, { encoding: 'utf8' })
  assert.equal(missing.status, 3, missing.stderr || missing.stdout)
  assert.equal(JSON.parse(missing.stdout).deliveryAuthorized, false)
})

test('create rejects missing checks, forged regression, incomplete pages and namespace policy drift', () => {
  for (const mutate of [
    (m) => {
      m.policyId = 'pptx-visual-oracle-default/v1'
    },
    (m) => {
      m.decision.assurance = 'same-renderer-regression'
    },
    (m) => {
      m.checks[0].required = false
    },
    (m) => {
      m.subjects[0].slideCount = 2
    },
    (m) => {
      m.artifacts.push(m.artifacts[0])
    },
    (m) => {
      m.findings.push({ disposition: 'observed' })
    },
  ]) {
    const f = fixture()
    mutate(f.manifest)
    writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
    assert.equal(
      evaluateVisualEvidence(f.manifestPath, { candidate: f.candidate }).status,
      'invalid',
    )
  }
})

test('review binding becomes stale after otherwise valid manifest changes', () => {
  const f = fixture()
  const path = review(f)
  f.manifest.decision.reasons.push('new observation')
  writeFileSync(f.manifestPath, JSON.stringify(f.manifest))
  assert.ok(captureVisualBinding(f.manifestPath, f.candidate))
  assert.equal(
    evaluateVisualEvidence(f.manifestPath, {
      candidate: f.candidate,
      review: path,
      expectedDesignMode: 'read',
    }).status,
    'invalid',
  )
})
