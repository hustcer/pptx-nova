import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNode, skillPath, writeJson } from '../helpers/common.mjs'
import { radialPoints } from '../../../pptx-nova/scripts/lib/create/radial-artwork.mjs'
import { regionArtwork } from '../../../pptx-nova/scripts/lib/create/region-artwork.mjs'

const base = { layout: 'panoramic-band', center: [500, 500], radius: 360 }

test(
  'Create preserves a circular marker across a cover and a labeled wide band',
  {
    skip: !process.env.XDOC_TEST_BIN,
  },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'nova-radial-'))
    const deckkit = 'editorial-photo'
    const slides = ['hero-split', 'panoramic-band'].map((layout, i) => ({
      type: i ? 'photoStorySlide' : 'photoCoverSlide',
      layoutId: layout,
      data: {
        title: i ? 'Trace the edge' : 'Find the center',
        label: 'GEOMETRY',
        body: 'Compare the horizontal and vertical diameters.',
        captions: ['Scale drawing'],
        artwork: [
          {
            id: 'disk',
            tone: 'sea',
            label: i ? 'Disk' : undefined,
            points: radialPoints({ ...base, layout, labels: Boolean(i) }),
          },
        ],
      },
    }))
    const content = join(dir, 'content.json')
    const lock = join(dir, 'lock.json')
    writeJson(content, { meta: { deckkit }, slides })
    writeJson(lock, {
      schemaVersion: 'pptx-nova-deck-lock/v1',
      mode: 'studio',
      canvas: { format: 'ppt169' },
      deckkit: { id: deckkit },
      artDirection: { mode: 'read' },
      slides: slides.map(({ type, data }) => ({
        slideType: type,
        title: data.title,
        rhythm: 'anchor',
        layoutIntent: data.body,
      })),
    })
    const run = join(dir, 'run')
    const result = runNode([
      skillPath('scripts/cli/create/run.mjs'),
      '--deckkit',
      deckkit,
      '--content',
      content,
      '--lock',
      lock,
      '--output',
      join(dir, 'deck.pptx'),
      '--run-dir',
      run,
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--progress',
      'off',
      '--json',
    ])
    assert.equal(JSON.parse(result.stdout).machineGatesPassed, true)
    const inspect = JSON.parse(readFileSync(join(run, 'design-inspect.json')))
    assert.equal(inspect.slides.length, 2)
    for (const [i, slide] of inspect.slides.entries()) {
      const disk = slide.shapes.find((s) => s.name === 'S' + i + '_Art_disk')
      assert.equal(disk.shapeType, 'freeform')
      assert.ok(Math.abs(disk.bbox.wEmu / disk.bbox.hEmu - 1) < 0.01)
    }
  },
)
for (const [layout, width, height] of [
  ['hero-split', 7.153, 7.5],
  ['panoramic-band', 12.22, 3.24],
  ['illustrated-table', 12.15, 2.04],
]) {
  test('physical disk and semicircle stay round in ' + layout, () => {
    for (const labels of [false, true]) {
      const spec = { ...base, layout, labels }
      const parts = [
        { id: 'disk', tone: 'mint', points: radialPoints(spec) },
        {
          id: 'arc',
          tone: 'ink',
          points: radialPoints({ ...spec, radius: 450, thickness: 60, start: 180, sweep: 180 }),
          label: labels ? 'North' : undefined,
        },
      ]
      const [disk, arc] = regionArtwork(parts, [0, 0, width, height])
      const tolerance = Math.max(width, height) / 1000
      const h = height - (labels ? 0.4 : 0)
      const short = Math.min(width, h)
      assert.ok(Math.abs(disk.frame[2] - disk.frame[3]) <= tolerance)
      assert.ok(Math.abs(arc.frame[2] - 2 * arc.frame[3]) <= 2 * tolerance)
      assert.ok(Math.abs(arc.frame[1] + arc.frame[3] - h / 2) < tolerance)
      for (const [x, y] of parts[1].points) {
        const r = Math.hypot(((x - 500) * width) / 1000, ((y - 500) * h) / 1000)
        assert.ok(Math.min(Math.abs(r - 0.45 * short), Math.abs(r - 0.39 * short)) < tolerance)
      }
    }
  })
}
test('a labeled return bend meets both horizontal strips without widening at the turn', () => {
  const points = radialPoints({
    ...base,
    center: [900, 500],
    radius: 260,
    thickness: 130,
    start: -90,
    sweep: 180,
    labels: true,
  })
  assert.deepEqual(
    points.filter(([x]) => x === 900),
    [
      [900, 240],
      [900, 760],
      [900, 630],
      [900, 370],
    ],
  )
  const [outside, inside] = points.filter(([, y]) => y === 500)
  const bend = ((outside[0] - inside[0]) * 12.22) / 1000
  const strip = (130 * 2.84) / 1000
  assert.ok(Math.abs(bend - strip) < 0.01)
})

test('small route markers fit the same labeled band as the main disk', () => {
  for (const radius of [32, 44, 74, 92, 205, 224]) {
    const points = radialPoints({ ...base, labels: true, radius })
    assert.equal(new Set(points.map(String)).size, points.length)
    assert.ok(points.length >= 12 && points.length <= 128)
    for (const [x, y] of points) {
      const distance = Math.hypot((x - 500) * 12.22, (y - 500) * 2.84)
      assert.ok(Math.abs(distance - radius * 2.84) < 6.3)
    }
  }
})

test('a small conveyor disk has no inward dents after rounding in a wide frame', () => {
  const points = radialPoints({ ...base, center: [105, 170], radius: 92 })
  for (const edge of [Math.min, Math.max]) {
    const extreme = edge(...points.map(([x]) => x))
    assert.deepEqual(
      points.filter(([x]) => x === extreme),
      [[extreme, 170]],
    )
  }
  for (const [i, [x, y]] of points.entries()) {
    const [u, v] = points.at(i - 1)
    const [a, b] = points[(i + 1) % points.length]
    assert.ok((x - u) * (b - y) > (y - v) * (a - x))
  }
})

test('a reversed sweep keeps the selected arc and its two radial ends', () => {
  const band = { ...base, thickness: 80 }
  const left = radialPoints({ ...band, start: 225, sweep: 135 })
  const right = radialPoints({ ...band, start: 0, sweep: -135 })
  assert.deepEqual(left.slice(0, left.length / 2), right.slice(0, right.length / 2).reverse())
  assert.deepEqual(left.slice(left.length / 2), right.slice(right.length / 2).reverse())
  assert.ok(left.every(([, y]) => y <= 500))
})
test('rounding a quadrant onto an endpoint preserves a usable bend in either direction', () => {
  for (const sweep of [180, -180]) {
    const points = radialPoints({ ...base, start: 89.9, sweep, thickness: 80 })
    assert.equal(new Set(points.map(String)).size, points.length)
    assert.deepEqual(points[0], [500, 860])
    assert.deepEqual(points.at(-1), [500, 780])
    assert.ok(points.some(([x]) => x === (sweep > 0 ? 405 : 595)))
  }
})

test('reject arcs below the physical minimum even when all four vertices are distinct', () => {
  assert.throws(
    () => radialPoints({ ...base, thickness: 15, sweep: 0.2 }),
    /Degenerate artwork contour/,
  )
})

test('fail before emitting clipped, collapsed or ambiguous radial silhouettes', () => {
  for (const bad of [
    { layout: 'chart' },
    { center: [50, 1] },
    { center: [500, NaN] },
    { radius: 0 },
    { radius: 1 },
    { thickness: 40 },
    { sweep: 90 },
    { sweep: 0, thickness: 20 },
    { sweep: -90, thickness: 360 },
    { sweep: 180, thickness: 0.01 },
    { labels: 'no' },
  ]) {
    assert.throws(() => radialPoints({ ...base, ...bad }))
  }
})
