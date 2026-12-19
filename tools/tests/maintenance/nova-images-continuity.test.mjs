import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { protocol, tally, summarize } from '../../nova-images-continuity.mjs'
import { hash, json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
test('image study freezes separate recurring subjects and revision instructions', () => {
  const { cases, prompts } = protocol()
  assert.equal(cases.length, 4)
  for (const [i, group] of prompts.entries()) {
    assert.equal(new Set(group).size, 3)
    for (const p of group) for (const trait of cases[i].preserve) assert.ok(p.includes(trait))
    for (const p of group.slice(0, 2)) assert.doesNotMatch(p, /Required changes/)
    assert.match(group[2], /Required changes/)
  }
})
test('majority requires complete individual decisions on the same anonymous set', () => {
  const rows = [{ id: 'sample', images: [1, 2, 3], preserve: ['A', 'B'], change: ['C'] }]
  const ballots = ['a', 'b', 'c'].map((reviewer, i) => ({
    reviewer,
    binding: hash(rows),
    votes: [
      {
        id: 'sample',
        observation: 'Synthetic',
        continuity: [i !== 0, true],
        edit: [i !== 0, i !== 1, i !== 2],
      },
    ],
  }))
  assert.deepEqual(tally(rows, ballots), [{ id: 'sample', continuity: 2, edit: 0 }])
  assert.throws(() => tally(rows, [ballots[0], ballots[0], ballots[2]]), /distinct/)
  assert.throws(() => tally([{ ...rows[0], id: 'other' }], ballots), /Invalid ballot/)
  ballots[1].votes[0].edit[0] = null
  assert.throws(() => tally(rows, ballots), /Incomplete/)
})
test('failed repairs count toward both cost denominators and unknown spend remains null', () => {
  const first = [
    { index: 0, edit: 1, continuity: 2 },
    { index: 1, edit: 2, continuity: 1 },
  ]
  const repairs = [{ index: 0, edit: 0 }]
  const ledger = ['0-0', '0-1', '0-2', '1-0', '1-1', '1-2', '0-3'].flatMap((n) => [
    { n, start: '2026-12-19T00:00:00Z', prompt: 'abc' },
    { n, end: '2026-12-19T00:00:04Z' },
  ])
  const r = summarize(first, repairs, ledger)
  assert.equal(r.additionalHits, 0)
  assert.equal(r.firstHits, 1)
  assert.equal(r.consistent, 1)
  assert.equal(r.extraSecondsPerMiss, 4)
  assert.equal(r.extraSecondsPerCase, 2)
  assert.equal(r.extraCallsPerCase, 0.5)
  assert.equal(r.usd, null)
  assert.throws(() => summarize(first, [], ledger), /repairs/)
  assert.throws(() => summarize(first, repairs, ledger.slice(1)), /ledger/)
  assert.throws(() => summarize(first, repairs, [...ledger, { n: 'other' }]), /Unexpected/)
  assert.equal(summarize(first.slice(1), [], ledger.slice(6, 12)).extraCallsPerMiss, null)
})

test('sealed host run reproduces the per-case decisions and cost ledger', () => {
  const data = json(new URL('../../fixtures/nova-images/continuity-results.json', import.meta.url))
  // Reconstruct historical prompts from the ledger so future compiler changes
  // do not require rewriting the observations from this run.
  const frozen = protocol()
  frozen.prompts = frozen.cases.map((_, i) =>
    [0, 1, 2].map((j) => data.ledger.find((e) => e.n === i + '-' + j && e.start).prompt),
  )
  assert.equal(data.protocolHash, hash(frozen))
  const phase = (name) => {
    const { rows, key, ballots } = data.phases[name]
    assert.equal(key.binding, hash(rows))
    for (const row of rows) {
      const i = key.map[row.id]
      assert.deepEqual(row.preserve, frozen.cases[i].preserve)
      assert.deepEqual(row.change, frozen.cases[i].change)
      if (name === 'retry') {
        const original = data.phases.first
        assert.equal(
          row.images[0].sha,
          original.rows.find((r) => original.key.map[r.id] === i).images[1].sha,
        )
      }
      for (const file of row.images) assert.match(file.sha, /^[0-9a-f]{64}$/)
    }
    return tally(rows, ballots)
      .map((v) => ({ ...v, index: key.map[v.id] }))
      .sort((a, b) => a.index - b.index)
  }
  const initial = phase('first')
  assert.deepEqual(
    initial.map((v) => v.index),
    protocol().cases.map((_, i) => i),
  )
  const repairs = data.phases.retry ? phase('retry') : []
  assert.deepEqual(summarize(initial, repairs, data.ledger), data.report)
})

test('a new anonymous packet binds pictures and seals first ballots before retry', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nova-continuity-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const run = (cmd) =>
    execFileSync(
      process.execPath,
      [fileURLToPath(new URL('../../nova-images-continuity.mjs', import.meta.url)), cmd, root],
      { encoding: 'utf8', stdio: 'pipe' },
    )
  run('freeze')
  const data = json(new URL('../../fixtures/nova-images/continuity-results.json', import.meta.url))
  for (const { n, start } of data.ledger) if (start) writeFileSync(join(root, n + '.png'), n)
  const { prompts } = json(join(root, 'freeze.json'))
  for (const e of data.ledger) {
    const [i, j] = e.n.split('-')
    if (e.start && j !== '3') e.prompt = prompts[i][j]
  }
  writeFileSync(join(root, 'ledger.jsonl'), data.ledger.map((e) => JSON.stringify(e)).join('\n'))
  const cast = (phase) => {
    const rows = json(join(root, phase, 'rows.json'))
    const key = json(join(root, phase + '-key.json'))
    const old = data.phases[phase]
    for (const b of old.ballots) {
      const votes = rows.map((r) => ({
        ...b.votes.find((v) => old.key.map[v.id] === key.map[r.id]),
        id: r.id,
      }))
      writeFileSync(
        join(root, phase + '-' + b.reviewer.toLowerCase() + '.json'),
        JSON.stringify({ ...b, binding: key.binding, votes }),
      )
    }
  }
  run('pack')
  cast('first')
  assert.deepEqual(JSON.parse(run('seal')), [0])
  run('repair')
  cast('retry')
  const vote = join(root, 'first-a.json')
  const original = readFileSync(vote)
  writeFileSync(vote, original + ' ')
  assert.throws(() => run('score'), /ballots changed/)
  writeFileSync(vote, original)
  writeFileSync(join(root, '0-3.png'), 'other')
  assert.throws(() => run('score'), /Changed image/)
  writeFileSync(join(root, '0-3.png'), '0-3')
  run('score')
  assert.equal(json(join(root, 'report.json')).firstHits, 3)
})
