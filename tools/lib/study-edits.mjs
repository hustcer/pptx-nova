import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { cliPath } from '../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import {
  fileSha256,
  evaluateVisualEvidence,
} from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { verifyRenderContext } from '../../pptx-nova/scripts/lib/review/render-context.mjs'
import { readInkPixels } from '../../pptx-nova/scripts/lib/reconstruction/ink.mjs'
import { read, save, need, same, pagePath } from './study-evidence.mjs'
import { studyRunner } from './study-runner.mjs'
import { renderIdentity } from './study-preview.mjs'

export function runtime() {
  const formal = read(
    new URL('../tests/fixtures/design-roadmap/formal-observations.json', import.meta.url),
  )
  const identity = renderIdentity()
  same(identity.binary, formal.method.binary, 'Changed xdoc')
  same(identity.date, formal.method.date, 'Changed field date')
  return identity
}

function edit(name, ...args) {
  return JSON.parse(
    execFileSync(process.execPath, [cliPath('edit/' + name + '.mjs'), ...args, '--json'], {
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024,
    }),
  )
}

export function applyScoped(dir, source, sourceHash, pages, makePlan) {
  const runner = studyRunner(dir)
  const file = (key) => join(dir, key + '.json')
  function step(key, ...args) {
    const report = JSON.parse(runner.xdoc(['pptx', ...args, '--json']))
    save(file(key), report)
    return report
  }
  const original = step('inspect', 'inspect', source)
  const { patch, targets, scope, operationKind, request } = makePlan(original)
  const artifacts = {
    'semantic-diff': 'pptx-diff',
    'vision-diff': 'vision-diff',
    'final-inspect': 'final-inspect',
    'png-preview': 'preview',
  }
  save(file('draft'), {
    schemaVersion: 'pptx-nova-edit-contract/v1',
    request,
    scope,
    operationKind,
    source: { inspectPath: file('inspect') },
    targets,
    allowedChanges: [...new Set(targets.flatMap((t) => t.expected.changeCategories))],
    preserve: ['slide-count', 'non-target-shapes'],
    requiredEvidence: ['dry-run', ...Object.keys(artifacts)],
  })
  edit('contract', '--draft', file('draft'), '--source', source)
  const out = join(dir, 'candidate.pptx')
  save(file('patch'), patch)
  const apply = ['apply', '-i', source, '-p', file('patch'), '-o', out]
  for (const dry of [true, false]) {
    same(fileSha256(source), sourceHash, 'Stale edit source')
    const report = step(dry ? 'dry-run' : 'apply', ...apply, ...(dry ? ['--dry-run'] : []))
    need(
      report.status === 'success' &&
        Array.isArray(report.semanticIssues) &&
        report.semanticIssues.length === 0 &&
        Array.isArray(report.visualRisks) &&
        report.visualRisks.every((v) => v.severity === 'low'),
      'Unsafe edit',
    )
  }
  const final = step('final-inspect', 'inspect', out)
  step('pptx-diff', 'diff', source, out, '--detail', 'full')
  step(
    'vision-diff',
    'vision-diff',
    '--source',
    source,
    '--candidate',
    out,
    '--slides',
    pages.join(','),
  )
  step('preview', 'preview', out, '--output-dir', join(dir, 'preview'), '--dpi', '144')
  edit(
    'evidence-manifest',
    '--candidate',
    out,
    ...Object.entries(artifacts).flatMap(([kind, key]) => ['--evidence', kind + '=' + file(key)]),
  )
  const gate = edit('contract-gate', '--candidate', out, '--contract', file('edit-contract'))
  need(gate.agentGate.passed, 'Edit gate failed: ' + JSON.stringify(gate.blockers))
  return { original, final, out, step }
}

export function pixelScope(a, b, size, boxes) {
  need(a && b && a.width === b.width && a.height === b.height, 'Incompatible slide images')
  const rects = boxes.map(({ xEmu, yEmu, wEmu, hEmu }) => [
    Math.floor((a.width * xEmu) / size.wEmu),
    Math.floor((a.height * yEmu) / size.hEmu),
    Math.ceil((a.width * (xEmu + wEmu)) / size.wEmu),
    Math.ceil((a.height * (yEmu + hEmu)) / size.hEmu),
  ])
  let changed = 0
  const bounds = [a.width, a.height, 0, 0]
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      if (a.pixel(x, y) === b.pixel(x, y) && a.alpha(x, y) === b.alpha(x, y)) continue
      need(
        rects.some(([l, t, r, d]) => x >= l && y >= t && x < r && y < d),
        'Pixel drift beyond target',
      )
      changed++
      bounds[0] = Math.min(bounds[0], x)
      bounds[1] = Math.min(bounds[1], y)
      bounds[2] = Math.max(bounds[2], x)
      bounds[3] = Math.max(bounds[3], y)
    }
  need(changed > 0, 'No visible change')
  return { changed, bounds }
}

export function auditScope({ dir, source, out, step }, selected) {
  const audit = join(dir, 'visual-evidence'),
    manifest = join(audit, 'manifest.json')
  step(
    'audit',
    'visual-audit',
    '--candidate',
    out,
    '--reference',
    source,
    '--slides',
    selected.join(','),
    '--rendered-contrast',
    'standard',
    '--dpi',
    '144',
    '--output-dir',
    audit,
    '--detail',
    'summary',
  )
  const m = read(manifest)
  verifyRenderContext(m, { fieldDate: runtime().date })
  const gate = evaluateVisualEvidence(manifest, {
    candidate: out,
    reference: source,
    expectedMode: 'standard',
  })
  need(
    !gate.errors.length &&
      gate.status === 'review-required' &&
      gate.renderedContrast?.outcome === 'pass' &&
      m.findings.length > 0 &&
      m.findings.every((f) => f.checkId === 'pixel-diff' && f.severity === 'review'),
    'Unexpected visual finding',
  )
  same(
    m.subjects.map((s) => s.selectedSlides),
    [selected, selected],
    'Wrong visual scope',
  )
  return gate
}

const preview = (dir, n) => join(dir, 'preview', 'slide-' + String(n).padStart(3, '0') + '.png')
export function verifyTextEdits({ dir, source, parent, pages, plan, run }) {
  const { original, final, out, step } = run
  same(final.presentation, original.presentation, 'Presentation drift')
  same(
    final.slides.map((s) => s.shapes),
    plan.expected,
    'Unexpected object changes',
  )
  const gate = auditScope({ dir, source, out, step }, pages)
  const evidence = read(join(dir, 'visual-evidence/manifest.json')).evidence
  for (const { slide, resolvedIdentity: shape } of plan.targets) {
    const marks = evidence.flatMap((e) => {
      const mark = e.metrics?.renderedContrast
      return e.slide === slide + 1 &&
        e.subjectId === 'candidate' &&
        mark?.source?.shapeName === shape.name &&
        mark.source.shapeId === String(shape.id)
        ? [mark]
        : []
    })
    const pt = plan.expected[slide].find((t) => t.id === shape.id).fontFacts[0].font.effectiveSizePt
    need(
      marks.length && marks.every((m) => Math.abs(m.fontSizePt - pt) < 0.01 && m.risk === 'none'),
      'Missing or weak decision text',
    )
  }
  const pixels = {},
    pngs = []
  for (const [i, slide] of original.slides.entries()) {
    const n = i + 1,
      sha = fileSha256(preview(dir, n))
    pngs.push(sha)
    if (!pages.includes(n)) {
      same(sha, parent.pages[i], 'Unrelated render drift')
      same(slide, final.slides[i], 'Unrelated page drift')
      continue
    }
    const before = join(dir, 'visual-evidence/reference/slide-' + n + '.png'),
      after = join(dir, pagePath(n))
    same(fileSha256(before), parent.pages[i], 'Reference drift')
    same(fileSha256(after), sha, 'Full and local render drift')
    const boxes = plan.targets
      .filter((t) => t.slide === i)
      .map(
        (t) =>
          slide.shapes.find(
            (s) => s.name === t.resolvedIdentity.name && s.id === t.resolvedIdentity.id,
          ).bbox,
      )
    pixels[n] = pixelScope(
      readInkPixels(readFileSync(before)),
      readInkPixels(readFileSync(after)),
      original.presentation.slideSize,
      boxes,
    )
  }
  return {
    source: parent.deck,
    deck: fileSha256(out),
    pages: pngs,
    diagnosis: plan.request,
    targets: plan.targets.map((t) => t.resolvedIdentity),
    pixels,
    visualStatus: gate.status,
  }
}
