// Project only page-local static operations after the kit has laid out the entire deck.
// This preserves authored page numbers and names. No trial can be finalized.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { cliPath } from '../runtime/skill-paths.mjs'
import { ensureRenderContext, verifyRenderContext } from '../review/render-context.mjs'
import { readBoundVisualEvidence } from '../review/canonical-visual-evidence.mjs'
import { pictureInputs } from './create-delivery.mjs'

const local = new Set([
  'set-slide-background',
  'add-shape',
  'set-shape',
  'add-text-box',
  'set-text-frame',
  'set-run',
  'set-paragraph',
  'add-freeform',
  'add-connector',
  'add-chart',
  'set-chart',
  'add-table',
  'set-table',
  'add-image',
  'set-image',
])

// A sampling rule for small mixed-script labels, not a contrast verdict.
// Work on emitted runs so that generated labels and line wraps are included.
function textFrames(patch) {
  const frames = new Map()
  for (const op of patch.ops) {
    if (!['set-text-frame', 'set-run'].includes(op.op) || !op.shape?.name) continue
    const key = JSON.stringify([op.slide, op.shape.name])
    const frame = frames.get(key) ?? { page: op.slide + 1, name: op.shape.name, pt: Infinity }
    if (typeof op.text === 'string') frame.text = op.text
    const size = op.font?.size
    if (typeof size === 'string' && /^\d+(?:\.\d+)?pt$/.test(size))
      frame.pt = Math.min(frame.pt, parseFloat(size))
    frames.set(key, frame)
  }
  return [...frames.values()].filter((f) => f.text)
}

// Only flag a substantial loss of source area. The author must still compare
// the rendered subject with the claim, including any overlays on the page.
export function inspectTrialCrops(patch, slides) {
  const crops = new Map()
  for (const op of patch.ops) {
    if (op.op === 'set-image' && op.crop && op.shape?.name)
      crops.set(op.slide + ':' + op.shape.name, op.crop)
  }
  const checks = []
  for (const op of patch.ops) {
    if (op.op !== 'add-image') continue
    const crop = crops.get(op.slide + ':' + op.name)
    if (!crop) continue
    const { left = 0, right = 0, top = 0, bottom = 0 } = crop
    const visible = (1 - (left + right)) * (1 - (top + bottom))
    if (visible > 0.6) continue
    const { title, body, captions } = slides[op.slide].data
    checks.push({
      page: op.slide + 1,
      name: op.name,
      crop,
      visibleFraction: visible,
      title,
      body,
      captions,
    })
  }
  return checks
}

export function autoTrialPages(patch, count, cropChecks = []) {
  const scores = new Map()
  for (const { page, text, pt } of textFrames(patch)) {
    if (pt > 12 || !/\p{Script=Han}/u.test(text)) continue
    const numbers = text.match(/\d+(?:\.\d+)?/g) ?? []
    if (!numbers.length) continue
    const amounts = numbers.filter((v) => v.length > 1).length
    const dense = amounts >= 3 || (text.match(/[%％]/g) ?? []).length >= 2
    const list = numbers.length >= 3 && text.includes('、')
    const range = pt <= 11 && /\d+\s*(?:至|到|[–—~])\s*\d+\p{Script=Han}/u.test(text)
    const label = pt <= 11 && /^[^\d]+[:：]\s*[^\d]*\p{Script=Han}\d/u.test(text)
    const caption = pt <= 11 && /\p{Script=Han}\d/u.test(text) && text.includes(' | ')
    // Repeated date ranges in page furniture must not displace dense evidence.
    // Use them only to fill remaining sample slots.
    const score = dense || list || label ? 3 : caption ? 1 : 0
    if (score || range) scores.set(page, (scores.get(page) ?? 0) + score)
  }
  for (const { page, visibleFraction } of cropChecks) {
    // Prefer the tightest crop on a page, without multiplying its weight for
    // a multi-photo layout. Keep dense numeric evidence ahead of isolated dates.
    scores.set(page, Math.max(scores.get(page) ?? 0, 3 + (1 - visibleFraction)))
  }
  return [...scores.keys()]
    .sort((a, b) => scores.get(b) - scores.get(a) || a - b)
    .slice(0, Math.min(4, Math.floor(count / 2)))
    .sort((a, b) => a - b)
}

// A frame can combine several content fields. Return all plausible locations
// on the original page, without claiming unique attribution or editing text.
function fieldHints(data, text, numericOnly = false) {
  const normalized = text.replace(/\s/g, '')
  const hits = []
  const exact = []
  function visit(value, path) {
    if (typeof value === 'string') {
      if (numericOnly && !/\d/.test(value)) return
      const part = value.replace(/\s/g, '')
      if (part === normalized) exact.push(path)
      else if (part.length >= 3 && normalized.includes(part)) hits.push(path)
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value))
        visit(child, path + (Array.isArray(value) ? '[' + key + ']' : '.' + key))
    }
  }
  visit(data, 'data')
  return exact.length ? exact : hits
}

// Inspect the line breaks the kit actually emitted, including text without
// digits. Intentional short labels and repeated references remain author calls.
export function inspectTrialCopy(patch, slides) {
  const checks = []
  const seen = new Map()
  for (const { page, text, pt, name } of textFrames(patch)) {
    const lines = text
      .trim()
      .split(/\r?\n/)
      .map((line) => line.trim())
    const last = lines.at(-1)
    if (
      pt <= 14 &&
      lines.length > 1 &&
      /\p{Script=Han}/u.test(lines.at(-2)) &&
      /^\p{Script=Han}[。！？…」”）]*$/u.test(last)
    )
      checks.push({
        page,
        kind: 'short-last-line',
        name,
        possibleFields: fieldHints(slides[page - 1].data, text),
      })
    const key = text.replace(/\s/g, '')
    if (key.length < 10) continue
    const id = JSON.stringify([page, key])
    const prior = seen.get(id)
    if (prior)
      checks.push({
        page,
        kind: 'repeated-text',
        names: [prior, name],
        possibleFields: fieldHints(slides[page - 1].data, text),
      })
    else seen.set(id, name)
  }
  return checks
}

// Use other instances of a named text role as editing hints only. They have
// not necessarily been sampled, so never add them to verified findings.
export function relatedNumericFields(patch, slides, findings) {
  const role = (name) => name.replace(/^S\d+_/, '')
  const roles = new Set(
    findings
      .filter((f) => f.kind === 'rendered-contrast-unverified' && f.source?.shapeName)
      .map((f) => role(f.source.shapeName)),
  )
  const byField = new Map()
  for (const { name, text, pt, page } of textFrames(patch)) {
    if (!roles.has(role(name)) || pt > 12 || !/\d/.test(text)) continue
    for (const field of fieldHints(slides[page - 1].data, text, true)) {
      const pages = byField.get(field) ?? new Set()
      pages.add(page)
      byField.set(field, pages)
    }
  }
  return [...byField]
    .filter(([, pages]) => pages.size > 1)
    .map(([field, pages]) => ({ field, pages: [...pages].sort((a, b) => a - b) }))
}

export function projectPages(patch, count, selection) {
  const pages = selection.split(',').map((s) => (/^[1-9]\d*$/.test(s) ? Number(s) : NaN))
  if (
    !pages.every((n) => Number.isInteger(n) && n <= count) ||
    new Set(pages).size !== pages.length ||
    pages.length === count
  )
    throw Error('Choose distinct one-based pages, fewer than the full deck')
  pages.sort((a, b) => a - b)
  const ops = []
  let added = 0
  for (const op of patch.ops) {
    if (op.op === 'set-theme' && op.slide === undefined) ops.push(op)
    else if (op.op === 'add-slide' && op.slide === undefined && op.layout === 'blank') {
      if (pages.includes(++added)) ops.push(op)
    } else {
      if (!local.has(op.op) || !Number.isInteger(op.slide) || op.slide < 0 || op.slide >= count)
        throw Error('Use full Create for unsupported or cross-slide operation ' + op.op)
      const slide = pages.indexOf(op.slide + 1)
      if (slide !== -1) ops.push({ ...op, slide })
    }
  }
  if (added !== count) throw Error('Unexpected DeckKit slide count')
  return { pages, patch: { schemaVersion: patch.schemaVersion, ops } }
}

export function renderExpressTrial({ dir, pages: selection, assets, xdocBin }, base, slides) {
  const count = slides.length
  const { pages, patch } = projectPages(base, count, selection)
  const file = join(dir, 'selection.patch.json')
  const output = join(dir, 'selection.pptx')
  const audit = join(dir, 'trial-audit')
  writeFileSync(file, JSON.stringify(patch), { flag: 'wx' })
  const manifest = assets && resolve(assets)
  pictureInputs({ assets: manifest }, { patch: file })
  ensureRenderContext(dir)
  const options = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
  execFileSync(
    process.execPath,
    [
      cliPath('runtime/probe.mjs'),
      '--xdoc-bin',
      xdocBin,
      '--output',
      join(dir, 'xdoc-capabilities.json'),
      '--require-command',
      'pptx.visual-audit',
      '--strict',
    ],
    options,
  )
  const apply = ['pptx', 'apply', '-p', file, '-o', output, '--json']
  if (manifest) apply.push('--asset-root', dirname(manifest))
  for (const phase of ['dry-run', 'apply']) {
    const args = phase === 'dry-run' ? [...apply, '--dry-run', '--explain'] : apply
    const text = execFileSync(xdocBin, args, options)
    writeFileSync(join(dir, phase + '.json'), text, { flag: 'wx' })
    const report = JSON.parse(text)
    if (
      report.status !== 'success' ||
      report.semanticIssues?.length !== 0 ||
      report.visualRisks?.some((r) => ['high', 'medium'].includes(r.severity))
    )
      throw Error('Inspect local ' + phase + '.json before retrying')
  }
  execFileSync(
    xdocBin,
    [
      'pptx',
      'visual-audit',
      '--candidate',
      output,
      '--visual-mode',
      'create',
      '--rendered-contrast',
      'standard',
      '--output-dir',
      audit,
      '--json',
    ],
    options,
  )
  const {
    manifest: report,
    binding,
    renderedContrast,
  } = readBoundVisualEvidence(join(audit, 'manifest.json'), output, 'standard')
  verifyRenderContext(report)
  if (binding.slideCount !== pages.length || report.policyId !== 'pptx-visual-oracle-create/v1')
    throw Error('Unexpected trial render page count')
  const mapping = binding.artifacts
    .filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
    .sort((a, b) => a.slide - b.slide)
    .map((a) => ({ page: pages[a.slide - 1], png: join(audit, a.path) }))
  const targets = new Map(renderedContrast.targets.map((t) => [t.findingId, t]))
  const frames = textFrames(base)
  return {
    deliveryReady: false,
    pages: mapping,
    findings: report.findings.map((f) => {
      const target = targets.get(f.id)
      const page = pages[f.slide - 1]
      const frame = frames.find((p) => p.page === page && p.name === target?.source?.shapeName)
      return {
        page,
        ...(frame ? { possibleFields: fieldHints(slides[page - 1].data, frame.text) } : {}),
        kind: f.kind,
        message: f.message,
        region: target?.region ?? f.region,
        source: target?.source,
        suggestion: target?.suggestion,
      }
    }),
    decision: report.decision.action,
  }
}

// Group finding kinds once per page. Keep every individual finding in the manifest.
export function revisionQueue(manifest, count) {
  const byPage = new Map()
  for (const f of manifest.findings ?? []) {
    const page = f.slide
    if (!Number.isInteger(page) || page < 1 || page > count) continue
    if (!byPage.has(page)) byPage.set(page, new Set())
    byPage.get(page).add(f.kind)
  }
  const pages = [...byPage.keys()].sort((a, b) => a - b)
  const neighbors = new Set()
  for (const page of pages)
    for (const n of [page - 1, page + 1])
      if (n > 0 && n <= count && !byPage.has(n)) neighbors.add(n)
  const retryContrast = pages.some((p) => byPage.get(p).has('rendered-contrast-unverified'))
  return {
    pages,
    ...(retryContrast && pages.length < count ? { prepareArgs: ['--pages', pages.join(',')] } : {}),
    neighbors: [...neighbors].sort((a, b) => a - b),
    findings: pages.map((page) => ({ page, kinds: [...byPage.get(page)] })),
  }
}
