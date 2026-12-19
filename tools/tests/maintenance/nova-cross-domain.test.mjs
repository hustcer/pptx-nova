import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hash, json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { cases, connectorCounts, replay } from '../../nova-cross-domain.mjs'
import { expected, checkMatrix } from '../../nova-longform.mjs'

const fixture = () => json(new URL('../../fixtures/nova-images/cross-domain.json', import.meta.url))

test('community approval includes equality and every revision reverses the decision', () => {
  for (const id of [1, 2, 3]) {
    const initial = expected(id, false, cases)
    const after = expected(id, true, cases)
    assert.notEqual(initial.approve, after.approve)
    assert.equal(initial.approve, id !== 2)
  }
  const chart = {
    series: ['现行', '候选'].map((name, i) => ({
      name,
      values: [
        [84, 77],
        [93, 88],
      ][i],
      categories: ['线上申请', '线下代办'],
    })),
  }
  assert.ok(checkMatrix(chart, 3, false, cases))
  chart.series[1].values[1] = 82
  assert.ok(checkMatrix(chart, 3, true, cases))
  assert.equal(checkMatrix(chart, 3, false, cases), false)
  chart.series[0].categories[0] = '常规线路'
  assert.equal(checkMatrix(chart, 3, true, cases), false)
})
test('distinguish real slide attachments from loose lines, ambiguous or absent targets and loops', () => {
  function node(local, attrs = {}, children = []) {
    return {
      local,
      attrs: Object.entries(attrs).map(([local, value]) => ({ local, value })),
      children,
    }
  }
  const shape = (id) => node('sp', {}, [node('cNvPr', { id })])
  const line = (a, b) =>
    node('cxnSp', {}, [node('stCxn', { id: a, idx: '1' }), node('endCxn', { id: b, idx: '3' })])
  const slide = node('spTree', {}, [
    shape('4'),
    shape('5'),
    line('4', '5'),
    line('5', '5'),
    line('4', '8'),
    node('cxnSp'),
  ])
  assert.deepEqual(connectorCounts(slide), { connectors: 4, bound: 1 })
  slide.children.push(shape('4'))
  assert.equal(connectorCounts(slide).bound, 0)
})
test('replay all nine ballots and two states of each seven-page pair', () => {
  const d = fixture()
  const report = replay(d)
  assert.deepEqual(report.nova, [5, 4.667, 4.111, 5, 4, 5, 5, 94])
  assert.deepEqual(report.master, [4.556, 5, 5, 4.333, 5, 5, 4, 94.222])
  assert.deepEqual(report.position, { leftHigher: 8, rightHigher: 1, equal: 0 })
  assert.deepEqual(
    [1, 2, 3].map((id) => report[id].result),
    ['nova', 'master', 'tie'],
  )
  assert.equal(hash(d), 'd87f4e5d910bd3de789507fdcd8c9b5e2e72ca3b385a3b5a3d8b51daa67ac3ff')
  for (const id of [1, 2, 3]) {
    for (const side of ['nova', 'master']) {
      const r = report[id][side]
      assert.equal(r.byJudge.length, 3)
      assert.equal(r.checks.length, 2)
      const changed = side === 'nova' ? [1, 5, 7] : [1, 3, 7]
      assert.deepEqual(r.changed, changed)
      assert.deepEqual(r.changedXml, changed)
      assert.deepEqual(r.checks[1].otherRatePages, id === 3 ? changed : [])
      for (const check of r.checks) {
        assert.equal(check.bound, side === 'nova' ? 3 : 0)
        assert.equal(check.chart, true)
        assert.equal(check.workbook, true)
        assert.equal(check.bookends, true)
        assert.equal(check.decision, true)
      }
    }
  }
})
test('a lead of exactly two points in either direction stays within the tie band', () => {
  for (const more of ['A', 'B']) {
    const d = fixture()
    for (const panel of Object.values(d.votes)) {
      for (const letter of ['A', 'B']) {
        panel[1][letter === 'A' ? 0 : 1] = [4, 4, 4, 4, more === letter ? 5 : 4, 4, 4]
      }
    }
    const result = replay(d)[1]
    assert.equal(Math.abs(result.delta), 2)
    assert.equal(result.result, 'tie')
  }
})
test('reject changed instructions, switched mappings, invalid native metadata and incomplete ballots', () => {
  for (const change of [
    (d) => (d.instructions['rubric.txt'] += '!'),
    (d) => (d.key[2] = d.key[2] === 'A' ? 'B' : 'A'),
    (d) => (d.runs[1].master.records[1].detail[0].bound = 99),
    (d) => d.runs[2].nova.records[0].detail.reverse(),
    (d) => delete d.votes.jade[3],
    (d) => (d.votes.iris[1][1][2] = 5.5),
    (d) => (d.runs[3].nova.records[1].exportMs = 0),
  ]) {
    const copy = fixture()
    change(copy)
    assert.throws(() => replay(copy))
  }
})
