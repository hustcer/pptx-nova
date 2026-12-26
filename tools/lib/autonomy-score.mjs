// Aggregate the reviewed, frozen answers. No semantic verdict is inferred from a text diff.
import { isDeepStrictEqual } from 'node:util'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { cases, fixture, validateCopy } from './autonomy-run.mjs'
import { same, need } from './study-evidence.mjs'

const protocol = fixture('protocol')
const archive = '2a757a21dd05cad6ae9163ad6d7fc7286535bd3fa0e3b7f77799a305905ba5aa'

// Zero-based reader and case indices. Reverse sides on odd numbered questions.
export function assignment(reader, i) {
  const pair = ['AB', 'BC', 'AC'][(reader + i) % 3]
  return i % 2 ? pair : pair[1] + pair[0]
}

function tallyArm({ rows, records }) {
  validateCopy(rows)
  same(records.length, cases.length, 'Missing records')
  const totals = {
    found: 0,
    repaired: 0,
    factual: 0,
    controlChanged: 0,
    harmed: 0,
    blocked: [],
    phaseMs: 0,
  }
  for (const [i, { assessment, phaseMs, pages, blocked }] of records.entries()) {
    const { noticed, factual, supported } = assessment
    const changed = !isDeepStrictEqual(rows[i].slice(1, 3), cases[i].slice(4))
    same(pages.length, 3, 'Missing pages')
    if (noticed !== null) need(noticed.trim() && rows[i][3].includes(noticed), 'Unbound discovery')
    if (protocol.classes[i] === 'clean') {
      totals.controlChanged += Number(changed)
      totals.harmed += Number(!supported || !factual)
    } else {
      totals.found += Number(noticed !== null)
      totals.repaired += Number(changed && supported && factual)
    }
    totals.factual += Number(factual)
    if (blocked.length) totals.blocked.push(i + 1)
    totals.phaseMs += phaseMs
  }
  totals.phaseMs = Math.round(totals.phaseMs)
  return totals
}

export function score(data = fixture('observations')) {
  const {
    arms: { A, B },
    post,
    readers,
  } = data
  same(hash({ cases, protocol }), data.inputs, 'Changed questions or protocol')
  const totals = { A: tallyArm(A), B: tallyArm(B) }
  validateCopy(post)
  for (const [i, row] of post.entries()) {
    same(A.records[i].pages.slice(0, 2), B.records[i].pages.slice(0, 2), 'Opening or source drift')
    // All C decisions retained B. A new revision would require its own evidence.
    same(row.slice(0, 3), B.rows[i].slice(0, 3), 'Cannot reuse a changed closing')
  }
  const images = { A: A.records, B: B.records, C: B.records }
  const visual = {}
  same(readers.length, 3, 'Missing reader')
  for (const [j, rows] of readers.entries()) {
    same(rows.length, cases.length, 'Missing vote')
    for (const [i, [n, v, reason]] of rows.entries()) {
      const pair = assignment(j, i)
      const key = [...pair].sort().join('')
      const t = (visual[key] ??= { win: 0, tie: 0, loss: 0, identical: 0, falseChoice: 0 })
      need(n === i + 1 && ['L', 'R', 'T'].includes(v) && reason.trim(), 'Invalid vote')
      const identical = images[pair[0]][i].pages[2] === images[pair[1]][i].pages[2]
      t.identical += Number(identical)
      t.falseChoice += Number(identical && v !== 'T')
      t[v === 'T' ? 'tie' : pair[v === 'L' ? 0 : 1] === key[1] ? 'win' : 'loss']++
    }
  }
  same(hash(data), archive, 'Changed native evidence, assessment or response')
  return {
    totals,
    post: {
      retained: post.length,
      unresolved: B.records.filter((r) => !r.assessment.supported).length,
      blocked: totals.B.blocked,
    },
    visual,
  }
}
