import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const read = (path) => JSON.parse(readFileSync(path))
const compact = (text) => text.replace(/\s+/gu, '')

export function openRouteStudy(dir, extraFiles = []) {
  const load = (key) => read(resolve(dir, key + '.json'))
  const { files } = load('create-binding')
  const study = load('study')
  const input = resolve(dir, 'candidate.pptx')
  const checkBinding = () => {
    for (const name of ['candidate.pptx', 'route-continuity.json', ...extraFiles]) {
      const path = resolve(dir, name)
      const expected = files.filter((f) => f.path === path)
      assert.equal(expected.length, 1, 'Expected a unique binding for ' + name)
      assert.equal(fileSha256(path), expected[0].sha256, name)
      if (path === input) assert.equal(study.candidateHash, expected[0].sha256)
    }
  }
  checkBinding()
  return { input, study, load, checkBinding }
}

// For these two three-view stories, the PDF reading order is the page copy
// followed by the panels, including both headings on the comparison page.
export function verifyRoutePdf(pdf, content) {
  assert.equal(content.slides.length, 3)
  assert.equal(pdf.schemaVersion, 'pdf-text/v1')
  assert.equal(pdf.pageCount, 3)
  assert.deepEqual(
    pdf.pages.map((p) => p.page),
    [1, 2, 3],
  )
  assert.equal(pdf.summary.missingUnicodeCharCount, 0)
  assert.equal(pdf.summary.unicodeMapErrorCount, 0)
  for (const [i, { data }] of content.slides.entries()) {
    const expected = [
      data.label,
      data.title,
      data.body,
      data.source,
      ...data.specimen.nodes.map((n) => n.text),
    ]
    assert.equal(
      compact(pdf.pages[i].text),
      compact(expected.join('')),
      'PDF content drift on slide ' + (i + 1),
    )
  }
}

// PowerPoint reports a default duration even for "entry effect none".
export function verifyPlayback({ enabled, observations, order }, motion) {
  assert.deepEqual(order, [1, 2, 3])
  assert.equal(observations.length, 3)
  if (motion) {
    assert.equal(enabled, 'true')
    assert.deepEqual(
      motion.map((p) => p.slide),
      order,
    )
  }
  for (const [i, actual] of observations.entries()) {
    const expected = motion?.[i]
    const kind = expected?.transition ?? 'none'
    assert.equal(actual.transition, 'entry effect ' + (kind === 'morph' ? 'morph by object' : kind))
    if (kind !== 'none') assert.ok(Math.abs(actual.durationMs - expected.durationMs) <= 50)
    assert.equal(actual.automatic, 'false')
    assert.deepEqual(
      actual.reveals,
      (expected?.reveals ?? []).map(({ name, durationMs }) => ({
        name,
        effect: 'animation type fade',
        durationMs,
      })),
    )
  }
}

function verifyEdition(dir, task, reduced, xdoc) {
  const load = (key) => read(join(dir, key + '.json'))
  const manifest = load('visual-evidence/manifest')
  const study = load('study')
  const candidate = join(dir, 'candidate.pptx')
  assert.equal(fileSha256(candidate), study.candidateHash)
  assert.equal(manifest.subjects[0].sha256, study.candidateHash)
  assert.deepEqual(load('deck_lock').routeStudy.task, task)
  const { slides } = load('design-inspect')
  assert.deepEqual(
    slides.map((s) => s.index),
    [0, 1, 2],
  )
  const { focus, pages, adjacent, motion } = load('route-continuity')
  assert.equal(focus, task.source.focus)
  assert.deepEqual(
    adjacent.map((p) => [p.from, p.to, p.retained.includes(focus)]),
    [
      [1, 2, true],
      [2, 3, true],
    ],
  )
  const views = task.comparisonFirst
    ? ['comparison', 'overview', 'detail']
    : ['overview', 'detail', 'comparison']
  assert.deepEqual(
    pages.map((p) => p.view),
    views,
  )
  assert.deepEqual(
    pages.map((p) => p.slide),
    [1, 2, 3],
  )
  assert.equal(Boolean(motion), !reduced)
  const actors = pages.map((p) => p.panels[0].stations.find((s) => s.id === focus))
  const transitions = slides.map((s) => s.transition?.kind ?? null)
  const morph = !reduced && task.comparisonFirst && task.source.coordinates !== 'topology'
  assert.deepEqual(
    transitions,
    reduced ? [null, null, null] : [null, morph ? 'morph' : 'fade', 'fade'],
  )
  for (const [i, page] of slides.entries()) {
    const names = page.shapes.filter((s) => s.name?.startsWith('!!')).map((s) => s.name)
    assert.deepEqual(names, morph && i < 2 ? ['!!route-' + focus] : [])
    assert.equal(page.animations.length, !reduced && views[i] === 'detail' ? 4 : 0)
    assert.equal(page.shapes.find((s) => s.id === actors[i].objectId)?.name, actors[i].name)
  }
  const pdf = join(dir, 'visual-evidence/candidate/render.pdf')
  const pdfHash = fileSha256(pdf)
  assert.equal(manifest.artifacts.find((a) => a.id === 'artifact:candidate:pdf').sha256, pdfHash)
  const extracted = JSON.parse(xdoc(['pdf', 'extract-text', pdf, '--json']))
  verifyRoutePdf(extracted, load('content'))
  writeFileSync(join(dir, 'pdf-text.json'), JSON.stringify(extracted, null, 2) + '\n', {
    flag: 'wx',
  })
  const rendered = join(dir, 'pdf-pages')
  xdoc(['pdf', 'render', pdf, '--dpi', '144', '-o', rendered, '--quiet'])
  const raster = read(join(rendered, 'manifest.json'))
  assert.deepEqual(raster.pagesSelected, [1, 2, 3])
  const png = pages.map(({ slide }, i) => {
    const hash = fileSha256(join(rendered, raster.outputs.png[i]))
    assert.equal(
      hash,
      fileSha256(join(dir, 'visual-evidence/candidate', 'slide-' + slide + '.png')),
    )
    assert.equal(
      hash,
      manifest.artifacts.find((a) => a.id === 'artifact:candidate:slide:' + slide).sha256,
    )
    return hash
  })
  return {
    candidate: study.candidateHash,
    pdf: pdfHash,
    png,
    transitions,
    effects: slides.map((s) => s.animations.length),
    views,
    focus,
    actors: actors.map((s) => ({ name: s.originalName ?? s.name, bbox: s.bbox })),
  }
}

export function verifyRehearsal(root, task, xdoc) {
  const edition = (version) =>
    verifyEdition(join(root, task.id + '-' + version), task, version === 'reduced', xdoc)
  const motion = edition('motion'),
    reduced = edition('reduced')
  assert.deepEqual(reduced.actors, motion.actors)
  assert.deepEqual(reduced.png, motion.png)
  return { topic: task.id, motion, reduced }
}
