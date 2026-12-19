import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkNativeReadback } from '../../../pptx-nova/scripts/lib/create/native-readback.mjs'
import {
  protectedChanges,
  validateNativeChanges,
} from '../../../pptx-nova/scripts/lib/edit/native-changes.mjs'

test('readback resolves renamed endpoints and final field writes, rejects missing facts', () => {
  const patch = {
    ops: [
      {
        op: 'add-connector',
        name: 'link',
        slide: 0,
        begin: { shape: { name: 'A' }, site: 3 },
        end: { shape: { name: 'B' }, site: 1 },
        line: { tailEnd: { type: 'triangle' } },
      },
      { op: 'set-shape', slide: 0, shape: { name: 'A' }, name: '!!A' },
      {
        op: 'set-connector',
        slide: 0,
        shape: { name: 'link' },
        line: { tailEnd: { type: 'stealth' } },
      },
      {
        op: 'set-chart',
        slide: 0,
        shape: { name: 'data' },
        axes: [
          { axis: 'value', scale: { min: 0, majorUnit: 10 }, ticks: { numberFormatLinked: false } },
        ],
      },
    ],
  }
  const connector = {
    begin: { shapeId: 2, site: 3 },
    end: { shapeId: 3, site: 1 },
    tailEnd: { type: 'stealth' },
  }
  const axis = { kind: 'value', min: 0, majorUnit: 10, numberFormatLinked: false }
  const shapes = [
    { id: 2, name: '!!A' },
    { id: 3, name: 'B' },
    { id: 4, name: 'link', connector },
    { id: 5, name: 'data', chart: { axes: [axis] } },
  ]
  const check = () =>
    checkNativeReadback(patch, { slides: [{ index: 0, shapes }] }).issues.map((x) => x.field)
  assert.deepEqual(check(), [])
  connector.begin.shapeId = 3
  connector.end.site = 2
  connector.headEnd = { type: 'triangle' }
  delete axis.min
  delete axis.numberFormatLinked
  assert.deepEqual(check(), [
    'connector.headEnd.type',
    'connector.begin.shapeId',
    'connector.end.site',
    'chart.axes.value.min',
    'chart.axes.value.numberFormatLinked',
  ])
  shapes.push({ id: 7, name: 'B' })
  assert.ok(check().includes('connector.end.target'))
})

const item = (field, before, after) => ({
  field,
  before: JSON.stringify(before),
  after: JSON.stringify(after),
  reliability: 'reliable',
})
const shape = (...changes) => ({
  changes,
  changedFields: changes.map((c) => c.field),
  reliability: 'reliable',
  conclusion: 'changed',
})
test('group links use stable child IDs and reject missing or uncertain per-field evidence', () => {
  const group = (id, target) => ({
    id,
    parentId: 2,
    connector: { end: { shapeId: target, site: 0 }, tailEnd: { type: 'triangle' } },
  })
  const change = item('groupConnectors', [group(4, 8), group(5, 9)], [group(5, 9), group(4, 10)])
  assert.deepEqual(protectedChanges(shape(change)), [
    { field: 'groupConnectors[4].end.shapeId', before: 8, after: 10 },
  ])
  assert.throws(() => protectedChanges({ ...shape(change), changes: [] }), /Missing full/)
  assert.throws(
    () => protectedChanges(shape({ ...change, reliability: 'uncertain' })),
    /Incomplete/,
  )
  assert.throws(
    () => protectedChanges(shape(item('chart', { kind: 'column' }, {}))),
    /Missing native/,
  )
  assert.throws(
    () =>
      validateNativeChanges({
        expected: { nativeChanges: [{ field: 'connector.begin.site', after: 1 }] },
      }),
    /Invalid/,
  )
})

test('endpoint swaps reverse a free arrow while simple translation preserves it', () => {
  const a = { xEmu: '-20', yEmu: '30' },
    b = { xEmu: '10', yEmu: '30' },
    c = { xEmu: '40', yEmu: '30' }
  const moved = (to) =>
    protectedChanges(shape(item('connector.begin', a, b), item('connector.end', b, to)))
  assert.deepEqual(moved(c), [])
  assert.equal(moved(a)[0].field, 'connector.direction')
})
