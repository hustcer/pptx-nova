import { continuityPlan, inspectCues } from '../../lib/design-continuity.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { combine, topics } from '../../lib/design-combine.mjs'
import { pixelScope } from '../../lib/study-edits.mjs'
import { compileRepair, diagnoses, verifyObjects } from '../../lib/design-repair.mjs'
import { formalPlan } from '../../lib/design-wave.mjs'
import { read } from '../../lib/study-evidence.mjs'
import { runNode } from '../helpers/common.mjs'

const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/' + name + '.json', import.meta.url))
const expected = fixture('combination-observations')
for (const id of topics) {
  const diagnosis = diagnoses[id],
    record = expected.records[id]
  const proof = { pptx: record.source, pages: record.composedPages }
  const source = {
    name: diagnosis.name,
    id: 6,
    shapeType: 'textBox',
    textFrame: { paragraphCount: 1 },
    bbox: record.boxes[0],
    fontFacts: [
      {
        scope: 'textRun',
        paragraph: 0,
        run: 0,
        text: diagnosis.text,
        font: { effectiveSizePt: diagnosis.sizePt, sizePt: diagnosis.sizePt },
      },
    ],
  }
  const anchor =
    id === 'lamp'
      ? { name: 'S2_Quote', bbox: { yEmu: 2788920, hEmu: 1737360 } }
      : { name: 'S0_Title', bbox: { wEmu: 7772400 } }
  const slides = Array.from({ length: 3 }, (_, i) => ({
    shapes: i === diagnosis.page - 1 ? [anchor, source] : [],
  }))
  test(id + ' combines selected runs without adopting donor layout or unrelated content', () => {
    const { decision, plan } = combine(id)
    assert.deepEqual(decision, record.composition)
    const [a, c] = ['A', 'C'].map(
      (arm) => formalPlan(id, arm, fixture('holdout-copy')).plan.content,
    )
    for (const key of decision.fields)
      a.slides[decision.page - 1].data[key] = c.slides[decision.page - 1].data[key]
    assert.deepEqual(a, plan.content)
    assert.equal(plan.lock.designStudy.stage, 'trial')
  })
  test(id + ' compiles an exact single-object mutation and blocks stale or ambiguous input', () => {
    const { patch, after } = compileRepair(id, diagnosis, proof, slides)
    assert.deepEqual(after.bbox, record.boxes[1])
    assert.deepEqual(
      patch.ops.map((o) => o.shape),
      [{ id: 6 }, { id: 6 }],
    )
    assert.equal(patch.ops[0].sourceText, diagnosis.text)
    assert.equal(patch.ops[0].font.size, record.sizes[1] + 'pt')
    for (const delta of [
      { deck: 'old' },
      { png: 'old' },
      { page: 2 },
      { name: 'wrong' },
      { id: 7 },
      { targetPt: 90 },
      { observation: '' },
      { ops: [] },
    ]) {
      assert.throws(() => compileRepair(id, { ...diagnosis, ...delta }, proof, slides))
    }
    const changed = structuredClone(slides)
    const targets = changed[diagnosis.page - 1].shapes
    targets[1].fontFacts[0].text += '!'
    assert.throws(() => compileRepair(id, diagnosis, proof, changed), /ambiguous/)
    targets.push(source)
    assert.throws(() => compileRepair(id, diagnosis, proof, changed), /ambiguous/)
  })
}
test('pixel guard checks the union of old and new text frames, including gaps', () => {
  const image = (x) => ({ width: 5, height: 1, alpha: () => 255, pixel: (i) => +(x === i) })
  const boxes = [0, 3].map((xEmu) => ({ xEmu, yEmu: 0, wEmu: 1, hEmu: 1 }))
  const scope = (x, y) => pixelScope(image(x), image(y), { wEmu: 5, hEmu: 1 }, boxes)
  assert.equal(scope(0, 3).changed, 2)
  assert.throws(() => scope(0, 2), /Pixel drift/)
  assert.throws(() => scope(0, 0), /No visible/)
})
test('native verification rejects an incidental edit on the same slide', () => {
  const before = { id: 6, bbox: { wEmu: 1 } },
    after = { ...before, color: 'black' }
  const deck = { slides: [{ shapes: [before, { id: 7 }] }] }
  const final = { slides: [{ shapes: [after, { id: 7, text: 'changed' }] }] }
  assert.throws(() => verifyObjects(deck, final, 1, before, after), /unrelated/)
})
test(
  'pinned xdoc reproduces both compositions and scoped edits',
  { skip: process.env.DESIGN_COMBINE_LIVE !== '1' },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'combine-'))
    const base = join(root, 'composition'),
      out = join(root, 'repairs')
    const cli = 'tools/design-combine.mjs'
    runNode([cli, 'compose', base])
    runNode([cli, 'repair', base, out])
    const followUp = join(root, 'continuity')
    runNode([cli, 'continuity', out, followUp])
    assert.deepEqual(read(join(followUp, 'continuity.json')), fixture('continuity-observations'))
    const repairs = read(join(out, 'repairs.json')),
      composition = read(join(base, 'composition.json'))
    for (const id of topics) {
      const { composition: decision, composedPages, ...record } = expected.records[id]
      assert.deepEqual(repairs.records[id], record)
      assert.deepEqual(composition.records[id].pages.D, composedPages)
      assert.deepEqual(composition.records[id].decision, decision)
    }
  },
)

test('folding cue carries the power constraint and rejects changed source text', () => {
  const run = {
    scope: 'textRun',
    paragraph: 0,
    run: 0,
    text: combine('lamp').plan.content.slides[0].data.subtitle,
  }
  const shape = {
    shapeType: 'textBox',
    id: 6,
    name: 'S0_Description',
    textPreview: run.text,
    fontFacts: [run],
  }
  const deck = { slides: [{ shapes: [shape] }] }
  const plan = continuityPlan('lamp', deck)
  assert.equal(plan.patch.ops[0].sourceText, run.text)
  assert.match(plan.patch.ops[0].text, /Fold.*20 cm.*Cable power only/)
  run.text = 'changed'
  assert.throws(() => continuityPlan('lamp', deck), /cue mismatch/)
})
test('decision cues require co-located facts, native sizing and unique targets', () => {
  const rules = [{ page: 1, name: 'eligibility', required: ['shortlisted', 'June 8'], minPt: 14 }]
  const make = (text, size = 16) => ({
    name: 'eligibility',
    fontFacts: [{ scope: 'textRun', text, font: { effectiveSizePt: size } }],
  })
  const diagnose = (...shapes) =>
    inspectCues([{ shapes }, { shapes: [make('Shortlisted only, June 8')] }], rules)
  assert.deepEqual(diagnose(make('Shortlisted only, June 8')), [])
  assert.equal(diagnose(make('Shortlisted only, June 8', 10))[0].issue, 'small')
  assert.deepEqual(diagnose(make('Shortlisted only'))[0].missing, ['June 8'])
  assert.equal(diagnose(make('Shortlisted only'), make('June 8'))[0].issue, 'unresolved')
})
