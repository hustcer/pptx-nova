import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { join } from 'node:path'
import { fileSha256, verifyVisualReview } from './canonical-visual-evidence.mjs'

const read = (path) => JSON.parse(readFileSync(path))

export function previewBinding(dir, candidateSha256) {
  const pages = readdirSync(dir)
    .filter((name) => /\.png$/i.test(name) && name !== 'contact-sheet.png')
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
    .map((name, index) => ({ slide: index + 1, name, sha256: fileSha256(join(dir, name)) }))
  return { candidateSha256, sheetSha256: fileSha256(join(dir, 'contact-sheet.png')), pages }
}

// Compare with the runner's original preview hashes both at review and publication.
export function refurbishBinding(runDir, previews, contactSheet) {
  const root = realpathSync(runDir)
  const summary = join(root, 'refurbish-run-summary.json')
  const gate = join(root, 'refurbish-compare-gate.json')
  const compare = join(root, 'refurbish-compare.json')
  const candidate = join(root, 'candidate.pptx')
  const run = read(summary)
  const checked = read(gate)
  const sha = fileSha256(candidate)
  if (
    run.schemaVersion !== 'pptx-nova-refurbish-run/v1' ||
    run.status !== 'needs-human-review' ||
    run.machineGatesPassed !== true ||
    realpathSync(run.runDir) !== root ||
    checked.kind !== 'refurbish' ||
    checked.status !== 'pass' ||
    checked.finalBinding?.status !== 'bound' ||
    checked.finalBinding.comparedCandidate?.sha256 !== sha ||
    checked.integrity?.sha256 !== sha ||
    checked.integrity.status !== 'passed'
  )
    throw Error('Missing or stale refurbishment machine checks')
  const dir = realpathSync(join(root, 'previews'))
  const sheet = join(dir, 'contact-sheet.png')
  if (
    (previews && realpathSync(previews) !== dir) ||
    (contactSheet && realpathSync(contactSheet) !== realpathSync(sheet))
  )
    throw Error('Review does not cover the current refurbishment previews')
  const previewsNow = previewBinding(dir, sha)
  if (!isDeepStrictEqual(run.previewBinding, previewsNow))
    throw Error(
      'Refurbishment visual review is stale or preview evidence has changed. Render and review a fresh candidate.',
    )
  if (previewsNow.pages.length !== checked.integrity.slideCount || !previewsNow.pages.length)
    throw Error('Incomplete refurbishment preview coverage')
  return {
    ...previewsNow,
    slideCount: previewsNow.pages.length,
    summarySha256: fileSha256(summary),
    gateSha256: fileSha256(gate),
    compareSha256: fileSha256(compare),
  }
}

export function acceptRefurbishDelivery(runDir, review, expectedSha256) {
  const binding = refurbishBinding(runDir)
  const value = verifyVisualReview(review, binding, { mode: 'refurbish' })
  if (!value.checks.some((c) => c.name === 'targetDeckkitApplied' && c.status === 'pass'))
    throw Error('Refurbishment needs a passing target design review')
  if (binding.candidateSha256 !== expectedSha256)
    throw Error('Compare input differs from reviewed candidate')
  return { binding, reviewSha256: fileSha256(review) }
}
