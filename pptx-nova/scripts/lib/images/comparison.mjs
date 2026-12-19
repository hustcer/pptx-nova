import { localReport } from './local-edit.mjs'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { originalInput } from './dependencies.mjs'
import { bytesOf } from './queue.mjs'
import { ensure } from './common.mjs'
const escape = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function details(t) {
  const rows = [
    t.purpose,
    ...t.placements.flatMap((p) =>
      p.revisionGoal ? ['Verify requested change: ' + p.revisionGoal] : [],
    ),
  ]
  if (t.anchor) rows.push('Reference source')
  for (const { scene, revisionChecks } of t.placements) {
    if (scene) {
      rows.push(
        'Keep scene · ' +
          [...scene.landmarks, ...scene.relations, ...(scene.lighting ?? [])].join(' / '),
      )
      if (scene.allowedChanges?.length) rows.push('May vary · ' + scene.allowedChanges.join(' / '))
    }
    if (revisionChecks)
      rows.push(
        'Change · ' + revisionChecks.change.join(' / '),
        'Preserve · ' + revisionChecks.preserve.join(' / '),
      )
    if (revisionChecks?.allowedChanges?.length)
      rows.push('May vary · ' + revisionChecks.allowedChanges.join(' / '))
  }
  for (const r of t.references ?? []) rows.push(r.role + ' ← ' + r.taskId)
  for (const p of t.placements)
    rows.push(
      ['Slide ' + (p.index + 1), p.continuityGroup, p.shot, p.viewpoint]
        .filter(Boolean)
        .join(' · '),
    )
  for (const subject of t.placements[0].subjects ?? []) {
    rows.push(subject.id + ' · Keep ' + subject.invariants.join(', '))
    if (subject.allowedChanges) rows.push('May vary · ' + subject.allowedChanges.join(', '))
  }
  return rows.map(escape).join('<br>')
}

// Display each measured window including off-center crops. The canonical slide
// remains the authority for native text, effects and final occlusion.
function windowPreview(name, p, slide, result) {
  const { x, y, w, h, crop = {} } = p.fit
  const { left = 0, right = 0, top = 0, bottom = 0 } = crop
  const [fx, fy, fw, fh] = p.frame
  const sw = w / (1 - left - right),
    sh = h / (1 - top - bottom)
  const rect = (a, b, c, d) =>
    'left:' +
    (100 * (a - fx)) / fw +
    '%;top:' +
    (100 * (b - fy)) / fh +
    '%;width:' +
    (100 * c) / fw +
    '%;height:' +
    (100 * d) / fh +
    '%'
  const marks = (result?.before ?? [])
    .map(
      ({ rect: [u, v, a, b], passed }) =>
        '<i style="' +
        rect(x + (u - left) * sw, y + (v - top) * sh, a * sw, b * sh) +
        ';border:3px solid ' +
        (passed ? '#00bf8f' : '#ff5833') +
        ';box-sizing:border-box"></i>',
    )
    .join('')
  const scrim = p.scrim
  const background =
    scrim?.direction === 'gradient'
      ? ';background:linear-gradient(to ' +
        (scrim.angle ? 'left' : 'right') +
        ', ' +
        scrim.stops
          .map(
            (s) =>
              '#' +
              scrim.color +
              Math.round(s.alpha * 255)
                .toString(16)
                .padStart(2, '0') +
              ' ' +
              s.position * 100 +
              '%',
          )
          .join(', ') +
        ')'
      : ''
  const mask = scrim ? '<span style="' + rect(...scrim.frame) + background + '"></span>' : ''
  const labels = [
    result?.decision,
    result?.action,
    result?.plan,
    result?.reason,
    p.placementId,
    p.layoutId,
    slide.data?.title,
    p.captionText,
    Math.round(p.cropped * 100) + '% cropped',
    Math.round(p.ppi) + ' PPI',
  ]
  return (
    '<div class="window" style="aspect-ratio:' +
    fw +
    '/' +
    fh +
    '"><img alt="" src="' +
    name +
    '" style="' +
    rect(x - left * sw, y - top * sh, sw, sh) +
    '">' +
    mask +
    marks +
    '</div><p>' +
    escape(labels.filter(Boolean).join(' · ')) +
    (result
      ? '<br>' +
        escape(
          result.before
            .map(
              (b, i) =>
                (result.regions?.[i]?.label ?? 'Box ' + (i + 1)) +
                ' · ' +
                Math.round(b.retention * 100) +
                '% retained' +
                (b.occluded ? ' · title overlap' : ''),
            )
            .join(' / '),
        )
      : '') +
    (result?.proposed
      ? '</p><strong>Proposed · check before applying</strong>' +
        windowPreview(name, result.proposed, slide, { before: result.after }) +
        '<p>'
      : '') +
    '</p>' +
    (result?.options?.length
      ? '<details><summary>Compare safe windows · ' +
        escape(result.recommended.layoutId) +
        ' preferred</summary>' +
        result.options
          .map((q) =>
            windowPreview(name, q, slide, { before: q.coverage, regions: result.regions }),
          )
          .join('') +
        '</details>'
      : '')
  )
}
function original(name, t, framing) {
  const suggestion = t.actual.map((p) => framing.get(p)?.suggestion).find(Boolean)
  const measured = t.actual.flatMap((p) =>
    (framing.get(p)?.regions ?? []).map((r) => ({ ...r, placement: p.placementId })),
  )
  const img = '<img alt="" src="' + name + '">'
  if (!suggestion && !measured.length) return img
  const marks = (suggestion?.regions ?? measured.map((r) => r.rect))
    .map(
      ([x, y, w, h]) =>
        '<i style="left:' +
        100 * x +
        '%;top:' +
        100 * y +
        '%;width:' +
        100 * w +
        '%;height:' +
        100 * h +
        '%"></i>',
    )
    .join('')
  const legend = suggestion
    ? ['Subject proposal', suggestion.method, suggestion.confidence, suggestion.reason]
    : ['Reviewed regions', ...measured.map((r) => r.placement + ' / ' + r.label)]
  return (
    '<div class="source">' +
    img +
    marks +
    '</div><p>' +
    escape(legend.filter(Boolean).join(' · ')) +
    '</p>'
  )
}
function paletteSummary(art) {
  const swatches = art.swatches
    .map((hex) => '<b style="background:#' + hex + ';padding:0 1em;border:1px solid #999"></b>')
    .join(' ')
  const warnings = (art.pictures ?? []).flatMap((p) =>
    p.warnings.map((w) => escape(p.placementId + ' · ' + w)),
  )
  const count =
    art.mode === 'images'
      ? ' · ' +
        art.distinctImages +
        '/' +
        art.selectedImages +
        ' selected originals sampled · ' +
        (art.majority ?? 'no majority')
      : ''
  return (
    '<section style="grid-column:1/-1"><h2>' +
    escape(art.intent) +
    ' · ' +
    escape(art.suggested) +
    (art.pinned ? ' (locked)' : ' (suggested)') +
    ' ' +
    swatches +
    count +
    '</h2>' +
    warnings.join('<br>') +
    '</section>'
  )
}
function directionSummary({ art, ranking, sequence }) {
  const pages = sequence
    .map(
      (page) =>
        '<li>' +
        escape(
          [
            page.current,
            page.tone,
            ...page.pictures.map(
              (p) =>
                p.layout + ' · ' + p.side + ' · ' + Math.round(100 * p.area) + '% · ' + p.action,
            ),
            ...page.warnings,
          ].join(' / '),
        ) +
        '</li>',
    )
    .join('')
  const variants = ranking
    .map(({ task, ranked }) =>
      escape(
        task +
          ' · ' +
          (ranked.map((r) => r.candidateId.slice(0, 12)).join(' → ') || 'No complete fit'),
      ),
    )
    .join('<br>')
  return (
    paletteSummary(art) +
    '<section style="grid-column:1/-1"><ol>' +
    pages +
    '</ol><h3>Current windows by task · best fit first</h3>' +
    variants +
    '<p>Geometry only. Check meaning and rights. Apply one proposal, then measure the new snapshot.</p></section>'
  )
}
export function exportComparison({ root, state, inputs }, out, framing, direction) {
  const cards = []
  const selected = new Map(state.tasks.filter((t) => t.status === 'selected').map((t) => [t.id, t]))
  const filename = (t) => t.id + '-' + t.candidateId + '.' + t.candidate.format
  const guidance = direction?.art
    ? 'Yellow outlines show the reviewed regions on the original.'
    : direction
      ? 'Copy scenes.json and mark every important region on the original. Yellow pixel estimates are optional hints.'
      : 'Dashed yellow marks a proposed subject. Review or correct it in framing.json.'
  for (const t of [...state.tasks].sort((a, b) => a.placements[0].index - b.placements[0].index)) {
    if (!t.candidate || t.waitingFor) continue
    const { contentHash, format } = t.candidate
    ensure(
      ['jpeg', 'png'].includes(format) && /^[a-f0-9]{64}$/.test(t.candidateId),
      'Invalid candidate',
    )
    const name = filename(t)
    const references = (t.references ?? []).map(({ taskId, role }, i) => {
      const anchor = selected.get(taskId)
      ensure(
        anchor?.candidate &&
          !anchor.waitingFor &&
          anchor.candidate.contentHash === t.referenceInputs[i].contentHash,
        'Stale comparison reference',
      )
      return (
        '<a href="' +
        filename(anchor) +
        '"><img style="height:18vh" src="' +
        filename(anchor) +
        '" alt="' +
        role +
        ' reference">' +
        role +
        ' ← ' +
        taskId +
        '</a>'
      )
    })
    const before = originalInput(t)
    if (before) {
      const file = name + '-before.' + before.format
      writeFileSync(join(out, file), bytesOf(root, before.contentHash), { flag: 'wx', mode: 0o600 })
      references.push(
        `<a href="${file}"><img style="height:18vh" src="${file}" alt="Original">${before.role} ← original</a>`,
      )
    }
    const bytes = bytesOf(root, contentHash)
    const checks = t.placements[0].revisionChecks
    if (checks?.localEdit) {
      const report = localReport(checks, bytesOf(root, checks.beforeHash), bytes)
      references.push(
        '<p>Local edit · ' +
          escape(
            [
              report.status,
              ...report.reasons,
              ...(report.tracks ?? []).map((t) => 'Δx ' + t.dx + ' Δy ' + t.dy + ' px'),
            ].join(' · '),
          ) +
          '</p>',
      )
    }
    writeFileSync(join(out, name), bytes, { flag: 'wx', mode: 0o600 })
    cards.push(
      '<figure>' +
        original(name, t, framing) +
        references.join('') +
        t.actual
          .map((p) => windowPreview(name, p, inputs.content.slides[p.index], framing.get(p)))
          .join('') +
        '<figcaption>' +
        t.id +
        ' · v' +
        t.request.variant +
        ' · ' +
        t.status +
        '<br>' +
        details(t) +
        '<br>' +
        t.candidateId +
        '</figcaption></figure>',
    )
  }
  writeFileSync(
    join(out, 'compare.html'),
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'"><title>Image review</title><style>body{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));font:14px monospace}img{width:100%;height:45vh;object-fit:contain}figure{overflow-wrap:anywhere}.source{position:relative}.source img{height:auto;display:block}.source i{position:absolute;box-sizing:border-box;border:3px dashed #ffd83c;box-shadow:inset 0 0 0 1px #111}.window{position:relative;overflow:hidden;background:#eee;margin-top:1em}.window>*{position:absolute;object-fit:fill}.window span{background:#333}</style><header style="grid-column:1/-1">Original and fitted windows · Check the subject, action, title and caption. Gray blocks mark title plates. Green outlines mark retained boxes, orange marks clipping or title overlap. ' +
      guidance +
      ' Verify the final slide in Create.</header>' +
      (direction?.art ? directionSummary(direction) : '') +
      (direction?.palette ? paletteSummary(direction.palette) : '') +
      cards.join(''),
    { flag: 'wx', mode: 0o600 },
  )
}
