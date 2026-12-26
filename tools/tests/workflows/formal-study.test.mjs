import { test } from 'node:test'
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { formalPlan, developmentPlan } from '../../lib/design-wave.mjs'
import { read } from '../../lib/study-evidence.mjs'
import { runNode, runNodeStatus, writeJson } from '../helpers/common.mjs'
import {
  buildProductStudy,
  verifyProductTitle,
} from '../../../pptx-nova/scripts/lib/create/product-study.mjs'
import { checkRequestStory } from '../../../pptx-nova/scripts/lib/create/request-story.mjs'
import { createDeck, DESIGN } from '../../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'

const inputs = read(new URL('../fixtures/design-roadmap/holdout-copy.json', import.meta.url))
const tasks = read(new URL('../fixtures/design-roadmap/briefs.json', import.meta.url))
const arms = ['A', 'B', 'C']
test('operations A/B changes only one native chart type, preserving data, titles, notes and emphasis', () => {
  const [a, b] = arms.map((arm) => developmentPlan('operations', arm).plan)
  const other = structuredClone(b.patch)
  const [diff] = other.ops.filter((o, i) => !isDeepStrictEqual(o, a.patch.ops[i]))
  assert.equal(diff.op, 'add-chart')
  assert.equal(diff.slide, 3)
  assert.equal(diff.kind, 'line')
  diff.kind = 'column'
  assert.deepEqual(other, a.patch)
  assert.throws(() => checkRequestStory(b.lock, b.content, other), /patch drift/)
})
test('product run is locked to editable title ink and native measured heights', () => {
  const {
    plan: { content, lock },
  } = developmentPlan('lamp', 'A')
  assert.throws(() => buildProductStudy(content, lock), /identity/)
  lock.designStudy = { stage: 'trial', topic: 'lamp', name: 'A' }
  const { patch } = buildProductStudy(content, lock)
  assert.equal(patch.ops.filter((o) => o.op === 'add-freeform').length, 2)
  assert.equal(
    patch.ops.find((o) => o.op === 'set-run' && o.shape?.name === 'S0_Title').font.color,
    '143B38',
  )
  assert.equal(DESIGN.colors.studyWordmark, undefined)
  const product = lock.productStudy
  const title = {
    name: 'S0_Title',
    shapeType: 'textBox',
    fontFacts: [
      { text: 'Luma', scope: 'textRun', font: { color: '143B38', effectiveColor: '143B38' } },
    ],
  }
  const slides = [
    { shapes: [title] },
    {
      shapes: [18, 42].map((n, i) => ({
        name: 'S1_ExhibitLamp' + i,
        shapeType: 'freeform',
        bbox: { yEmu: 100000 - 1000 * n, hEmu: 1000 * n },
      })),
    },
  ]
  verifyProductTitle(slides, product)
  assert.throws(() => verifyProductTitle(slides, { ...product, color: '000000' }), /wordmark/)
  slides[1].shapes[0].bbox.yEmu += 200
  assert.throws(() => verifyProductTitle(slides, product), /baseline/)
  title.shapeType = 'picture'
  assert.throws(() => verifyProductTitle(slides, product), /wordmark/)
  content.slides[1].data.specimen.nodes[0].text = '17 cm'
  assert.throws(() => buildProductStudy(content, lock), /measurement/)
})
test('frozen four held-out pairs share exact content and have no layout inputs in the copy file', () => {
  const subset = tasks.filter((t) => t.split === 'holdout')
  assert.deepEqual(Object.keys(inputs).sort(), subset.map((t) => t.id).sort())
  assert.doesNotMatch(JSON.stringify(inputs), /"(layoutId|patch|ops|answer|distractors)":/)
  for (const task of subset) {
    const [a, b, c] = arms.map((arm) => formalPlan(task.id, arm, inputs).plan)
    assert.deepEqual(
      a.content.slides.map((s) => s.data),
      b.content.slides.map((s) => s.data),
    )
    assert.notDeepEqual(a.content, b.content)
    assert.notDeepEqual(b.content, c.content)
    for (const plan of [a, b, c]) {
      assert.equal(plan.content.slides.length, task.pages)
      if (plan.lock.productStudy) {
        plan.lock.designStudy = { stage: 'trial' }
        assert.equal(plan.lock.productStudy.color, '17365D')
        buildProductStudy(plan.content, plan.lock)
      } else createDeck(plan.content)
    }
  }
  const [n, s] = inputs.bookings.charts
  assert.deepEqual(n.values, [(88 - 80) * 10000, (57 - 50) * 10000, 0])
  assert.deepEqual(s.values, [(8 * 100) / 80, (7 * 100) / 50, 0])
})
test(
  'full study requires the original conditions and write-once freeze before rendering',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'formal-'))
    const env = { ...process.env, XDOC_FIELD_DATE: '2026-12-26' }
    const path = join(root, 'method.json')
    const cmd = ['tools/design-freeze.mjs', path]
    runNode(cmd, { env })
    assert.match(runNodeStatus(cmd, 1, { env }).stderr, /EEXIST/)
    const input = join(root, 'copy.json')
    writeJson(input, inputs)
    const build = ['tools/design-wave.mjs', join(root, 'runs'), root, '--full', path, input]
    assert.match(
      runNodeStatus(build, 1, { env: { ...env, XDOC_FIELD_DATE: '2026-12-27' } }).stderr,
      /Frozen method/,
    )
  },
)
