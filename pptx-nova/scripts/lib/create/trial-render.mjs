// Reuse is confined to a pair of static builds in the same runner invocation.
// A trial has no canonical Create manifest, approval or publication binding.
import { copyFileSync, constants, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { evaluateVisualEvidence, fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { verifyRenderContext } from '../review/render-context.mjs'
import { auditReceiptArgs } from '../review/audit-detail.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const image = (n) => 'slide-' + n + '.png'
function need(ok, msg) {
  if (!ok) throw Error('Create trial: ' + msg)
}
export function checkTrialPair(first, second, a, b) {
  const source = (content, lock) => {
    const copy = structuredClone(content)
    for (const page of copy.slides) delete page.layoutId
    const conditions = structuredClone(lock)
    for (const key of ['output', 'outlinePath', 'contentPath']) delete conditions[key]
    for (const page of conditions.slides ?? []) {
      delete page.layoutIntent
      delete page.layoutId
    }
    return hash({ copy, conditions })
  }
  need(
    source(first, a) === source(second, b),
    'Hold content, kit and review conditions fixed. Vary slide layoutId only in content.',
  )
}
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
  'set-slide-notes',
])
export function trialKeys(context, patch, inspect) {
  const common = patch.ops.filter((o) => o.slide === undefined)
  const slides = inspect.slides
  need(
    common.every((o) => ['set-theme', 'add-slide'].includes(o.op)) &&
      common.filter((o) => o.op === 'add-slide').length === slides.length &&
      patch.ops.every(
        (o) =>
          o.slide === undefined ||
          (local.has(o.op) && Number.isInteger(o.slide) && slides[o.slide]),
      ),
    'unsupported operation or page; use full Create',
  )
  return slides.map((slide, i) =>
    hash({
      context,
      common,
      size: inspect.presentation.slideSize,
      index: i,
      slide,
      ops: patch.ops.filter((o) => o.slide === i),
    }),
  )
}
function identity(summary, args, artifacts) {
  const lock = read(args.lock)
  delete lock.output
  const { version, schemaSha256 } = read(artifacts.capabilities).xdoc
  need(version && schemaSha256, 'missing renderer identity')
  const keys = trialKeys(
    {
      renderer: { version, schemaSha256 },
      deckkit: summary.deckkit,
      contrast: summary.contrastMode,
      render: read(artifacts.renderContext),
      fonts: lock.fonts ?? null,
    },
    read(artifacts.patch),
    read(artifacts.designInspect),
  )
  return {
    keys,
    lock: hash(lock),
    content: hash(read(args.content)),
    patch: fileSha256(artifacts.patch),
  }
}
function metrics(m, n) {
  const result = m.evidence
    .filter((e) => e.slide === n && e.metrics?.renderedFont)
    .map((e) => e.metrics)
  need(result.length, 'missing rendered font evidence on slide ' + n)
  return hash(result)
}
export function renderTrial(summary, args, artifacts, runJsonPhase, previous) {
  need(
    summary.canonicalCreateAvailable && summary.contrastMode !== 'off',
    'requires Create and rendered contrast',
  )
  const current = identity(summary, args, artifacts)
  const selected = current.keys.flatMap((k, i) => (k === previous?.keys[i] ? [] : [i + 1]))
  need(selected.length, 'no changed pages')
  const full = selected.length === current.keys.length
  const dir = join(args.runDir, 'trial-audit')
  runJsonPhase(summary, {
    name: 'preview-render',
    bin: args.xdocBin,
    args: [
      'pptx',
      'visual-audit',
      '--candidate',
      artifacts.candidate,
      ...(full ? ['--visual-mode', 'create'] : ['--slides', selected.join(',')]),
      '--rendered-contrast',
      summary.contrastMode,
      ...auditReceiptArgs(summary.auditDetailModes),
      '--output-dir',
      dir,
      '--json',
    ],
    artifact: artifacts.previewReport,
  })
  const path = join(dir, 'manifest.json')
  const manifest = read(path)
  verifyRenderContext(manifest)
  const gate = evaluateVisualEvidence(path, {
    candidate: artifacts.candidate,
    expectedMode: summary.contrastMode,
  })
  need(
    !gate.errors.length &&
      gate.renderedContrast?.outcome === 'pass' &&
      (full
        ? gate.machineChecksPassed
        : gate.status === 'review-required' &&
          gate.decision.assurance === 'candidate-only' &&
          !manifest.findings.length),
    'blocked preview; inspect ' + path,
  )
  need(
    manifest.subjects.length === 1 &&
      manifest.subjects[0].slideCount === current.keys.length &&
      hash(manifest.subjects[0].selectedSlides) === hash(selected),
    'incorrect render scope',
  )
  const gallery = join(args.runDir, 'gallery')
  mkdirSync(gallery)
  const pages = current.keys.map((_, i) => {
    const n = i + 1
    const fresh = selected.includes(n)
    const file = join(gallery, image(n))
    const source = fresh
      ? join(dir, 'candidate', image(n))
      : join(args.runDir, '..', 'a', 'gallery', image(n))
    copyFileSync(source, file, constants.COPYFILE_EXCL)
    const sha = fileSha256(file)
    const expected = fresh
      ? manifest.artifacts.find((a) => a.path === 'candidate/' + image(n) && a.slide === n)?.sha256
      : previous.pages[i].sha
    need(sha === expected, 'page drift on slide ' + n)
    return { sha, fonts: fresh ? metrics(manifest, n) : previous.pages[i].fonts }
  })
  const trial = { ...current, pages, rendered: selected }
  writeFileSync(join(args.runDir, 'trial.json'), JSON.stringify(trial, null, 2) + '\n', {
    flag: 'wx',
  })
  return trial
}
export function trialBoard(dir, a, b) {
  need(a.pages.length === b.pages.length, 'use equal page counts for comparison')
  const html = a.pages
    .map((_, i) => {
      const n = i + 1
      return (
        '<h2>Slide ' +
        n +
        (b.rendered.includes(n) ? '' : ' · reused') +
        '</h2><section>' +
        ['a', 'b']
          .map((id) => {
            const path = id + '/gallery/' + image(n)
            return (
              '<a href="' +
              path +
              '">' +
              id.toUpperCase() +
              '<img alt="Slide ' +
              n +
              '" src="' +
              path +
              '"></a>'
            )
          })
          .join('') +
        '</section>'
      )
    })
    .join('')
  const path = join(dir, 'compare.html')
  writeFileSync(
    path,
    '<!doctype html><meta charset="utf-8"><title>Create trials</title><style>body{font:16px system-ui;background:#eee;padding:2vw}section{display:flex;gap:1vw}a{width:49%}img{width:100%}</style><h1>Selection only · rebuild before delivery</h1>' +
      html,
    { flag: 'wx' },
  )
  return path
}
export function checkSelection(summary, args, artifacts, manifest) {
  const dir = args.selectedTrial
  const selected = read(join(dir, 'trial.json'))
  const actual = identity(summary, args, artifacts)
  for (const [k, v] of Object.entries(actual))
    need(hash(v) === hash(selected[k]), 'rebuild changed ' + k)
  need(selected.pages.length === actual.keys.length, 'wrong page count')
  for (const [i, page] of selected.pages.entries()) {
    const n = i + 1
    need(
      page.sha === fileSha256(join(dir, 'gallery', image(n))) &&
        page.sha === fileSha256(join(artifacts.canonicalDir, 'candidate', image(n))) &&
        page.fonts === metrics(manifest, n),
      'rebuild drift on slide ' + n,
    )
  }
}
