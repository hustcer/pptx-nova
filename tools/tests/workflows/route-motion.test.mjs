import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { directionPlan } from '../../lib/design-directions.mjs'
import { verifyRouteTitle, verifyTitleEdit } from '../../lib/route-edits.mjs'
import { studyRunner } from '../../lib/study-runner.mjs'
import { repoRoot, runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import {
  planRouteStudy,
  buildRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import {
  routeChoreography,
  supportsRouteMotion,
  verifyRouteMotion,
} from '../../../pptx-nova/scripts/lib/create/route-motion.mjs'
import { composeChoreography } from '../../../pptx-nova/scripts/lib/animation/animation-choreography.mjs'

const read = (path) => JSON.parse(readFileSync(path))
const fixture = (name) =>
  read(new URL('../fixtures/design-roadmap/' + name + '.json', import.meta.url))
const compare = () => directionPlan('route', 'compare', true).plan

test('route title edit rejects ambiguous identities and out-of-scope dry runs', () => {
  const title = {
    id: 3,
    name: 'S1_Title',
    patchSelector: { id: 3 },
    textPreview: 'Title',
    fontFacts: [{ text: 'Title', font: { effectiveSizePt: 36 } }],
  }
  const check = (other) =>
    verifyRouteTitle(
      {
        slides: [{}, { index: 1, shapes: [title, other] }, {}],
      },
      'Title',
    )
  assert.throws(() => check({ id: 3 }), /Duplicate title ID/)
  assert.throws(() => check({ name: title.name }), /unique S1_Title/)
  for (const child of [{ id: 3 }, { name: title.name }])
    assert.throws(() => check({ groupChildTransforms: [child] }), /Grouped title/)
  const resolved = { slide: 1, id: 3, name: title.name }
  const dry = {
    semanticIssues: [],
    changedParts: ['ppt/slides/slide2.xml'],
    opResults: [
      { op: 'set-run', status: 'success', resolvedSelectors: [{ field: 'shape', resolved }] },
    ],
  }
  verifyTitleEdit(dry, title)
  assert.throws(() => verifyTitleEdit({ ...dry, semanticIssues: ['conflict'] }, title))
  assert.throws(() => verifyTitleEdit({ ...dry, changedParts: ['ppt/slides/slide1.xml'] }, title))
  resolved.id++
  assert.throws(() => verifyTitleEdit(dry, title), /Resolved title target/)
})

test('route preflight preserves the input lock and previous evidence at reserved paths', () => {
  const { content, lock } = compare()
  for (const key of ['route-continuity', 'route-motion-schema', 'route-morph-check']) {
    const dir = mkdtempSync(join(tmpdir(), 'route-collision-'))
    const file = (name) => join(dir, name + '.json')
    const lockPath = file(key === 'route-motion-schema' ? key : 'lock')
    writeJson(lockPath, lock)
    writeJson(file('content'), content)
    writeJson(file('choreography'), routeChoreography(lock.routeStudy))
    if (key === 'route-morph-check') symlinkSync(lockPath, file(key))
    if (key === 'route-continuity') writeJson(file(key), { previous: true })
    const prior = readFileSync(file(key))
    const failed = runNodeStatus(
      [
        skillPath('scripts/cli/create/run.mjs'),
        '--run-dir',
        dir,
        '--lock',
        lockPath,
        '--content',
        file('content'),
        '--choreography',
        file('choreography'),
        '--output',
        join(dir, 'out.pptx'),
        '--json',
      ],
      1,
    )
    assert.match(failed.stdout, /Route evidence path already exists/)
    assert.deepEqual(readFileSync(file(key)), prior)
  }
})

test('only the original focus travels from comparison to overview; handoffs arrive in pairs', () => {
  const { lock } = compare()
  const { ops } = routeChoreography(lock.routeStudy)
  const renames = ops.filter((o) => o.op === 'set-shape')
  assert.deepEqual(
    renames.map((o) => [o.slide, o.shape.name, o.name]),
    [
      [0, 'S0_ExhibitNode3', '!!route-C'],
      [1, 'S1_ExhibitNode2', '!!route-C'],
    ],
  )
  assert.deepEqual(
    ops.filter((o) => o.kind).map((o) => [o.slide, o.kind]),
    [
      [1, 'morph'],
      [2, 'fade'],
    ],
  )
  assert.deepEqual(
    ops.at(-1).animations.map((a) => [a.shape.name, a.trigger]),
    [
      ['S2_ExhibitPath0_B_C', 'with-previous'],
      ['S2_ExhibitNode1', 'with-previous'],
      ['S2_ExhibitPath0_C_D', 'after-previous'],
      ['S2_ExhibitNode2', 'with-previous'],
    ],
  )
  const alternate = planRouteStudy({ ...fixture('alternate-route'), comparisonFirst: true })
  const changed = routeChoreography(alternate.lock.routeStudy).ops
  assert.equal(changed[0].name, '!!route-D')
  assert.equal(changed.at(-1).animations[2].shape.name, 'S2_ExhibitPath0_D_E')
})

test('nonadjacent map views and logical-only routes use Fade without forced names', () => {
  for (const task of [fixture('route'), { ...fixture('photo-route'), comparisonFirst: true }]) {
    const { lock, content } = planRouteStudy(task)
    const choreography = routeChoreography(lock.routeStudy)
    assert.deepEqual(
      choreography.ops.filter((o) => o.kind).map((o) => o.kind),
      ['fade', 'fade'],
    )
    assert.ok(!choreography.ops.some((o) => o.op === 'set-shape'))
    assert.equal(choreography.ops.find((o) => o.animations).slide, task.comparisonFirst ? 2 : 1)
    composeChoreography({
      basePatch: buildRouteStudy(content, lock).patch,
      choreography,
      slideCount: 3,
    })
  }
})

test('route lock permits only the exact static or planned animated patch', () => {
  const { content, lock } = compare()
  const basePatch = buildRouteStudy(content, lock).patch
  const patch = composeChoreography({
    basePatch,
    choreography: routeChoreography(lock.routeStudy),
    slideCount: 3,
  })
  const dir = mkdtempSync(join(tmpdir(), 'route-motion-lock-'))
  const file = (key) => join(dir, key + '.json')
  for (const [key, value] of Object.entries({ content, lock, outline: lock.slides, patch }))
    writeJson(file(key), value)
  const args = [
    skillPath('scripts/cli/create/check-lock.mjs'),
    '--content',
    file('content'),
    '--lock',
    file('lock'),
    '--patch',
    file('patch'),
    '--json',
  ]
  runNode(args)
  for (const change of [
    (ops) => (ops.find((o) => o.name === '!!route-C').shape.name = 'S0_ExhibitNode8'),
    (ops) => (ops.find((o) => o.kind === 'morph').slide = 2),
    (ops) => ops.at(-1).animations.pop(),
    (ops) => (ops.at(-1).animations[1].delay = 350),
    (ops) => (ops[0].op = 'remove-shape'),
  ]) {
    const bad = structuredClone(patch)
    change(bad.ops)
    writeJson(file('patch'), bad)
    assert.match(runNodeStatus(args, 1).stdout, /route-study-drift/)
  }
})

test(
  'live Create binds Morph to the renamed stations and verifies the resolved reveal schedule',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const root = join(mkdtempSync(join(tmpdir(), 'route-motion-')), 'run')
    runNode([join(repoRoot, 'tools/route-study.mjs'), 'motion', root])
    const dir = join(root, 'compare')
    t.diagnostic(dir)
    const load = (key) => read(join(dir, key + '.json'))
    const continuity = load('route-continuity'),
      inspect = load('design-inspect'),
      choreography = load('choreography')
    const report = load('route-morph-check')
    const { pages, motion } = continuity
    const revision = join(root, 'revision')
    runNode([join(repoRoot, 'tools/route-edit-study.mjs'), dir, revision])
    const changed = read(join(revision, 'study.json'))
    assert.deepEqual(changed.motion, motion)
    assert.ok(changed.text.length > changed.sourceText.length)
    assert.deepEqual(
      changed.pages.filter((p) => p.before !== p.after).map((p) => p.slide),
      [2],
    )
    const actors = pages.slice(0, 2).map((p) => p.panels[0].stations.find((s) => s.id === 'C'))
    assert.deepEqual(
      actors.map((s) => s.name),
      ['!!route-C', '!!route-C'],
    )
    assert.deepEqual(
      actors.map((s) => s.originalName),
      ['S0_ExhibitNode3', 'S1_ExhibitNode2'],
    )
    assert.deepEqual(
      motion.map((m) => m.transition),
      [null, 'morph', 'fade'],
    )
    assert.deepEqual(
      motion[2].reveals.map((m) => m.startMs),
      [0, 0, 350, 350],
    )
    const check = (copy = inspect, pair = report) =>
      verifyRouteMotion(continuity, copy, choreography, (from, to) => {
        assert.deepEqual([from, to], [1, 2])
        return pair
      })
    assert.deepEqual(check(), motion)
    for (const change of [
      (s) => (s[0].transition = s[1].transition),
      (s) => (s[1].transition.fallbackKind = 'cut'),
      (s) => (s[2].transition.advanceAfterMs = 2000),
      (s) => (s[2].animations[3].delayMs = 0),
      (s) => (s[2].animations[2].order = 1),
      (s) => (s[2].animations[0].repeat = 2),
      (s) => (s[2].animations[1].autoReverse = true),
      (s) => (s[2].animations[0].targets[0].shapeId = 7),
      (s) => s[2].animations.reverse(),
    ]) {
      const bad = structuredClone(inspect)
      change(bad.slides)
      assert.throws(() => check(bad), /Route (transition|reveal)/)
    }
    for (const change of [
      (p) => (p.toSlide.slideNumber = 3),
      (p) => (p.matched[0].toShape.shapeId = 99),
      (p) => (p.matched[0].textChanged = true),
      (p) => p.matched.push(p.matched[0]),
      (p) => p.findings.push({ severity: 'error' }),
    ]) {
      const bad = structuredClone(report)
      change(bad.pairs[0])
      assert.throws(() => check(inspect, bad), /Morph pair/)
    }
    const schema = load('route-motion-schema'),
      { capabilities } = load('xdoc-capabilities')
    assert.ok(supportsRouteMotion(schema, capabilities, true))
    const noRename = structuredClone(schema)
    delete noRename.operations.find((o) => o.op === 'set-shape').jsonSchema.properties.name
    assert.ok(!supportsRouteMotion(noRename, capabilities, true))
    assert.ok(supportsRouteMotion(noRename, capabilities, false))
    const noCreate = structuredClone(capabilities)
    noCreate.capabilityTruth.entries.find((e) => e.subset === 'basic-shape-and-text-builds').axes =
      {}
    assert.ok(!supportsRouteMotion(schema, noCreate, true))
    schema.operations.find((o) => o.op === 'set-slide-transition').jsonSchema.$defs.morphMode.enum =
      []
    assert.ok(!supportsRouteMotion(schema, capabilities, true))
    assert.ok(supportsRouteMotion(schema, capabilities, false))
    const receipt = load('create-binding')
    for (const key of [
      'route-morph-check',
      'route-continuity',
      'choreography',
      'route-motion-schema',
    ])
      assert.ok(receipt.files.some((f) => f.path === join(dir, key + '.json')))
    report.pairs[0].matched[0].name = '!!wrong'
    writeJson(join(dir, 'route-morph-check.json'), report)
    const failed = runNodeStatus(
      [
        skillPath('scripts/cli/create/run.mjs'),
        ...load('study').args,
        '--finalize',
        '--visual-review',
        join(dir, 'visual_review.json'),
      ],
      1,
    )
    assert.match(failed.stdout, /inputs or machine evidence changed/)
    writeJson(join(dir, 'route-continuity.json'), { ...continuity, motion: [] })
    const stale = runNodeStatus(
      [join(repoRoot, 'tools/route-edit-study.mjs'), dir, join(root, 'stale')],
      1,
    )
    assert.match(stale.stderr, /route-continuity\.json/)
  },
)

test(
  'live logical route uses two Fades and no Morph check',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'logical-motion-'))
    const task = fixture('photo-route')
    const plan = planRouteStudy(task)
    plan.choreography = routeChoreography(plan.lock.routeStudy)
    const record = studyRunner(root).create('logical', task, plan)
    assert.ok(!record.phases.includes('route-morph-check'))
    const { motion } = read(join(root, 'logical', 'route-continuity.json'))
    assert.deepEqual(
      motion.map((p) => p.transition),
      [null, 'fade', 'fade'],
    )
    assert.equal(motion[1].reveals.length, 4)
  },
)
