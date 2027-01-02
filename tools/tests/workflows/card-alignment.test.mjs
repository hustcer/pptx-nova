import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { writeJson } from '../helpers/common.mjs'
import { revisionQueue } from '../../../pptx-nova/scripts/lib/create/express-trial.mjs'
import { summarizeVisionReport } from '../../../pptx-nova/scripts/lib/review/vision-baseline.mjs'

const bin = process.env.XDOC_TEST_BIN

test('card review isolates a raised KPI from staggered native artwork', { skip: !bin }, (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'card-alignment-'))
  t.diagnostic(dir)
  const run = (...args) => JSON.parse(execFileSync(bin, ['pptx', ...args, '--json']))
  const patch = join(dir, 'cards.json')
  const deck = join(dir, 'cards.pptx')
  const ops = []
  for (const slide of [0, 1]) {
    ops.push({ op: 'add-slide', layout: 'blank' })
    for (const i of [1, 2, 0]) {
      const box = {
        slide,
        x: 1 + 3.5 * i + 'in',
        y: i === 1 ? '1.7in' : '2in',
        w: '3in',
        h: '1.5in',
        name: 'Panel ' + i,
      }
      ops.push(
        slide === 0
          ? {
              op: 'add-freeform',
              ...box,
              path: {
                width: 100,
                height: 100,
                commands: [
                  { type: 'move', x: 0, y: 100 },
                  { type: 'cubic', x1: 20, y1: 0, x2: 80, y2: 0, x: 100, y: 100 },
                  { type: 'close' },
                ],
              },
              fill: { type: 'solid', color: '337766' },
            }
          : { op: 'add-shape', kind: 'rounded-rectangle', ...box, text: 'KPI ' + i },
      )
    }
  }
  writeJson(patch, { schemaVersion: 'pptx-patch/v1', ops })
  assert.deepEqual(run('apply', '-p', patch, '-o', deck).semanticIssues, [])
  const report = run('vision-check', deck)
  const cards = report.issues.filter((issue) => issue.kind === 'arrangement-imbalance')
  assert.deepEqual(
    cards.map((c) => [c.slideIndex, c.shapeName, c.metrics.rowSize]),
    [[1, 'Panel 1', 3]],
  )
  assert.ok(summarizeVisionReport(report).newLowSamples.some((s) => s.kind === cards[0].kind))
  const findings = cards.map((c) => ({ slide: c.slideIndex + 1, kind: c.kind }))
  assert.deepEqual(revisionQueue({ findings }, report.slideCount).pages, [2])

  const fixed = join(dir, 'fixed.pptx')
  const fix = join(dir, 'fix.json')
  writeJson(fix, cards[0].remediation.patch)
  assert.deepEqual(run('apply', '-i', deck, '-p', fix, '-o', fixed).semanticIssues, [])
  const before = run('inspect', deck).slides
  const after = run('inspect', fixed).slides
  assert.deepEqual(after[0], before[0])
  const positions = (slide) => slide.shapes.map((shape) => shape.bbox)
  const expected = positions(before[1])
  expected[0] = { ...expected[0], yEmu: expected[1].yEmu }
  assert.deepEqual(positions(after[1]), expected)
  assert.ok(!run('vision-check', fixed).issues.some((issue) => issue.kind === cards[0].kind))

  // After translating the group, slide-space coordinates are unsafe for a member patch.
  const group = join(dir, 'group.json')
  const grouped = join(dir, 'grouped.pptx')
  writeJson(group, {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      {
        op: 'add-group',
        slide: 1,
        name: 'Group',
        shapes: before[1].shapes.map(({ name }) => ({ name })),
      },
      { op: 'set-shape', slide: 1, shape: { name: 'Group' }, y: '2.2in' },
    ],
  })
  assert.deepEqual(run('apply', '-i', deck, '-p', group, '-o', grouped).semanticIssues, [])
  const nested = run('vision-check', grouped).issues.filter((issue) => issue.kind === cards[0].kind)
  assert.deepEqual(
    nested.map((issue) => issue.shapeName),
    ['Panel 1'],
  )
  assert.equal(nested[0].remediation?.patch, undefined)
})
