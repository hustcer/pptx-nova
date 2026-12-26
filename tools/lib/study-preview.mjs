// Selection evidence only. Keep the complete native deck for numbering and bindings.
// A partial audit never gets a Create binding or a synthesized whole-deck manifest.
import { copyFileSync, mkdirSync, constants } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { createDeck } from '../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { buildRouteStudy } from '../../pptx-nova/scripts/lib/create/route-study.mjs'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import {
  evaluateVisualEvidence,
  fileSha256,
} from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { semanticValidationEvidence } from '../../pptx-nova/scripts/lib/review/semantic-evidence.mjs'
import { verifyRenderContext } from '../../pptx-nova/scripts/lib/review/render-context.mjs'
import { need, read, same, save, pagePath } from './study-evidence.mjs'

export function renderIdentity() {
  const bin = process.env.XDOC_TEST_BIN
  need(bin && isAbsolute(bin), 'Set XDOC_TEST_BIN to an absolute executable path for exploration')
  return {
    binary: fileSha256(bin),
    date: process.env.XDOC_FIELD_DATE || '2026-12-26',
    dpi: 144,
    contrast: 'standard',
  }
}
function build(plan) {
  if (plan.patch) return plan.patch
  if (plan.lock.routeStudy) return buildRouteStudy(plan.content, plan.lock).patch
  return createDeck(plan.content).patch
}
export function pageKeys(context, patch, slides) {
  // Only the two frozen, asset-free static plans may share render results.
  const common = patch.ops.filter((o) => o.slide === undefined)
  const local = new Set([
    'set-slide-background',
    'add-shape',
    'set-shape',
    'add-text-box',
    'set-text-frame',
    'set-run',
    'set-paragraph',
    'add-chart',
    'set-chart',
    'set-slide-notes',
    'add-freeform',
    'add-connector',
  ])
  need(
    common.every((o) => ['add-slide', 'set-theme'].includes(o.op)) &&
      common.filter((o) => o.op === 'add-slide').length === slides.length &&
      patch.ops.every(
        (o) =>
          o.slide === undefined ||
          (local.has(o.op) && Number.isInteger(o.slide) && slides[o.slide]),
      ),
    'Unsupported preview operation or page',
  )
  return slides.map((slide, i) =>
    hash({ context, common, index: i, slide, ops: patch.ops.filter((o) => o.slide === i) }),
  )
}
function scope(keys, parent) {
  return keys.flatMap((key, i) => (parent?.keys[i] === key ? [] : [i + 1]))
}
export function fontMetrics(m, n) {
  return m.evidence.filter((e) => e.slide === n && e.metrics?.renderedFont).map((e) => e.metrics)
}
function verifyApply(step, report) {
  need(
    report.status === 'success' &&
      Array.isArray(report.semanticIssues) &&
      report.semanticIssues.length === 0 &&
      Array.isArray(report.visualRisks) &&
      report.visualRisks.every((item) => item.severity === 'low'),
    'Unsafe preview ' + step,
  )
}
export function preview(topic, folder, name, revision, dir, source, plan, parent, runner) {
  const input = join(dir, 'patch.json'),
    pptx = join(dir, 'candidate.pptx')
  const audit = join(dir, 'audit'),
    manifest = join(audit, 'manifest.json')
  const context = {
    ...renderIdentity(),
    topic,
    source: hash(source),
    canvas: plan.lock.canvas,
    declared: plan.lock.fonts,
  }
  const patch = build(plan)
  const start = performance.now()
  const create = Boolean(runner)
  if (create) {
    mkdirSync(dir)
    save(input, patch)
    save(join(dir, 'content.json'), plan.content)
    save(join(dir, 'deck_lock.json'), plan.lock)
    const apply = ['pptx', 'apply', '-p', input, '-o', pptx, '--json']
    for (const [file, args] of [
      ['dry-run', [...apply, '--dry-run']],
      ['apply', apply],
      ['inspect', ['pptx', 'inspect', pptx, '--json']],
      ['vision', ['pptx', 'vision-check', pptx, '--json']],
    ]) {
      const report = JSON.parse(runner.xdoc(args))
      save(join(dir, file + '.json'), report)
      if (file === 'dry-run' || file === 'apply') verifyApply(file, report)
    }
  }
  same(read(input), patch, 'Preview plan drift')
  same(read(join(dir, 'content.json')), plan.content, 'Preview content drift')
  same(read(join(dir, 'deck_lock.json')), plan.lock, 'Preview lock drift')
  if (!create)
    for (const step of ['dry-run', 'apply']) verifyApply(step, read(join(dir, step + '.json')))
  const inspect = read(join(dir, 'inspect.json'))
  same(inspect.slides.length, plan.content.slides.length, 'Missing preview pages')
  const vision = read(join(dir, 'vision.json'))
  const severity = vision.summary.bySeverity
  need(
    vision.status === 'success' &&
      semanticValidationEvidence(vision).passed === true &&
      severity.high === 0 &&
      severity.medium === 0,
    'Preview has vision blockers',
  )
  const keys = pageKeys(context, patch, inspect.slides),
    rendered = scope(keys, parent)
  need(rendered.length, 'No visual change to explore')
  if (create) {
    const selector =
      rendered.length === keys.length
        ? ['--visual-mode', 'create']
        : ['--slides', rendered.join(',')]
    runner.xdoc([
      'pptx',
      'visual-audit',
      '--candidate',
      pptx,
      ...selector,
      '--dpi',
      String(context.dpi),
      '--rendered-contrast',
      context.contrast,
      '--detail',
      'summary',
      '--output-dir',
      audit,
      '--json',
    ])
    mkdirSync(join(dir, 'gallery'))
  }
  const m = read(manifest)
  verifyRenderContext(m, { fieldDate: context.date })
  const gate = evaluateVisualEvidence(manifest, { candidate: pptx, expectedMode: context.contrast })
  need(
    !gate.errors.length &&
      gate.renderedContrast?.outcome === 'pass' &&
      (rendered.length === keys.length
        ? gate.machineChecksPassed
        : gate.status === 'review-required' &&
          gate.decision.assurance === 'candidate-only' &&
          !m.findings.length),
    'Invalid selection evidence: ' + JSON.stringify(gate.errors),
  )
  same(m.subjects[0].selectedSlides, rendered, 'Wrong audit scope')
  same(m.subjects[0].slideCount, keys.length, 'Wrong slide count')
  const metrics = []
  const pages = keys.map((key, i) => {
    const n = i + 1,
      fresh = rendered.includes(n)
    const png = join(dir, 'gallery', 'slide-' + n + '.png')
    const original = fresh ? join(audit, 'candidate', 'slide-' + n + '.png') : null
    if (create)
      copyFileSync(
        original ??
          join(dir, '..', '..', parent.folder, parent.name, 'gallery', 'slide-' + n + '.png'),
        png,
        constants.COPYFILE_EXCL,
      )
    const digest = fileSha256(png)
    same(digest, fresh ? fileSha256(original) : parent.pages[i], 'Changed preview page ' + n)
    const data = fresh ? fontMetrics(m, n) : parent.metrics[i]
    need(data.length, 'Missing font evidence')
    metrics.push(data)
    return digest
  })
  const fonts = [
    ...new Set(
      metrics
        .flat()
        .map(
          ({ renderedFont: f }) =>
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
        ),
    ),
  ]
  const path = join(dir, 'preview.json')
  if (create)
    save(path, { version: runner.version, elapsedMs: Math.round(performance.now() - start) })
  const info = read(path)
  return {
    folder,
    name,
    revision,
    preview: true,
    source: context.source,
    date: context.date,
    declared: context.declared,
    keys,
    rendered,
    metrics,
    fonts,
    pages,
    version: info.version,
    elapsedMs: info.elapsedMs,
    phaseCalls: 5,
    manifest: fileSha256(manifest),
    pptx: fileSha256(pptx),
    patch: fileSha256(input),
    content: fileSha256(join(dir, 'content.json')),
    reports: ['dry-run', 'apply', 'inspect', 'vision'].map((k) =>
      fileSha256(join(dir, k + '.json')),
    ),
  }
}
export function verifyRebuild(dir, chosen, previous) {
  if (!chosen.preview) return
  const m = read(join(dir, 'visual-evidence/manifest.json'))
  same(
    chosen.metrics,
    chosen.pages.map((_, i) => fontMetrics(m, i + 1)),
    'Rebuild font drift',
  )
  for (const [i, sha] of chosen.pages.entries())
    same(fileSha256(join(dir, pagePath(i + 1))), sha, 'Rebuild PNG drift')
  const prior = read(join(previous, chosen.folder, chosen.name, 'inspect.json'))
  same(read(join(dir, 'design-inspect.json')).slides, prior.slides, 'Rebuild geometry drift')
}
