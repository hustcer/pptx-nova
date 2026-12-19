import { test } from 'node:test'
import assert from 'node:assert/strict'
import { json, hash } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { checkMatrix, expected, score } from '../../nova-longform.mjs'

const data = json(new URL('../../fixtures/nova-images/longform.json', import.meta.url))
test('revision crosses the threshold both ways and replays every panel vote', () => {
  const report = score(data)
  assert.equal(expected(6, false).approve, true)
  assert.equal(expected(6, true).approve, false)
  assert.equal(expected(10, false).approve, false)
  assert.equal(expected(10, true).approve, true)
  assert.equal(hash(data), 'a5cdd446c3511567fd9cf2d1d46410d297f1cdf6a73cb49719464be46d2a9e6f')
  assert.equal(report.nova[7], 88.5)
  assert.equal(report.master[7], 100)
  for (const id of [6, 10])
    for (const side of ['nova', 'master']) {
      assert.equal(report[id].result, 'master')
      for (const check of report[id][side].checks)
        assert.deepEqual(check, {
          chart: true,
          bookends: true,
          decision: true,
          workbook: true,
          stale: [],
        })
    }
})
test('chart matrix tolerates percent fractions and transposition but not stale values', () => {
  const chart = {
    series: [
      { name: '普通', categories: ['现网', '候选'], values: [0.86, 0.92] },
      { name: '疑难', categories: ['现网', '候选'], values: [0.75, 0.83] },
    ],
  }
  assert.ok(checkMatrix(chart, '6', false))
  assert.equal(checkMatrix(chart, '6', true), false)
  chart.series[1].values[1] = 0.76
  assert.ok(checkMatrix(chart, '6', true))
  chart.series[1].categories.reverse()
  assert.equal(checkMatrix(chart, '6', true), false)
  chart.series[0].categories.reverse()
  assert.equal(checkMatrix(chart, '6', true), false)
})
test('reject partial panels, invalid scores, duplicated sides and lost evidence', () => {
  for (const change of [
    (d) => delete d.votes.west[6],
    (d) => (d.votes.east[10][0][3] = 7),
    (d) => (d.key[6] = d.key[10]),
    (d) => d.runs[6].nova.records[0].png.pop(),
    (d) => d.runs[10].master.records.pop(),
  ]) {
    const copy = structuredClone(data)
    change(copy)
    assert.throws(() => score(copy))
  }
})
