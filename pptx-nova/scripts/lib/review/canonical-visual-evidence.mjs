import { createHash } from 'node:crypto'
import { verifyDrawingGeometry } from '../pptx/pptx-package.mjs'
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve, relative, isAbsolute } from 'node:path'
import { validateDesignReview, verifyComparison } from './design-quality.mjs'
import { inspectContrast } from './rendered-contrast.mjs'
import { inspectTextFit, requireTextFitReview, textFitNote } from './text-fit.mjs'

const actions = new Set(['proceed', 'stop', 'require-human-confirmation'])
const outcomes = new Set(['pass', 'fail', 'skipped', 'inconclusive'])
// inspectContrast verifies the text-free exception against the full evidence.
const skippedContrast = (check) => check.id === 'rendered-contrast' && check.outcome === 'skipped'

export function verifiedTextFreeSkip(check, report) {
  return skippedContrast(check) && report.renderedContrast?.outcome === 'skipped'
}

const checkRegistry = [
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
]
const assurancesByAction = {
  proceed: new Set(['same-renderer-regression', 'candidate-checks']),
  stop: new Set(['content-blocked']),
  'require-human-confirmation': new Set([
    'candidate-only',
    'environment-dependent',
    'same-renderer-change-detected',
  ]),
}
const policyOutcomeByAction = {
  proceed: 'pass',
  stop: 'fail',
  'require-human-confirmation': 'inconclusive',
}

// Create still requires a passing static check and a bound, full-deck review.
const staticAdvisories = new Set([
  'font-too-small',
  'arrangement-imbalance',
  'geometry-overlap',
  'text-unexpected-wrap',
])

function blocksCreateProceed(finding) {
  if (finding?.disposition === 'contradicted-by-rendered-layout') return false
  return (
    finding?.checkId !== 'static-layout' ||
    finding.disposition !== 'observed' ||
    finding.severity !== 'low' ||
    !staticAdvisories.has(finding.kind)
  )
}

export function validateManifest(manifest, expectedMode) {
  return inspectManifest(manifest, expectedMode).errors
}

function inspectManifest(manifest, expectedMode) {
  const errors = []
  if (manifest?.schemaVersion !== 'pptx-visual-evidence/v1') {
    errors.push('schemaVersion must be pptx-visual-evidence/v1')
  }
  if (manifest?.status !== 'success') errors.push('status must be success')
  if (!Array.isArray(manifest?.checks) || manifest.checks.length === 0) {
    errors.push('checks must be a non-empty array')
  }
  const checks = new Map()
  for (const check of Array.isArray(manifest?.checks) ? manifest.checks : []) {
    if (!check || typeof check.id !== 'string' || !check.id) {
      errors.push('every check must have a non-empty id')
      continue
    }
    if (checks.has(check.id)) errors.push(`duplicate check id: ${check.id}`)
    checks.set(check.id, check)
    if (!outcomes.has(check.outcome)) {
      errors.push(`check ${check.id} has invalid outcome: ${String(check.outcome)}`)
    }
    if (check.required === true && check.outcome === 'skipped' && !skippedContrast(check)) {
      errors.push(`required check ${check.id} cannot be skipped`)
    }
  }
  const actualRegistry = Array.isArray(manifest?.checks)
    ? manifest.checks.map((check) => check?.id ?? null)
    : []
  const expected = checks.has('rendered-contrast')
    ? [...checkRegistry.slice(0, -1), 'rendered-contrast', 'policy']
    : checkRegistry
  if (JSON.stringify(actualRegistry) !== JSON.stringify(expected)) {
    errors.push(`check registry must exactly match pptx-visual-evidence/v1: ${expected.join(', ')}`)
  }

  const action = manifest?.decision?.action
  const assurance = manifest?.decision?.assurance
  const create = manifest?.policyId === 'pptx-visual-oracle-create/v1'
  if (
    manifest?.policyId &&
    !['pptx-visual-oracle-default/v1', 'pptx-visual-oracle-create/v1'].includes(manifest.policyId)
  )
    errors.push('unknown visual evidence policy')
  // A demo layer on just one side prevents regression acceptance even within pixel tolerance.
  const marked = manifest?.decision?.watermarkedSubjects
  const subjects = new Set(
    Array.isArray(manifest?.subjects) ? manifest.subjects.map((s) => s?.id) : [],
  )
  if (
    marked !== undefined &&
    (!Array.isArray(marked) ||
      new Set(marked).size !== marked.length ||
      marked.some((id) => !['candidate', 'reference'].includes(id) || !subjects.has(id)))
  )
    errors.push('Invalid decision.watermarkedSubjects')
  const mixed = marked?.length === 1 && subjects.has('candidate') && subjects.has('reference')
  if (mixed && (action === 'proceed' || assurance === 'same-renderer-change-detected'))
    errors.push('Mixed watermarks require review')
  const candidateReview =
    action === 'require-human-confirmation' &&
    assurance === 'candidate-checks' &&
    manifest.policyId === 'pptx-visual-oracle-default/v1' &&
    checks.get('pixel-diff')?.required === true &&
    (checks.get('pixel-diff')?.outcome === 'pass' ||
      (mixed && checks.get('pixel-diff')?.outcome === 'inconclusive')) &&
    subjects.has('reference')
  if (assurance === 'candidate-checks' && !create && !candidateReview)
    errors.push('candidate-checks requires the explicit create policy')
  if (create && assurance === 'same-renderer-regression')
    errors.push('create cannot establish regression equivalence')
  if (create) {
    for (const id of [
      'input-integrity',
      'static-layout',
      'pdf-final-layout',
      'pdfium-raster',
      'policy',
    ]) {
      if (checks.get(id)?.required !== true) errors.push(`create requires check ${id}`)
    }
    if (
      checks.get('pixel-diff')?.required !== false ||
      checks.get('pixel-diff')?.outcome !== 'skipped'
    ) {
      errors.push('create must not claim a pixel regression comparison')
    }
    if (action === 'proceed' && assurance !== 'candidate-checks')
      errors.push('create proceed requires candidate-checks')
    if (
      action === 'proceed' &&
      manifest.findings !== undefined &&
      (!Array.isArray(manifest.findings) || manifest.findings.some(blocksCreateProceed))
    ) {
      errors.push('create proceed cannot contain unresolved findings')
    }
  }
  if (!actions.has(action)) errors.push(`decision.action is invalid: ${String(action)}`)
  else if (!candidateReview && !assurancesByAction[action].has(assurance)) {
    errors.push(
      `decision assurance ${String(assurance)} is inconsistent with action ${String(action)}`,
    )
  }
  const policy = checks.get('policy')
  if (policy && policy.outcome !== policyOutcomeByAction[action]) {
    errors.push(
      `policy outcome ${String(policy.outcome)} is inconsistent with action ${String(action)}`,
    )
  }
  const requiredEvidenceChecks = [...checks.values()].filter(
    (check) => check.required === true && check.id !== 'policy',
  )
  if (action === 'stop' && !requiredEvidenceChecks.some((check) => check.outcome === 'fail')) {
    errors.push('stop requires at least one failed required evidence check')
  }
  if (
    action === 'proceed' &&
    requiredEvidenceChecks.some((check) => check.outcome !== 'pass' && !skippedContrast(check))
  ) {
    errors.push('proceed requires every required check to pass')
  }
  if (!errors.length) {
    try {
      return { errors, renderedContrast: inspectContrast(manifest, expectedMode) }
    } catch (error) {
      errors.push(error.message)
    }
  }
  return { errors }
}

export const REVIEW_CHECKS = [
  'titleWrap',
  'bodyReadability',
  'alignment',
  'spacing',
  'contrast',
  'chartTableLegibility',
  'repeatedLayoutRhythm',
  'placeholderResidue',
  'footerPageChrome',
  'assetFit',
]

/** Validate the common review contract; workflow-specific checks stay with callers. */
export function verifyVisualReview(reviewPath, binding, { mode, allowScoped = false }) {
  const review = JSON.parse(readFileSync(reviewPath, 'utf8'))
  if (
    review.schemaVersion !== 'pptx-nova-visual-review/v1' ||
    review.mode !== mode ||
    review.status !== 'pass' ||
    typeof review.reviewer !== 'string' ||
    !review.reviewer.trim()
  )
    throw new Error(`${mode} requires a completed passing visual review`)
  if (
    review.summary?.slidesReviewed !==
      (allowScoped ? binding.reviewedSlides?.length : binding.slideCount) ||
    JSON.stringify(review.binding) !== JSON.stringify(binding)
  )
    throw new Error('visual review is stale or has incomplete candidate coverage')
  if (
    !Array.isArray(review.checks) ||
    REVIEW_CHECKS.some((name) => review.checks.filter((c) => c?.name === name).length !== 1)
  )
    throw new Error('visual review required checks are incomplete or duplicated')
  if (
    review.checks.some((c) => !['pass', 'na'].includes(c?.status)) ||
    review.errors?.length ||
    review.warnings?.length ||
    review.issues?.length
  )
    throw new Error('visual review contains unresolved findings')
  return review
}

export function fileSha256(path) {
  return sha256Bytes(readFileSync(path))
}

const sha256Bytes = (bytes) => createHash('sha256').update(bytes).digest('hex')

function selectedSlidesFor(subject, label) {
  const selected = subject.selectedSlides
  if (
    !Number.isSafeInteger(subject.slideCount) ||
    subject.slideCount <= 0 ||
    !Array.isArray(selected) ||
    selected.length === 0 ||
    selected.some(
      (slide, i) =>
        !Number.isSafeInteger(slide) ||
        slide < 1 ||
        slide > subject.slideCount ||
        (i > 0 && slide <= selected[i - 1]),
    )
  ) {
    throw new Error(`${label} slide coverage must be nonempty, ordered, unique and within its deck`)
  }
  return selected
}

/** Bind the current candidate and exact renderer artifacts, including opaque bytes.
 * This validates provenance/completeness; it does not perform visual understanding.
 */
export function captureVisualBinding(manifestPath, candidatePath, expectedMode) {
  return readBoundVisualEvidence(manifestPath, candidatePath, expectedMode).binding
}

// Parse, validate and hash one snapshot. Keep diagnostic data outside the
// existing review binding so old ten-check evidence remains replayable.
export function readBoundVisualEvidence(manifestPath, candidatePath, expectedMode) {
  const bytes = readFileSync(manifestPath)
  const manifest = JSON.parse(bytes)
  const { errors, renderedContrast } = inspectManifest(manifest, expectedMode)
  if (errors.length) throw new Error(errors.join('; '))
  const binding = bindArtifacts(manifestPath, candidatePath, manifest, sha256Bytes(bytes))
  return { manifest, renderedContrast, binding }
}

function bindArtifacts(manifestPath, candidatePath, manifest, manifestSha256) {
  if (!candidatePath) throw new Error('current --candidate is required for evidence binding')
  const candidate = manifest.subjects?.find((s) => s.id === 'candidate')
  const candidateBytes = readFileSync(candidatePath)
  const candidateSha256 = sha256Bytes(candidateBytes)
  if (
    !candidate ||
    candidate.sha256 !== candidateSha256 ||
    candidate.byteLength !== candidateBytes.length
  ) {
    throw new Error('candidate bytes do not match the canonical manifest')
  }
  const create = manifest.policyId === 'pptx-visual-oracle-create/v1'
  const expected = selectedSlidesFor(candidate, 'candidate')
  if (
    create &&
    (expected.length !== candidate.slideCount || expected.some((slide, i) => slide !== i + 1))
  ) {
    throw new Error('delivery review requires complete candidate slide coverage')
  }
  if (create) verifyDrawingGeometry(candidateBytes)
  const reference = manifest.subjects.find((s) => s.id === 'reference')
  if (
    !create &&
    reference &&
    JSON.stringify(selectedSlidesFor(reference, 'reference')) !== JSON.stringify(expected)
  )
    throw new Error('reference and candidate slide scope must match')
  if (manifest.policyId === 'pptx-visual-oracle-create/v1' && manifest.subjects.length !== 1) {
    throw new Error('create evidence must contain only the candidate subject')
  }
  const root = realpathSync(dirname(manifestPath))
  const artifacts = (manifest.artifacts ?? []).map((a) => {
    if (!a?.path || isAbsolute(a.path))
      throw new Error('artifact must use a relative evidence path')
    const path = realpathSync(resolve(root, a.path))
    const local = relative(root, path)
    if (local === '..' || local.startsWith('../') || isAbsolute(local))
      throw new Error('artifact escapes the evidence directory')
    const bytes = readFileSync(path)
    const sha256 = sha256Bytes(bytes)
    if (bytes.length <= 0 || bytes.length !== a.byteLength || sha256 !== a.sha256)
      throw new Error(`stale renderer artifact: ${a.path}`)
    return {
      id: a.id,
      path: a.path,
      mimeType: a.mimeType,
      subjectId: a.subjectId,
      slide: a.slide,
      sha256,
      byteLength: bytes.length,
    }
  })
  const pages = artifacts.filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
  if (JSON.stringify(pages.map((a) => a.slide).sort((a, b) => a - b)) !== JSON.stringify(expected))
    throw new Error('canonical PNG coverage is incomplete or duplicated')
  if (!artifacts.some((a) => a.subjectId === 'candidate' && a.mimeType === 'application/pdf'))
    throw new Error('canonical candidate PDF is missing')
  return {
    candidateSha256,
    manifestSha256,
    slideCount: candidate.slideCount,
    ...(!create ? { reviewedSlides: [...expected] } : {}),
    artifacts,
  }
}

export function evaluateVisualEvidence(
  manifestPath,
  {
    candidate = '',
    reference = '',
    review = '',
    requireCreate = false,
    expectedDesignMode = '',
    expectedMode,
    expectedComposition,
  } = {},
) {
  const bytes = readFileSync(manifestPath)
  const manifest = JSON.parse(bytes)
  const { errors, renderedContrast } = inspectManifest(manifest, expectedMode)
  const create = manifest?.policyId === 'pptx-visual-oracle-create/v1'
  if (requireCreate && !create) errors.push('Create requires the explicit candidate policy')
  let binding, textFit
  if (!errors.length && (create || candidate || reference || renderedContrast)) {
    try {
      binding = bindArtifacts(manifestPath, candidate, manifest, sha256Bytes(bytes))
      if (
        reference &&
        fileSha256(reference) !== manifest.subjects.find((s) => s.id === 'reference')?.sha256
      )
        throw Error('text-fit reference does not match the canonical manifest')
    } catch (error) {
      errors.push(error.message)
    }
  }
  if (!errors.length) {
    try {
      textFit = inspectTextFit(manifest, { candidate, reference })
    } catch (error) {
      errors.push(error.message)
    }
  }
  const report = gateReport(manifestPath, manifest, errors)
  if (!errors.length && renderedContrast) report.renderedContrast = renderedContrast
  if (textFit) report.textFit = textFit
  if (textFit?.blockers) {
    report.status = 'blocked'
    report.deliveryAuthorized = false
    report.errors.push(
      ...textFit.findings
        .filter((f) => f.severity === 'block')
        .slice(0, 5)
        .map(textFitNote),
    )
  } else if (!create && textFit?.outcome === 'review' && report.status === 'passed') {
    report.status = 'needs-visual-review'
    report.deliveryAuthorized = false
  }
  report.machineChecksPassed = report.status === 'passed'
  if (create && report.status === 'passed') {
    report.deliveryAuthorized = false
    report.status = 'needs-visual-review'
    if (review) {
      try {
        const value = verifyVisualReview(review, binding, { mode: 'create' })
        requireTextFitReview(textFit, value)
        const designErrors = validateDesignReview(
          value.designReview,
          binding,
          expectedDesignMode ?? '',
        )
        if (designErrors.length) throw new Error(designErrors.join('; '))
        verifyComparison(expectedComposition, value)
        report.status = 'passed'
        report.deliveryAuthorized = true
      } catch (error) {
        report.status = 'invalid'
        report.errors.push(error.message)
      }
    }
  }
  return report
}

export function canonicalFindingNotes(manifest) {
  const findings = Array.isArray(manifest.findings) ? manifest.findings : []
  return findings
    .filter((f) => f && f.disposition !== 'contradicted-by-rendered-layout')
    .sort((a, b) => Number(b.severity === 'high') - Number(a.severity === 'high'))
    .slice(0, 5)
    .map((finding) => {
      const candidates = Array.isArray(finding.candidates) ? finding.candidates : []
      const owner = candidates
        .filter(Boolean)
        .map(
          ({ shapeName, shapeId, elementKey }) =>
            shapeName ||
            (shapeId !== null && shapeId !== undefined
              ? `shape ${shapeId}`
              : elementKey !== null && elementKey !== undefined
                ? `element ${elementKey}`
                : null),
        )
        .find(Boolean)
      return [finding.severity, finding.kind, `slide ${finding.slide ?? '?'}`, owner]
        .filter(Boolean)
        .join(' / ')
    })
}

export function gateReport(manifestPath, manifest, errors) {
  const action = manifest?.decision?.action ?? null
  const status =
    errors.length > 0
      ? 'invalid'
      : action === 'proceed'
        ? 'passed'
        : action === 'stop'
          ? 'blocked'
          : 'review-required'
  return {
    schemaVersion: 'pptx-nova-visual-evidence-gate/v1',
    status,
    deliveryAuthorized: status === 'passed',
    manifest: manifestPath,
    decision: manifest?.decision ?? null,
    errors,
  }
}
