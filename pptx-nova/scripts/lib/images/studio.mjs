import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { imagePolicy, verifyPictures } from './binding.mjs'
import { assessDeck, deckEvidence, reviewForm } from './deck-review.mjs'
import { digest, ensure, hash, json, readBounded, regular, required, save } from './common.mjs'
import { bytesOf } from './queue.mjs'
import { chosen, generationHash } from './candidates.mjs'
import { directScenes } from './layout.mjs'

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
    summary.machineGatesPassed &&
      report.binding === summary.imageBinding?.sha256 &&
      hash(report) === hash(json(join(dir, 'image-readback.json'))),
    'Stale Create image evidence',
  )
  const deck = deckEvidence(artifacts, report, binding.rows)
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

const esc = (s) =>
  String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
function exportDeck(ctx, out, deck, prior) {
  mkdirSync(out, { mode: 0o700 })
  const write = (name, bytes) => writeFileSync(join(out, name), bytes, { flag: 'wx', mode: 0o600 })
  const image = (file, label) =>
    '<figure><a href="' +
    file +
    '"><img src="' +
    file +
    '" alt=""></a><figcaption>' +
    esc(label) +
    '</figcaption></figure>'
  const shots = [],
    sections = [],
    written = new Set()
  function render(page, prefix) {
    const file = prefix + '-' + page.slide + '.png'
    const bytes = readBounded(regular(page.path))
    ensure(digest(bytes) === page.png, 'Stale page PNG')
    write(file, bytes)
    return file
  }
  for (const page of deck.pages) {
    const { slide, rows } = page
    const file = render(page, 'slide')
    shots.push('<a href="#s' + slide + '"><img src="' + file + '" alt="">' + slide + '</a>')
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
      const bytes = bytesOf(ctx.root, r.contentHash)
      const original = r.contentHash + '.' + (bytes[0] === 137 ? 'png' : 'jpeg')
      if (!written.has(original)) write(original, bytes)
      written.add(original)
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
  const media = deck.media
  const notices = [...media.violations, ...media.warnings].map(
    (w) => '<li>' + esc([w.code, w.name, w.original].filter(Boolean).join(' · ')) + '</li>',
  )
  write(
    'index.html',
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Nova · Deck review</title><style>body{font:16px/1.5 system-ui;background:#f4f5f6;color:#192839;margin:3vw}nav,div{display:grid;gap:1rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,380px),1fr))}nav{grid-template-columns:repeat(auto-fill,minmax(160px,1fr))}figure{margin:0}img{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#e2e5e7}section{background:white;padding:1.2rem;margin:2rem 0}h2{margin-top:0}a{color:#036765}li,p{overflow-wrap:anywhere}</style>
<h1>Deck review</h1><p>${deck.pages.length} slides · ${media.files.length} media parts · ${media.totalBytes} media bytes · ${media.packageBytes} PPTX bytes</p>
<nav>${shots.join('')}</nav><p>Inspect each original and slide at full size. For every picture, describe how the visible action supports the title, claim and caption. Recheck after edits. Compare recurring subjects, lighting, palette, framing, rhythm and text legibility.</p>
<ul>${notices.join('')}</ul>${sections.join('')}`,
  )
  save(out, 'deck-review.json', reviewForm(deck))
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
  return { ...assessDeck(deck, saved.review), deck }
}

export function studio(ctx, a) {
  ensure(!!a.export !== !!a.apply, 'Choose --export or --apply')
  const dir = resolve(required(a['create-dir'], '--create-dir'))
  const deck = currentDeck(ctx, dir)
  const priorId = ctx.state.repairs?.at(-1)?.before
  const prior = priorId && archive(ctx, priorId)
  if (a.export) {
    const out = resolve(a.export)
    exportDeck(ctx, out, deck, prior)
    return { status: 'waiting-deck-review', out, evidence: deck.evidence, media: deck.media }
  }
  const review = json(regular(resolve(a.apply)))
  const result = assessDeck(deck, review)
  if (ctx.state.deckReview?.status === 'needs-repair') {
    const previous = archive(ctx, ctx.state.deckReview.digest)
    ensure(
      previous.evidence === deck.evidence && hash(previous.review) === hash(review),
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
