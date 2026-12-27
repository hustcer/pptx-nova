import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  requestTargetResolution,
  verifyStableObjects,
} from '../../../pptx-nova/scripts/lib/create/request-readback.mjs'
import { planRequestStory } from '../../../pptx-nova/scripts/lib/create/request-story.mjs'
import { operationsSource } from '../helpers/operations-pilot.mjs'
import {
  fileIdentity,
  repoRoot,
  runNode,
  runNodeStatus,
  skillPath,
  writeJson,
} from '../helpers/common.mjs'

const plan = planRequestStory(operationsSource())
const story = plan.lock.requestStory
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))

test('request handoff requires unique direct identities and never returns partial targets', () => {
  const slides = plan.content.slides.map((_, index) => ({ index, shapes: [], hasNotes: true }))
  for (const { slide, name, kind } of plan.bindings) {
    if (!['chart', 'text'].includes(kind)) continue
    const shapes = slides[slide].shapes
    const id = shapes.length + 20
    shapes.push({ name, id, contentKind: kind, patchSelector: { id } })
  }
  const resolve = () => requestTargetResolution({ slides }, story)
  assert.equal(resolve().targets.length, plan.bindings.length)
  const page = slides[3]
  const title = page.shapes.find((s) => s.name === 'S3_Title')
  const check = (reason) => {
    const result = resolve()
    assert.equal(result.targets, null)
    assert.equal(result.conflict.reason, reason)
  }
  page.shapes.push({
    name: 'User group',
    id: 100,
    groupChildTransforms: [{ name: title.name, id: 101 }],
  })
  check('grouped-target')
  page.shapes.pop()
  page.shapes.push({ name: 'User copy', id: title.id })
  check('unresolved-selector')
  page.shapes.pop()
  title.patchSelector.id++
  check('unresolved-selector')
  title.patchSelector.id--
  title.contentKind = 'chart'
  check('target-kind-changed')
  title.contentKind = 'text'
  page.hasNotes = false
  check('missing-notes')
})

test('foreign slide names and synthetic binding labels cannot mask user text drift', () => {
  for (const name of ['S3_Title', 'S0_Notes', 'S0_ExhibitChart1.emphasis']) {
    const deck = { slides: [{ shapes: [{ name, textPreview: 'Personal note' }] }] }
    const updated = structuredClone(deck)
    updated.slides[0].shapes[0].textPreview = 'Unexpected'
    assert.throws(() => verifyStableObjects(deck, updated, [name]), /Unrelated/)
  }
})

test('request data revisions keep chart axes, category order and series identity', () => {
  const name = 'S2_ExhibitChart0'
  const chart = {
    axes: [{ max: 100 }],
    categories: ['Q1', 'Q4'],
    series: [{ name: 'Rate', values: [94, 99.1] }],
  }
  const before = { slides: [{ shapes: [] }, { shapes: [] }, { shapes: [{ name, chart }] }] }
  const after = structuredClone(before)
  const updated = after.slides[2].shapes[0].chart
  updated.series[0].values[1] = 97
  verifyStableObjects(before, after, [name])
  for (const drift of [
    { axes: [] },
    { categories: ['Q4', 'Q1'] },
    { series: [{ name: 'Other' }] },
  ]) {
    after.slides[2].shapes[0].chart = { ...updated, ...drift }
    assert.throws(() => verifyStableObjects(before, after, [name]), /Unrelated/)
  }
})

test(
  'working-copy revision preserves hand edits and stops on identity, scope and freshness conflicts',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-request-edit-'))
    t.diagnostic(root)
    const options = {
      env: { ...process.env, XDOC_FIELD_DATE: '2026-12-27' },
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    }
    const run = (...args) =>
      JSON.parse(execFileSync(process.env.XDOC_TEST_BIN, ['pptx', ...args, '--json'], options))
    function apply(name, ops, source) {
      const path = join(root, name + '.json')
      const output = join(root, name + '.pptx')
      writeJson(path, { schemaVersion: 'pptx-patch/v1', ops })
      run('apply', ...(source ? ['-i', source] : []), '-p', path, '-o', output)
      return output
    }
    function study(name, input) {
      const dir = join(root, name)
      const before = fileIdentity(input)
      runNode([join(repoRoot, 'tools/request-edit-study.mjs'), input, dir], options)
      assert.deepEqual(fileIdentity(input), before)
      return read(join(dir, 'study.json'))
    }
    const original = apply('original', plan.patch.ops)
    const manual = apply(
      'manual',
      [
        { op: 'set-shape', slide: 0, shape: { name: 'S0_Title' }, dx: '18pt' },
        { op: 'set-shape', slide: 4, shape: { name: 'S4_Attribution' }, dy: '-12pt' },
        // A user can reuse a chart name on a different slide.
        {
          op: 'add-chart',
          slide: 0,
          name: 'S2_ExhibitChart0',
          kind: 'area',
          x: '9in',
          y: '0.15in',
          w: '3in',
          h: '1.3in',
          data: { categories: ['A', 'B'], series: [{ name: 'User', values: [5, 10] }] },
        },
      ],
      original,
    )
    const result = study('revision', manual)
    assert.equal(result.status, 'verified')
    for (const data of [result.originalData, result.revisedData]) {
      assert.equal(data.notes, 2)
      assert.equal(data.workbooks.length, 4)
    }
    const q4 = (data) =>
      Object.fromEntries(
        data.workbooks.map(({ slide, name, cells }) => [slide + '/' + name, cells.B5]),
      )
    const originalQ4 = {
      '2/S1_ExhibitChart0': 310,
      '3/S2_ExhibitChart0': 99.1,
      '4/S3_ExhibitChart0': 310,
      '4/S3_ExhibitChart1': 2790,
    }
    assert.deepEqual(q4(result.originalData), originalQ4)
    assert.deepEqual(q4(result.revisedData), {
      ...originalQ4,
      '3/S2_ExhibitChart0': 97,
      '4/S3_ExhibitChart1': 9300,
    })
    assert.deepEqual(
      result.pages.filter((p) => p.before === p.after).map((p) => p.slide),
      [1, 2, 5],
    )
    const before = run('inspect', original)
    const after = read(join(root, 'revision/charts/final-inspect.json'))
    const userChart = (doc) => doc.slides[0].shapes.find((s) => s.name === 'S2_ExhibitChart0')
    const added = userChart(run('inspect', manual))
    assert.ok(added?.chart)
    assert.deepEqual(userChart(after), added)
    for (const [slide, name, axis, delta] of [
      [0, 'S0_Title', 'xEmu', 18],
      [4, 'S4_Attribution', 'yEmu', -12],
    ]) {
      const coord = (doc) => doc.slides[slide].shapes.find((s) => s.name === name).bbox[axis]
      assert.equal(coord(after) - coord(before), delta * 12700)
    }
    const title = { name: 'S3_Title' }
    for (const [reason, op] of [
      ['duplicate-name', { op: 'set-shape', shape: { name: 'S3_Label' }, name: title.name }],
      ['missing-target', { op: 'remove-shape', shape: title }],
      [
        'grouped-target',
        { op: 'add-group', name: 'User group', shapes: [title, { name: 'S3_Body' }] },
      ],
    ]) {
      const copy = apply(reason, [{ slide: 3, ...op }], manual)
      const stopped = study(reason, copy)
      assert.equal(stopped.status, 'stopped')
      assert.deepEqual(stopped.conflict, { reason, slide: 3, name: title.name, kind: 'text' })
      assert.ok(!existsSync(join(root, reason, 'text')))
    }

    const dir = join(root, 'revision/text')
    const candidate = join(dir, 'candidate.pptx')
    const reject = (name, dryRun) => {
      const report = runNodeStatus(
        [
          skillPath('scripts/cli/edit/contract-gate.mjs'),
          '--contract',
          join(dir, 'edit-contract.json'),
          '--candidate',
          candidate,
          '--dry-run',
          dryRun,
          '--strict',
          '--json',
          '--output',
          join(dir, name + '.json'),
        ],
        2,
        options,
      )
      return JSON.parse(report.stdout)
    }
    const outside = read(join(dir, 'edit.json'))
    outside.ops.push({ op: 'set-shape', slide: 0, shape: { name: 'S0_Title' }, dx: '5pt' })
    const extra = join(root, 'outside.json')
    writeJson(extra, outside)
    const dry = join(root, 'outside-dry-run.json')
    writeJson(dry, run('apply', '-i', manual, '-p', extra, '-o', candidate, '--dry-run'))
    const blocked = reject('out-of-scope', dry)
    assert.ok(blocked.blockers.some((b) => b.code === 'dry-run-op-outside-contract'))
    assert.equal(blocked.agentGate.nextAction, 'review-out-of-scope-changes')
    const saved = readFileSync(manual)
    try {
      writeFileSync(manual, readFileSync(original))
      const stale = reject('stale', join(dir, 'dry-run.json'))
      assert.equal(stale.agentGate.nextAction, 'refresh-inspect')
      assert.ok(stale.blockers.some((b) => b.code === 'source-hash-stale'))
    } finally {
      writeFileSync(manual, saved)
    }
  },
)
