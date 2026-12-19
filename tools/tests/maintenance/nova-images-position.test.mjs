import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  positionInputs,
  scorePosition,
  summarizePosition,
  verifyPosition,
} from '../../nova-images-position.mjs'
import { json, hash } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { localInstructions } from '../../../pptx-nova/scripts/lib/images/local-edit.mjs'

test('position trial varies only the compiled local edit in each matched prompt', () => {
  const { requests, cases } = positionInputs()
  assert.equal(cases.length, 8)
  assert.equal(new Set(cases.map((c) => c.original)).size, 8)
  assert.equal(new Set(requests.map((r) => r.name)).size, 32)
  for (const c of cases) {
    for (const retry of [false, true]) {
      const pair = requests.filter((r) => r.id === c.id && r.retry === retry)
      assert.equal(pair.length, 2)
      const text = pair.find((r) => r.arm === 'control')
      const boxes = pair.find((r) => r.arm === 'constrained')
      assert.equal(text.original, boxes.original)
      const phrase = localInstructions(c.localEdit, true)
      assert.ok(boxes.prompt.includes(phrase))
      assert.equal(boxes.prompt.replace(phrase + ' ', ''), text.prompt)
      assert.doesNotMatch(text.prompt, /\[\d+,|1536x1024|within 8px/)
    }
  }
})

test('exterior false positive denominator excludes visual damage and unmeasured results', () => {
  const rows = []
  for (const arm of ['control', 'constrained'])
    for (let i = 0; i < 5; i++) {
      const visual = i < 3
      const flagged = i === 0 || i === 3
      const measured = i !== 2
      const pass = visual && (arm === 'control' || (!flagged && measured))
      rows.push({
        id: 'base' + i,
        arm,
        visual,
        localized: true,
        exterior: visual,
        measured,
        flagged,
        pass,
        gateOnly: visual && !pass,
        dissent: 0,
      })
    }
  const extra = rows
    .filter((r) => !r.pass)
    .map((r) => ({
      ...r,
      visual: true,
      pass: true,
      measured: true,
      flagged: false,
      exterior: true,
      ms: 300,
    }))
  const { groups, pairs, pooled, requests } = summarizePosition(rows, extra)
  assert.deepEqual(pooled.falsePositive, { hits: 2, n: 4, percent: 50 })
  assert.deepEqual(pooled.falseNegative, { hits: 2, n: 4, percent: 50 })
  assert.equal(groups.control.retryCount, 2)
  assert.equal(groups.constrained.retryCount, 4)
  assert.equal(groups.constrained.gateOnly, 2)
  assert.equal(groups.constrained.observedRetryMs, 1200)
  assert.equal(groups.constrained.oblique.falsePositive.percent, null)
  assert.equal(pairs.pass.controlOnly, 2)
  assert.equal(requests, 16)
})

const captured = () =>
  json(new URL('../../fixtures/nova-images/position-results.json', import.meta.url))
test('archived position outcomes replay exactly with their source, vote and repair locks', () => {
  const record = captured()
  assert.equal(hash(positionInputs()), record.frozen.inputsHash)
  assert.deepEqual(verifyPosition(record), record.summary)
  assert.equal(
    record.summary.requests,
    16 + (record.retry?.rows.length ?? 0) + (record.retry?.interruption?.missing.length ?? 0),
  )
  assert.deepEqual(record.summary.pooled.localized, { hits: 16, n: 16, percent: 100 })
  assert.deepEqual(record.summary.pooled.falsePositive, { hits: 0, n: 6, percent: 0 })
  assert.deepEqual(record.summary.pooled.falseNegative, { hits: 10, n: 10, percent: 100 })
  assert.equal(record.summary.pooled.dissent.hits, 3)
  assert.equal(record.summary.repairs.localized.hits, 8)
  assert.equal(record.summary.repairs.dissent.hits, 2)
  assert.equal(record.summary.repairs.visual.hits, 0)
  assert.equal(record.summary.costUSD, null)
  for (const arm of ['control', 'constrained']) {
    const r = record.summary.groups[arm]
    assert.equal(r.first.pass.hits + r.retryCount, 8)
    assert.equal(r.first.pass.hits, 3)
    assert.equal(r.extraRequestsPerCase, 0.625)
    assert.equal(r.repair.pass.n, 4)
    assert.equal(r.recovered, 0)
    assert.equal(r.gateOnly, 0)
    assert.equal(r.final.pass.hits, r.first.pass.hits + r.recovered)
  }
  record.summary.requests = 0
  assert.throws(() => verifyPosition(record), /summary/)
  record.first.ballots[0].rows[0].note += ' altered'
  assert.throws(() => verifyPosition(record), /evidence/)
})
test('position replay rejects contaminated joins, impossible decisions and date changes', () => {
  for (const [mutate, pattern] of [
    [(r) => r.first.rows.pop(), /submission/],
    [(r) => (r.first.rows[0].key = r.first.rows[1].key), /blind key/],
    [(r) => (r.first.rows[1].sha = r.first.rows[0].sha), /Reused/],
    [(r) => (r.first.rows[0].start = r.first.votedAt), /chronology/],
    [(r) => (r.first.rows[0].report.evidence = '0'.repeat(64)), /Stale/],
    [(r) => (r.first.rows[0].report.tracks[0].dy = 999), /displacement/],
    [(r) => (r.first.rows[0].report.outside = 2), /exterior/],
    [(r) => (r.first.rows[0].report.worst.fraction = 0.95), /exterior flag/],
    [(r) => (r.first.rows[0].report.changed[0] = 0), /detector flags/],
    [(r) => (r.first.rows[0].report.outsideMeanError = 25), /exterior flag/],
    [(r) => (r.first.ballots[0].judge = 'b'), /judges/],
    [(r) => (r.first.ballots[0].rows[0].key = 'fake'), /ballot/],
    [(r) => (r.first.ballots[0].rows[0].scores = [1, 1, 0, 1]), /vote/],
    [(r) => (r.first.packetHash = ''), /packet/],
    [(r) => (r.frozen.inputsHash = 'other'), /frozen/],
  ]) {
    const r = captured()
    mutate(r)
    assert.throws(() => scorePosition(r), pattern)
  }
})
test('per-question majority cannot be manufactured by combining partial successes', () => {
  const record = captured()
  delete record.retry
  // Isolate review decisions from the machine gate in this synthetic counterfactual.
  for (const r of record.first.rows) {
    r.report.status = 'stable'
    r.report.reasons = []
  }
  for (const ballot of record.first.ballots)
    for (const row of ballot.rows) row.scores = [1, 1, 1, 1]
  assert.equal(scorePosition(record).pooled.visual.hits, 16)
  const key = record.first.rows[0].key
  for (const [i, b] of record.first.ballots.entries())
    b.rows.find((row) => row.key === key).scores[i === 2 ? 3 : i] = 0
  assert.throws(() => scorePosition(record), /Missing required repairs/)
})

test('interrupted requests count toward cost, never as scored outputs or recovered cases', () => {
  const r = captured()
  assert.deepEqual(
    r.retry.interruption.missing.map((row) => row.k),
    [20, 21],
  )
  assert.equal(r.summary.scoredOutputs, 24)
  assert.equal(r.summary.requests, 26)
  for (const arm of Object.values(r.summary.groups)) {
    assert.equal(arm.confirmed.n, 8)
    assert.equal(arm.missing, 1)
    assert.equal(arm.final.pass.n, 7)
    assert.equal(arm.confirmed.hits, arm.final.pass.hits)
  }
  for (const [edit, pattern] of [
    [(r) => r.retry.interruption.missing.pop(), /interrupted/],
    [(r) => r.retry.rows.pop(), /submission/],
    [(r) => (r.retry.parent = '0'.repeat(64)), /first round/],
    [(r) => (r.retry.rows[0].start = r.first.packedAt), /chronology/],
    [(r) => (r.retry.interruption.unassigned = r.first.rows[0].sha), /interrupted/],
    [(r) => (r.retry.interruption.recovered.end = r.first.votedAt), /interrupted/],
    [(r) => delete r.retry, /Missing required/],
  ]) {
    const copy = structuredClone(r)
    edit(copy)
    assert.throws(() => scorePosition(copy), pattern)
  }
})

test('local replay rejects an extra submission before decoding or reading ballots', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'nova-position-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const record = captured()
  writeFileSync(
    join(dir, 'freeze.json'),
    JSON.stringify({ time: record.frozen.time, inputs: positionInputs() }),
  )
  const requests = positionInputs().requests
  for (const row of [
    ...record.first.rows,
    ...record.retry.rows,
    ...record.retry.interruption.missing,
  ]) {
    const name = join(dir, requests[row.k].name)
    writeFileSync(name + '.start.json', '{}')
    if (row.sha) writeFileSync(name + '.end.json', '{}')
  }
  writeFileSync(join(dir, 'extra.start.json'), '{}')
  assert.throws(() => verifyPosition(record, dir), /Unaccounted request/)
})
