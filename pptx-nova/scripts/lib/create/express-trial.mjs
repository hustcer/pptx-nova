// Project only page-local static operations after the kit has laid out the entire deck.
// This preserves authored page numbers and names. No trial can be finalized.
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { cliPath } from '../runtime/skill-paths.mjs'
import { ensureRenderContext, verifyRenderContext } from '../review/render-context.mjs'
import { readBoundVisualEvidence } from '../review/canonical-visual-evidence.mjs'
import { pictureInputs } from './create-delivery.mjs'
import { hasIsolatedEnding } from './composition.mjs'
import { contrastObjectHints } from './express-contrast.mjs'

const local = new Set([
  'set-slide-background',
  'add-shape',
  'set-shape',
  'add-text-box',
  'set-text-frame',
  'add-run',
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
    // Some kits put the text on the shape at creation and only style it later.
    const inline = op.op === 'add-shape' || op.op === 'add-text-box'
    const name = inline ? op.name : op.shape?.name
    if (!name) continue
    if (inline && typeof op.text !== 'string') continue
    if (!inline && !['set-text-frame', 'set-run', 'add-run'].includes(op.op)) continue
    const key = JSON.stringify([op.slide, name])
    const frame = frames.get(key) ?? { page: op.slide + 1, name, pt: Infinity }
    if (op.op === 'add-run') {
      const lines = (frame.text ?? '').split(/\r\n|\r|\n/)
      if (
        typeof op.text === 'string' &&
        Number.isInteger(op.paragraph) &&
        lines[op.paragraph] !== undefined
      ) {
        lines[op.paragraph] += op.text
        frame.text = lines.join('\n')
      }
    } else if (typeof op.text === 'string') frame.text = op.text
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

// Geometry is a sampling hint. A rule inside a frame may still miss the ink.
export function inspectTrialGeometry(patch) {
  const frames = new Map()
  const dividers = []
  for (const op of patch.ops) {
    const rule = op.op === 'add-shape' && op.kind === 'rectangle'
    if (!rule && op.op !== 'add-text-box') continue
    const [x, y, w, h] = [op.x, op.y, op.w, op.h].map((v) =>
      typeof v === 'string' && v.endsWith('in') ? Number(v.slice(0, -2)) : NaN,
    )
    if (!Number.isFinite(x + y + w + h)) continue
    const page = op.slide + 1
    const boxes = frames.get(page) ?? []
    if (rule) {
      // Only a later shape can cover earlier text. Ignore frame edges.
      if (h > 0 && h <= 0.09 && w >= 0.5) {
        const overlap = boxes.find(
          (b) =>
            y > b.y + 0.06 &&
            y + h < b.bottom - 0.06 &&
            Math.min(b.right, x + w) - Math.max(b.x, x) >= 0.4,
        )
        if (overlap) dividers.push({ page, name: op.name, textBox: overlap.name })
      }
    } else {
      boxes.push({ x, y, w, h, right: x + w, bottom: y + h, name: op.name })
      frames.set(page, boxes)
    }
  }
  const rows = []
  for (const [page, all] of frames) {
    // Three tall columns share a top edge but a fourth starts lower.
    const boxes = all.filter((b) => b.w >= 1.3 && b.h >= 1.5)
    boxes.sort((a, b) => a.x - b.x)
    for (const box of boxes) {
      const peers = boxes.filter(
        (b) => Math.abs(box.bottom - b.bottom) < 0.06 && box.y - b.y >= 0.12 && box.y - b.y <= 0.3,
      )
      if (
        peers.length < 3 ||
        peers.some(
          (b, i) =>
            Math.abs(b.y - peers[0].y) > 0.04 ||
            (i && peers[i - 1].right > b.x) ||
            (box.x < b.right && box.right > b.x),
        )
      )
        continue
      rows.push({ page, name: box.name, peers: peers.map((b) => b.name) })
      break
    }
  }
  return { rows, dividers }
}

// Composition also covers inline shape text that is not a named frame.
export function lastLinePages(prompts = [], copyChecks = []) {
  const pages = prompts.filter((p) => p.id.startsWith('last-line-')).flatMap((p) => p.slides)
  for (const check of copyChecks) if (check.kind === 'short-last-line') pages.push(check.page)
  return [...new Set(pages)].sort((a, b) => a - b)
}

function shortEnding(text, pt) {
  const lines = text.trim().split(/\r\n|\r|\n/)
  if (lines.length < 2) return false
  const last = lines.at(-1).trim()
  const previous = lines.at(-2)
  return (
    hasIsolatedEnding(lines) ||
    (/^[。！？，；：…」』”）】》]+$/u.test(last) && /\p{Script=Han}/u.test(previous)) ||
    (/^[%％][。！？…」”）]*$/u.test(last) && /\d\s*$/.test(previous)) ||
    (pt <= 14 && /\p{Script=Han}/u.test(previous) && /^\p{Script=Han}[。！？…」”）]*$/u.test(last))
  )
}

const sampleLimit = (count) => Math.min(4, Math.floor(count / 2))

export function autoTrialPages(
  patch,
  count,
  cropChecks = [],
  geometry = inspectTrialGeometry(patch),
  endings,
) {
  const scores = new Map()
  const lastLines = endings ?? []
  let folio
  for (const { page, text, pt, name } of textFrames(patch)) {
    if (!endings && shortEnding(text, pt)) lastLines.push(page)
    if (pt <= 10 && /_Page$/.test(name) && /^\d+\s*\/\s*\d+$/.test(text)) folio ??= page
    if (pt > 12 || !/\p{Script=Han}/u.test(text)) continue
    const numbers = text.match(/\d+(?:\.\d+)?/g) ?? []
    if (!numbers.length) continue
    const amounts = numbers.filter((v) => v.length > 1).length
    const dense = amounts >= 3 || (text.match(/[%％]/g) ?? []).length >= 2
    const list = numbers.length >= 3 && text.includes('、')
    const range = pt <= 11 && /\d+\s*(?:至|到|[–—~])\s*\d+\p{Script=Han}/u.test(text)
    const label = pt <= 11 && /^[^\d]+[:：]\s*[^\d]*\p{Script=Han}\d/u.test(text)
    const caption = pt <= 11 && /\p{Script=Han}\s*\d.* \| .*\p{Script=Han}/u.test(text)
    // Count prose percentages, not each identical legend pattern on a chart.
    const percent = pt <= 11 && /\d\s*[%％]/.test(text) && !/\|\s*[\d.]+[%％]$/.test(text)
    // Repeated date ranges in page furniture must not displace dense evidence.
    // Use them only to fill remaining sample slots.
    const score = dense || list || label ? 3 : caption ? 2 : percent ? 1 : 0
    if (score || range) scores.set(page, (scores.get(page) ?? 0) + score)
  }
  if (folio && !scores.has(folio)) scores.set(folio, 0)
  for (const { page, visibleFraction } of cropChecks) {
    // Prefer the tightest crop on a page, without multiplying its weight for
    // a multi-photo layout. Keep dense numeric evidence ahead of isolated dates.
    scores.set(page, Math.max(scores.get(page) ?? 0, 3 + (1 - visibleFraction)))
  }
  for (const { page } of geometry.rows) scores.set(page, Math.max(scores.get(page) ?? 0, 3))
  for (const { page } of geometry.dividers) scores.set(page, Math.max(scores.get(page) ?? 0, 4))
  for (const page of lastLines) scores.set(page, Math.max(scores.get(page) ?? 0, 3))
  return [...scores.keys()]
    .sort((a, b) => scores.get(b) - scores.get(a) || a - b)
    .slice(0, sampleLimit(count))
    .sort((a, b) => a - b)
}

// A frame can combine several content fields. Return all plausible locations
// on the original page, without claiming unique attribution or editing text.
function fieldHints(data, text, { numericOnly = false, exactOnly = false } = {}) {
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
  return exactOnly || exact.length ? exact : hits
}

export function pdfFieldHint(data, pdfHint) {
  return { pdfHint, possibleFields: fieldHints(data, pdfHint.context, { exactOnly: true }) }
}

function sourceHint(frames, slides, page, name, hint) {
  if (hint) return pdfFieldHint(slides[page - 1].data, hint)
  if (!name) return
  const frame = frames.find((f) => f.page === page && f.name === name)
  if (frame) return { possibleFields: fieldHints(slides[page - 1].data, frame.text) }
}

// Inspect the line breaks the kit actually emitted, including text without
// digits. Intentional short labels and repeated references remain author calls.
export function inspectTrialCopy(patch, slides) {
  const checks = []
  const seen = new Map()
  for (const { page, text, pt, name } of textFrames(patch)) {
    if (shortEnding(text, pt))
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
    for (const field of fieldHints(slides[page - 1].data, text, { numericOnly: true })) {
      const pages = byField.get(field) ?? new Set()
      pages.add(page)
      byField.set(field, pages)
    }
  }
  return [...byField]
    .filter(([, pages]) => pages.size > 1)
    .map(([field, pages]) => ({ field, pages: [...pages].sort((a, b) => a - b) }))
}

// A sampled row can reveal the same alignment risk in an unrendered sibling.
// Match resolved layouts only. Keep these pages out of the actual findings.
export function untestedLayoutPeers(layouts, preview) {
  const sampled = new Set(preview.pages.map((p) => p.page))
  const flagged = new Set(
    preview.findings.filter((f) => f.kind === 'arrangement-imbalance').map((f) => f.page),
  )
  const key = (l) => JSON.stringify([l.slideType, l.layoutId])
  const known = new Set(
    layouts.filter((l) => l.slideType && l.layoutId && flagged.has(l.slideIndex + 1)).map(key),
  )
  return layouts.flatMap((l) =>
    known.has(key(l)) && !sampled.has(l.slideIndex + 1) ? [l.slideIndex + 1] : [],
  )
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
  return renderSelection({ dir, assets, xdocBin }, base, slides, pages, patch)
}

// A scout is an isolated excerpt, never a full-draft selection or approval.
export function renderDiagramTrial(args, { content, patch }) {
  if (
    content.meta.designScope !== 'excerpt' ||
    content.slides.length !== 1 ||
    !content.slides[0].data.diagram
  )
    throw Error('Expected one diagram excerpt')
  return renderSelection(args, patch, content.slides, [1], patch)
}

function renderSelection({ dir, assets, xdocBin, deadline }, base, slides, pages, patch) {
  const file = join(dir, 'selection.patch.json')
  const output = join(dir, 'selection.pptx')
  const audit = join(dir, 'trial-audit')
  writeFileSync(file, JSON.stringify(patch), { flag: 'wx' })
  const manifest = assets && resolve(assets)
  pictureInputs({ assets: manifest }, { patch: file })
  ensureRenderContext(dir)
  function run(bin, args) {
    const options = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }
    if (deadline !== undefined) {
      options.timeout = Math.ceil(deadline - performance.now())
      if (options.timeout <= 0) throw Error('Trial time budget exhausted')
    }
    return execFileSync(bin, args, options)
  }
  run(process.execPath, [
    cliPath('runtime/probe.mjs'),
    '--xdoc-bin',
    xdocBin,
    '--output',
    join(dir, 'xdoc-capabilities.json'),
    '--require-command',
    'pptx.visual-audit',
    '--strict',
  ])
  const apply = ['pptx', 'apply', '-p', file, '-o', output, '--json']
  if (manifest) apply.push('--asset-root', dirname(manifest))
  for (const phase of ['dry-run', 'apply']) {
    const args = phase === 'dry-run' ? [...apply, '--dry-run', '--explain'] : apply
    const text = run(xdocBin, args)
    writeFileSync(join(dir, phase + '.json'), text, { flag: 'wx' })
    const report = JSON.parse(text)
    if (
      report.status !== 'success' ||
      report.semanticIssues?.length !== 0 ||
      report.visualRisks?.some((r) => ['high', 'medium'].includes(r.severity))
    )
      throw Error('Inspect local ' + phase + '.json before retrying')
  }
  run(xdocBin, [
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
  ])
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
  const hints =
    deadline === undefined
      ? contrastObjectHints({ targets: targets.values(), binding, dir: audit, xdocBin })
      : new Map()
  const frames = textFrames(base)
  return {
    deliveryReady: false,
    pages: mapping,
    findings: report.findings.map((f) => {
      const target = targets.get(f.id)
      const page = pages[f.slide - 1]
      const source = target?.source ?? (f.candidates?.length === 1 ? f.candidates[0] : undefined)
      const hint = hints.get(f.id)
      return {
        page,
        ...sourceHint(frames, slides, page, source?.shapeName, hint),
        kind: f.kind,
        disposition: f.disposition,
        message: f.message,
        region: target?.region ?? f.region,
        source: source && { ...source, slide: page },
        suggestion: hint
          ? 'Check this PDF fragment in its label on the PNG. Verify possibleFields before editing. Preserve the value and retry this page. PDF object numbers can change.'
          : target?.suggestion,
      }
    }),
    decision: report.decision.action,
  }
}

export function expressFailureQueue(artifacts, summary, content, patch, xdocBin) {
  const { manifest, binding, renderedContrast } = readBoundVisualEvidence(
    artifacts.canonicalManifest,
    artifacts.candidate,
    summary.contrastMode,
  )
  const endings = lastLinePages(
    summary.composition?.prompts,
    inspectTrialCopy(patch, content.slides),
  )
  const queue = revisionQueue(manifest, summary.slideCount, endings)
  const targets = renderedContrast?.targets ?? []
  const hints = contrastObjectHints({ targets, binding, dir: artifacts.canonicalDir, xdocBin })
  const contrastHints = []
  const frames = textFrames(patch)
  for (const target of targets) {
    if (target.risk !== 'unknown') continue
    const hint = hints.get(target.findingId)
    const page = target.slide
    const name = target.source?.shapeName
    const source = sourceHint(frames, content.slides, page, name, hint)
    if (source) contrastHints.push({ page, ...(name ? { name } : {}), ...source })
  }
  if (contrastHints.length) queue.contrastHints = contrastHints
  return queue
}

// Group finding kinds once per page. Keep every individual finding in the manifest.
export function revisionQueue(manifest, count, endings = []) {
  const byPage = new Map()
  for (const f of manifest.findings ?? []) {
    if (f.disposition === 'contradicted-by-rendered-layout') continue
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
  const retry = pages.some(
    (p) =>
      byPage.get(p).has('rendered-contrast-unverified') ||
      byPage.get(p).has('arrangement-imbalance'),
  )
  // Never drop a machine finding to fit an advisory page. Keep a strict subset
  // and the usual sample budget for extra pages, even on a clean preview.
  const recheck = new Set(pages)
  for (const page of endings) {
    if (recheck.size >= sampleLimit(count)) break
    recheck.add(page)
  }
  const selection = [...recheck].sort((a, b) => a - b)
  return {
    pages,
    ...(endings.length ? { lastLinePages: endings } : {}),
    ...((retry || endings.length) && selection.length && selection.length < count
      ? { prepareArgs: ['--pages', selection.join(',')] }
      : {}),
    neighbors: [...neighbors].sort((a, b) => a - b),
    findings: pages.map((page) => ({ page, kinds: [...byPage.get(page)] })),
  }
}
