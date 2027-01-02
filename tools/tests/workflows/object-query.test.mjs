import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import {
  buildRouteStudy,
  planRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { queryObjects } from '../../../pptx-nova/scripts/lib/edit/object-query.mjs'

const cli = fileURLToPath(new URL('../../../pptx-nova/scripts/cli/edit/', import.meta.url))
const run = (name, args) =>
  spawnSync(process.execPath, [join(cli, name + '.mjs'), ...args], { encoding: 'utf8' })
function success(result) {
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}
function fails(result, pattern) {
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, pattern)
}
const commands = [
  { type: 'move', x: 0, y: 0 },
  { type: 'line', x: 1, y: 2 },
  { type: 'move', x: 2, y: 0 },
]
const wave = {
  id: 2,
  patchSelector: { id: 2 },
  shapeType: 'freeform',
  name: 'Wave',
  freeform: { status: 'supported', path: { width: 3, height: 3, commands } },
}
const shapes = [
  wave,
  {
    id: 3,
    name: 'Group',
    shapeType: 'group',
    groupChildTransforms: [{ id: 4, name: 'Wave', parentId: 3 }],
  },
  { id: 5, name: 'Title', textPreview: 'hello world', shapeType: 'textBox' },
]
const report = {
  schemaVersion: 'pptx-inspect/v1',
  status: 'success',
  presentation: { slideCount: 1, slideSize: { wEmu: '12192000', hEmu: '6858000' } },
  slides: [{ index: 0, shapes, animations: [{ id: 7, targets: [{ shapeId: 2 }] }] }],
}
test('object queries page lists and only expand the requested path or object', () => {
  const query = (options) =>
    queryObjects(
      report,
      { summary: { slideCount: 1 }, risks: [{ slide: 0, code: 'test', objectId: 2 }] },
      { slide: 0, ...options },
    )
  assert.equal(query({ limit: 1 }).matches.nextOffset, 1)
  assert.equal(query({ offset: 2 }).matches.items[0].id, 5)
  assert.equal(query({ text: 'world' }).matches.total, 1)
  assert.equal(query({ group: 3 }).matches.items[0].identityOnly, true)
  assert.equal(query({ id: 4 }).target, undefined)
  assert.throws(() => query({ name: 'Wave' }), /Ambiguous/)
  assert.throws(() => query({ id: 8 }), /not found/)
  assert.throws(() => query({ id: 5 }), /patch selector/)
  const summary = query({ id: 2 })
  assert.equal(summary.path.contours, 2)
  assert.equal(summary.path.commands, undefined)
  assert.equal(summary.object, undefined)
  assert.deepEqual(summary.context.animationIds.items, [7])
  assert.equal(query({ detail: 'risks' }).byCode.test, 1)
  assert.deepEqual(query({ id: 2, detail: 'path' }).path.commands, commands)
  assert.deepEqual(query({ id: 2, detail: 'full' }).object, wave)
})
test('offline inspect cannot issue an edit binding or silently change selectors', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'query-')), 'inspect.json')
  writeFileSync(file, JSON.stringify(report))
  const args = ['--inspect', file, '--slide', '0', '--id', '2']
  const result = success(run('query', args))
  assert.equal(result.evidence.bound, false)
  assert.equal(result.query, undefined)
  assert.equal(result.target, undefined)
  fails(run('query', [...args, '--id', '3']), /Duplicate/)
  fails(run('query', [...args, '--preview-dir', 'test']), /Usage/)
  writeFileSync(file, JSON.stringify({ ...report, slides: [] }))
  fails(run('query', args), /complete/)
})
const bin = process.env.XDOC_TEST_BIN
test(
  'live query binds one connected object and rejects stale or conflicting evidence',
  { skip: !bin },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'live-query-'))
    const path = (name) => join(dir, name)
    const deck = path('source.pptx')
    const { content, lock } = planRouteStudy(
      JSON.parse(readFileSync(new URL('../fixtures/design-roadmap/route.json', import.meta.url))),
    )
    writeFileSync(path('patch.json'), JSON.stringify(buildRouteStudy(content, lock).patch))
    execFileSync(bin, ['pptx', 'apply', '-p', path('patch.json'), '-o', deck, '--json'])
    const args = ['--source', deck, '--dir', path('snapshot'), '--xdoc-bin', bin, '--slide', '1']
    const preview = process.platform === 'darwin' ? ['--preview-dir', path('preview')] : []
    const q = success(run('query', [...args, '--name', 'S1_ExhibitNode0', ...preview]))
    if (preview.length) assert.ok(existsSync(q.preview.crop))
    assert.equal(q.context.connections.items[0].id, 9)
    assert.deepEqual(success(run('query', [...args, '--id', '6'])).query, q.query)
    const draft = {
      schemaVersion: 'pptx-nova-edit-contract/v1',
      scope: 'single-object',
      operationKind: 'style',
      request: 'Change node fill',
      source: { query: q.query },
      targets: [
        { ...q.target, id: 'node', opIndexes: [0], expected: { changeCategories: ['style'] } },
      ],
      allowedChanges: ['style'],
      preserve: ['slide-count', 'non-target-shapes'],
      requiredEvidence: ['dry-run', 'semantic-diff', 'png-preview', 'vision-diff'],
    }
    function contract(data) {
      writeFileSync(path('draft.json'), JSON.stringify(data))
      return run('contract', [
        '--draft',
        path('draft.json'),
        '--source',
        deck,
        '--output',
        path('contract.json'),
        '--overwrite',
        '--json',
      ])
    }
    const other = structuredClone(draft)
    other.targets[0].selector.shape.id = 9
    fails(contract(other), /differs/)
    const stale = structuredClone(draft)
    stale.source.sha256 = '0'.repeat(64)
    fails(contract(stale), /conflicts/)
    success(contract(draft))
    const patch = path('style.json')
    writeFileSync(
      patch,
      JSON.stringify({
        schemaVersion: 'pptx-patch/v1',
        ops: [
          {
            op: 'set-shape',
            slide: q.target.slide,
            shape: q.target.selector.shape,
            fill: { type: 'solid', color: '229955' },
          },
        ],
      }),
    )
    const apply = (input, output) =>
      execFileSync(bin, ['pptx', 'apply', '-i', input, '-p', patch, '--json', ...output])
    apply(deck, ['--dry-run'])
    const candidate = path('candidate.pptx')
    apply(deck, ['-o', candidate])
    const inspect = (file) =>
      JSON.parse(execFileSync(bin, ['pptx', 'inspect', file, '--json'])).slides.map((s) => s.shapes)
    const before = inspect(deck),
      after = inspect(candidate)
    const index = before[1].findIndex((s) => s.id === q.query.id)
    assert.notDeepEqual(after[1][index], before[1][index])
    before[1][index] = after[1][index]
    assert.deepEqual(after, before)
    apply(candidate, ['-o', path('repeat.pptx')])
    assert.deepEqual(inspect(path('repeat.pptx')), after)
    const bytes = readFileSync(deck)
    writeFileSync(deck, 'changed')
    fails(run('query', args), /Stale/)
    fails(contract(draft), /source changed/)
    writeFileSync(deck, bytes)
    const layout = readFileSync(q.evidence.layoutPath)
    writeFileSync(q.evidence.layoutPath, '{}')
    fails(run('query', args), /evidence changed/)
    writeFileSync(q.evidence.layoutPath, layout)
    writeFileSync(q.query.inspectPath, '{}')
    fails(run('query', args), /evidence changed/)
    fails(contract(draft), /evidence changed/)
  },
)
