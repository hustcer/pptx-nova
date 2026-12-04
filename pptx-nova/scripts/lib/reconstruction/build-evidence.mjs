import { realpathSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { captureVisualBinding } from '../review/canonical-visual-evidence.mjs'
import { semanticValidationEvidence } from '../review/semantic-evidence.mjs'
import { checkedAsset, digest, limits, readBounded } from './io.mjs'

export function visualReviewScope(root, visual) {
  if (visual.status !== 'require-human-confirmation') return []
  const { bytes } = checkedAsset(root, visual.manifest, limits.jsonBytes)
  const manifest = JSON.parse(bytes.toString('utf8'))
  const findings = manifest.findings.map(
    ({ id, checkId, kind, subjectId, severity, message, slide, region }) => ({
      id,
      checkId,
      kind,
      subjectId,
      severity,
      message,
      slide,
      region,
    }),
  )
  const explainedChecks = new Set(findings.map(({ checkId }) => checkId))
  const unresolved = manifest.checks.filter(
    ({ id, required, outcome }) =>
      required &&
      outcome !== 'pass' &&
      !explainedChecks.has(id) &&
      (id !== 'policy' || findings.length === 0),
  )
  const scope = [
    ...findings,
    ...unresolved.map(({ id, outcome }) => ({ id: `check:${id}`, outcome })),
  ]
  if (!scope.length || new Set(scope.map(({ id }) => id)).size !== scope.length)
    throw new Error('Candidate visual review cannot identify the pending findings')
  return scope
}

export function readBoundBuild(root, buildPath) {
  const canonical = realpathSync(resolve(buildPath))
  const bytes = readBounded(canonical, limits.jsonBytes)
  const entry = { path: relative(root, canonical), sha256: digest(bytes) }
  checkedAsset(root, entry, limits.jsonBytes)
  const value = JSON.parse(bytes.toString('utf8'))
  if (
    value.schemaVersion !== 'reconstruction-build/v1' ||
    !['proceed', 'require-human-confirmation', 'authorization-unavailable'].includes(
      value.visual?.status,
    )
  )
    throw new Error('Build is not eligible for final review')
  return { value, entry, path: canonical }
}

export function verifyVisionReport(vision, slideCount, visualStatus) {
  if (
    vision?.schemaVersion !== 'pptx-vision/v1' ||
    vision.status !== 'success' ||
    semanticValidationEvidence(vision).passed !== true ||
    vision.slideCount !== slideCount
  )
    throw new Error('The full-deck semantic check did not pass')
  const severities = ['high', 'medium', 'low']
  const totals = severities.map((severity) => vision.summary?.bySeverity?.[severity])
  if (
    !Array.isArray(vision.issues) ||
    vision.summary?.issueCount !== vision.issues.length ||
    severities.some(
      (severity, index) =>
        totals[index] !== vision.issues.filter((issue) => issue?.severity === severity).length,
    ) ||
    totals.reduce((total, count) => total + count, 0) !== vision.issues.length
  )
    throw new Error('The full-deck vision report is missing valid severity totals')
  if ((totals[0] || totals[1]) && !['require-human-confirmation', 'stop'].includes(visualStatus))
    throw new Error('High or medium layout findings require a rendered audit with explicit review')
}

export function verifyBuildAssets(root, build) {
  const candidate = checkedAsset(root, build.candidate, limits.runInputBytes * 2)
  const visionPath = join(dirname(build.candidate.path), 'vision.json')
  const vision = build.reports.filter((entry) => entry.path === visionPath)
  if (vision.length !== 1) throw new Error('Build is missing its exact full-deck vision report')
  for (const entry of build.reports) {
    const { bytes } = checkedAsset(root, entry, limits.jsonBytes)
    if (entry === vision[0])
      verifyVisionReport(
        JSON.parse(bytes.toString('utf8')),
        build.pages.length,
        build.visual.status,
      )
  }
  for (const stage of build.stages) {
    for (const entry of [stage.background, stage.repairedFrame, ...stage.pictures]) {
      if (entry) checkedAsset(root, entry)
    }
  }
  for (const comparison of build.comparisons) {
    checkedAsset(root, comparison.source)
    checkedAsset(root, comparison.candidate)
  }
  if (build.visual.status !== 'authorization-unavailable') {
    const { path, bytes } = checkedAsset(root, build.visual.manifest, limits.jsonBytes)
    const manifest = JSON.parse(bytes.toString('utf8'))
    const binding = captureVisualBinding(path, candidate.path)
    if (
      manifest.decision.action !== build.visual.status ||
      binding.slideCount !== build.pages.length ||
      JSON.stringify(binding) !== JSON.stringify(build.visual.binding)
    )
      throw new Error('Canonical renderer evidence changed')
  }
  return candidate
}
