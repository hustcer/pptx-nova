import { readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import { fileSha256, verifyVisualReview } from './canonical-visual-evidence.mjs'

const read = (path) => JSON.parse(readFileSync(path))

// The runner produces a review bundle. Freeze the exact comparison, candidate
// and page renders when the reviewer records a decision, then replay before
// publishing the final bundle under the requested destination.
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
  const pages = readdirSync(dir)
    .filter((n) => /\.png$/i.test(n) && n !== 'contact-sheet.png')
    .sort()
  if (pages.length !== checked.integrity.slideCount || pages.length === 0)
    throw Error('Incomplete refurbishment preview coverage')
  return {
    candidateSha256: sha,
    slideCount: pages.length,
    summarySha256: fileSha256(summary),
    gateSha256: fileSha256(gate),
    compareSha256: fileSha256(compare),
    sheetSha256: fileSha256(sheet),
    pages: pages.map((name) => ({ name, sha256: fileSha256(join(dir, name)) })),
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
