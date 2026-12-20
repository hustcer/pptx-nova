import { isDeepStrictEqual as same } from 'node:util'

const id = 'rendered-contrast'
const modes = ['standard', 'strict']

// The capabilities slice currently omits action options. Resolve them from
// the action schema, never from a version number or a usage string alone.
export function contrastModes(action) {
  const option = action?.options?.find((o) => o.name === id)
  const values = option?.enum ?? action?.renderedContrast?.values
  return modes.filter((mode) => Array.isArray(values) && values.includes(mode))
}

export function selectContrast(available, requested = 'auto', repairMode) {
  if (repairMode) {
    if (requested !== 'auto' && requested !== repairMode)
      throw Error('Keep the rendered contrast mode used for Studio repair: ' + repairMode)
    requested = repairMode
  }
  if (requested === 'auto') return available.includes('standard') ? 'standard' : 'off'
  if (requested === 'off' || (modes.includes(requested) && available.includes(requested)))
    return requested
  throw Error('Requested --rendered-contrast mode is unavailable: ' + requested)
}

export const contrastArgs = (mode = 'off') => (mode === 'off' ? [] : ['--rendered-contrast', mode])

function requireEvidence(valid, message) {
  if (!valid) throw Error('rendered-contrast: ' + message)
}

const positive = (v) => Number.isSafeInteger(v) && v > 0
const ratio = (v) => Number.isFinite(v) && v >= 1 && v <= 21
const region = (r) =>
  r &&
  [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
  r.x >= 0 &&
  r.y >= 0 &&
  r.width > 0 &&
  r.height > 0 &&
  r.x + r.width <= 1.000001 &&
  r.y + r.height <= 1.000001

function records(all, ids) {
  const rows = all.filter((r) => r.checkId === id)
  const expected = rows.map((r) => r.id)
  const selected = new Set(expected)
  requireEvidence(
    same(expected, ids) &&
      selected.size === rows.length &&
      expected.every((v) => typeof v === 'string' && v) &&
      all.filter((r) => selected.has(r.id)).length === rows.length,
    'missing, duplicate or mismatched evidence or finding IDs',
  )
  return rows
}

function checkSample(m, entry, policy) {
  const { source, risk, reason, pdfObject } = m
  if (source !== null)
    requireEvidence(
      source?.subjectId === 'candidate' &&
        source.slide === entry.slide &&
        source.basis === 'same-render-source-mark' &&
        source.kind?.startsWith('element-') &&
        typeof source.shapeId === 'string' &&
        source.shapeId.length > 0,
      'invalid source mapping',
    )
  if (pdfObject !== undefined) {
    requireEvidence(
      Number.isSafeInteger(pdfObject) &&
        pdfObject >= 0 &&
        Number.isFinite(m.fontSizePt) &&
        m.fontSizePt > 0 &&
        m.threshold === (m.fontSizePt >= 18 ? policy.largeThreshold : policy.normalThreshold),
      'invalid PDF object or threshold',
    )
  }
  if (risk === 'unknown') {
    requireEvidence(
      typeof reason === 'string' &&
        reason.trim() &&
        m.pixels === undefined &&
        m.belowRatio === undefined &&
        m.weakRegion === undefined &&
        (pdfObject !== undefined || source === null),
      'missing or contradictory evidence gap',
    )
    return
  }
  const f = m.belowRatio
  const expected = f >= 0.5 ? 'high' : f >= 0.05 ? 'medium' : f > 0 ? 'low' : 'none'
  requireEvidence(
    pdfObject !== undefined &&
      positive(m.pixels) &&
      [m.minimum, m.p05, m.median].every(ratio) &&
      m.minimum <= m.p05 + 0.01 &&
      m.p05 <= m.median &&
      Number.isFinite(f) &&
      f >= 0 &&
      f <= 1 &&
      (f > 0 ? m.minimum < m.threshold : m.minimum >= m.threshold) &&
      risk === expected &&
      (f ? region(m.weakRegion) && same(entry.region, m.weakRegion) : m.weakRegion === null) &&
      reason === (source ? null : 'unverified-source'),
    'inconsistent measurement or risk',
  )
}

// Only accept the two disclosed v1 registries. Contrast is candidate-only,
// and a scoped PDF page number is an offset in selectedSlides.
export function inspectContrast(manifest, expectedMode) {
  const check = manifest.checks.find((c) => c.id === id)
  const stages = (manifest.provenance ?? []).filter((p) => p.stage === id)
  const evidence = manifest.evidence ?? []
  const findings = manifest.findings ?? []
  requireEvidence(
    !evidence.some((e) => e.checkId !== id && e.metrics?.renderedContrast !== undefined),
    'measurement on the wrong check',
  )
  if (!check) {
    requireEvidence(
      !stages.length &&
        !evidence.some((e) => e.checkId === id) &&
        !findings.some((f) => f.checkId === id) &&
        (!expectedMode || expectedMode === 'off'),
      'requested check missing or orphaned evidence',
    )
    return null
  }
  const p = stages[0]?.parameters
  const provenance = ['pdf-render', 'pdfium-raster', id].map((stage) => {
    const matches = manifest.provenance.filter((entry) => entry.stage === stage)
    requireEvidence(
      matches.length === 1 && typeof matches[0].id === 'string' && matches[0].id,
      'missing or duplicate render stage',
    )
    return matches[0].id
  })
  const strict = p?.mode === 'strict'
  const pdfs = manifest.artifacts.filter(
    (a) => a.subjectId === 'candidate' && a.mimeType === 'application/pdf',
  )
  const subjects = manifest.subjects.filter((s) => s.id === 'candidate')
  const slides = subjects[0]?.selectedSlides
  if (
    manifest.policyId === 'pptx-visual-oracle-default/v1' &&
    manifest.decision?.action === 'proceed'
  ) {
    const reference = manifest.subjects.filter((s) => s.id === 'reference')
    requireEvidence(
      reference.length === 1 &&
        manifest.subjects.length === 2 &&
        same(reference[0].selectedSlides, slides) &&
        manifest.checks.find((c) => c.id === 'pixel-diff')?.required === true,
      'regression acceptance requires matching reference coverage',
    )
  }
  requireEvidence(
    check.required === true &&
      ['pptx-visual-oracle-default/v1', 'pptx-visual-oracle-create/v1'].includes(
        manifest.policyId,
      ) &&
      new Set(provenance).size === 3 &&
      Array.isArray(manifest.findings) &&
      stages[0].relation === 'candidate-only' &&
      modes.includes(p?.mode) &&
      (!expectedMode || p.mode === expectedMode) &&
      p.largeTextPt === 18 &&
      p.normalThreshold === (strict ? 7 : 4.5) &&
      p.largeThreshold === (strict ? 4.5 : 3) &&
      positive(p.dpi) &&
      p.dpi >= 72 &&
      p.dpi <= 288 &&
      p.dpi === manifest.provenance.find((r) => r.stage === 'pdfium-raster')?.parameters?.dpi &&
      pdfs.length === 1 &&
      pdfs[0].id &&
      pdfs[0].id === p.pdfArtifactId &&
      manifest.artifacts.filter((a) => a.id === p.pdfArtifactId).length === 1 &&
      subjects.length === 1 &&
      Array.isArray(slides) &&
      slides.length &&
      slides.every(
        (s, i) => positive(s) && s <= subjects[0].slideCount && (!i || s > slides[i - 1]),
      ),
    'missing required check or inconsistent candidate provenance, mode or scope',
  )
  const rows = records(evidence, check.evidenceIds)
  const issues = records(findings, check.findingIds)
  const seen = new Set()
  const objects = new Set()
  const totals = { measuredObjects: 0, high: 0, medium: 0, low: 0, gaps: 0 }
  const targets = []
  for (const entry of rows) {
    const m = entry.metrics?.renderedContrast
    requireEvidence(
      entry.subjectId === 'candidate' &&
        entry.referenceId === null &&
        entry.class === 'rendered-text-contrast' &&
        entry.relation === 'same-render-pass' &&
        same(entry.provenanceIds, provenance) &&
        positive(m?.pdfPage) &&
        slides[m.pdfPage - 1] === entry.slide &&
        positive(entry.slide),
      'unbound candidate page or measurement',
    )
    seen.add(entry.slide)
    checkSample(m, entry, p)
    if (m.pdfObject !== undefined) {
      const key = entry.slide + '/' + m.pdfObject
      requireEvidence(!objects.has(key), 'duplicate PDF object')
      objects.add(key)
    }
    if (m.risk !== 'unknown') totals.measuredObjects++
    if (m.reason) totals.gaps++
    if (m.risk === 'none' && !m.reason) continue
    const weak = !['none', 'unknown'].includes(m.risk)
    if (weak) totals[m.risk]++
    const finding = issues[targets.length]
    requireEvidence(
      finding?.subjectId === 'candidate' &&
        finding.slide === entry.slide &&
        finding.disposition === 'observed' &&
        same(finding.evidenceIds, [entry.id]) &&
        finding.kind === (weak ? 'rendered-text-low-contrast' : 'rendered-contrast-unverified') &&
        finding.severity === (weak ? m.risk : 'review') &&
        same(finding.candidates, m.source ? [m.source] : []) &&
        same(finding.region, entry.region),
      'finding does not match its measurement',
    )
    targets.push({
      slide: entry.slide,
      findingId: finding.id,
      evidenceId: entry.id,
      risk: weak ? m.risk : 'unknown',
      reason: m.reason,
      source: m.source,
      region: entry.region,
      threshold: m.threshold,
      median: m.median,
      belowRatio: m.belowRatio,
      suggestion: weak
        ? 'Adjust the native text colour, strengthen the local scrim or move the text to a quieter area. Rebuild and audit the same scope.'
        : 'Inspect this candidate PNG at full size and resolve the missing evidence before delivery.',
    })
  }
  // xdoc emits no contrast rows on text-free pages, including within a mixed selection.
  if (seen.size < slides.length) {
    const raster = manifest.checks.find((c) => c.id === 'pdfium-raster')
    const linked = new Set(raster?.evidenceIds)
    const images = new Map(
      manifest.artifacts
        .filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
        .map((a) => [a.slide, a.byteLength]),
    )
    const covered = new Set()
    for (const entry of evidence) {
      if (entry.subjectId !== 'candidate' || seen.has(entry.slide)) continue
      requireEvidence(
        !['rendered-frame-fit', 'rendered-font-use'].includes(entry.class) &&
          !entry.metrics?.textMeasurement &&
          !entry.metrics?.renderedFont,
        'missing contrast for rendered text',
      )
      if (entry.class !== 'raster-artifact') continue
      requireEvidence(
        raster?.outcome === 'pass' &&
          entry.checkId === raster.id &&
          linked.delete(entry.id) &&
          !covered.has(entry.slide) &&
          same(entry.provenanceIds, [provenance[1]]) &&
          entry.metrics?.valid === true &&
          entry.metrics.expectedSlide === entry.slide &&
          positive(entry.metrics.byteLength) &&
          entry.metrics.byteLength === images.get(entry.slide),
        'unbound raster on a text-free slide',
      )
      covered.add(entry.slide)
    }
    requireEvidence(
      slides.every((s) => seen.has(s) || covered.has(s)),
      'missing raster coverage',
    )
  }
  const outcome = !rows.length
    ? 'skipped'
    : totals.high
      ? 'fail'
      : targets.length
        ? 'inconclusive'
        : 'pass'
  requireEvidence(
    (outcome !== 'skipped' || check.reason === 'No text to audit on the selected slides.') &&
      issues.length === targets.length &&
      Object.entries(totals).every(([key, value]) => p[key] === value) &&
      check.outcome === outcome &&
      (!totals.high || manifest.decision?.action === 'stop'),
    'inconsistent coverage, totals or verdict',
  )
  return { mode: p.mode, outcome, ...totals, targets }
}

export function contrastNote(target) {
  const label =
    target.source?.shapeName || (target.source ? 'Shape ' + target.source.shapeId : 'Page')
  const measurement =
    target.belowRatio === undefined
      ? target.reason
      : (100 * target.belowRatio).toFixed(1) + '% below ' + target.threshold + ':1'
  return [label, target.risk, measurement, target.suggestion].join(' · ')
}
