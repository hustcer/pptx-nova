import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { frame, font, attachText } from '../helpers/text-fit.mjs'
import {
  inspectTextFit,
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

test('Invalid dimensions, malformed font facts and unbound evidence cannot be accepted', () => {
  for (const mutate of [
    (m) => (m.evidence[0].metrics.textMeasurement.unit = 'px'),
    (m) => (m.evidence[0].metrics.textMeasurement.width = 500),
    (m) => (m.evidence[0].metrics.textMeasurement.lineCount = -1),
    (m) => (m.evidence[1].metrics.renderedFont.status = 'ok'),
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

test(
  'live audit catches size reduction without autofit, reflow and overflowing advances on source slide 2',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'nova-text-fit-'))
    const run = (...args) => {
      const result = spawnSync(process.env.XDOC_TEST_BIN, args, {
        encoding: 'utf8',
        env: { ...process.env, XDOC_DISABLE_REMOTE_FONTS: '1' },
        timeout: 60000,
      })
      assert.equal(result.status, 0, result.stderr || result.stdout)
      return JSON.parse(result.stdout)
    }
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
