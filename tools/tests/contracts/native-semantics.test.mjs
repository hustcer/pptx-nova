import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { checkNativeReadback } from '../../../pptx-nova/scripts/lib/create/native-readback.mjs'
import {
  displayUnitDiff,
  protectedChanges,
  validateNativeChanges,
} from '../../../pptx-nova/scripts/lib/edit/native-changes.mjs'

test('combo scale belongs to the reciprocal primary value axis, independent of order', () => {
  const patch = {
    ops: [
      {
        op: 'set-chart',
        slide: 0,
        shape: { id: 4 },
        axes: [{ axis: 'value', scale: { max: 12 } }],
      },
    ],
  }
  const category = { kind: 'category', id: 10, crossAxisId: 20 }
  const secondary = { kind: 'value', id: 30, crossAxisId: 10, max: 1 }
  const primary = { kind: 'value', id: 20, crossAxisId: 10, max: 12 }
  const check = (...axes) => {
    const shapes = [{ id: 4, chart: { kind: 'combo', axes } }]
    return checkNativeReadback(patch, { slides: [{ index: 0, shapes }] }).issues.map((x) => x.field)
  }
  assert.deepEqual(check(category, secondary, primary), [])
  assert.deepEqual(check(primary, category, secondary), [])
  assert.deepEqual(check({ kind: 'value', max: 12 }), [])
  assert.deepEqual(check(category, { ...secondary, max: 12 }, { ...primary, max: 1 }), [
    'chart.axes.value.max',
  ])
  for (const axes of [
    [secondary],
    [primary, { ...secondary, id: category.id }],
    [primary, primary],
    [{ ...primary, crossAxisId: 30 }],
    [{ ...primary, id: 30 }, secondary],
  ])
    assert.ok(check(category, ...axes).includes('chart.axes.value.present'))
})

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
test('native chart units detect value-axis edits and label-only drift without reopening a deck', () => {
  const units = { unit: 'ten-thousands', showLabel: true }
  const chart = (displayUnits) => ({
    kind: 'column',
    axes: [{ kind: 'category' }, { kind: 'value', displayUnits }],
  })
  const change = (a, b) => protectedChanges(shape(item('chart', chart(a), chart(b))))
  const prefix = 'chart.valueAxes[0].displayUnits.'
  assert.deepEqual(change(units, { ...units, showLabel: false }), [
    { field: prefix + 'showLabel', before: true, after: false },
  ])
  assert.deepEqual(change(units, { ...units, unit: 125.5 }), [
    { field: prefix + 'unit', before: 'ten-thousands', after: 125.5 },
  ])
  assert.deepEqual(
    change(units, undefined).map((x) => x.after),
    [null, null],
  )
  assert.throws(() => change(units, { unit: 0, showLabel: true }), /display unit/i)
  assert.throws(() => change(units, { unit: 'millions' }), /display unit/i)
  assert.throws(() => change(units, { unit: 'invalid', showLabel: false }), /display unit/i)
  const xy = (unit) => ({
    kind: 'scatter',
    axes: [
      { kind: 'value', position: 'left', displayUnits: { unit, showLabel: false } },
      { kind: 'value', position: 'bottom', displayUnits: units },
    ],
  })
  const reversed = { slides: [{ index: 0, shapes: [{ id: 4, chart: xy(250) }] }] }
  assert.deepEqual(
    checkNativeReadback(
      {
        ops: [
          {
            op: 'set-chart',
            slide: 0,
            shape: { id: 4 },
            axes: [
              { axis: 'x', displayUnits: units },
              { axis: 'y', displayUnits: { unit: 250 } },
            ],
          },
        ],
      },
      reversed,
    ).issues,
    [],
  )
  const op = {
    op: 'set-chart',
    slide: 0,
    shape: { id: 4 },
    axes: [{ axis: 'value', displayUnits: units }],
  }
  const inspect = { slides: [{ index: 0, shapes: [{ id: 4, chart: chart(units) }] }] }
  const issues = () => checkNativeReadback({ ops: [op] }, inspect, 'must-not-be-opened.pptx').issues
  assert.deepEqual(issues(), [])
  op.axes[0].displayUnits = { unit: 'ten-thousands' }
  assert.deepEqual(
    issues().map((x) => x.field),
    ['chart.axes.value.displayUnits.showLabel'],
  )
  op.axes[0].displayUnits = null
  assert.ok(issues().length)
})

test(
  'live inspect and legacy XML fallback agree on the same divisor and label without double counting',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'nova-units-'))
    const run = (...args) =>
      JSON.parse(execFileSync(process.env.XDOC_TEST_BIN, ['pptx', ...args, '--json']))
    const build = (name, displayUnits) => {
      const file = join(root, name + '.pptx')
      const patch = {
        schemaVersion: 'pptx-patch/v1',
        ops: [
          { op: 'add-slide', layout: 'blank' },
          {
            op: 'add-chart',
            slide: 0,
            name: 'Sales',
            x: '1in',
            y: '1in',
            w: '6in',
            h: '4in',
            kind: 'column',
            data: { categories: ['Q1'], series: [{ name: 'Revenue', values: [45000] }] },
          },
          {
            op: 'set-chart',
            slide: 0,
            shape: { name: 'Sales' },
            axes: [{ axis: 'value', displayUnits }],
          },
        ],
      }
      writeFileSync(file + '.json', JSON.stringify(patch))
      run('apply', '-p', file + '.json', '-o', file)
      const report = run('inspect', file)
      const axis = report.slides[0].shapes[0].chart.axes.find((a) => a.kind === 'value')
      assert.deepEqual(axis.displayUnits, displayUnits)
      assert.deepEqual(checkNativeReadback(patch, report).issues, [])
      delete axis.displayUnits
      assert.deepEqual(checkNativeReadback(patch, report, file).issues, [])
      return file
    }
    const a = build('source', { unit: 'ten-thousands', showLabel: true })
    const b = build('changed', { unit: 250, showLabel: false })
    const diff = run('diff', a, b, '--detail', 'full').slides[0].shapeChanges[0]
    const fallback = displayUnitDiff(a, b)
    const native = protectedChanges(diff, () => assert.fail('unneeded XML fallback'))
    const legacy = protectedChanges(
      { ...diff, changes: [], changedFields: [], conclusion: 'unchanged' },
      () => fallback(0, diff),
    )
    assert.equal(native.length, 2)
    assert.deepEqual(legacy, native)
  },
)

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
