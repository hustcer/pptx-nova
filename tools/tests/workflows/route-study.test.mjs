import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  buildRouteStudy,
  planRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { verifyRouteStudy } from '../../../pptx-nova/scripts/lib/create/route-readback.mjs'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { createAssetContext } from '../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs'
import { storedZip } from '../helpers/pptx-package.mjs'
import { repoRoot, runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import { routeBaseline } from '../../lib/route-baseline.mjs'

const read = (file) => JSON.parse(readFileSync(file))
const fixture = (name = 'route') =>
  read(new URL('../fixtures/design-roadmap/' + name + '.json', import.meta.url))
function build(task) {
  const { content, lock } = planRouteStudy(task)
  return buildRouteStudy(content, lock)
}
test('Cartesian study retains the baseline claims and the common coordinate frame after the extreme point is omitted', () => {
  const task = fixture()
  const { content, lock } = planRouteStudy(task)
  const baseline = routeBaseline(task)
  for (const [i, page] of content.slides.entries()) {
    assert.equal(page.type, baseline.content.slides[i].type)
    for (const field of ['label', 'title', 'body', 'source'])
      assert.equal(page.data[field], baseline.content.slides[i].data[field])
  }
  const [overview, detail, compare] = lock.routeStudy.views
  const [prior, next] = compare.panels
  assert.deepEqual(
    detail.panels[0].stations.map((p) => p.id),
    ['B', 'C', 'D'],
  )
  assert.equal(prior.scale, next.scale)
  assert.equal(prior.origin[1], next.origin[1])
  for (const p of next.stations) {
    const old = prior.stations.find((s) => s.id === p.id)
    assert.equal(old.cy, p.cy)
    assert.ok(Math.abs(p.cx - old.cx - (next.origin[0] - prior.origin[0])) < 1e-6)
  }
  for (const panel of [overview.panels[0], prior, next]) {
    for (const { id, cx, cy } of panel.stations) {
      const { x, y } = task.source.places.find((p) => p.id === id)
      assert.ok(Math.abs(cx - 0.55 - panel.origin[0] - x * panel.scale) < 1e-6)
      assert.ok(Math.abs(cy - 2.9 - panel.origin[1] - y * panel.scale) < 1e-6)
    }
  }
  task.source.places.reverse()
  assert.deepEqual(planRouteStudy(task).content.slides, content.slides)
  const patch = build(task).patch
  assert.equal(patch.ops.filter((o) => o.op === 'add-freeform').length, 11)
  assert.equal(patch.ops.filter((o) => o.op === 'add-connector').length, 2)
  assert.ok(patch.ops.some((o) => o.name === 'S2_ExhibitPath1_B_D'))
})
test('another route changes focus and segments without a new page type', () => {
  const task = fixture('alternate-route')
  assert.ok(planRouteStudy(task).content.slides.every((p) => p.type === 'cartesianSceneSlide'))
  assert.ok(build(task).patch.ops.some((o) => o.name === 'S2_ExhibitPath1_B_E'))
})
test('unlocated workflow keeps labels outside photographs, never invents physical strokes or a crop', () => {
  const task = fixture('photo-route')
  const ops = build(task).patch.ops
  assert.equal(ops.filter((o) => o.op === 'add-connector').length, 10)
  assert.ok(!ops.some((o) => o.op === 'add-freeform'))
  task.photo = { id: 'subject', sha256: 'a'.repeat(64), credit: 'Test' }
  const { views } = planRouteStudy(task).lock.routeStudy
  assert.equal(views[1].picture.anchor, null)
  assert.deepEqual(views[1].picture.crop, { left: 0, right: 0, top: 0, bottom: 0 })
  assert.throws(() => build(task), /photograph/)
  task.photo.span = 0.5
  assert.throws(() => build(task), /anchor/)
  task.photo.anchor = [0.9, 0.05]
  const { crop } = planRouteStudy(task).lock.routeStudy.views[1].picture
  assert.deepEqual(crop, { left: 0.5, right: 0, top: 0, bottom: 0.5 })
})
for (const [label, mutate, error] of [
  [
    'comparison exceeding the 12-node stage',
    (t) => t.source.places.push({ id: 'F', label: '返程', x: 15, y: 0 }),
    /three to five/,
  ],
  ['foreign operations', (t) => (t.source.ops = []), /Unsupported/],
  ['external paths', (t) => (t.photo = { path: '/foo' }), /Unsupported/],
  ['duplicate IDs', (t) => (t.source.places[0].id = 'B'), /identity/],
  ['missing coordinates', (t) => delete t.source.places[0].x, /coordinates/],
  ['direction reversal', (t) => t.source.after.reverse(), /ordered route/],
  ['wrong bypass', (t) => (t.source.focus = 'D'), /ordered route/],
  [
    'stale copy after a valid bypass change',
    (t) => {
      t.source.focus = 'D'
      t.source.after = ['A', 'B', 'C', 'E']
    },
    /Review the three titles/,
  ],
  [
    'survey without a reference',
    (t) => {
      t.source.coordinates = 'plan'
      t.source.kind = 'survey'
    },
    /position basis/,
  ],
  ['unmarked scale', (t) => (t.caption = '实测'), /示意/],
  ['overlapping labels', (t) => (t.source.places[1].x = 0.1), /collide/],
  [
    'stroke through unrelated station',
    (t) => {
      t.source.before = ['A', 'D', 'C', 'B', 'E']
      t.source.after = ['A', 'D', 'B', 'E']
      t.copyFor.path = ['A 入口', 'D 装箱', 'C 复核', 'B 分拣', 'E 出口']
    },
    /crosses station/,
  ],
  [
    'overflowing label',
    (t) => {
      t.source.places[0].label = '入口'.repeat(25)
      t.copyFor.path[0] = 'A ' + t.source.places[0].label
    },
    /fit|capacity|overflow|lines|width|exceed/i,
  ],
])
  test('reject ' + label, () => {
    const task = fixture()
    mutate(task)
    assert.throws(() => build(task), error)
  })
test('lock replay rejects stale mappings and reversed arrow commands even when shape names match', () => {
  const { lock, content } = planRouteStudy(fixture())
  const { patch } = buildRouteStudy(content, lock)
  const dir = mkdtempSync(join(tmpdir(), 'route-lock-'))
  const file = (n) => join(dir, n + '.json')
  lock.output = { runDir: dir, finalPptx: join(dir, 'final.pptx') }
  for (const [name, value] of Object.entries({ lock, content, patch, outline: lock.slides }))
    writeJson(file(name), value)
  const args = [
    skillPath('scripts/cli/create/check-lock.mjs'),
    '--lock',
    file('lock'),
    '--content',
    file('content'),
    '--patch',
    file('patch'),
    '--json',
  ]
  runNode(args)
  const pathOp = patch.ops.find((o) => o.op === 'add-freeform')
  const reversedKeys = Object.fromEntries(Object.entries(pathOp).reverse())
  patch.ops[patch.ops.indexOf(pathOp)] = reversedKeys
  writeJson(file('patch'), patch)
  runNode(args)
  patch.ops.find((o) => o.op === 'add-freeform').path.commands.reverse()
  writeJson(file('patch'), patch)
  assert.match(runNodeStatus(args, 1).stdout, /route-study-drift/)
  lock.routeStudy.views[0].panels[0].stations[0].id = 'Z'
  assert.throws(() => buildRouteStudy(content, lock), /mapping changed/)
})
const live = { skip: !process.env.XDOC_TEST_BIN }
function checkDamagedSlide(dir, pattern, replacement, reason) {
  const pkg = readPptxPackage(join(dir, 'candidate.pptx'))
  const slide = pkg.slides()[0].part
  const xml = pkg.partBytes(slide).toString()
  const damaged = xml.replace(pattern, replacement)
  assert.notEqual(damaged, xml)
  const path = join(mkdtempSync(join(tmpdir(), 'route-damage-')), 'candidate.pptx')
  writeFileSync(
    path,
    storedZip(
      pkg.partNames().map((name) => [name, name === slide ? damaged : pkg.partBytes(name)]),
      { checksums: true },
    ),
  )
  const load = (name) => read(join(dir, name + '.json'))
  assert.throws(
    () =>
      verifyRouteStudy(
        path,
        load('design-inspect'),
        load('patch'),
        load('deck_lock').routeStudy.views,
      ),
    reason,
  )
}
function rehearse(mode, photos = []) {
  const root = mkdtempSync(join(tmpdir(), 'route-replay-'))
  const dir = join(root, mode)
  runNode([join(repoRoot, 'tools/route-study.mjs'), mode, dir, ...photos], {
    env: { ...process.env, XDOC_FIELD_DATE: '2026-12-26' },
  })
  return dir
}
test(
  'live route motion preserves independent paths and reattaches the incoming and outgoing links',
  live,
  (t) => {
    const dir = join(rehearse('route'), 'route')
    t.diagnostic(dir)
    const load = (name) => read(join(dir, name + '.json'))
    const { changed, links, paths } = load('movement')
    assert.equal(links, 2)
    assert.equal(paths, 11)
    checkDamagedSlide(
      dir,
      /(name="S0_ExhibitPath0_A_B".*?<a:xfrm)>/s,
      '$1 flipH="1">',
      /transformed route stroke/,
    )
    checkDamagedSlide(dir, /name="S0_ExhibitPath0_A_B"/, '$& hidden="1"', /hidden/)
    checkDamagedSlide(
      dir,
      /(name="S0_ExhibitPath0_A_B".*?<a:ln w=")\d+"/s,
      '$1' + '0"',
      /altered arrow/,
    )
    assert.deepEqual(
      changed.map((c) => c.delta),
      [164592, 384048, 384048, 384048],
    )
    const inspect = load('design-inspect')
    const path = inspect.slides[0].shapes.find((s) => s.freeform).freeform.path
    path.commands[1].x += 1
    assert.throws(
      () =>
        verifyRouteStudy(
          join(dir, 'candidate.pptx'),
          inspect,
          load('patch'),
          load('deck_lock').routeStudy.views,
        ),
      /direction changed/,
    )
  },
)
test(
  'live photo replacement preserves unrelated objects and the third PNG',
  { skip: live.skip || !process.env.ROUTE_STUDY_PHOTOS },
  (t) => {
    const dir = rehearse('photos', [process.env.ROUTE_STUDY_PHOTOS])
    t.diagnostic(dir)
    assert.equal(read(join(dir, 'photo-comparison.json')).unchanged, 36)
    const root = join(dir, 'rise')
    checkDamagedSlide(
      root,
      /r:embed="[^"]+"/,
      'r:embed="missing"',
      /Missing internal OPC relationship/,
    )
    const file = join(root, 'assets_manifest.json')
    const manifest = read(file)
    const { content, lock } = planRouteStudy(read(join(dir, 'rise.json')))
    const buildPhoto = () => buildRouteStudy(content, lock, createAssetContext(manifest, file))
    const entry = manifest.entries[0]
    entry.pptxUse.slotId = 'another.slot'
    assert.throws(buildPhoto, /registered for slot/)
    entry.pptxUse.slotId = 'route.subject'
    delete entry.source
    assert.throws(buildPhoto, /photograph/)
  },
)
