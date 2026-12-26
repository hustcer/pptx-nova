import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fixture } from '../helpers/image-inputs.mjs'
import { makeTasks } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { skillPath } from '../helpers/common.mjs'
import { contract, digest, json, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import {
  assessLocalEdit,
  checkLocalEdit,
  checkLocalSource,
  localReport,
  localInstructions,
} from '../../../pptx-nova/scripts/lib/images/local-edit.mjs'

const spec = {
  width: 400,
  height: 300,
  editable: [
    [5, 5, 40, 40],
    [330, 230, 64, 64],
  ],
  protected: [[104, 108, 72, 64]],
  tolerancePx: 5,
}
const frame = (dx = 0, dy = 0, edit = true) => ({
  width: 400,
  height: 300,
  pixel(x, y) {
    if (
      edit &&
      ((x >= 5 && x < 45 && y >= 5 && y < 45) || (x >= 330 && x < 394 && y >= 230 && y < 294))
    )
      return 0xa040e2
    x -= dx
    y -= dy
    return x >= 110 && x < 158 && y >= 114 && y < 160 ? ((x * 131 + y * 53) % 256) * 0x010101 : 0
  },
})
const before = frame(0, 0, false)
const measure = (after) => assessLocalEdit(spec, before, after)
test('local edit uses the same bounded integer contract in intents and plans', () => {
  const schema = (name) =>
    json(skillPath('assets/schemas/image-' + name + '.schema.json')).properties
  assert.deepEqual(
    schema('intent').localEdit,
    schema('plan').items.items.properties.placements.items.properties.revisionChecks.properties
      .localEdit,
  )
  const check = (patch) => {
    const localEdit = { ...spec, ...patch }
    contract('intent', {
      schemaVersion: version('intent'),
      placementId: 'scene',
      baseline: '0'.repeat(64),
      kind: 'detail',
      goal: 'Repaint',
      change: ['Tiles'],
      preserve: ['Marker'],
      allowedChanges: [],
      localEdit,
    })
    checkLocalEdit(localEdit)
  }
  check({})
  check({ protected: [[45, 5, 16, 16]] })
  for (const patch of [
    { targets: ['only one'] },
    { editable: [] },
    { protected: [] },
    { protected: [[104, 108, 15, 30]] },
    {
      protected: [
        [104, 108, 16, 16],
        [105, 108, 20, 20],
      ],
    },
    { editable: [[0, 0, 400, 300]] },
    { editable: [[0, 0, 0, 1]] },
    { editable: [[-1, 0, 1, 1]] },
    { editable: [[399, 299, 2, 1]] },
    { editable: [[1.2, 2, 3, 4]] },
    { editable: [[1, 2, 3]] },
    { editable: Array(9).fill([1, 1, 1, 1]) },
    { width: 4000, height: 3000 },
    { tolerancePx: 33 },
    { tolerancePx: -1 },
    { unexpected: true },
  ])
    assert.throws(() => check(patch))
  assert.match(localInstructions(spec, false), /左上角.*104,108,72,64/)
})
test('pixel distance is inclusive, signed and measured from the original', () => {
  const exact = measure(frame(-3, 4))
  assert.equal(exact.status, 'stable')
  assert.deepEqual(exact.changed, [1600, 4096])
  const moved = measure(frame(-4, 4))
  assert.deepEqual(moved.tracks[0], { dx: -4, dy: 4, error: 0, status: 'drift' })
  assert.ok(moved.reasons.includes('anchor-drift'))
  assert.equal(measure(frame(64)).tracks[0].status, 'uncertain')
})
test('local edit checks untouched pixels outside anchors and every requested region', () => {
  const after = frame()
  const overlay = (fn) => measure({ ...after, pixel: (x, y) => fn(x, y) ?? after.pixel(x, y) })
  assert.ok(overlay((x) => (x >= 180 ? 0x202020 : null)).reasons.includes('outside-color'))
  assert.ok(
    overlay((x, y) => (x < 50 && (x !== 10 || y !== 10) ? 0 : null)).reasons.includes(
      'target-unconfirmed',
    ),
  )
  const tile = overlay((x, y) => (x >= 256 && x < 304 && y >= 64 && y < 112 ? 0xffffff : null))
  assert.ok(tile.outside < 0.03)
  assert.deepEqual(tile.reasons, ['outside-change'])
  assert.deepEqual([tile.worst.x, tile.worst.y], [256, 64])
  assert.ok(overlay((x, y) => (x > 300 && y < 200 ? 0xffff00 : null)).outside > 0.03)
  assert.deepEqual(overlay((x) => (x < 50 ? 0 : null)).reasons, ['target-unconfirmed'])
  assert.deepEqual(overlay((x) => (x === 399 ? -1 : null)).reasons, ['alpha'])
  assert.deepEqual(measure(null).reasons, ['unsupported-raster'])
  assert.deepEqual(measure({ ...after, height: 299 }).reasons, ['canvas-mismatch'])
})
test('low texture, erased details and repeated features cannot certify stability', () => {
  for (const pixel of [() => 0, (x) => (x % 4 < 2 ? 0 : 0xffffff)]) {
    const flat = { ...before, pixel }
    assert.ok(assessLocalEdit(spec, flat, flat).reasons.includes('anchor-uncertain'))
  }
  assert.equal(measure({ ...before, pixel: () => 0 }).tracks[0].status, 'uncertain')
})

test('local edits preflight provider sizes, aspect ratio, permissions and opaque output', (t) => {
  const { plan, content } = fixture(t, 'host-native')
  const item = plan.items[0]
  const p = item.placements[0]
  const exact = { width: 1200, height: 900 }
  const other = { width: 1600, height: 1200 }
  p.revisionGoal = 'Repaint tiles'
  p.revisionChecks = {
    kind: 'detail',
    beforeHash: '0'.repeat(64),
    change: ['Change color'],
    preserve: ['Desk'],
    localEdit: { ...spec, ...exact, targets: ['Cyan', 'Blue'] },
  }
  const tasks = (patch = {}) =>
    makeTasks(plan, content, { studio: {}, mode: 'api', sizes: [other, exact], ...patch })
  assert.throws(() => tasks({ sizes: [other] }), /No feasible/)
  const task = tasks()[0]
  assert.deepEqual(task.request.size, exact)
  assert.doesNotMatch(task.request.prompt, /Cyan|104,108/)
  item.background = 'transparent'
  assert.throws(() => tasks(), /opaque/)
  delete item.background
  item.requestRatio = '3:2'
  assert.throws(() => tasks({ mode: 'host-native' }), /ratio/)
  item.requestRatio = '4:3'
  item.useRevisionText = true
  p.revisionChecks.originalReference = {
    role: 'composition',
    format: 'png',
    history: '1'.repeat(64),
  }
  const referencePolicy = { allowReferenceUpload: true, roles: ['composition'], maxReferences: 1 }
  assert.throws(() => tasks({ referencePolicy }), /explicit permission/)
  const allowed = {
    sizes: [exact],
    referencePolicy: { ...referencePolicy, allowRevisionText: true },
  }
  const constrained = tasks(allowed)[0].request.prompt
  assert.match(constrained, /5,5,40,40\] → Cyan/)
  const instruction = localInstructions(p.revisionChecks.localEdit, true)
  delete p.revisionChecks.localEdit
  const control = tasks(allowed)[0].request.prompt
  assert.doesNotMatch(control, /Cyan|104,108/)
  assert.equal(constrained.replace(instruction + ' ', ''), control)
})

const root = process.env.NOVA_LOCAL_EDIT_REPLAY
test(
  'Batch 24 replay checks original hashes, two failures, controls and both repairs',
  { skip: !root },
  () => {
    const { images } = json(new URL('../../fixtures/nova-images/host-layout.json', import.meta.url))
    const cases = [
      [
        [
          [345, 650, 395, 280],
          [1090, 600, 380, 270],
        ],
        [808, 773, 185, 94],
      ],
      [
        [
          [125, 530, 251, 250],
          [565, 536, 315, 366],
        ],
        [398, 718, 115, 65],
      ],
      [
        [
          [135, 560, 335, 263],
          [700, 615, 503, 318],
        ],
        [509, 737, 151, 60],
      ],
      [
        [
          [382, 631, 407, 304],
          [1075, 560, 338, 276],
        ],
        [832, 765, 202, 92],
      ],
    ]
    function load(name, retry = false) {
      const bytes = readFileSync(join(root, retry ? 'jpeg' : '', name + '.png'))
      assert.equal(digest(bytes), images[name])
      return bytes
    }
    for (const [i, [editable, anchor]] of cases.entries()) {
      const localEdit = { width: 1536, height: 1024, tolerancePx: 8, editable, protected: [anchor] }
      const original = load('view' + i)
      checkLocalEdit(localEdit)
      checkLocalSource(localEdit, original)
      const initial = localReport({ localEdit }, original, load('edit' + i))
      const drift = i === 1 || i === 2
      // Original review scored prop placement. The stricter pixel check also
      // sees changes around the front edge of the table in the controls.
      assert.equal(initial.tracks[0].status, drift ? 'drift' : 'stable', JSON.stringify(initial))
      assert.ok(initial.reasons.includes('outside-change'))
      if (drift) {
        assert.ok(initial.reasons.includes('anchor-drift'))
        const repair = localReport({ localEdit }, original, load('edit' + i + 'retry', true))
        assert.equal(repair.status, 'stable', JSON.stringify(repair))
      }
    }
  },
)
