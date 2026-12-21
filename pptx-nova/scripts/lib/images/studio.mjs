import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { localReport } from './local-edit.mjs'
import { imagePolicy, verifyPictures } from './binding.mjs'
import { assessDeck, deckEvidence, reviewForm } from './deck-review.mjs'
import {
  digest,
  ensure,
  escapeHtml,
  finite,
  hash,
  json,
  positive,
  readBounded,
  regular,
  required,
  save,
  writeExclusive,
} from './common.mjs'
import { bytesOf } from './queue.mjs'
import { chosen, generationHash } from './candidates.mjs'
import { directScenes } from './layout.mjs'
import { contrastNote } from '../review/rendered-contrast.mjs'

function currentDeck(ctx, dir) {
  const { state, route } = ctx
  ensure(route.studio && state.bound, 'Enable studio in config and bind the selected deck first')
  const file = (name) => regular(join(state.bound, name + '.json'))
  const args = {
    content: file('content'),
    lock: file('deck_lock'),
    assets: file('assets_manifest'),
    imageBinding: file('image_binding'),
  }
  const binding = json(args.imageBinding)
  ensure(
    binding.snapshot === state.snapshot &&
      binding.policy &&
      hash(binding.policy) === hash(imagePolicy(ctx)),
    'Stale studio binding',
  )
  const selections = chosen(state.tasks)
  const expected = selections.flatMap((t) =>
    t.actual.map((p) => [p.placementId, t.candidateId, generationHash(t), p.placementHash]),
  )
  ensure(
    hash(expected) ===
      hash(binding.rows.map((r) => [r.placementId, r.candidateId, r.requestHash, r.placementHash])),
    'Stale studio selections',
  )
  const artifacts = {
    candidate: join(dir, 'candidate.pptx'),
    patch: join(dir, 'patch.json'),
    designPlan: join(dir, 'design-plan.json'),
    canonicalManifest: join(dir, 'visual-evidence', 'manifest.json'),
  }
  const summary = json(join(dir, 'create-run-summary.json'))
  const report = verifyPictures(args, artifacts)
  ensure(
    report.binding === summary.imageBinding?.sha256 &&
      hash(report) === hash(json(join(dir, 'image-readback.json'))),
    'Stale Create image evidence',
  )
  for (const row of binding.rows) {
    if (!row.revisionChecks) continue
    const before = bytesOf(ctx.root, row.revisionChecks.beforeHash)
    if (row.revisionChecks.localEdit)
      ensure(
        hash(row.localEditReport) ===
          hash(localReport(row.revisionChecks, before, bytesOf(ctx.root, row.contentHash))),
        'Local edit measurement changed',
      )
  }
  const deck = deckEvidence(artifacts, report, binding.rows)
  // A rejected Create can enter Studio only to diagnose and stage repairs.
  // Finalization still requires a new passing Create and bound review.
  ensure(
    summary.machineGatesPassed ||
      (summary.status === 'failed' && deck.pages.some((p) => p.contrast.length)),
    'Stale Create image evidence',
  )
  ensure(
    deck.manifest === summary.imageBinding.manifest &&
      deck.pages.length === ctx.inputs.content.slides.length,
    'Stale Create manifest',
  )
  const board = directScenes(ctx.inputs, selections)
  for (const [i, p] of deck.pages.entries()) {
    p.warnings = board[i].warnings
    p.scenes = board[i].placements
  }
  return deck
}

const esc = escapeHtml
function slideNum(value) {
  ensure(Number.isSafeInteger(value) && value > 0, 'Invalid slide number')
  return value
}
// Subjects, groups and reference roles can use the same pair of pictures.
// Show each set once, retaining one numbered instruction per form entry.
function continuityPanels(links = [], originals, image) {
  const panels = new Map()
  for (const [index, link] of links.entries()) {
    const { kind, id, role, target, against, checks, allowedChanges } = link
    const key = hash([target, ...against])
    if (!panels.has(key)) panels.set(key, { target, against, lines: [] })
    const label = kind === 'reference' ? role + ' reference ' + id : kind + ' ' + id
    const traits = checks.map((c) => c.trait).join(' / ')
    const vary = allowedChanges.length ? ' · May vary ' + allowedChanges.join(', ') : ''
    panels.get(key).lines.push(esc(index + 1 + '. ' + label + ' · ' + traits + vary))
  }
  return [...panels.values()].map(({ target, against, lines }) => {
    const cells = [...against, target].map((point) => {
      if (!point.slide)
        return (
          '<article>' +
          image(
            originals.get(point.contentHash),
            'Original before revision · ' + point.placementId,
          ) +
          '</article>'
        )
      const label =
        (point === target ? 'Current' : 'Compare') +
        ' · ' +
        point.placementId +
        ' · slide ' +
        point.slide
      return (
        '<article>' +
        image(originals.get(point.contentHash), label) +
        image('slide-' + slideNum(point.slide) + '.png', 'Slide ' + point.slide) +
        '</article>'
      )
    })
    return (
      '<section><h3>' +
      esc(target.placementId) +
      '</h3><p>' +
      lines.join('<br>') +
      '</p><div>' +
      cells.join('') +
      '</div></section>'
    )
  })
}

function localPanels(row, originalFile) {
  const { revisionChecks, contentHash, localEditReport: report } = row
  const { width, height, editable, protected: anchors, tolerancePx } = revisionChecks.localEdit
  const rect = ([x, y, w, h], stroke, dashed = false) =>
    `<rect x="${finite(x, 'box')}" y="${finite(y, 'box')}" width="${finite(w, 'box')}" height="${finite(h, 'box')}" fill="none" stroke="${stroke}" stroke-width="3" vector-effect="non-scaling-stroke" ${dashed ? 'stroke-dasharray="5 3"' : ''}/>`
  const boxes =
    editable.map((b) => rect(b, '#00caff')).join('') +
    anchors.map((b) => rect(b, '#ffbd21')).join('')
  const offsets = (report.tracks ?? []).map(
    ({ dx, dy, status }, i) => `#${i + 1} Δx ${dx} Δy ${dy} px · ${status}`,
  )
  const moved = (report.tracks ?? [])
    .map(({ dx, dy }, i) => {
      const [x, y, w, h] = anchors[i]
      return dx || dy ? rect([x + dx, y + dy, w, h], '#ff3462', true) : ''
    })
    .join('')
  const worst = report.worst
  const tile =
    worst && report.reasons.includes('outside-change') && worst.fraction > 0
      ? rect(
          [worst.x, worst.y, Math.min(64, width - worst.x), Math.min(64, height - worst.y)],
          '#cc66ff',
          true,
        )
      : ''
  function panel(digest, label, overlay) {
    const file = esc(originalFile(digest))
    return `<figure><a class="local" href="${file}"><img src="${file}" alt="">${overlay ? '<svg viewBox="0 0 ' + positive(width, 'width') + ' ' + positive(height, 'height') + '">' + overlay + '</svg>' : ''}</a><figcaption>${esc(label)}</figcaption></figure>`
  }
  return [
    panel(
      revisionChecks.beforeHash,
      row.placementId + ' · Original · Cyan edits · Gold fixed ±' + tolerancePx + ' px',
      boxes,
    ),
    panel(
      contentHash,
      [
        'Replacement',
        report.status,
        ...report.reasons,
        ...offsets,
        moved && 'Dashed red estimate',
        worst && 'Outside ' + (100 * report.outside).toFixed(2) + '%',
        tile && 'Purple marks the most changed tile',
      ]
        .filter(Boolean)
        .join(' · '),
      report.tracks ? boxes + moved + tile : '',
    ),
  ]
}

function exportDeck(ctx, out, deck, prior, pending) {
  mkdirSync(out, { mode: 0o700 })
  const write = (name, bytes) => writeExclusive(out, name, bytes)
  const image = (file, label) =>
    '<figure><a href="' +
    esc(file) +
    '"><img src="' +
    esc(file) +
    '" alt=""></a><figcaption>' +
    esc(label) +
    '</figcaption></figure>'
  const form = reviewForm(deck)
  if (pending?.evidence === deck.evidence && !pending.review.continuity && form.continuity)
    Object.assign(form, pending.review)
  const originals = new Map()
  const shots = [],
    sections = []
  function originalFile(contentHash) {
    if (originals.has(contentHash)) return originals.get(contentHash)
    const bytes = bytesOf(ctx.root, contentHash)
    const file = contentHash + '.' + (bytes[0] === 137 ? 'png' : 'jpeg')
    write(file, bytes)
    originals.set(contentHash, file)
    return file
  }
  function render(page, prefix) {
    ensure(['slide', 'before'].includes(prefix), 'Invalid preview prefix')
    const file = prefix + '-' + slideNum(page.slide) + '.png'
    const bytes = readBounded(regular(page.path))
    ensure(digest(bytes) === page.png, 'Stale page PNG')
    write(file, bytes)
    return file
  }
  for (const page of deck.pages) {
    const { rows } = page
    const slide = slideNum(page.slide)
    const file = render(page, 'slide')
    shots.push('<a href="#s' + slide + '"><img src="' + esc(file) + '" alt="">' + slide + '</a>')
    const panels = []
    const before = prior?.pages.find((p) => p.slide === slide)
    if (before)
      panels.push(
        image(
          render(before, 'before'),
          before.png === page.png ? 'Before · unchanged' : 'Before · changed',
        ),
      )
    panels.push(image(file, 'Current page'))
    for (const r of rows) {
      const original = originalFile(r.contentHash)
      if (r.revisionChecks?.localEdit) panels.push(...localPanels(r, originalFile))
      if (r.revisionChecks) originalFile(r.revisionChecks.beforeHash)
      panels.push(
        image(
          original,
          r.placementId +
            ' · ' +
            r.layoutId +
            ' · ' +
            Math.round(r.ppi) +
            ' PPI · ' +
            Math.round(100 * r.cropped) +
            '% cropped',
        ),
      )
    }
    const notes = rows.map((r) =>
      [
        r.continuityGroup,
        r.shot,
        r.viewpoint,
        r.palette &&
          'Deck palette · ' +
            r.palette.name +
            ' · Image · ' +
            (r.palette.sample?.family ?? 'unmeasured'),
        ...(r.palette?.warnings ?? []),
        ...(r.subjects ?? []).map(
          (s) =>
            s.id +
            ' · Keep ' +
            s.invariants.join(', ') +
            ' · May vary ' +
            (s.allowedChanges ?? []).join(', '),
        ),
      ]
        .filter(Boolean)
        .join(' / '),
    )
    for (const s of page.scenes) {
      notes.push(
        [
          s.id,
          s.purpose,
          s.revisionGoal && 'Verify requested change: ' + s.revisionGoal,
          s.caption,
          s.previousInGroup && 'Compare with ' + s.previousInGroup,
          s.echoOf && 'Echo of ' + s.echoOf,
          ...s.advice,
        ]
          .filter(Boolean)
          .join(' · '),
      )
    }
    const previousIssues = (prior?.diagnostics ?? [])
      .filter((d) => d.slide === slide && d.disposition === 'repair')
      .map((d) => 'Previous ' + d.severity + ' · ' + d.code + ' · ' + d.observation)
    const title = ctx.inputs.content.slides[slide - 1].data?.title
    notes.push(...page.contrast.map(contrastNote))
    sections.push(
      '<section id="s' +
        slide +
        '"><h2>Slide ' +
        slide +
        (typeof title === 'string' ? ' · ' + esc(title) : '') +
        '</h2><div>' +
        panels.join('') +
        '</div><p>' +
        [...previousIssues, ...notes, ...page.warnings].map(esc).join('<br>') +
        '</p></section>',
    )
  }
  const comparisons = continuityPanels(form.continuity, originals, image)
  const media = deck.media
  const notices = [...media.violations, ...media.warnings].map(
    (w) => '<li>' + esc([w.code, w.name, w.original].filter(Boolean).join(' · ')) + '</li>',
  )
  write(
    'index.html',
    `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self'; style-src 'unsafe-inline'"><meta name="viewport" content="width=device-width">
<title>Nova · Deck review</title><style>body{font:16px/1.5 system-ui;background:#f4f5f6;color:#192839;margin:3vw}nav,div{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}nav{grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}figure{margin:0}.local{display:block;position:relative}.local img{aspect-ratio:auto}.local svg{position:absolute;inset:0;width:100%;height:100%}img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#e2e5e7}section{background:white;padding:1.2rem;margin:2rem 0}h2{margin-top:0}a{color:#036765}li,p,h3,figcaption{overflow-wrap:anywhere}</style>
<h1>Deck review</h1><p>${deck.pages.length} slides · ${media.files.length} media parts · ${finite(media.totalBytes, 'media bytes')} media bytes · ${finite(media.packageBytes, 'package bytes')} PPTX bytes</p>
<nav>${shots.join('')}</nav><p>Inspect each original and slide at full size. For every picture, describe how the visible action supports the title, claim and caption. Recheck after edits. Compare recurring subjects, lighting, palette, framing, rhythm and text legibility.</p>
<ul>${notices.join('')}</ul>${comparisons.length ? '<h2>Cross-page continuity</h2><p>Compare originals above their rendered slides. For each trait record match, drift, obscured or uncertain and explain the visible evidence.</p>' + comparisons.join('') : ''}${sections.join('')}`,
  )
  save(out, 'deck-review.json', form)
  save(out, 'diagnostics.json', { ...deck, previous: prior?.evidence, repairs: ctx.state.repairs })
}

function archive(ctx, id) {
  ensure(/^[a-f0-9]{64}$/.test(id), 'Invalid review key')
  const data = json(regular(join(ctx.root, 'deck-' + id + '.json')))
  ensure(hash(data) === id, 'Changed deck history')
  return data
}

export function repairSource(ctx) {
  const ref = ctx.state.deckReview
  ensure(ref, 'Apply a deck review before repair')
  const saved = archive(ctx, ref.digest)
  const deck = currentDeck(ctx, ref.createDir)
  ensure(
    saved.evidence === deck.evidence &&
      hash(saved.review) === hash(json(join(ref.createDir, 'image-deck-review.json'))),
    'Stale repair review',
  )
  if (!saved.review.continuity && reviewForm(deck).continuity)
    throw Error('Export Studio again and complete the missing continuity checks before repair')
  return { ...assessDeck(deck, saved.review), deck }
}

export function studio(ctx, a) {
  ensure(!!a.export !== !!a.apply, 'Choose --export or --apply')
  const dir = resolve(required(a['create-dir'], '--create-dir'))
  const deck = currentDeck(ctx, dir)
  const priorId = ctx.state.repairs?.at(-1)?.before
  const prior = priorId && archive(ctx, priorId)
  const pending =
    ctx.state.deckReview?.status === 'needs-repair'
      ? archive(ctx, ctx.state.deckReview.digest)
      : null
  if (a.export) {
    const out = resolve(a.export)
    exportDeck(ctx, out, deck, prior, pending)
    return { status: 'waiting-deck-review', out, evidence: deck.evidence, media: deck.media }
  }
  const review = json(regular(resolve(a.apply)))
  const result = assessDeck(deck, review)
  if (pending) {
    // An older unresolved form may gain the new comparisons only.
    const original = pending.review.continuity ? review : { ...review, continuity: undefined }
    ensure(
      pending.evidence === deck.evidence && hash(pending.review) === hash(original),
      'Repair unresolved findings before replacing this review',
    )
  }
  const archiveData = { ...deck, review, ...result }
  const id = hash(archiveData)
  save(ctx.root, 'deck-' + id + '.json', archiveData)
  save(dir, 'image-deck-review.json', review)
  save(dir, 'image-deck-decision.json', { reviewHash: hash(review), ...result })
  ctx.state.deckReview = { createDir: dir, digest: id, status: result.status }
  ctx.persist()
  return { ...result, evidence: deck.evidence, previous: prior?.evidence, media: deck.media }
}
