import { spawnSync } from 'node:child_process'
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { skillPath } from '../helpers/common.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { lighthouse } from '../../../pptx-nova/assets/examples/create/lighthouse.mjs'
import { scenePatch } from '../../../pptx-nova/scripts/lib/create/pilot-scene.mjs'
import {
  anchorGeometry,
  verifyRenderedAnchors,
  checkAnchors,
  decide,
  geometry,
} from '../../../pptx-nova/scripts/lib/create/pilot-review.mjs'
import { canonicalSha256V1 as hash } from '../../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'

test('expansion accepts page renumbering but rejects sub-grid movement and swapped shape identities', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'pilot-anchor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const shape = (name, xEmu) => ({
    name,
    shapeType: 'rect',
    bbox: { xEmu, yEmu: 0, wEmu: 100000, hEmu: 100000 },
  })
  const original = { shapes: [shape('S0_A', 810000), shape('S0_B', 1500000)] }
  const renumbered = { shapes: [shape('S1_A', 810000), shape('S1_B', 1500000)] }
  assert.notEqual(anchorGeometry(original), anchorGeometry(renumbered))
  const pilot = { anchors: [{ page: 2, geometry: anchorGeometry(original, 0) }] }
  const verify = (shapes) => {
    writeFileSync(join(dir, 'design-inspect.json'), JSON.stringify({ slides: [{}, { shapes }] }))
    verifyRenderedAnchors(pilot, dir, 'deckkit')
  }
  verify([shape('S1_A', 810000), shape('S1_B', 1500000)])
  assert.throws(() => verify([shape('S1_A', 1020000), shape('S1_B', 1500000)]), /geometry changed/)
  assert.throws(() => verify([shape('S1_B', 810000), shape('S1_A', 1500000)]), /geometry changed/)
})

test('an editable subject recurs across the establishing view, section and question', () => {
  const { ops } = scenePatch(lighthouse())
  assert.equal(ops.filter((x) => x.op === 'add-slide').length, 3)
  assert.ok(ops.some((x) => x.path?.commands.some((c) => c.type === 'cubic')))
  for (let slide = 0; slide < 3; slide++) {
    const page = ops.filter((o) => o.slide === slide)
    assert.ok(page.some((x) => x.name?.startsWith('lantern-')))
    assert.ok(page.some((x) => x.op === 'set-run' && x.font.eastAsian === 'Songti SC'))
  }
  assert.equal(ops.filter((x) => x.name?.startsWith('screen-')).length, 1)
  assert.ok(!scenePatch(lighthouse(true)).ops.some((x) => x.name?.startsWith('screen-')))
  const rays = lighthouse().slides[1].objects.filter((o) => o.name.startsWith('ray-'))
  assert.equal(rays.length, 2)
  for (const {
    box: [x, y, w],
    path,
  } of rays) {
    const start = y + path[0][2] + 2,
      end = y + path[1][2] + 2
    assert.ok(Math.abs(start + ((end - start) * (800 - x)) / w - 490) < 1)
    assert.ok((start - 490) * (end - 490) < 0)
  }
})

test('scene rejects invalid bounds, unknown ops, oversized paths and duplicate selectors', () => {
  for (const change of [
    (p) => (p.objects[0].box[0] = -1),
    (p) => (p.objects[0].op = 'patch-ooxml'),
    (p) => (p.objects[0].path[1][1] = 1e5),
    (p) => (p.objects[0].path[1][0] = 'Q'),
    (p) => (p.objects[0].path = Array(129).fill(['Z'])),
    (p) => p.objects.push(p.objects[0]),
    (p) => (p.objects.at(-1).text = ' '),
  ]) {
    const s = lighthouse()
    change(s.slides[0])
    assert.throws(() => scenePatch(s), /Pilot scene/)
  }
})

function worksheet() {
  const proposal = (composition) => ({
    composition,
    pages: ['coast', 'aperture', 'inversion'].map((trace) => ({
      firstSight: 'lamp',
      trace,
      gap: 'scale',
      verdict: 'keep',
    })),
  })
  const evidence = (k) => ({
    clear: true,
    pages: [1, 2, 3].map((n) => ({ geometry: k + n, png: k + n })),
  })
  return {
    a: proposal('section'),
    b: proposal('diagram'),
    evidence: { a: evidence('a'), b: evidence('b') },
    choice: 'a',
    reason: 'visible screen',
    repair: 'trace the lower ray again',
  }
}
test('technical success alone, weak pages and cosmetic variants cannot authorize expansion', () => {
  assert.deepEqual(decide(worksheet()), [])
  for (const change of [
    (w) => (w.choice = 'neither'),
    (w) => (w.a.pages[2].verdict = 'redo'),
    (w) => (w.evidence.a.clear = false),
    (w) => (w.evidence.b.pages[1].geometry = 'a2'),
    (w) => (w.evidence.a.pages[0].png = 'a3'),
    (w) => (w.evidence.b.pages[0].png = 'b3'),
  ]) {
    const w = worksheet()
    change(w)
    assert.ok(decide(w).length)
  }
  const w = worksheet()
  w.b.pages[0].trace = w.b.pages[1].trace
  assert.throws(() => decide(w), /distinct trace/)
  const shape = { shapeType: 'text', bbox: { xEmu: 0, yEmu: 0, wEmu: 914400, hEmu: 914400 } }
  assert.equal(geometry([shape]), geometry([{ ...shape, name: 'different', fillColor: '112233' }]))
})

test('expanded scenes preserve selected pages in order and fail on a changed endpoint', () => {
  const input = lighthouse()
  const selected = { kind: 'scene', input: input.slides.map(hash) }
  input.slides.splice(1, 0, lighthouse(true).slides[0])
  checkAnchors(selected, input, 'scene', [1, 3, 4])
  assert.throws(() => checkAnchors(selected, input, 'scene', [1, 3, 3]), /ordered/)
  input.slides[2].objects.find((o) => o.name.startsWith('ray-')).box[0]++
  assert.throws(() => checkAnchors(selected, input, 'scene', [1, 3, 4]), /changed/)
})

test('a missing pinned xdoc must not fall back to PATH', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'nova-xdoc-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(join(root, 'input.json'), JSON.stringify(lighthouse()))
  const call = spawnSync(
    process.execPath,
    [
      skillPath('scripts/cli/create/pilot.mjs'),
      'render',
      'input.json',
      'run',
      '--xdoc-bin',
      join(root, 'missing-xdoc'),
    ],
    { cwd: root, encoding: 'utf8' },
  )
  assert.equal(call.status, 1)
  assert.match(call.stderr, /missing-xdoc.*ENOENT/)
})

test(
  'live native studies bind references, both candidates, the decision and expanded PNGs',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-pilot-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const bin = process.env.XDOC_TEST_BIN
    const invoke = (code, ...args) => {
      if (args[0] === 'render')
        args.push('--xdoc-bin', bin.includes('/') || bin.includes('\\') ? resolve(bin) : bin)
      const call = spawnSync(
        process.execPath,
        [skillPath('scripts/cli/create/pilot.mjs'), ...args],
        { cwd: root, encoding: 'utf8' },
      )
      assert.equal(call.status, code, call.stderr + call.stdout)
    }
    const put = (file, obj) => writeFileSync(join(root, file), JSON.stringify(obj))
    const get = (file) => JSON.parse(readFileSync(join(root, file), 'utf8'))
    // Synthetic evidence for a pipeline test only. No aesthetic verdict on real work.
    for (const key of ['a', 'b', 'reference']) {
      const scene = lighthouse(key === 'b')
      if (key === 'reference') {
        scene.slides[0].objects.find((x) => x.name === 'title').text = '景物'
        scene.slides[1].objects.find((x) => x.name === 'title').text = '切面'
      }
      put(key + '.json', scene)
      invoke(0, 'render', key + '.json', key)
    }
    const brief = {
      subject: 'projection',
      questions: ['where', 'how', 'which'],
      a: 'a',
      b: 'b',
      references: [1, 2].map((i) => ({
        source: 'fixture' + i,
        file: 'reference/visual-evidence/candidate/slide-' + i + '.png',
        observations: ['lamp', 'room', 'door'],
      })),
    }
    put('brief.json', brief)
    invoke(0, 'prepare', 'brief.json', 'sheet.json')
    // A scene and its patch can agree with each other yet describe a different PPTX.
    const source = get('a/scene.json')
    const replaced = structuredClone(source)
    replaced.slides[0].objects.find((x) => x.name === 'title').text = '替换稿'
    put('a/scene.json', replaced)
    put('a/patch.json', scenePatch(replaced))
    invoke(1, 'prepare', 'brief.json', 'mixed.json')
    put('a/scene.json', source)
    writeFileSync(join(root, 'a/patch.json'), JSON.stringify(scenePatch(source), null, 2) + '\n')
    const { evidence, brief: path } = get('sheet.json')
    const w = { ...worksheet(), brief: path, evidence }
    put('first.json', { ...w, choice: 'neither' })
    invoke(2, 'decide', 'first.json', 'refused.json')
    const deck = lighthouse()
    deck.slides.splice(1, 0, lighthouse(true).slides[0])
    put('deck.json', deck)
    const approval = { decision: 'decision.json', pages: [1, 3, 4] }
    put('no.json', { ...approval, decision: 'refused.json' })
    invoke(1, 'render', 'deck.json', 'failed', 'no.json')
    put('review.json', w)
    invoke(1, 'decide', 'review.json', 'relabelled.json')
    const repaired = lighthouse()
    // A hand-authored scene name can resemble a generated slide prefix.
    repaired.slides[2].objects[0].name = 'S2_Hero'
    repaired.slides[2].objects.find((x) => x.name === 'question').text = '遮住灯顶，'
    put('repair.json', repaired)
    invoke(0, 'render', 'repair.json', 'repaired')
    put('second.json', { ...brief, a: 'repaired' })
    invoke(0, 'prepare', 'second.json', 'sheet-2.json')
    Object.assign(w, { evidence: get('sheet-2.json').evidence, brief: get('sheet-2.json').brief })
    put('review.json', w)
    deck.slides[3] = repaired.slides[2]
    put('deck.json', deck)
    invoke(0, 'decide', 'review.json', 'decision.json')
    put('approval.json', approval)
    invoke(0, 'render', 'deck.json', 'expanded', 'approval.json')
    put('review.json', { ...w, reason: 'different' })
    invoke(1, 'render', 'deck.json', 'stale', 'approval.json')
    put('review.json', w)
    appendFileSync(join(root, 'b/visual-evidence/candidate/slide-2.png'), 'changed')
    invoke(1, 'render', 'deck.json', 'stale-png', 'approval.json')
  },
)
