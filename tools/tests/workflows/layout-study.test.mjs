import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkEdit, layoutPatch, nextSlide } from '../../lib/layout-inheritance.mjs'
import { repoRoot, runNode, runNodeStatus } from '../helpers/common.mjs'

test('layout policies share theme and master, and the control removes only master defaults', () => {
  const free = layoutPatch('free').ops
  const shared = layoutPatch('shared').ops
  assert.deepEqual(free.slice(0, 4), shared.slice(0, 4))
  assert.deepEqual(
    layoutPatch('control').ops,
    shared.filter((o) => o.op !== 'set-master'),
  )
  assert.deepEqual(
    shared.filter((o) => o.op === 'add-layout-placeholder').map((o) => [o.type, o.idx]),
    [
      ['title', 0],
      ['body', 1],
    ],
  )
  assert.equal(free.filter((o) => o.op === 'add-layout-placeholder').length, 1)
  assert.equal(free.at(-1).op, 'add-text-box')
  assert.equal(free.at(-1).text, shared.at(-1).text)
  assert.deepEqual(free.at(-1).font, shared.find((o) => o.type === 'body').font)
  assert.ok(!shared.some((o) => o.op === 'add-placeholder'))
})

const title = 'Who approves the proof?'
const before = [
  { role: 'title', box: [72, 120, 810, 84], font: 'Georgia', size: 42, rgb: [0, 109, 104] },
  { role: 'body', box: [72, 225, 790, 144], font: 'Arial', size: 24, rgb: [23, 42, 58] },
]
const moved = [
  { ...before[0], box: [108, 138, 774, 84] },
  { ...before[1], box: [108, 243, 754, 144] },
]
function savedSlide(rows) {
  return {
    layout: {
      name: 'Proof review',
      partName: 'proof.xml',
      placeholders: [
        { type: 'title', idx: 0 },
        { type: 'body', idx: 1 },
      ],
    },
    shapes: rows.map(({ role, box, font, size }, i) => {
      const [xEmu, yEmu, wEmu, hEmu] = box.map((n) => n * 12700)
      return {
        placeholder: { type: role, idx: i },
        bbox: { xEmu, yEmu, wEmu, hEmu },
        fontFacts: [{ font: { effectiveName: font, effectiveSizePt: size } }],
        textPreview: i ? 'The editor checks the cover colour before the press starts.' : title,
      }
    }),
  }
}
function savedDoc() {
  return {
    presentation: {
      themes: [
        {
          usedBySlides: [0],
          majorFont: { latin: 'Georgia' },
          minorFont: { latin: 'Arial' },
          colors: [
            { scheme: 'dk1', value: '172A3A' },
            { scheme: 'accent1', value: '006D68' },
          ],
        },
      ],
    },
    slides: [savedSlide(before)],
  }
}

test('reset requires a real displacement, native title recognition, and a matching saved slide', () => {
  const doc = savedDoc()
  const host = { before, moved, after: before }
  const check = (h = host, titles = [title]) => checkEdit(doc, 'shared', 'reset', h, titles)
  assert.ok(check().styleMatches)
  assert.throws(() => check({ ...host, moved: before }))
  assert.throws(() => check({ ...host, after: moved }))
  assert.throws(() => check(host, ['Slide 1']))
  assert.throws(() => checkEdit(doc, 'shared', 'theme', host, [title]))
  for (const change of [
    (s) => s.layout.placeholders.pop(),
    (s) => (s.shapes[0].placeholder.type = 'body'),
    (s) => s.shapes[1].bbox.xEmu++,
    (s) => (s.shapes[1].fontFacts[0].font.effectiveSizePt = 18),
    (s) => (s.shapes[0].textPreview = 'stale'),
  ]) {
    doc.slides[0] = savedSlide(before)
    change(doc.slides[0])
    assert.throws(() => check(), assert.AssertionError)
  }
})

test('new slides must use the same layout part and cannot duplicate the original title', () => {
  const doc = savedDoc()
  const next = savedSlide(before)
  next.shapes[0].textPreview = nextSlide.title
  next.shapes[1].textPreview = nextSlide.body
  doc.slides.push(next)
  const check = () =>
    checkEdit(doc, 'shared', 'insert', { before, after: before }, [title, nextSlide.title])
  assert.ok(check().styleMatches)
  next.layout.partName = 'same-name-different-layout.xml'
  assert.throws(check)
  for (const slide of doc.slides) delete slide.layout.partName
  assert.throws(check, /Missing layout part identity/)
  doc.slides[0].layout.partName = 'proof.xml'
  next.layout.partName = 'proof.xml'
  next.shapes[0].textPreview = title
  assert.throws(check)
})

test('a style fallback is recorded only for the control, without excusing layout drift', () => {
  const after = before.map((s) => ({ ...s, size: 18, font: 'missing value', rgb: [0, 0, 0] }))
  const doc = savedDoc()
  doc.slides = [savedSlide(after)]
  for (const s of doc.slides[0].shapes) s.fontFacts[0].font = {}
  const check = (id) => checkEdit(doc, id, 'reset', { before, moved, after }, [title])
  assert.equal(check('control').styleMatches, false)
  assert.throws(() => check('shared'))
  after[0].box = moved[0].box
  assert.throws(() => check('control'))
})

test(
  'live xdoc builds visually identical originals without claiming PowerPoint results',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'layout-study-')), '01')
    const args = [join(repoRoot, 'tools/layout-study.mjs'), dir]
    runNode(args)
    const report = JSON.parse(readFileSync(join(dir, 'study.json')))
    assert.equal(report.host, 'not-run')
    const { shared, free, control } = report.cases
    assert.equal(free.png.length, 1)
    assert.deepEqual(free.png, shared.png)
    assert.deepEqual(control.png, shared.png)
    assert.equal(new Set([free.sha256, shared.sha256, control.sha256]).size, 3)
    assert.match(runNodeStatus(args, 1).stderr, /EEXIST/)
  },
)
