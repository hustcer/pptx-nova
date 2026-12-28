// An isolation failure can lack a shape and region. Resolve the PDF object
// only against the same bound render. These hints never change audit evidence.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { locatePdfText } from '../reconstruction/pdf-text.mjs'

export function objectContext(glyphs, ordinal) {
  const painted = (g) =>
    g?.disposition === 'needs-visible-check' && Number.isSafeInteger(g.independentTextObject)
  const start = glyphs.findIndex((g) => g.independentTextObject === ordinal)
  if (start < 0) return
  const end = glyphs.findLastIndex((g) => g.independentTextObject === ordinal)
  const group = glyphs.slice(start, end + 1)
  if (!group.every((g) => painted(g) && g.independentTextObject === ordinal)) return
  const fragment = group
    .map((g) => g.rawText)
    .join('')
    .trim()
  if (!fragment || fragment.length > 120) return
  // Include adjacent runs from a mixed-font label, stopping at layout breaks.
  const adjacent = (g) => painted(g) && !/\s/u.test(g.rawText)
  let left = start
  let right = end
  while (left > 0 && adjacent(glyphs[left - 1])) left--
  while (right + 1 < glyphs.length && adjacent(glyphs[right + 1])) right++
  const context = glyphs
    .slice(left, right + 1)
    .map((g) => g.rawText)
    .join('')
    .trim()
  return { pdfObject: ordinal, fragment, context: context.length <= 120 ? context : fragment }
}

export function contrastObjectHints({ targets, binding, dir, xdocBin }) {
  const hints = new Map()
  const requests = []
  for (const target of targets) {
    if (target.risk !== 'unknown' || target.source?.shapeName) continue
    const match = /^cannot isolate PDF text ink for object (\d+)$/i.exec(target.reason)
    if (match) requests.push({ ...target, ordinal: Number(match[1]) })
  }
  if (!requests.length) return hints
  const pdf = binding.artifacts.find(
    (a) => a.subjectId === 'candidate' && a.mimeType === 'application/pdf',
  )
  if (!pdf) return hints
  const pages = [...new Set(requests.map((t) => t.slide))]
  try {
    const report = JSON.parse(
      execFileSync(
        xdocBin,
        [
          'pdf',
          'text-geometry',
          join(dir, pdf.path),
          '--pages',
          pages.join(','),
          '--text-style',
          '--json',
        ],
        {
          encoding: 'utf8',
          timeout: 5000,
          maxBuffer: 16 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      ),
    )
    if (report.pageCount !== binding.slideCount) return hints
    // Create audits cover every PDF page. Trial ordinals are local until remapped.
    for (const page of pages) {
      const glyphs = locatePdfText(report, page, { width: 1, height: 1 })
      for (const { slide, ordinal, findingId } of requests) {
        if (slide !== page) continue
        const hint = objectContext(glyphs, ordinal)
        if (hint) hints.set(findingId, hint)
      }
    }
  } catch {
    // Optional geometry may be unavailable. Keep the original review decision.
  }
  return hints
}
