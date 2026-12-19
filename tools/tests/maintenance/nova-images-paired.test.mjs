import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { json, hash, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { score, decisions, protocol, validateLedger } from '../../nova-images-paired.mjs'

function sample() {
  const frozen = protocol()
  const ledger = []
  const images = {}
  for (const [i, c] of frozen.cases.entries())
    for (const mode of ['anchor', 'ref', 'text']) {
      const n = i + '-' + mode
      images[n] = digest(n)
      ledger.push(
        {
          n,
          start: '2026-12-19 12:00:12 UTC',
          prompt: c.prompts[Number(mode !== 'anchor')],
          ref: mode === 'ref' ? images[i + '-anchor'] : null,
        },
        { n, end: '2026-12-19 12:00:12 UTC', sha: images[n] },
      )
    }
  return { frozen, ledger, images }
}
test('paired generation rejects drift in treatment, prompt, image count and missing receipts', () => {
  const { frozen, ledger, images } = sample()
  assert.equal(frozen.cases.length, 9)
  assert.deepEqual(validateLedger(frozen, ledger), images)
  assert.throws(() => validateLedger(frozen, ledger.slice(1)), /count/)
  for (const [index, fields] of [
    [2, { ref: images['1-anchor'] }],
    [4, { ref: images['0-anchor'] }],
    [4, { prompt: 'extra' }],
    [1, { sha: '' }],
    [1, { end: 'bad' }],
    [2, { start: '2026-12-19 12:00:01 UTC' }],
  ]) {
    const copy = structuredClone(ledger)
    Object.assign(copy[index], fields)
    assert.throws(() => validateLedger(frozen, copy))
  }
})
test('complete individual votes precede majority and side decoding', () => {
  const rows = [{ id: 'a' }]
  const ballots = ['a', 'b', 'c'].map((reviewer, i) => ({
    reviewer,
    binding: hash(rows),
    votes: [
      {
        id: 'a',
        left: { checks: [i !== 0, i !== 1, i !== 2, true], observation: 'Evidence' },
        right: { checks: [true, true, true, i !== 2], observation: 'Evidence' },
      },
    ],
  }))
  assert.deepEqual(decisions(rows, ballots)[0].counts, [
    [2, 2, 2, 3, 0],
    [3, 3, 3, 2, 2],
  ])
  assert.throws(() => decisions(rows, ballots.slice(0, 2)), /three/)
  assert.throws(() => decisions(rows, [ballots[0], ballots[0], ballots[2]]), /three/)
  assert.throws(() => decisions([{ id: 'b' }], ballots), /Stale/)
  ballots[0].votes[0].right.checks[1] = null
  assert.throws(() => decisions(rows, ballots), /Incomplete/)
})
test('pair order is balanced and integrity checks bind both anonymous and original files', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nova-pair-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (cmd) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../../nova-images-paired.mjs', import.meta.url)), cmd, root],
      { stdio: 'pipe' },
    )
  run('freeze')
  const { ledger, images } = sample()
  for (const n of Object.keys(images)) writeFileSync(join(root, n + '.png'), n)
  writeFileSync(join(root, 'ledger.jsonl'), ledger.map((e) => JSON.stringify(e)).join('\n'))
  run('pack')
  const { key } = json(join(root, 'private.json'))
  const rows = json(join(root, 'blind', 'rows.json'))
  const left = Object.values(key).filter((r) => r.modes[0] === 'ref').length
  assert.ok(left === 4 || left === 5)
  assert.equal(JSON.stringify(rows).includes('anchor.png'), false)
  for (const reviewer of ['a', 'b', 'c']) {
    const b = json(join(root, 'blind', 'ballot.json'))
    b.reviewer = reviewer
    for (const v of b.votes)
      for (const [i, side] of ['left', 'right'].entries()) {
        const ref = key[v.id].modes[i] === 'ref'
        Object.assign(v[side], { observation: 'Synthetic', checks: [ref, true, true, true] })
      }
    writeFileSync(join(root, reviewer + '.json'), JSON.stringify(b))
  }
  const f = join(root, 'blind', rows[0].files[2].name)
  const original = readFileSync(f)
  writeFileSync(f, 'bad')
  assert.throws(() => run('score'), /Review image changed/)
  writeFileSync(f, original)
  run('score')
  const data = json(join(root, 'result.json'))
  assert.equal(data.report.totals.at(-1).refOnly, 9)
  assert.equal(data.report.totals[1].both, 9)
  data.privateRecord.key[rows[1].id].modes.reverse()
  assert.throws(() => score(data), /mapping/)
})

test('archived paired decisions reproduce without the original generator or image files', () => {
  const data = json(new URL('../../fixtures/nova-images/paired-results.json', import.meta.url))
  const { frozen, report, rows, privateRecord, ballots } = data
  assert.equal(frozen.cases.length, 9)
  assert.equal(new Set(rows.flatMap((row) => row.files.map((f) => f.sha))).size, 27)
  assert.deepEqual(score(data), report)
  // Recount with separate ballot lookups, before applying a whole-case majority.
  for (const [k, t] of report.totals.entries()) {
    const passed = { ref: 0, text: 0 }
    for (const row of rows) {
      const { modes } = privateRecord.key[row.id]
      for (const [j, side] of ['left', 'right'].entries()) {
        const yes = ballots.filter((b) => {
          const { checks } = b.votes.find((v) => v.id === row.id)[side]
          return k === 4 ? !checks.includes(false) : checks[k]
        })
        if (yes.length >= 2) passed[modes[j]]++
      }
    }
    assert.equal(t.text, passed.text)
    assert.equal(t.ref, passed.ref)
    assert.equal(t.both + t.neither + t.refOnly + t.textOnly, 9)
  }
})
