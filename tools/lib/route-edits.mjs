import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { verifyRouteGeometry } from '../../pptx-nova/scripts/lib/create/route-readback.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const read = (dir, file) => JSON.parse(readFileSync(join(dir, file + '.json')))
const save = (dir, file, value) =>
  writeFileSync(join(dir, file + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })

function pairShapes(before, after) {
  assert.deepEqual(
    before.shapes.map((s) => s.name),
    after.shapes.map((s) => s.name),
  )
  return before.shapes.map((s, j) => [s, after.shapes[j]])
}
const canonicalPage = (dir, slide) => join(dir, 'visual-evidence/candidate/slide-' + slide + '.png')
export function comparePages(first, second, expected) {
  const pages = expected.map((_, i) => {
    const a = first(i + 1),
      b = second(i + 1)
    // The PNG IHDR stores the two pixel dimensions in bytes 16..23.
    const dimensions = (path) => readFileSync(path).subarray(16, 24)
    assert.deepEqual(dimensions(a), dimensions(b))
    return { slide: i + 1, before: fileSha256(a), after: fileSha256(b) }
  })
  assert.deepEqual(
    pages.map((p) => p.before !== p.after),
    expected,
  )
  return pages
}

export function compareRoutes(root) {
  const [a, b] = ['route', 'alternate'].map((name) => join(root, name))
  const load = (dir) => {
    const { views } = read(dir, 'deck_lock').routeStudy
    return read(dir, 'design-inspect').slides.map(({ shapes }, i) => {
      const shape = (name) => shapes.find((s) => s.name === name)
      const panels = views[i].panels.map((p) =>
        Object.fromEntries(
          p.stations.map(({ id, name, cx, cy }) => {
            const { bbox, textPreview } = shape(name)
            const center = [bbox.xEmu + bbox.wEmu / 2, bbox.yEmu + bbox.hEmu / 2]
            assert.ok(center.every((v, k) => Math.abs(v - [cx, cy][k] * 914400) < 2))
            return [id, { center, textPreview }]
          }),
        ),
      )
      return { panels, label: shape('S' + i + '_Label'), source: shape('S' + i + '_Source') }
    })
  }
  const before = load(a),
    after = load(b)
  for (const [i, page] of after.entries()) {
    assert.deepEqual(page.label, before[i].label)
    assert.deepEqual(page.source, before[i].source)
    for (const [j, panel] of page.panels.entries()) {
      for (const [id, station] of Object.entries(panel)) {
        const old = before[i].panels[j][id]
        if (old) assert.equal(station.textPreview, old.textPreview)
      }
    }
  }
  assert.notDeepEqual(before[0].panels[0].D.center, after[0].panels[0].D.center)
  assert.deepEqual(Object.keys(after[2].panels[1]), ['A', 'B', 'E'])
  const pages = comparePages(
    (i) => canonicalPage(a, i),
    (i) => canonicalPage(b, i),
    [true, true, true],
  )
  save(root, 'route-comparison', { before, after, pages })
}

export function routeEditReports(dir, xdoc, date) {
  function phase(name, ...args) {
    const result = JSON.parse(xdoc(['pptx', ...args, '--json']))
    save(dir, name, result)
    return result
  }
  function preview(key, path) {
    const report = phase(key, 'preview', path, '--output-dir', join(dir, key), '--dpi', '144')
    assert.equal(report.renderContext.fieldDate, date)
    assert.deepEqual(
      report.pages.map((page) => page.slide),
      [1, 2, 3],
    )
    return (i) => report.pages[i - 1].path
  }
  return { phase, preview }
}

export function verifyRouteTitle(doc, expected) {
  assert.equal(doc.slides.length, 3)
  const { index, shapes } = doc.slides[1]
  assert.equal(index, 1)
  const matches = shapes.filter((shape) => shape.name === 'S1_Title')
  assert.equal(matches.length, 1, 'Expected a unique S1_Title on slide 2')
  const [shape] = matches
  assert.ok(
    Number.isInteger(shape.id) && shape.patchSelector?.id === shape.id,
    'Invalid title selector',
  )
  assert.equal(shapes.filter((s) => s.id === shape.id).length, 1, 'Duplicate title ID on slide 2')
  for (const group of shapes) {
    assert.ok(
      !group.groupChildTransforms?.some((c) => c.id === shape.id || c.name === shape.name),
      'Grouped title conflict on slide 2',
    )
  }
  assert.equal(shape.textPreview, expected)
  assert.equal(shape.fontFacts.length, 1)
  const [run] = shape.fontFacts
  assert.equal(run.text, expected)
  assert.equal(run.font.effectiveSizePt, 36)
  return shape
}

export function verifyTitleEdit(report, title) {
  assert.deepEqual(report.semanticIssues, [])
  assert.deepEqual(report.changedParts, ['ppt/slides/slide2.xml'])
  assert.equal(report.opResults.length, 1)
  const [op] = report.opResults
  assert.equal(op.op, 'set-run')
  assert.equal(op.status, 'success')
  assert.equal(op.resolvedSelectors.length, 1)
  const [{ field, resolved }] = op.resolvedSelectors
  assert.equal(field, 'shape')
  assert.deepEqual(
    [resolved.slide, resolved.id, resolved.name],
    [1, title.id, title.name],
    'Resolved title target changed on slide 2',
  )
}

export function moveStations(dir, xdoc) {
  const input = join(dir, 'candidate.pptx'),
    output = join(dir, 'moved.pptx')
  const before = read(dir, 'design-inspect')
  const { views, task } = read(dir, 'deck_lock').routeStudy
  const focus = (i) => views[i].panels[0].stations.find((s) => s.id === task.source.focus).name
  const edits = [
    { slide: 0, shape: { name: focus(0) }, dx: '0.18in' },
    { slide: 1, shape: { name: focus(1) }, dy: '0.42in' },
  ]
  save(dir, 'move', {
    schemaVersion: 'pptx-patch/v1',
    ops: edits.map((e) => ({ op: 'set-shape', ...e })),
  })
  const { phase, preview } = routeEditReports(dir, xdoc, read(dir, 'study').date)
  for (const dryRun of [true, false]) {
    const report = phase(
      dryRun ? 'move-dry' : 'move-apply',
      'apply',
      '--input',
      input,
      '--patch',
      join(dir, 'move.json'),
      ...(dryRun ? ['--dry-run'] : ['-o', output]),
    )
    assert.deepEqual(report.semanticIssues, [])
  }
  const after = phase('move-inspect', 'inspect', output)
  const counts = verifyRouteGeometry(output, after, read(dir, 'patch'), views)
  const changed = []
  for (const [i, page] of after.slides.entries()) {
    const prior = before.slides[i].shapes
    for (const [old, shape] of pairShapes(before.slides[i], page)) {
      if (i < 2 && shape.name === focus(i)) {
        const axis = i ? 'yEmu' : 'xEmu'
        const delta = Number(shape.bbox[axis]) - Number(old.bbox[axis])
        assert.equal(delta, Math.round(parseFloat(edits[i][i ? 'dy' : 'dx']) * 914400))
        assert.deepEqual({ ...shape, bbox: old.bbox }, old)
        changed.push({ name: shape.name, axis, delta })
      } else if (i === 1 && shape.connector) {
        const end =
          old.connector.begin.shapeId === prior.find((s) => s.name === focus(1)).id
            ? 'begin'
            : 'end'
        const delta = Number(shape.connector[end].yEmu) - Number(old.connector[end].yEmu)
        assert.equal(delta, Math.round(parseFloat(edits[1].dy) * 914400))
        changed.push({ name: shape.name, end, delta })
      } else assert.deepEqual(shape, old)
    }
  }
  assert.equal(changed.length, 4)
  const pages = comparePages(preview('original-preview', input), preview('moved-preview', output), [
    true,
    true,
    false,
  ])
  save(dir, 'movement', {
    ...counts,
    changed,
    pages,
    original: fileSha256(input),
    moved: fileSha256(output),
  })
}

export function comparePhotos(root) {
  const [first, next] = ['earth', 'rise'].map((name) => read(join(root, name), 'design-inspect'))
  let unchanged = 0
  for (const [i, page] of first.slides.entries()) {
    const current = next.slides[i]
    for (const [shape, replacement] of pairShapes(page, current)) {
      if (i < 2 && shape.name.endsWith('_Label')) continue
      if (shape.image) {
        if (i === 1) assert.notDeepEqual(shape.image.crop, replacement.image.crop)
        assert.deepEqual(shape.bbox, replacement.bbox)
      } else {
        assert.deepEqual(shape, replacement)
        unchanged++
      }
    }
  }
  const pages = comparePages(
    (i) => canonicalPage(join(root, 'earth'), i),
    (i) => canonicalPage(join(root, 'rise'), i),
    [true, true, false],
  )
  save(root, 'photo-comparison', { unchanged, unchangedPage: 3, pages })
}
