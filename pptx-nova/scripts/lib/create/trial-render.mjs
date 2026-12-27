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
    const order = left.map((item) => item.id)
    const next = right.map((item) => item.id)
    if (hash(order) !== hash(next)) {
      // A stacking study can only permute complete, uniquely identified subjects.
      for (const items of [left, right]) {
        const seen = new Set()
        for (const { id, restsOn } of items) {
          need(
            !seen.has(id) && (!restsOn || seen.has(restsOn)),
            'Hold content and keep supports behind their subjects',
          )
          seen.add(id)
        }
      }
      const objects = order.filter((id, i) => next[i] !== id)
      changes.push({ slide: index + 1, objects, stacking: { a: order, b: next } })
    } else {
      const objects = left.filter((item, i) => hash(item) !== hash(right[i]))
      changes.push({ slide: index + 1, objects: objects.map((item) => item.id) })
    }
  }
  const stacking = changes.some((change) => change.stacking)
  const source = (content, lock) => {
    const copy = structuredClone(content)
    for (const page of copy.slides) {
      if (!changes.length) delete page.layoutId
      else if (stacking && Array.isArray(page.data?.artwork)) {
        page.data.artwork.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
      } else if (Array.isArray(page.data?.artwork)) {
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
    'Hold content, kit and review conditions fixed. Compare layout, contour geometry and tones, or stacking order separately.',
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
    ...(summary.artworkReadback ? { artworkReadback: summary.artworkReadback } : {}),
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

// Center the same-size crops on each version's actual feet. A changed
// foreground can hide even a subject that did not itself move.
function contactViews(a, b, width, height, size) {
  const sx = width / Number(size.wEmu)
  const sy = height / Number(size.hEmu)
  const byId = new Map(b.contacts.map((c) => [c.id, c]))
  need(a.contacts.length === byId.size, 'support count changed')
  return a.contacts.map((first) => {
    const second = byId.get(first.id)
    need(second?.restsOn === first.restsOn, 'support changed for ' + first.id)
    const span = Math.max(...[first, second].map((c) => (c.rightEmu - c.leftEmu) * sx))
    const w = Math.min(width, Math.ceil(Math.max(width / 16, span + width / 30)))
    const h = Math.min(height, Math.ceil(Math.max(height / 14, w / 4)))
    const crop = (c) => [
      Math.max(0, Math.min(width - w, Math.round(((c.leftEmu + c.rightEmu) * sx - w) / 2))),
      Math.max(0, Math.min(height - h, Math.round(c.bottomEmu * sy - h / 2))),
      w,
      h,
    ]
    return { id: first.id, restsOn: first.restsOn, a: crop(first), b: crop(second) }
  })
}

// Check the two emitted patches as well as the authoring inputs. Auto layout,
// font fitting or a moved anchor can otherwise change unrelated objects.
export function compareArtwork(dir, changes, a, b) {
  if (!changes.length) return []
  const names = new Set()
  for (const { slide, objects, stacking } of changes)
    for (const id of stacking?.a ?? objects) {
      names.add('S' + (slide - 1) + '_Art_' + id)
      names.add('S' + (slide - 1) + '_ArtLabel_' + id)
    }
  const stackingOnly = changes.some((change) => change.stacking)
  const fixed = (side, trial) => {
    const patch = join(dir, side, 'patch.json')
    need(fileSha256(patch) === trial.patch, 'patch drift in trial ' + side)
    for (const [i, page] of trial.pages.entries())
      need(
        fileSha256(join(dir, side, 'gallery', image(i + 1))) === page.sha,
        'preview drift in trial ' + side + ' on slide ' + (i + 1),
      )
    const ops = read(patch).ops
    const name = (op) => op.name ?? op.shape?.name
    if (!stackingOnly) return ops.filter((op) => !names.has(name(op)))
    // Keep each subject's operations intact, including style and text edits.
    // Retain creation slots so a contour cannot cross a label or a native table.
    const subjects = new Map([...names].map((id) => [id, []]))
    const outside = []
    for (const op of ops) {
      const subject = subjects.get(name(op))
      if (!subject) outside.push(op)
      else {
        subject.push(op)
        if (op.op.startsWith('add-')) outside.push({ artwork: op.op, slide: op.slide })
      }
    }
    return { outside, subjects: [...subjects] }
  }
  need(hash(fixed('a', a)) === hash(fixed('b', b)), 'objects outside the declared artwork changed')
  const plans = ['a', 'b'].map((side) => read(join(dir, side, 'design-plan.json')))
  const size = read(join(dir, 'a', 'design-inspect.json')).presentation.slideSize
  for (const [i, page] of a.pages.entries()) {
    if (!changes.some((change) => change.slide === i + 1))
      need(page.sha === b.pages[i].sha, 'unrelated page changed on slide ' + (i + 1))
  }
  return changes.map(({ slide, objects, stacking }) => {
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
    const [pageA, pageB] = [a, b].map((trial) =>
      trial.artworkReadback?.find((p) => p.slide === slide),
    )
    need(pageA && pageB, 'missing native artwork readback on slide ' + slide)
    need(
      stacking
        ? hash(stacking) === hash({ a: pageA.order, b: pageB.order })
        : hash(pageA.order) === hash(pageB.order),
      'unexpected stacking order on slide ' + slide,
    )
    const contacts = contactViews(pageA, pageB, width, height, size)
    return {
      slide,
      objects,
      ...(stacking ? { stacking } : {}),
      contacts,
      changedPixels,
      width,
      height,
      region: [x0, y0, x1 - x0, y1 - y0],
    }
  })
}

function drawingDetail(detail, side, path) {
  if (!detail) return ''
  const crop = (box) =>
    `<svg viewBox="${box.join(' ')}"><image href="${path}" width="${detail.width}" height="${detail.height}"/></svg>`
  const order = detail.stacking
    ? '<p>Back to front · ' + detail.stacking[side].join(' → ') + '</p>'
    : ''
  const contacts = detail.contacts.map(
    (c) =>
      '<figure><figcaption>' +
      c.id +
      ' on ' +
      c.restsOn +
      '</figcaption>' +
      crop(c[side]) +
      '</figure>',
  )
  return crop(detail.region) + order + '<div>' + contacts.join('') + '</div>'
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
              drawingDetail(detail, id, path) +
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
    '<!doctype html><meta charset="utf-8"><title>Create trials</title><style>body{font:16px system-ui;background:#eee;padding:2vw}section{display:flex;gap:1vw}a{width:49%;color:inherit;text-decoration:none;overflow-wrap:anywhere}img,svg{display:block;width:100%;margin:8px 0}div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(210px,100%),1fr));gap:12px}figure{margin:0;max-width:380px}</style><h1>Selection only · rebuild before delivery</h1>' +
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
    need(Object.hasOwn(selected, k) && hash(v) === hash(selected[k]), 'rebuild changed ' + k)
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
