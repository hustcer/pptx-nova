import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { frame, font, attachText } from '../helpers/text-fit.mjs'
import {
  inspectTextFit,
  textFitNote,
  requireTextFitReview,
} from '../../../pptx-nova/scripts/lib/review/text-fit.mjs'

function fixture(...rows) {
  return attachText(
    {
      subjects: [...new Set(rows.map((r) => r.subjectId))].map((id) => ({
        id,
        selectedSlides: [1],
      })),
      checks: [{ id: 'pdf-final-layout' }, { id: 'font-resolution' }],
    },
    ...rows,
  )
}

test('Create distinguishes overhang from vertical fit, units and unexpected title wrapping', () => {
  const horizontal = frame('candidate', {
    left: -1,
    right: 99,
    width: 100,
    overflowLeft: 1,
    overflowRight: 9,
    wordWrap: false,
  })
  assert.ok(horizontal.metrics.fits)
  const over = inspectTextFit(fixture(horizontal))
  assert.equal(over.outcome, 'review')
  assert.equal(over.findings[0].rightPt, 9)
  assert.equal(over.findings[0].leftPt, 1)
  assert.equal(over.findings[0].bottomPt, 0)
  const tall = frame('candidate', { lineCount: 3, height: 48, remainingHeight: -8, fontScale: 0.7 })
  const report = inspectTextFit(fixture(tall))
  assert.deepEqual(
    report.findings.map((f) => f.code),
    ['frame-overflow', 'title-wrap', 'font-shrink'],
  )
  assert.equal(report.findings[0].bottomPt, 8)
  for (const status of ['na', 'warn', 'fail'])
    assert.throws(
      () => requireTextFitReview(report, { checks: [{ name: 'textFit', status }] }),
      /textFit=pass/,
    )
  requireTextFitReview(report, { checks: [{ name: 'textFit', status: 'pass' }] })
  assert.equal(
    inspectTextFit(fixture(frame('candidate', { lineCount: 2 }, { shapeName: 'Body' }))).outcome,
    'observed',
  )
  assert.equal(inspectTextFit(fixture()).outcome, 'unavailable')
})

test('Compare source IDs across renames and changed element keys, keeping repeated frames distinct', () => {
  const first = frame('reference'),
    second = frame()
  const extra = (row, lines) => ({
    ...row,
    id: row.id + '-2',
    metrics: {
      ...row.metrics,
      textMeasurement: { ...row.metrics.textMeasurement, lineCount: lines },
    },
  })
  second.metrics.elementKey = 9
  second.metrics.shapeName = 'Body'
  const report = inspectTextFit(fixture(first, extra(first, 2), second, extra(second, 3)))
  assert.equal(report.comparedFrames, 2)
  assert.deepEqual(
    report.findings.map((f) => [f.code, f.before, f.after]),
    [['line-count-increased', 2, 3]],
  )
  second.metrics.shapeId = '12'
  assert.equal(inspectTextFit(fixture(first, second)).comparedFrames, 0)
})

test('Inherited successful fallback is distinct from new substitutions, missing glyphs and truncated observations', () => {
  const change = { status: 'glyph-fallback', resolved: 'Noto Sans' }
  assert.equal(
    inspectTextFit(fixture(font('reference', change), font('candidate', change))).outcome,
    'observed',
  )
  const next = font('candidate', { status: 'substituted', resolved: 'Helvetica', estimated: true })
  const r = inspectTextFit(fixture(font('reference'), next))
  assert.equal(r.findings[0].code, 'font-substituted')
  const limit = {
    ...font(),
    id: 'limit',
    class: 'rendered-font-limit',
    slide: null,
    metrics: { truncated: true },
  }
  const blocked = inspectTextFit(fixture(font('candidate', { status: 'missing-glyph' }), limit))
  assert.equal(blocked.blockers, 2)
  assert.throws(
    () => requireTextFitReview(blocked, { checks: [{ name: 'textFit', status: 'pass' }] }),
    /missing-glyph/,
  )
})

test('weight drift tracks actual faces, lost emphasis and unchanged inherited substitutions', () => {
  const face = (subject, requestedWeight, resolvedWeight, estimated = false) =>
    font(subject, { requestedWeight, resolvedWeight, estimated })
  const old = face('reference', 700, 700)
  const light = face('candidate', 700, 400)
  const inspect = (...rows) => inspectTextFit(fixture(...rows))
  assert.equal(inspect(light).findings[0].code, 'font-weight-mismatch')
  const drift = inspect(old, light)
  assert.equal(drift.findings[0].code, 'font-weight-changed')
  assert.match(textFitNote(drift.findings[0]), /700 → 400/)
  assert.equal(inspect(face('reference', 700, 400), light).outcome, 'observed')
  assert.equal(inspect(old, face('candidate', 400, 400)).outcome, 'review')
  assert.equal(
    inspect(old, face('candidate', 700, null)).findings[0].code,
    'font-weight-unverified',
  )
  assert.equal(inspect(face('candidate', 700, 400, true)).verifiedWeights, 0)
  assert.equal(inspect(font()).verifiedWeights, 0)
  const mixed = (subject, resolved, weight) => ({
    ...font(subject, {
      resolved,
      requestedWeight: 700,
      resolvedWeight: weight,
      status: 'glyph-fallback',
    }),
    id: subject + resolved,
  })
  const swap = inspect(
    mixed('reference', 'Latin', 700),
    mixed('reference', 'CJK', 400),
    mixed('candidate', 'CJK', 700),
    mixed('candidate', 'Latin', 400),
  )
  assert.equal(swap.findings.filter((f) => f.code === 'font-weight-changed').length, 2)
  const regular = face('reference', 400, 400)
  assert.equal(
    inspect({ ...old, id: 'bold' }, regular, face('candidate', 400, 400)).outcome,
    'review',
  )
  assert.equal(
    inspect(old, { ...face('candidate', 400, 400), id: 'regular' }, face('candidate', 700, 700))
      .outcome,
    'review',
  )
})

test('cells compare by grid origin across reordered evidence and never leak a table title or neighboring font', () => {
  const cell = (row, column, columnSpan = 1) => ({
    ...row,
    id: row.id + '-' + column,
    metrics: { ...row.metrics, tableCell: { row: 1, column, rowSpan: 1, columnSpan } },
  })
  const left = cell(frame('reference'), 0, 2)
  const right = cell(frame('reference', { lineCount: 2 }), 2)
  const stable = cell(frame('candidate', { lineCount: 2 }), 2)
  const changed = cell(frame('candidate', { lineCount: 3 }), 0, 2)
  const report = inspectTextFit(fixture(left, right, stable, changed))
  assert.equal(report.measuredCells, 2)
  assert.equal(report.comparedCells, 2)
  assert.deepEqual(
    report.findings.map((f) => [f.code, f.tableCell.column, f.before]),
    [['line-count-increased', 0, 1]],
  )
  assert.match(textFitNote(report.findings[0]), /row 1.*column 0/)
  assert.equal(inspectTextFit(fixture(stable)).outcome, 'observed')
  const merged = inspectTextFit(fixture(left, cell(frame(), 0)))
  assert.equal(merged.comparedCells, 0)
  assert.equal(merged.findings[0].code, 'table-cell-span-changed')
  const missing = inspectTextFit(fixture(left, right, stable))
  assert.equal(missing.comparedCells, 1)
  assert.equal(missing.findings[0].tableCell.column, 0)
  const sub = { status: 'substituted', resolved: 'Helvetica' }
  const swapped = inspectTextFit(
    fixture(
      cell(font('reference', sub), 0),
      cell(font('reference'), 1),
      cell(font(), 0),
      cell(font('candidate', sub), 1),
    ),
  )
  assert.ok(swapped.findings.some((f) => f.code === 'font-substituted' && f.tableCell.column === 1))
  assert.throws(() => inspectTextFit(fixture(left, { ...left, id: 'other' })), /text-fit/)
})

test('Invalid dimensions, malformed font facts and unbound evidence cannot be accepted', () => {
  for (const mutate of [
    (m) => (m.evidence[0].metrics.textMeasurement.unit = 'px'),
    (m) => (m.evidence[0].metrics.textMeasurement.width = 500),
    (m) => (m.evidence[0].metrics.textMeasurement.lineCount = -1),
    (m) => (m.evidence[1].metrics.renderedFont.status = 'ok'),
    (m) => (m.evidence[1].metrics.renderedFont.resolvedWeight = 700),
    (m) =>
      Object.assign(m.evidence[1].metrics.renderedFont, {
        requestedWeight: 700,
        resolvedWeight: 1001,
      }),
    (m) => (m.evidence[0].metrics.tableCell = { row: 0, column: 1, rowSpan: 0, columnSpan: 1 }),
    (m) => (m.evidence[1].metrics.tableCell = { row: 0, column: -1, rowSpan: 1, columnSpan: 1 }),
    (m) => (m.evidence[1].slide = 2),
    (m) => (m.evidence[1].relation = 'unrelated'),
    (m) => m.evidence.push(m.evidence[0]),
    (m) => m.evidence.pop(),
    (m) => (m.checks[0].evidenceIds = []),
  ]) {
    const m = fixture(frame(), font())
    mutate(m)
    assert.throws(() => inspectTextFit(m), /text-fit/)
  }
})

function run(...args) {
  const result = spawnSync(process.env.XDOC_TEST_BIN, args, {
    encoding: 'utf8',
    env: { ...process.env, XDOC_DISABLE_REMOTE_FONTS: '1' },
    timeout: 60000,
  })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  return JSON.parse(result.stdout)
}

test(
  'live merged table binds changed lines, size and actual emphasis to separate cells',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'nova-grid-'))
    function build(name, changed) {
      const ops = [
        { op: 'add-slide', layout: 'blank' },
        { op: 'add-slide', layout: 'blank' },
        {
          op: 'add-table',
          slide: 1,
          name: 'Title Grid',
          x: '1in',
          y: '1in',
          w: '6in',
          h: '2in',
          rows: 2,
          columns: 3,
          data: [
            ['Revenue', '', changed ? 'Performance increased above prior expectations' : 'Q4'],
            ['', '', '12'],
          ],
        },
        {
          op: 'merge-table-cells',
          slide: 1,
          shape: { name: 'Title Grid' },
          startRow: 0,
          startColumn: 0,
          endRow: 1,
          endColumn: 1,
        },
        {
          op: 'set-table',
          slide: 1,
          shape: { name: 'Title Grid' },
          cells: [
            {
              row: 1,
              column: 2,
              style: { font: { name: 'Arial', bold: !changed, size: changed ? '12pt' : '18pt' } },
            },
          ],
        },
      ]
      const path = join(root, name + '.pptx')
      writeFileSync(path + '.json', JSON.stringify({ schemaVersion: 'pptx-patch/v1', ops }))
      run('pptx', 'apply', '-p', path + '.json', '-o', path, '--json')
      return path
    }
    const reference = build('before', false),
      candidate = build('after', true)
    const manifest = run(
      'pptx',
      'visual-audit',
      '--reference',
      reference,
      '--candidate',
      candidate,
      '--slides',
      '2',
      '--output-dir',
      join(root, 'audit'),
      '--json',
    )
    const inspect = () => inspectTextFit(manifest, { reference, candidate })
    const fit = inspect()
    assert.equal(fit.comparedCells, 3)
    const cellAt = (code) => fit.findings.find((f) => f.code === code)?.tableCell
    assert.equal(cellAt('line-count-increased').row, 0)
    assert.equal(cellAt('font-shrink').row, 1)
    if (fit.verifiedWeights === 3) assert.equal(cellAt('font-weight-changed').row, 1)
    assert.deepEqual(fit.affectedSlides, [2])
    const merged = manifest.evidence.find((r) => r.metrics.tableCell?.rowSpan === 2)
    const missing = structuredClone(manifest)
    missing.evidence = missing.evidence.filter((r) => r.id !== merged.id)
    for (const check of missing.checks)
      if (check.evidenceIds) check.evidenceIds = check.evidenceIds.filter((id) => id !== merged.id)
    assert.ok(
      inspectTextFit(missing, { candidate, reference }).findings.some(
        (f) => f.code === 'table-cell-unmeasured',
      ),
    )
    merged.metrics.tableCell.column = 1
    assert.throws(inspect, /table cell/)
    for (const row of manifest.evidence) delete row.metrics.tableCell
    const legacy = inspect()
    assert.equal(legacy.comparedCells, 0)
    assert.equal(legacy.comparedFrames, 0)
    assert.ok(legacy.findings.some((f) => f.code === 'table-cell-unlocated'))
  },
)

test(
  'live audit catches size reduction without autofit, reflow and overflowing advances on source slide 2',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'nova-text-fit-'))
    function deck(name, changed) {
      const ops = [
        { op: 'add-slide', layout: 'blank' },
        { op: 'add-slide', layout: 'blank' },
      ]
      for (const [i, shape] of ['Shrink', 'Wrap', 'NoWrap'].entries()) {
        ops.push({
          op: 'add-text-box',
          slide: 1,
          name: shape,
          x: '1in',
          y: 1 + i * 2 + 'in',
          w: '2in',
          h: '1.8in',
          text: changed && i ? 'Notes and notes and notes and notes' : 'Notes',
          font: { name: 'Arial', size: changed && !i ? '12pt' : '18pt' },
        })
        if (i === 2)
          ops.push({
            op: 'set-text-frame',
            slide: 1,
            shape: { name: shape },
            frame: { wordWrap: false },
          })
      }
      const path = join(root, name + '.pptx'),
        patch = join(root, name + '.json')
      writeFileSync(patch, JSON.stringify({ schemaVersion: 'pptx-patch/v1', ops }))
      run('pptx', 'apply', '-p', patch, '-o', path, '--json')
      return path
    }
    const reference = deck('source', false),
      candidate = deck('candidate', true)
    const manifest = run(
      'pptx',
      'visual-audit',
      '--candidate',
      candidate,
      '--reference',
      reference,
      '--slides',
      '2',
      '--output-dir',
      join(root, 'audit'),
      '--json',
    )
    const fit = inspectTextFit(manifest, { candidate, reference })
    assert.equal(fit.comparedFrames, 3)
    assert.deepEqual(fit.affectedSlides, [2])
    assert.ok(
      fit.findings.some((f) => f.code === 'font-shrink' && f.beforePt === 18 && f.afterPt === 12),
    )
    assert.ok(fit.findings.some((f) => f.code === 'line-count-increased' && f.shapeName === 'Wrap'))
    assert.ok(fit.findings.some((f) => f.code === 'frame-overflow' && f.shapeName === 'NoWrap'))
  },
)
