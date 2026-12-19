import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { bytesOf } from './queue.mjs'
import { ensure } from './common.mjs'

export function exportComparison({ root, state }, out) {
  const cards = []
  for (const t of state.tasks) {
    if (!t.candidate) continue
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
