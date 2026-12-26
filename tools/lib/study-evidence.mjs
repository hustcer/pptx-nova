import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import {
  fileSha256,
  evaluateVisualEvidence,
} from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

export const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
export const save = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
export function need(ok, message) {
  if (!ok) throw Error(message)
}
export const pagePath = (n) => 'visual-evidence/candidate/slide-' + n + '.png'

// Study directories are local. Do not follow paths supplied by a decision file.
export function evidence(dir) {
  const load = (name) => read(join(dir, name + '.json'))
  const summary = load('create-run-summary'),
    binding = load('create-binding')
  need(
    summary.machineGatesPassed === true &&
      ['needs-visual-review', 'delivered'].includes(summary.status) &&
      summary.runDir === dir,
    'No canonical Create candidate in ' + dir,
  )
  const bound = (name) => {
    const path = join(dir, name)
    const entries = binding.files.filter((e) => e.path === path)
    const sha = fileSha256(path)
    need(entries.length === 1 && entries[0].sha256 === sha, 'Changed evidence: ' + name)
    return sha
  }
  const pptx = bound('candidate.pptx'),
    manifest = bound('visual-evidence/manifest.json')
  const content = bound('content.json'),
    lock = bound('deck_lock.json'),
    patch = bound('patch.json')
  bound('design-inspect.json')
  for (const name of ['dry-run', 'apply', 'vision', 'check-lock', 'validate-content', 'quality'])
    bound(name + '.json')
  const gate = evaluateVisualEvidence(join(dir, 'visual-evidence/manifest.json'), {
    candidate: join(dir, 'candidate.pptx'),
    expectedMode: summary.contrastMode,
  })
  need(
    gate.machineChecksPassed && !gate.errors.length,
    'Visual checks failed: ' + gate.errors.join(', '),
  )
  const m = load('visual-evidence/manifest')
  const pages = load('content').slides.map((_, i) => {
    const path = pagePath(i + 1),
      sha = fileSha256(join(dir, path))
    need(
      m.artifacts.some(
        (a) =>
          a.path === 'candidate/slide-' + (i + 1) + '.png' && a.sha256 === sha && a.slide === i + 1,
      ),
      'Changed page ' + (i + 1),
    )
    return sha
  })
  const fonts = [
    ...new Set(
      m.evidence.flatMap((e) => {
        const f = e.metrics?.renderedFont
        return f
          ? [
              f.requested +
                ' ' +
                f.requestedWeight +
                ' → ' +
                f.resolved +
                ' ' +
                f.resolvedWeight +
                ' (' +
                f.status +
                ')',
            ]
          : []
      }),
    ),
  ]
  return {
    pptx,
    manifest,
    content,
    lock,
    patch,
    pages,
    fonts,
    date: m.renderContext.fieldDate,
    declared: load('deck_lock').fonts,
  }
}
export function same(a, b, msg) {
  need(isDeepStrictEqual(a, b), msg)
}
