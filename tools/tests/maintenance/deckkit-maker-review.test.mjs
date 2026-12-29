import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { checkReuse } from '../../../deckkit-maker/scripts/check-reuse.mjs'
import { createDeck } from '../../../pptx-nova/assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { fileSha256 } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { skillPath } from '../helpers/common.mjs'
import { drawingFixture } from '../helpers/pptx-package.mjs'

const content = () =>
  JSON.parse(readFileSync(skillPath('assets/deckkits/editorial-photo/examples/content.json')))
test('maker detects silent edits, changes on other pages and global palette changes', () => {
  const sample = content()
  const before = createDeck(sample).patch
  const check = () => checkReuse({ patch: createDeck(sample).patch, before, only: '3' }).diff
  assert.equal(check().matches, false)
  sample.slides[2].data.title = 'A new topic'
  assert.deepEqual(check(), {
    changed: [3],
    details: [{ slide: 3, names: ['S2_Title'], unnamedChanged: false }],
    expected: [3],
    globalChanged: false,
    slideCountChanged: false,
    matches: true,
  })
  sample.slides[0].data.title = 'New cover'
  assert.deepEqual(check().changed, [1, 3])
  assert.equal(check().matches, false)
  sample.meta.photoPalette = 'iris'
  assert.equal(check().globalChanged, true)
  assert.equal(check().matches, false)
  for (const only of ['0', '1,1', '1.2', '100', ''])
    assert.throws(() => checkReuse({ patch: before, before, only }))
  assert.throws(() => checkReuse({ patch: before, only: '1' }), /before/)
})
test('maker uses resolved layouts and actual heading breaks only with valid evidence', () => {
  const sample = content()
  sample.slides[0].data.title = '夜间观测 Night Watch'
  sample.slides = sample.slides.slice(0, 2).concat(sample.slides.slice(0, 2))
  const { patch, designPlan: plan } = createDeck(sample)
  const r = checkReuse({ patch, plan })
  assert.ok(r.nearestThemes.length && r.nearestThemes.every((t) => t.id !== plan.designId))
  assert.deepEqual(r.warnings.find((w) => w.code === 'layout-pair').slides, [1, 2, 3, 4])
  assert.deepEqual(r.warnings.find((w) => w.code === 'heading-break').lines, [
    '夜间观测 ',
    'Night Watch',
  ])
  assert.equal(checkReuse({ patch }).layoutCoverage, 'unavailable')
  assert.throws(
    () => checkReuse({ patch, plan: { ...plan, layouts: plan.layouts.slice(1) } }),
    /incomplete/,
  )
  patch.ops[0].colors.dk1 = '555555'
  assert.throws(() => checkReuse({ patch, plan }), /Stale/)
})
function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), 'maker-review-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const write = (file, bytes) => writeFileSync(join(root, file), bytes)
  function artifact(path, mimeType, slide) {
    const content = path.endsWith('.pptx') ? drawingFixture() : path
    write(path, content)
    return {
      path,
      mimeType,
      slide,
      subjectId: 'candidate',
      byteLength: content.length,
      sha256: fileSha256(join(root, path)),
    }
  }
  const deck = artifact('test.pptx', 'application/zip')
  const ids = [
    'input-integrity',
    'static-layout',
    'pdf-final-layout',
    'pdfium-raster',
    'pixel-diff',
    'ocr-overflow',
    'font-resolution',
    'region-attribution',
    'independent-reference',
    'policy',
  ]
  const manifest = {
    schemaVersion: 'pptx-visual-evidence/v1',
    status: 'success',
    policyId: 'pptx-visual-oracle-create/v1',
    renderContext: { fieldDate: '2026-12-19' },
    checks: ids.map((id, i) => {
      const required = i < 4 || id === 'policy'
      return { id, required, outcome: required ? 'pass' : 'skipped' }
    }),
    decision: { action: 'proceed', assurance: 'candidate-checks' },
    subjects: [
      {
        id: 'candidate',
        sha256: deck.sha256,
        byteLength: deck.byteLength,
        slideCount: 2,
        selectedSlides: [1, 2],
      },
    ],
    artifacts: [
      artifact('doc.pdf', 'application/pdf'),
      artifact('b.png', 'image/png', 2),
      artifact('a.png', 'image/png', 1),
    ],
  }
  const run = (mode = '--check', date = '2026-12-19') => {
    write('manifest.json', JSON.stringify(manifest))
    return spawnSync(
      process.execPath,
      [
        resolve('deckkit-maker/scripts/review-ledger.mjs'),
        '--manifest',
        'manifest.json',
        '--candidate',
        'test.pptx',
        '--field-date',
        date,
        mode,
        'review.json',
      ],
      { cwd: root, encoding: 'utf8' },
    )
  }
  return { run, write, manifest, read: () => JSON.parse(readFileSync(join(root, 'review.json'))) }
}
test('maker ledger starts pending, protects prior notes and binds every page and byte', (t) => {
  const { run, read, write } = fixture(t)
  assert.equal(run('--init').status, 0)
  const review = read()
  assert.deepEqual(
    review.pages.map((p) => [p.slide, p.result]),
    [
      [1, 'pending'],
      [2, 'pending'],
    ],
  )
  assert.equal(run().status, 1)
  review.reviewer = 'vision'
  review.sequence = 'The detail follows the wide cover.'
  for (const p of review.pages)
    Object.assign(p, { result: 'pass', observation: 'Reviewed page ' + p.slide })
  const save = () => write('review.json', JSON.stringify(review))
  save()
  assert.equal(run('--init').status, 2)
  assert.deepEqual(read(), review)
  assert.equal(run().status, 0)
  assert.equal(run('--check', '2026-12-18').status, 2)
  review.pages[1].observation = ' '
  save()
  assert.equal(run().status, 1)
  review.pages[1] = review.pages[0]
  save()
  assert.equal(run().status, 2)
  write('b.png', 'changed')
  assert.match(run().stderr, /stale renderer artifact/)
  write('test.pptx', 'changed')
  assert.match(run().stderr, /candidate bytes/)
})
test('maker ledger never turns a human-confirmation decision into a pass', (t) => {
  const { run, read, write, manifest } = fixture(t)
  manifest.decision = { action: 'require-human-confirmation', assurance: 'environment-dependent' }
  manifest.checks.at(-1).outcome = 'inconclusive'
  assert.equal(run('--init').status, 0)
  const ledger = read()
  ledger.reviewer = 'human'
  ledger.sequence = 'Contrast reviewed'
  for (const page of ledger.pages) Object.assign(page, { result: 'pass', observation: 'Checked' })
  write('review.json', JSON.stringify(ledger))
  assert.equal(run().status, 1)
  assert.equal(JSON.parse(run().stdout).complete, false)
})

test('maker checks picture instances on reused layouts and fails closed on broken slots', () => {
  const c = content()
  c.meta.photoMode = 'placeholder'
  c.slides = [c.slides[2], c.slides[10], c.slides[12]]
  const { patch, designPlan: plan } = createDeck(c)
  const pictureInspect = {
    schemaVersion: 'pptx-inspect/v1',
    status: 'success',
    slides: plan.layouts.map((layout, index) => ({
      index,
      shapes: layout.components
        .filter((c) => c.kind === 'placeholder')
        .map(({ idx, frame, name }) => ({
          name: `S${index}_${name}`,
          shapeType: 'placeholder',
          placeholder: { type: 'pic', idx },
          hasText: true,
          textPreview: '',
          fillType: 'none',
          bbox: Object.fromEntries(
            ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k, j) => [k, Math.round(frame[j] * 914400)]),
          ),
        })),
    })),
  }
  for (const slide of pictureInspect.slides) {
    slide.shapes.push(...slide.shapes.map((s) => ({ name: s.name + 'Guide' })))
    assert.equal(checkReuse({ patch, plan, pictureInspect }).pictures.matches, false)
    slide.shapes.sort((a, b) => Number(!!a.placeholder) - Number(!!b.placeholder))
  }
  const check = () => checkReuse({ patch, plan, pictureInspect }).pictures
  assert.equal(check().expected, 5)
  assert.equal(check().matches, true)
  assert.throws(() => checkReuse({ patch, pictureInspect }), /design plan/)
  const components = plan.layouts[0].components
  components.push({ kind: 'placeholder', name: 'DecorativeFrame', frame: [1, 1, 2, 2] })
  assert.equal(check().matches, true)
  for (const fields of [{ idx: 2 }, { idx: 2, slotId: '' }, { slotId: 'photo.2' }]) {
    components.push({ kind: 'placeholder', frame: [1, 1, 2, 2], ...fields })
    assert.throws(check, /Invalid picture slot plan/)
    components.pop()
  }
  const [a, b, grid] = pictureInspect.slides
  b.shapes.find((s) => s.placeholder).bbox.xEmu += 91440
  const pics = grid.shapes.filter((s) => s.placeholder)
  pics[2].placeholder.idx = 1
  a.shapes = a.shapes.filter((s) => !s.placeholder)
  assert.deepEqual([...new Set(check().issues.map((i) => i.slide))], [1, 2, 3])
  pics[1].shapeType = 'picture'
  assert.ok(check().issues.some((i) => i.message.startsWith('photo.2:')))
})

test('maker checks transparent pictureFill rectangles and fails closed on order, fill or frame drift', async () => {
  const { createDeck: createFolio } =
    await import('../../../pptx-nova/assets/deckkits/stone-folio/stone-folio.kit.mjs')
  const folioContent = JSON.parse(
    readFileSync(skillPath('assets/deckkits/stone-folio/examples/content.json')),
  )
  const { patch, designPlan: plan } = createFolio(folioContent)
  const makeInspect = () => ({
    schemaVersion: 'pptx-inspect/v1',
    status: 'success',
    slides: plan.layouts.map((layout, index) => {
      const shapes = []
      for (const c of layout.components.filter((x) => x.kind === 'pictureFill')) {
        const bbox = Object.fromEntries(
          ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k, j) => [k, Math.round(c.frame[j] * 914400)]),
        )
        shapes.push({
          name: `S${index}_${c.name}Mat`,
          shapeType: 'autoShape',
          fillType: 'solid',
          textPreview: '',
          bbox,
        })
        const fillOp = patch.ops.find(
          (o) =>
            o.slide === index &&
            o.op === 'add-shape' &&
            o.kind === 'rectangle' &&
            o.name?.startsWith(`S${index}_${c.name}_Fill_`),
        )
        shapes.push({
          name: fillOp.name,
          shapeType: 'autoShape',
          fillType: 'none',
          textPreview: '',
          bbox,
        })
      }
      return { index, shapes }
    }),
  })
  const pictureInspect = makeInspect()
  const run = () => checkReuse({ patch, plan, pictureInspect }).pictures
  assert.equal(run().expected, 9)
  assert.equal(run().matches, true)
  // Moving the fill rectangle behind its artwork must fail.
  pictureInspect.slides[0].shapes.reverse()
  assert.equal(run().matches, false)
  assert.ok(run().issues.some((i) => i.slide === 1 && /after S0_Picture1Mat/.test(i.message)))
  pictureInspect.slides[0].shapes.reverse()
  // Filling or displacing a pictureFill rectangle must fail.
  const s2Fill = pictureInspect.slides[2].shapes.find((s) => s.name.includes('Picture3_Fill_'))
  s2Fill.fillType = 'solid'
  assert.equal(run().matches, false)
  s2Fill.fillType = 'none'
  s2Fill.bbox.xEmu += 91440
  assert.equal(run().matches, false)
  assert.ok(run().issues.some((i) => i.slide === 3 && /frame changed/.test(i.message)))
})
