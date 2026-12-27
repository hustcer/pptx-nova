// Reuse is confined to a pair of static builds in the same runner invocation.
// A trial has no canonical Create manifest, approval or publication binding.
import { copyFileSync, constants, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { evaluateVisualEvidence, fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { verifyRenderContext } from '../review/render-context.mjs'
import { auditReceiptArgs } from '../review/audit-detail.mjs'
import { readInkPixels } from '../reconstruction/ink.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const image = (n) => 'slide-' + n + '.png'
function need(ok, msg) {
  if (!ok) throw Error('Create trial: ' + msg)
}
export function checkTrialPair(first, second, a, b, deckkit) {
  const changes = []
  for (const [index, slide] of first.slides.entries()) {
    const left = slide.data?.artwork
    const right = second.slides[index]?.data?.artwork
    if (!Array.isArray(left) || !Array.isArray(right) || hash(left) === hash(right)) continue
    need(
      first.meta?.deckkit === 'editorial-photo' && (!deckkit || deckkit === first.meta.deckkit),
      'unregistered artwork trial',
    )
    const objects = left.filter((item, i) => !right[i] || hash(item) !== hash(right[i]))
    changes.push({ slide: index + 1, objects: objects.map((item) => item.id) })
  }
  const source = (content, lock) => {
    const copy = structuredClone(content)
    for (const page of copy.slides) {
      if (!changes.length) delete page.layoutId
      else if (Array.isArray(page.data?.artwork)) {
        for (const item of page.data.artwork) {
          delete item.points
          delete item.tone
        }
      }
    }
    const conditions = structuredClone(lock)
    for (const key of ['output', 'outlinePath', 'contentPath']) delete conditions[key]
    if (!changes.length)
      for (const page of conditions.slides ?? []) {
        delete page.layoutIntent
        delete page.layoutId
      }
    return hash({ copy, conditions })
  }
  need(
    source(first, a) === source(second, b),
    'Hold content, kit and review conditions fixed. Vary layoutId or registered contour geometry and tones separately.',
  )
  return changes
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
export function trialKeys(context, patch, inspect, fullRender = false) {
  const common = patch.ops.filter((o) => o.slide === undefined)
  const slides = inspect.slides
  need(
    common.every((o) => ['set-theme', 'add-slide'].includes(o.op)) &&
      common.filter((o) => o.op === 'add-slide').length === slides.length &&
      patch.ops.every(
        (o) =>
          o.slide === undefined ||
          ((local.has(o.op) || (fullRender && ['add-table', 'set-table'].includes(o.op))) &&
            Number.isInteger(o.slide) &&
            slides[o.slide]),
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
  const patch = read(artifacts.patch)
  const fullRender = patch.ops.some((op) => ['add-table', 'set-table'].includes(op.op))
  const keys = trialKeys(
    {
      renderer: { version, schemaSha256 },
      deckkit: summary.deckkit,
      contrast: summary.contrastMode,
      render: read(artifacts.renderContext),
      fonts: lock.fonts ?? null,
    },
    patch,
    read(artifacts.designInspect),
    fullRender,
  )
  return {
    keys,
    ...(fullRender ? { fullRender } : {}),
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
  const changed = current.keys.flatMap((k, i) => (k === previous?.keys[i] ? [] : [i + 1]))
  need(changed.length, 'no changed pages')
  const selected =
    current.fullRender || previous?.fullRender || args.trial.artwork
      ? current.keys.map((_, i) => i + 1)
      : changed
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
  return { ...current, pages, rendered: selected }
}

// Check the two emitted patches as well as the authoring inputs. Auto layout,
// font fitting or a moved anchor can otherwise change unrelated objects.
export function compareArtwork(dir, changes, a, b) {
  if (!changes.length) return []
  const names = new Set()
  for (const { slide, objects } of changes)
    for (const id of objects) {
      names.add('S' + (slide - 1) + '_Art_' + id)
      names.add('S' + (slide - 1) + '_ArtLabel_' + id)
    }
  const fixed = (side, trial) => {
    const patch = join(dir, side, 'patch.json')
    need(fileSha256(patch) === trial.patch, 'patch drift in trial ' + side)
    for (const [i, page] of trial.pages.entries())
      need(
        fileSha256(join(dir, side, 'gallery', image(i + 1))) === page.sha,
        'preview drift in trial ' + side + ' on slide ' + (i + 1),
      )
    return read(patch).ops.filter((op) => !names.has(op.name ?? op.shape?.name))
  }
  need(hash(fixed('a', a)) === hash(fixed('b', b)), 'objects outside the declared artwork changed')
  const plans = ['a', 'b'].map((side) => read(join(dir, side, 'design-plan.json')))
  const size = read(join(dir, 'a', 'design-inspect.json')).presentation.slideSize
  for (const [i, page] of a.pages.entries()) {
    if (!changes.some((change) => change.slide === i + 1))
      need(page.sha === b.pages[i].sha, 'unrelated page changed on slide ' + (i + 1))
  }
  return changes.map(({ slide, objects }) => {
    const [left, right] = plans.map((plan) => plan.layouts[slide - 1])
    need(
      left.artworkRegion &&
        left.layoutId === right.layoutId &&
        hash(left.artworkRegion) === hash(right.artworkRegion),
      'drawing region changed',
    )
    const [first, second] = ['a', 'b'].map((side) =>
      readInkPixels(readFileSync(join(dir, side, 'gallery', image(slide)))),
    )
    need(
      first && second && first.width === second.width && first.height === second.height,
      'expected two equal-size opaque PNGs',
    )
    const { width, height } = first
    const sx = (width * 914400) / Number(size.wEmu)
    const sy = (height * 914400) / Number(size.hEmu)
    const [x, y, w, h] = left.artworkRegion
    const x0 = Math.floor(x * sx),
      y0 = Math.floor(y * sy)
    const x1 = Math.ceil((x + w) * sx),
      y1 = Math.ceil((y + h) * sy)
    let changedPixels = 0
    for (let row = 0; row < height; row++) {
      for (let col = 0; col < width; col++) {
        if (first.pixel(col, row) === second.pixel(col, row)) continue
        need(
          col >= x0 && col < x1 && row >= y0 && row < y1,
          'pixels changed outside the drawing region on slide ' + slide,
        )
        changedPixels++
      }
    }
    need(changedPixels > 0, 'no visible change in the drawing region on slide ' + slide)
    return { slide, objects, changedPixels, width, height, region: [x0, y0, x1 - x0, y1 - y0] }
  })
}

export function trialBoard(dir, a, b, details = []) {
  need(a.pages.length === b.pages.length, 'use equal page counts for comparison')
  const html = a.pages
    .map((_, i) => {
      const n = i + 1
      const detail = details.find((d) => d.slide === n)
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
              '">' +
              (detail
                ? '<svg viewBox="' +
                  detail.region.join(' ') +
                  '"><image href="' +
                  path +
                  '" width="' +
                  detail.width +
                  '" height="' +
                  detail.height +
                  '"/></svg>'
                : '') +
              '</a>'
            )
          })
          .join('') +
        '</section>' +
        (detail
          ? '<p>' + detail.objects.join(', ') + ' · ' + detail.changedPixels + ' changed pixels</p>'
          : '')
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
  for (const [side, trial] of [
    ['a', a],
    ['b', b],
  ])
    writeFileSync(join(dir, side, 'trial.json'), JSON.stringify(trial, null, 2) + '\n', {
      flag: 'wx',
    })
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
