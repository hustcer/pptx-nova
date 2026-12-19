import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bytesOf } from './queue.mjs'
import { ensure } from './common.mjs'
const escape = (text) =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')

function details(t) {
  const rows = [t.purpose]
  if (t.anchor) rows.push('Reference source')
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

export function exportComparison({ root, state }, out) {
  const cards = []
  for (const t of [...state.tasks].sort((a, b) => a.placements[0].index - b.placements[0].index)) {
    if (!t.candidate || t.waitingFor) continue
    const { contentHash, format } = t.candidate
    ensure(
      ['jpeg', 'png'].includes(format) && /^[a-f0-9]{64}$/.test(t.candidateId),
      'Invalid candidate',
    )
    const name = t.id + '-' + t.candidateId + '.' + format
    writeFileSync(join(out, name), bytesOf(root, contentHash), { flag: 'wx', mode: 0o600 })
    cards.push(
      '<figure><img alt="" src="' +
        name +
        '"><figcaption>' +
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
    '<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; img-src \'self\'; style-src \'unsafe-inline\'"><title>Image review</title><style>body{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));font:14px monospace}img{width:100%;height:45vh;object-fit:contain}figure{overflow-wrap:anywhere}</style>' +
      cards.join(''),
    { flag: 'wx', mode: 0o600 },
  )
}
