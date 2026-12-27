import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { read } from '../../lib/study-evidence.mjs'
import { compareStudio, studioFacts } from '../../lib/studio-readback.mjs'
import { reviseStudio, studioPlan } from '../../lib/studio-transfer.mjs'
import { deliveryPlan } from '../../../pptx-nova/scripts/lib/create/delivery-proof.mjs'
import { checkLockedPlan } from '../../../pptx-nova/scripts/lib/create/visual-plan.mjs'
import { readNativeCharts } from '../../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { runNode, runNodeStatus } from '../helpers/common.mjs'

const input = read(new URL('../fixtures/design-roadmap/studio-transfer.json', import.meta.url))
const kits = ['editorial-photo', 'cartesian']
test('studio revisions follow stable keys for store, paper, step and reordered pages', () => {
  for (const kit of kits) {
    for (const [source, at] of [
      [input, 1],
      [reviseStudio(input), 3],
    ]) {
      const { lock, content } = studioPlan(source, kit)
      const planning = checkLockedPlan(lock, '', content)
      const { checks, notes } = deliveryPlan(lock, content, planning)
      assert.equal(notes.length, 6)
      const index = source.order.indexOf('proof')
      const steps = checks.find((c) => c.kind === 'sequence')
      assert.equal(steps.slide, index)
      assert.equal(steps.targets.length, source.steps.length)
      assert.deepEqual(lock.slides[index].targets.build, [steps.targets[at]])
      assert.match(notes[index].text, new RegExp('第 ' + (at + 1) + ' 步'))
      const paper = checks.find((c) => c.kind === 'palette')
      assert.deepEqual(lock.slides[paper.slide].targets.build, [
        paper.targets[source.samples.findIndex((s) => s.id === 'grain')],
      ])
      assert.equal(content.slides[1].data.title, '东岸店的坪效最高')
      assert.equal(content.slides[0].data.label, 'NORI   /   STUDIO NOTES')
    }
  }
})
test('studio study refuses missing facts, ties and lossy permutations', () => {
  const bad = structuredClone(input)
  bad.revision.samples[0] = 'silk'
  assert.throws(() => reviseStudio(bad), /reorder/)
  const changed = structuredClone(input)
  changed.stores[0].sales = 144000
  assert.throws(() => studioPlan(changed, kits[0]), /leader/)
  changed.stores[0].sales = 160000
  assert.equal(studioPlan(changed, kits[0]).content.slides[1].data.title, '湖滨店的坪效最高')
  delete changed.stores[0].sales
  assert.throws(() => studioPlan(changed, kits[1]), /Missing sales/)
})
test('studio comparison rejects stale focus, recolored paper and unrelated page changes', () => {
  const base = {
    bound: { pages: ['cover'] },
    facts: { leader: 'east', step: 2, swatchColors: { grain: 'red' }, centerEmu: 20 },
  }
  const edit = structuredClone(base)
  Object.assign(edit.facts, { step: 4, centerEmu: 50 })
  compareStudio(base, edit)
  for (const [change, match] of [
    [{ step: 2 }, /positions/],
    [{ centerEmu: 20 }, /move/],
    [{ swatchColors: { grain: 'green' } }, /color/],
    [{ leader: 'lake' }, /Leader/],
  ]) {
    assert.throws(
      () => compareStudio(base, { ...edit, facts: { ...edit.facts, ...change } }),
      match,
    )
  }
  edit.bound.pages[0] = 'changed'
  assert.throws(() => compareStudio(base, edit), /drifted/)
})
test(
  'two designs survive studio revisions and reject reversed values, wrong units, attribution and missing objects',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = join(mkdtempSync(join(tmpdir(), 'studio-transfer-')), 'pairs')
    const args = ['tools/visual-transfer.mjs', dir]
    const options = { env: { ...process.env, XDOC_FIELD_DATE: '2026-12-27' } }
    runNode(args, options)
    const report = read(join(dir, 'transfer.json'))
    assert.equal(report.visualReviewRequired, true)
    for (const arm of ['base', 'edit']) {
      const renders = readdirSync(join(dir, 'cartesian-' + arm + '-mask', 'render')).filter((n) =>
        n.endsWith('.png'),
      )
      assert.equal(renders.length, 1)
    }
    for (const kit of kits) {
      const root = join(dir, kit + '-edit')
      const { slides } = read(join(root, 'design-inspect.json'))
      const [chart] = readNativeCharts(join(root, 'candidate.pptx'), { verifyWorkbook: () => true })
      const edited = reviseStudio(input)
      const verify = (pages, data = chart) => studioFacts(edited, kit, pages, data)
      assert.equal(verify(slides).leader, 'east')
      const reversed = structuredClone(chart)
      reversed.series[0].values.reverse()
      assert.throws(() => verify(slides, reversed), /Chart or workbook/)
      const altered = structuredClone(slides)
      const source = altered[2].shapes.find((s) => s.name === 'S2_Source')
      for (const text of ['模拟月报　/　图中以元为单位', '季报　/　图中以百元为单位']) {
        source.textPreview = text
        assert.throws(() => verify(altered), /source or chart scale/)
      }
      const misplaced = structuredClone(slides)
      const paper = misplaced[edited.order.indexOf('paper')]
      const part = (page, key) => page.shapes.find((s) => s.name === 'S' + page.index + '_' + key)
      const photo = kit === 'editorial-photo'
      const swatch = part(paper, photo ? 'Art_matte' : 'ExhibitNode0')
      swatch.bbox.wEmu /= 2
      assert.throws(() => verify(misplaced), /Misaligned label|Unequal swatch/)
      swatch.bbox.wEmu *= 2
      if (photo) {
        const matte = part(paper, 'ArtLabel_matte')
        const silk = part(paper, 'ArtLabel_silk')
        matte.bbox = silk.bbox
        assert.throws(() => verify(misplaced), /Misaligned label/)
      } else {
        const framing = misplaced[edited.order.indexOf('framing')]
        const original = read(join(dir, kit + '-base', 'design-inspect.json')).slides
        const before = original[input.order.indexOf('framing')]
        part(framing, 'ExhibitNode1').bbox.xEmu = part(before, 'ExhibitNode1').bbox.xEmu + 1
        assert.throws(() => verify(misplaced), /Wrong framing offset/)
      }
      const detached = structuredClone(slides)
      const view = detached[edited.order.indexOf('framing')]
      const animation = view.animations[1]
      for (const change of [{ trigger: 'after-previous' }, { delayMs: 2000 }, { effect: 'wipe' }]) {
        view.animations[1] = { ...animation, ...change }
        assert.throws(() => verify(detached), /Detached framing motion/)
      }
      view.animations[1] = animation
      const groups = photo
        ? ['Art_view', 'Art_house', 'Art_door']
        : ['ExhibitNode', 'ExhibitNode', 'ExhibitNode']
      const column = (i) => part(view, photo ? 'Art_view' + i : 'ExhibitNode' + (i + 8)).bbox.xEmu
      const spacing = column(3) - column(2)
      for (const [i, prefix] of groups.entries()) {
        const left = photo ? 2 : i * 4 + 2
        part(view, prefix + left).bbox.xEmu += spacing
        part(view, prefix + (left + 1)).bbox.xEmu -= spacing
      }
      assert.throws(() => verify(detached), /Wrong framing order/)
      const missing = structuredClone(slides)
      const proof = missing[edited.order.indexOf('proof')]
      const target = proof.animations[0].targets[0].shapeName
      proof.shapes = proof.shapes.filter((s) => s.name !== target)
      assert.throws(() => verify(missing), /Missing/)
    }
    assert.match(runNodeStatus(args, 1, options).stderr, /EEXIST/)
  },
)
