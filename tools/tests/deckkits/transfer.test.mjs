import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { createAssetContext } from '../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs'
import { fileSha256 } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { selectDeckKit } from '../../../pptx-nova/scripts/lib/deckkits/selection.mjs'
import { fitCapability } from '../../../pptx-nova/scripts/lib/deckkits/capability-fit.mjs'
import { focalInterval, subjectCrop } from '../../../pptx-nova/scripts/lib/images/geometry.mjs'
import { transferDeckkit } from '../../lib/deckkit-transfer.mjs'
import { verifyTransfer } from '../../lib/deckkit-transfer-readback.mjs'
import { read, save } from '../../lib/study-evidence.mjs'
import { operationsSource } from '../helpers/operations-pilot.mjs'
import { jpeg } from '../helpers/image-inputs.mjs'

const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/' + name + '.json', import.meta.url))
const temp = () => mkdtempSync(join(tmpdir(), 'deckkit-transfer-'))

test('ordered evidence keeps chart units, native rows, revisions and category alignment', () => {
  for (const revision of [false, true]) {
    const source = operationsSource(revision)
    source.requests.rows.reverse()
    const { target, reference } = transferDeckkit('ordered-comparison', source)
    const { ops } = target.plan.patch
    assert.equal(reference.report.deckkit.id, 'cartesian')
    assert.equal(target.report.deckkit.id, 'clear-impact')
    assert.deepEqual(
      target.report.pages.map((p) => p.layoutId),
      ['side', 'chartLeft', 'chartRight'],
    )
    assert.match(target.limits[0], /同页双图/)
    const charts = ops.filter((o) => o.op === 'add-chart')
    const table = ops.find((o) => o.op === 'add-table')
    assert.equal(charts.length, 2)
    for (const chart of charts) assert.deepEqual(chart.data.categories, source.keys)
    assert.deepEqual(charts[0].data.series[0].values, [120, 185, 240, 310])
    assert.deepEqual(charts[1].data.series[0].values, [7200, 6475, 4800, revision ? 9300 : 2790])
    assert.deepEqual(
      table.data[4],
      revision ? ['Q4', '310', '97', '9300'] : ['Q4', '310', '99.1', '2790'],
    )
    assert.match(target.report.pages[0].title, revision ? /增加 2100/ : /减少 4410/)
  }
  const invalid = operationsSource()
  invalid.success.population = 'people'
  assert.throws(() => transferDeckkit('ordered-comparison', invalid), /denominator/)
})

test('independent fits agree on fractional counts and ties without sharing chart placement', () => {
  const input = operationsSource()
  input.requests.decimals = 1
  for (const i of [0, 3]) {
    input.requests.rows[i].value = 0.1
    input.success.rows[i].value = 0.965
  }
  input.success.rows.reverse()
  const original = structuredClone(input)
  for (const [id, slides] of [
    ['clear-impact', [1, 2]],
    ['cartesian', [3, 3]],
  ]) {
    const { plan, report } = fitCapability(id, 'ordered-comparison', input)
    const charts = plan.patch.ops.filter((o) => o.op === 'add-chart' && slides.includes(o.slide))
    assert.deepEqual(
      charts.map((o) => o.slide),
      slides,
    )
    for (const chart of charts) assert.deepEqual(chart.data.categories, input.keys)
    assert.deepEqual(
      charts.map((o) => o.data.series[0].values),
      [
        [0.1, 185, 240, 0.1],
        [4, 6475, 4800, 4],
      ],
    )
    assert.equal(report.pages[slides[1]].title, '估算失败次数持平')
    if (id === 'clear-impact') {
      const table = plan.patch.ops.find((o) => o.op === 'add-table')
      assert.deepEqual(table.data[4], ['Q4', '0.1', '96.5', '4'])
    }
    assert.deepEqual(input, original)
  }
})

test('each route fit binds the declared traversal and rejects stale or ambiguous evidence', () => {
  const task = fixture('alternate-route')
  task.source.places.reverse()
  task.comparisonFirst = true
  for (const id of ['clear-impact', 'cartesian']) {
    const fit = (input) => fitCapability(id, 'directed-path', input)
    const { lock } = fit(task).plan
    const path = lock.routeStudy
      ? lock.routeStudy.views[2].panels[0].stations.map((s) => s.id)
      : lock.decisionStory.brief.route.path
    assert.deepEqual(path, ['B', 'D', 'E'])
    const stale = structuredClone(task)
    stale.source.places[0].label = '新出口'
    assert.throws(() => fit(stale), /copyFor/)
    for (const focus of ['A', 'E', 'X']) {
      const source = { ...task.source, focus, after: task.source.before.filter((k) => k !== focus) }
      assert.throws(() => fit({ ...task, source }), /interior focus/)
    }
  }
})

test('the logical path follows the focus, not the page number or the physical polyline', () => {
  for (const [input, path] of [
    [undefined, ['B', 'C', 'D']],
    [fixture('alternate-route'), ['B', 'D', 'E']],
  ]) {
    const { target } = transferDeckkit('directed-path', input)
    const steps = target.plan.lock.decisionStory.brief.route
    assert.deepEqual(steps.path, path)
    const links = target.plan.patch.ops.filter((o) => o.slide === 2 && o.op === 'add-connector')
    assert.equal(links.length, 2)
    for (const [i, op] of links.entries()) {
      assert.equal(op.begin.shape.name, 'S2_StepTitle' + i)
      assert.equal(op.end.shape.name, 'S2_StepTitle' + (i + 1))
      assert.equal(op.line.tailEnd.type, 'triangle')
    }
    assert.match(target.limits[0], /物理轨迹/)
  }
})

function photoInput() {
  const dir = temp()
  const task = fixture('photo-route')
  const image = join(dir, 'subject.jpg')
  const bytes = jpeg(1)
  // The baseline fixture uses one 8x8 block. Make it square without changing its block count.
  bytes.writeUInt16BE(1, bytes.indexOf(Buffer.from('ffc0000b', 'hex')) + 7)
  writeFileSync(image, bytes)
  task.photo = {
    id: 'subject',
    credit: 'Fixture',
    anchor: [0.7, 0.38],
    span: 0.5,
    sha256: fileSha256(image),
  }
  const manifest = {
    schemaVersion: 'pptx-nova-assets-manifest/v1',
    entries: [
      {
        id: 'subject',
        kind: 'photo',
        path: 'subject.jpg',
        status: 'available',
        source: { kind: 'user' },
        licenseRisk: 'none',
        pptxUse: {
          slotId: 'route.subject',
          fitPolicy: 'cover',
          sourcePixels: { width: 1, height: 1 },
        },
      },
    ],
  }
  const path = join(dir, 'assets_manifest.json')
  save(path, manifest)
  return { task, assets: createAssetContext(manifest, path), image }
}

test('region artwork trials resolve bound photographs on other pages only', () => {
  const { task, assets } = photoInput()
  const { plan, manifest } = fitCapability('editorial-photo', 'overview-detail', task, assets)
  const input = plan.content
  const mixed = assets.manifestPath + '.mixed.json'
  save(mixed, manifest)
  const drawing = input.slides[1]
  delete drawing.imageSlots
  drawing.layoutId = 'panoramic-band'
  drawing.data.artwork = [
    {
      id: 'hill',
      tone: 'ink',
      points: [
        [0, 900],
        [500, 100],
        [900, 900],
      ],
    },
  ]
  const trial = (path) =>
    selectDeckKit({ capability: { name: 'region-artwork', input, assets: path } })
  const missing = trial().rejected.find((e) => e.id === 'editorial-photo')
  assert.equal(missing.capability.status, 'missing')
  const [candidate] = trial(mixed).ranked
  assert.equal(candidate.capability.pages[0].native.image, 1)
  assert.equal(candidate.capability.pages[1].native.freeform, 1)
  drawing.imageSlots = input.slides[0].imageSlots
  const conflict = trial(mixed).rejected.find((e) => e.id === 'editorial-photo')
  assert.match(conflict.capability.reason, /unbound region/)
})

test('reframing pins the verified nested image path and rejects conflicting credit', () => {
  const { task, assets } = photoInput()
  const manifest = read(assets.manifestPath)
  const [entry] = manifest.entries
  entry.pptxUse.path = entry.path
  delete entry.path
  entry.source.path = 'different.jpg'
  entry.source.credit = task.photo.credit
  const context = createAssetContext(manifest, assets.manifestPath)
  const { target } = transferDeckkit('overview-detail', task, context)
  assert.deepEqual(
    target.manifest.entries.map((e) => e.path),
    ['subject.jpg', 'subject.jpg'],
  )
  task.photo.credit = 'Different source'
  for (const id of ['cartesian', 'editorial-photo'])
    assert.throws(() => fitCapability(id, 'overview-detail', task, context), /credit differs/)
})

test('missing manifests and crops below PPTX precision never count as photo matches', () => {
  const { task, assets } = photoInput()
  const trial = (path) =>
    selectDeckKit({
      capability: { name: 'overview-detail', input: task, assets: path, require: ['photo-crop'] },
    })
  const missing = trial(assets.manifestPath + '.missing')
  task.photo.span = 0.999999
  const rounded = trial(assets.manifestPath)
  assert.equal(rounded.selected, null)
  for (const id of ['cartesian', 'editorial-photo']) {
    assert.equal(missing.rejected.find((e) => e.id === id).capability.status, 'missing')
    assert.match(rounded.rejected.find((e) => e.id === id).capability.reason, /crop precision/)
  }
})

test('photo trials require verified bytes, a crop and an independent check for bound links', () => {
  const { task, assets } = photoInput()
  const trial = (require) =>
    selectDeckKit({
      capability: { name: 'overview-detail', input: task, assets: assets.manifestPath, require },
    })
  const both = trial(['photo-crop'])
  assert.deepEqual(
    both.ranked.map((e) => e.id),
    ['cartesian', 'editorial-photo'],
  )
  assert.deepEqual(
    trial(['photo-crop', 'bound-links']).ranked.map((e) => e.id),
    ['cartesian'],
  )
  assert.equal(
    selectDeckKit({ capability: { name: 'overview-detail', input: task } }).selected,
    null,
  )
  task.photo.sha256 = '0'.repeat(64)
  const failed = trial([])
  assert.equal(failed.selected, null)
  for (const id of ['cartesian', 'editorial-photo'])
    assert.match(failed.rejected.find((e) => e.id === id).capability.reason, /photograph changed/)
})

test('the same focal interval respects bounds before frame-specific rounding', () => {
  assert.deepEqual(focalInterval(0, 0.25), [0, 0.75])
  assert.deepEqual(focalInterval(1, 0.25), [0.75, 0])
  assert.deepEqual(focalInterval(0, 1), [0, 0])
  assert.deepEqual(focalInterval(0, 0.5, 0.25, 0.375), [0.25, 0.25])
  assert.throws(() => focalInterval(0.5, 0.5, 0.4, 0.2), /No feasible crop/)
  assert.throws(() => focalInterval(0.5, 0), /Invalid focal/)
  const point = 0.4321987
  const [start, end] = focalInterval(point, 0.5)
  assert.equal(start, point - 0.25)
  assert.equal(end, 0.5 - start)
  const crop = subjectCrop(1, 1, { mode: 'focal', focalPoint: [point, 0], zoom: 2 })
  assert.deepEqual(crop, { left: 0.1822, right: 0.3178, top: 0, bottom: 0.5 })
})

test('photo adapters retain their own frame, precision and zoom limits at the image edge', () => {
  const { task, assets } = photoInput()
  task.source.places.reverse()
  task.comparisonFirst = true
  task.photo.anchor = [1, 0]
  const fit = (id) => fitCapability(id, 'overview-detail', task, assets)
  const square = fit('cartesian').plan.lock.routeStudy.views[2].picture
  assert.deepEqual(square.crop, { left: 0.5, top: 0, right: 0, bottom: 0.5 })
  const editorial = fit('editorial-photo')
  assert.match(editorial.plan.content.slides[1].data.body, /S 裁切 → R 复审 → P 归档/)
  const detail = editorial.manifest.entries[1].pptxUse.resolvedCrop
  assert.equal(detail.left, 0.5)
  assert.equal(detail.top, 0)
  assert.equal(detail.right, 0)
  assert.ok(detail.bottom > 0.5)
  task.photo.span = 0.1
  assert.equal(fit('cartesian').plan.lock.routeStudy.views[2].picture.crop.left, 0.9)
  assert.throws(() => fit('editorial-photo'), /Invalid focal crop/)
})

test('Editorial Photo reuses the verified photograph and reframes around the source anchor', () => {
  const { task, assets, image } = photoInput()
  const { target, reference } = transferDeckkit('overview-detail', task, assets)
  assert.equal(target.report.deckkit.id, 'editorial-photo')
  assert.deepEqual(
    target.report.pages.map((p) => p.native.image),
    [1, 1],
  )
  assert.equal(assets.get('subject').slotId, 'route.subject')
  const [full, detail] = target.manifest.entries.map((e) => e.pptxUse)
  assert.equal(full.fitPolicy, 'contain')
  assert.equal(full.resolvedCrop, undefined)
  assert.equal(detail.fitPolicy, 'cover')
  const crop = detail.resolvedCrop
  assert.equal(crop.left, 0.45)
  assert.equal(crop.right, 0.05)
  assert.ok(crop.top > reference.report.pages[1].picture.crop.top)
  assert.ok(Math.abs((1 + crop.top - crop.bottom) / 2 - task.photo.anchor[1]) < 0.00001)
  writeFileSync(image, Buffer.from('changed'))
  assert.throws(() => transferDeckkit('overview-detail', task, assets), /photograph changed/)
})

test('a route without an anchored crop never becomes photographic evidence', () => {
  assert.throws(() => transferDeckkit('overview-detail'), /anchor/)
  const { task, assets } = photoInput()
  delete task.photo.anchor
  delete task.photo.span
  assert.throws(() => transferDeckkit('overview-detail', task, assets), /anchor/)
  assert.throws(() => transferDeckkit('directed-path', task, assets), /without photos/)
})

const live = { skip: !process.env.XDOC_TEST_BIN }
const cli = fileURLToPath(new URL('../../deckkit-transfer.mjs', import.meta.url))
test(
  'live comparisons bind both Create candidates, and stale evidence fails readback',
  live,
  () => {
    const root = temp()
    for (const query of ['ordered-comparison', 'directed-path']) {
      const out = join(root, query)
      execFileSync(process.execPath, [cli, query, '--out', out])
      const result = read(join(out, 'transfer.json'))
      assert.equal(result.reference.source, result.target.source)
      for (const arm of [result.reference, result.target]) {
        assert.equal(arm.candidate, fileSha256(join(out, arm.deckkit.id, 'candidate.pptx')))
        for (const [i, hash] of arm.previews.entries())
          assert.equal(
            fileSha256(
              join(out, arm.deckkit.id, 'visual-evidence/candidate/slide-' + (i + 1) + '.png'),
            ),
            hash,
          )
      }
      const { reference } = transferDeckkit(query)
      const inspect = join(out, 'clear-impact', 'design-inspect.json')
      const { slides } = read(inspect)
      if (query === 'ordered-comparison') {
        assert.equal(result.checks.table[4][3], '2790')
        slides[0].shapes.find((s) => s.shapeType === 'table').fontFacts.at(-1).text = '9300'
      } else {
        assert.equal(result.checks.edges.length, 2)
        slides[2].shapes.find((s) => s.shapeType === 'connector').connector.tailEnd.type = 'none'
      }
      writeFileSync(inspect, JSON.stringify({ slides }))
      assert.throws(
        () => verifyTransfer(reference, out, 'clear-impact'),
        /Changed comparison cell|arrow direction/,
      )
    }
  },
)

test(
  'live photo comparison binds original media and checks both crop rectangles',
  { skip: live.skip || !process.env.ROUTE_STUDY_PHOTOS },
  () => {
    const root = temp()
    const photos = join(root, 'photos')
    const route = fileURLToPath(new URL('../../route-study.mjs', import.meta.url))
    execFileSync(process.execPath, [route, 'photos', photos, process.env.ROUTE_STUDY_PHOTOS])
    const out = join(root, 'pair')
    execFileSync(process.execPath, [
      cli,
      'overview-detail',
      '--input',
      join(photos, 'earth.json'),
      '--assets',
      join(photos, 'earth', 'assets_manifest.json'),
      '--out',
      out,
    ])
    const { checks } = read(join(out, 'transfer.json'))
    assert.equal(checks.sha256, fixture('photos').earth.sha256)
    assert.deepEqual(checks.referenceCrop[0], [0, 0, 0, 0])
    assert.deepEqual(checks.targetCrop[0], [0, 0, 0, 0])
    assert.notDeepEqual(checks.targetCrop[1], checks.referenceCrop[1])
    const input = read(join(photos, 'earth.json'))
    input.photo.anchor = [0.78, 0.75]
    const file = join(photos, 'earth', 'assets_manifest.json')
    const { reference } = transferDeckkit(
      'overview-detail',
      input,
      createAssetContext(read(file), file),
    )
    assert.throws(() => verifyTransfer(reference, out, 'editorial-photo'), /Changed focal crop/)
  },
)
