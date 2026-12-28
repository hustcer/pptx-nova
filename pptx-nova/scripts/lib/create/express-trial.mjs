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

export function renderExpressTrial({ dir, pages: selection, assets, xdocBin }, base, count) {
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
  return {
    deliveryReady: false,
    pages: mapping,
    findings: report.findings.map((f) => {
      const target = targets.get(f.id)
      return {
        page: pages[f.slide - 1],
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
