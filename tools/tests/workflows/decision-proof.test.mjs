import {
  assessVisualPlan,
  checkLockedPlan,
} from '../../../pptx-nova/scripts/lib/create/visual-plan.mjs'
import { designReviewFixture } from '../helpers/design-review-fixtures.mjs'
import { captureVisualBinding } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, linkSync, symlinkSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import { DESIGN, createDeck } from '../../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import {
  planDecision,
  decisionChanges,
  repairDecision,
  bindDecision,
  verifyDecision,
  reviewPrompts,
} from '../../../pptx-nova/scripts/lib/create/decision-proof.mjs'
import { checkTrialPair, trialKeys } from '../../../pptx-nova/scripts/lib/create/trial-render.mjs'
import { verifyComparison } from '../../../pptx-nova/scripts/lib/review/design-quality.mjs'

const cli = skillPath('scripts/cli/create/decision.mjs')
const run = skillPath('scripts/cli/create/run.mjs')
const read = (p) => JSON.parse(readFileSync(p))
function example() {
  const row = { metric: '用时', scope: '周一', basis: '均值', unit: '分钟' }
  const source = {
    language: 'zh',
    question: '周一哪条线路平均用时更低？',
    source: '车队周一交接记录',
    direction: 'min',
    observations: [
      { ...row, name: '东线', value: 32 },
      { ...row, name: '西线', value: 26 },
    ],
  }
  const { sourceHash, copy } = planDecision(source)
  const content = {
    meta: { deckkit: 'cartesian', designScope: 'excerpt' },
    slides: [
      {
        type: 'cartesianCoverSlide',
        layoutId: 'hero',
        data: { label: '车队周报', title: '周一配送', subtitle: copy.opening },
      },
      {
        type: 'cartesianAgendaSlide',
        layoutId: 'stacked',
        data: {
          label: '车队周报',
          title: '交接记录',
          body: '取周一全部配送班次的平均用时。',
          textLayout: 'paragraphs',
          items: [{ text: '发车时开始计时' }, { text: '到站时停止计时' }, { text: '按线路汇总' }],
        },
      },
      {
        type: 'cartesianStatementSlide',
        layoutId: 'centered',
        data: { quoteMark: '∴', quote: copy.evidence, attribution: copy.claim },
      },
    ],
  }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: source.question,
    artDirection: {
      mode: 'read',
      audience: '车队主管',
      idea: '核对配送用时',
      restraint: '仅比较周一均值',
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    assumptions: [],
    slides: content.slides.map(({ type, layoutId, data }, i) => ({
      type,
      title: data.title ?? data.attribution,
      purpose: data.subtitle ?? data.body ?? data.quote,
      layoutIntent: layoutId,
      rhythm: ['anchor', 'dense', 'breathing'][i],
    })),
    decisionProof: { sourceHash, opening: 'subtitle', claim: 'attribution', evidence: 'quote' },
  }
  return { content, lock, source, copy }
}
test('plan separates ranking, equal values, missing observations and incompatible denominators', () => {
  const { source, copy } = example()
  assert.equal(copy.claim, '西线的用时更低')
  assert.equal(copy.evidence, '周一·均值·东线 32分钟·西线 26分钟')
  assert.equal(planDecision({ ...source, direction: 'max' }).winner, '东线')
  const other = source.observations[1]
  other.value = 32
  assert.equal(planDecision(source).status, 'tie')
  other.value = null
  assert.equal(planDecision(source).winner, null)
  assert.match(planDecision(source).copy.claim, /西线缺数据/)
  other.value = 24
  for (const field of ['metric', 'scope', 'basis', 'unit']) {
    const changed = structuredClone(source)
    changed.observations[1][field] = '不同'
    const result = planDecision(changed)
    assert.deepEqual(result.differences, [field])
    assert.equal(result.winner, null)
  }
  other.name = '东线'
  assert.throws(() => planDecision(source), /ambiguous/)
})
test('English comparison keeps ties and limitations visible without inventing values', () => {
  const row = { scope: 'Q4', metric: 'delay', unit: 'min', basis: 'mean' }
  const source = {
    question: 'Which queue had lower mean delay?',
    source: 'Q4 log',
    language: 'en',
    direction: 'min',
    observations: [
      { ...row, name: 'North', value: 0 },
      { ...row, name: 'South', value: 0 },
    ],
  }
  assert.equal(planDecision(source).copy.opening, 'Equal delay · North 0 min · South 0 min')
  source.observations[1].value = null
  const limited = planDecision(source)
  assert.equal(limited.winner, null)
  assert.equal(limited.copy.evidence, 'delay · Q4 · mean · North 0 min · South unavailable')
  source.observations[1].value = '0'
  assert.throws(() => planDecision(source), /finite number/)
})
test('proof inputs cannot be overwritten through a run artifact alias', () => {
  const { source, lock, content } = example()
  for (const alias of [linkSync, symlinkSync]) {
    const dir = mkdtempSync(join(tmpdir(), 'proof-alias-'))
    const facts = join(dir, 'facts.json')
    writeJson(facts, source)
    writeJson(join(dir, 'lock.json'), lock)
    writeJson(join(dir, 'content.json'), content)
    alias(facts, join(dir, 'design-context.json'))
    const result = runNodeStatus(
      [
        run,
        '--lock',
        join(dir, 'lock.json'),
        '--content',
        join(dir, 'content.json'),
        '--proof-source',
        facts,
        '--run-dir',
        dir,
        '--output',
        join(dir, 'test.pptx'),
      ],
      1,
    )
    assert.match(result.stderr, /Proof source must not/)
    assert.deepEqual(read(facts), source)
  }
})
test('repair lists lock changes and respects protected subtitle aliases', () => {
  const { source, lock, content } = example()
  lock.decisionProof.opening = 'sub'
  content.slides[0].data.sub = '保留原文'
  lock.slides[0].subtitleSource = 'user'
  const checked = decisionChanges(source, lock, content)
  assert.throws(() => repairDecision(source, lock, content, checked), /user copy/)
  delete lock.slides[0].subtitleSource
  lock.slides[0].purpose = content.slides[0].data.sub
  const changed = decisionChanges(source, lock, content)
  assert.deepEqual(changed.changes[0].lockFields, ['purpose'])
  changed.changes[0].lockFields = []
  assert.throws(() => repairDecision(source, lock, content, changed), /approval/)
  lock.decisionReview = { question: 'Which?', verification: 'Why?' }
  assert.throws(() => decisionChanges(source, lock, content), /replace decisionReview/)
})
test('repair only touches approved slots and rejects stale, protected or conflicting changes', () => {
  const { source, lock, content } = example()
  const bad = structuredClone(content)
  bad.slides[2].data.quote = '西线 26分钟'
  const checked = decisionChanges(source, lock, bad)
  const { changes } = checked
  assert.deepEqual(
    changes.map((t) => t.role),
    ['evidence'],
  )
  assert.deepEqual(repairDecision(source, lock, bad, checked).content, content)
  assert.equal(bad.slides[2].data.quote, '西线 26分钟')
  assert.throws(() => repairDecision(source, lock, bad, []), /approval/)
  assert.throws(
    () => repairDecision({ ...source, direction: 'max' }, lock, bad, checked),
    /source changed/,
  )
  assert.throws(() => repairDecision(source, { ...lock, mode: 'studio' }, bad, checked), /approval/)
  assert.deepEqual(
    repairDecision(source, lock, content, decisionChanges(source, lock, content)).changes,
    [],
  )
  lock.slides[2].titleSource = 'user'
  assert.deepEqual(
    repairDecision(source, lock, bad, decisionChanges(source, lock, bad)).content,
    content,
  )
  lock.slides[2].sources = { quote: 'user' }
  assert.throws(
    () => repairDecision(source, lock, bad, decisionChanges(source, lock, bad)),
    /user copy/,
  )
  assert.throws(() => bindDecision(source, lock, bad, createDeck(bad).patch), /evidence differs/)
})
test('approved decision repair retains the locked outline and passes Express preflight with the same facts', () => {
  const { lock, content, source, copy } = example()
  const dir = mkdtempSync(join(tmpdir(), 'decision-plan-'))
  const facts = join(dir, 'facts.json'),
    contract = join(dir, 'deck_lock.json')
  const input = join(dir, 'content.json'),
    approved = join(dir, 'checked.json')
  const revised = join(dir, 'revised')
  content.slides[2].data.quote = lock.slides[2].purpose = '西线 26分钟'
  content.slides[2].data.attribution = lock.slides[2].title = '旧结论'
  for (const [i, slide] of lock.slides.entries())
    slide.pageId = content.slides[i].pageId = 'day-' + i
  lock.delivery = {
    schemaVersion: 'pptx-nova-delivery/v1',
    notes: [{ pageId: 'day-2', title: '旧结论', text: '核对周一的原始记录。' }],
  }
  Object.assign(lock.artDirection, { visualAnchor: '平均用时', intentionalRestraint: '仅比较周一' })
  for (const slide of lock.slides)
    Object.assign(slide, {
      layoutIntent: '先读结论再核对时间',
      visualDensity: 'medium',
      proofObject: { kind: 'statement', proves: '比较同日两条线路' },
    })
  const outline = {
    visualPlan: {
      schemaVersion: 'pptx-nova-visual-plan/v1',
      audience: '车队主管',
      setting: '周报',
      question: source.question,
      answer: copy.claim,
      requirements: [],
    },
    slides: structuredClone(lock.slides),
    notes: ['Keep these notes'],
  }
  lock.visualPlanSha256 = assessVisualPlan(outline).planSha256
  assert.ok(lock.visualPlanSha256)
  writeJson(facts, source)
  writeJson(input, content)
  writeJson(contract, lock)
  writeJson(approved, decisionChanges(source, lock, content))
  const repair = [cli, 'repair', facts, contract, input, approved, revised]
  writeJson(join(dir, 'outline.json'), { ...outline, notes: [] })
  assert.match(runNodeStatus(repair, 1).stderr, /Outline changed/)
  assert.equal(existsSync(revised), false)
  const protectedOutline = structuredClone(outline)
  protectedOutline.slides[2].displayTitleSource = 'user'
  const protectedLock = { ...lock, visualPlanSha256: assessVisualPlan(protectedOutline).planSha256 }
  writeJson(contract, protectedLock)
  writeJson(approved, decisionChanges(source, protectedLock, content))
  writeJson(join(dir, 'outline.json'), protectedOutline)
  assert.match(runNodeStatus(repair, 1).stderr, /preserve user copy/)
  assert.equal(existsSync(revised), false)
  writeJson(contract, lock)
  writeJson(approved, decisionChanges(source, lock, content))
  writeJson(join(dir, 'outline.json'), outline)
  runNode(repair)
  const nextLock = join(revised, 'deck_lock.json'),
    nextContent = join(revised, 'content.json')
  const next = read(nextLock)
  assert.notEqual(next.visualPlanSha256, lock.visualPlanSha256)
  checkLockedPlan(next, nextLock, read(nextContent))
  outline.slides[2].purpose = copy.evidence
  outline.slides[2].title = copy.claim
  assert.deepEqual(next.delivery.notes[0], { ...lock.delivery.notes[0], title: copy.claim })
  assert.deepEqual(read(join(revised, 'outline.json')), outline)
  const prepare = [
    skillPath('scripts/cli/create/express.mjs'),
    'prepare',
    '--lock',
    nextLock,
    '--content',
    nextContent,
  ]
  const missing = runNodeStatus([...prepare, '--dir', join(dir, 'missing')], 1)
  assert.match(missing.stdout, /decisionProof needs --proof-source/)
  const report = runNode([...prepare, '--proof-source', facts, '--dir', join(dir, 'prepared')])
  assert.equal(JSON.parse(report.stdout).status, 'prepared')
})

test('source text must survive patch generation and native readback as a unique editable object', () => {
  const { source, lock, content } = example()
  const { patch } = createDeck(content)
  const binding = bindDecision(source, lock, content, patch)
  const inspect = { slides: content.slides.map(() => ({ shapes: [] })) }
  for (const { role, page, name } of binding.objects) {
    const text = binding.copy[role]
    inspect.slides[page - 1].shapes.push({
      name,
      id: role,
      shapeType: 'textBox',
      textPreview: text,
      fontFacts: [{ scope: 'textRun', text }],
    })
  }
  assert.equal(verifyDecision(binding, inspect).verified.length, 3)
  inspect.slides[2].shapes[1].fontFacts[0].text = 'reversed'
  assert.throws(() => verifyDecision(binding, inspect), /native evidence drift/)
  patch.ops.push(patch.ops.find((o) => o.text === binding.copy.evidence))
  assert.throws(() => bindDecision(source, lock, content, patch), /unique/)
})
test('unstructured decision questions enter existing rendered review without a new model pass', () => {
  assert.deepEqual(reviewPrompts({}, 2), [])
  const prompts = reviewPrompts(
    { decisionReview: { question: 'Which shift?', verification: 'What constraint?' } },
    4,
  )
  assert.deepEqual(
    prompts.map((p) => p.slides),
    [[1], [4]],
  )
  const comparison = {
    reference: 'sample',
    kept: 'title',
    departure: 'closing',
    revision: 'moved note',
    responses: { 'decision-opening': 'Shift two' },
  }
  assert.throws(
    () => verifyComparison({ prompts }, { designReview: { comparison } }),
    /decision-proof/,
  )
  comparison.responses['decision-proof'] = 'Team size is legible on slide four'
  verifyComparison({ prompts }, { designReview: { comparison } })
})
test('layout comparison keeps copy and the reader question fixed', () => {
  const { content, lock } = example()
  const variant = structuredClone(content)
  variant.slides[0].layoutId = 'wide'
  checkTrialPair(content, variant, lock, lock)
  assert.throws(
    () =>
      checkTrialPair(content, variant, lock, {
        ...lock,
        artDirection: { ...lock.artDirection, mode: 'persuade' },
      }),
    /Hold content/,
  )
  assert.throws(
    () => checkTrialPair(content, variant, lock, { ...lock, fonts: { body: 'Inter' } }),
    /Hold content/,
  )
  assert.throws(() => checkTrialPair(content, variant, lock, {}), /Hold content/)
  variant.slides[1].data.body = 'different copy'
  assert.throws(() => checkTrialPair(content, variant, lock, lock), /Hold content/)
})
test('trial keys include scene, page, source operations and renderer context', () => {
  const { patch } = createDeck(example().content)
  const inspect = { presentation: { slideSize: { width: 1 } }, slides: [{}, {}, {}] }
  const first = trialKeys({}, patch, inspect)
  inspect.slides[0].x = 1
  const second = trialKeys({}, patch, inspect)
  assert.notEqual(first[0], second[0])
  assert.deepEqual(first.slice(1), second.slice(1))
  assert.notEqual(trialKeys({ date: 'changed' }, patch, inspect)[1], second[1])
  patch.ops.push({ op: 'add-image', slide: 0 })
  assert.throws(() => trialKeys({}, patch, inspect), /unsupported/)
})
test(
  'live decision brief repairs one defect, compares two layouts and fully rebuilds selected pages',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'decision-proof-'))
    t.diagnostic(dir)
    const { lock, content, source } = example()
    const facts = join(dir, 'facts.json'),
      before = join(dir, 'content.json'),
      contract = join(dir, 'deck_lock.json')
    writeJson(facts, source)
    writeJson(contract, lock)
    const bad = structuredClone(content)
    bad.slides[2].data.quote = '西线 26分钟'
    writeJson(before, bad)
    const check = JSON.parse(runNode([cli, 'check', facts, contract, before]).stdout)
    const approved = join(dir, 'checked.json')
    writeJson(approved, check)
    const a = join(dir, 'a'),
      b = join(dir, 'b')
    runNode([cli, 'repair', facts, contract, before, approved, a])
    assert.deepEqual(read(join(a, 'content.json')), content)
    mkdirSync(b)
    content.slides[0].layoutId = 'wide'
    lock.slides[0].layoutIntent = 'wide'
    writeJson(join(b, 'content.json'), content)
    writeJson(join(b, 'deck_lock.json'), lock)
    const build = (folder, target) => [
      run,
      '--proof-source',
      facts,
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--content',
      join(folder, 'content.json'),
      '--lock',
      join(folder, 'deck_lock.json'),
      '--run-dir',
      target,
      '--output',
      join(dir, 'output.pptx'),
      '--json-full',
      '--progress',
      'off',
    ]
    const original = join(dir, 'original')
    const raw = join(dir, 'draft')
    mkdirSync(raw)
    const draftLock = read(contract)
    delete draftLock.decisionProof
    draftLock.decisionReview = {
      question: source.question,
      verification: 'Which means are visible?',
    }
    draftLock.slides[2].purpose = bad.slides[2].data.quote
    writeJson(join(raw, 'content.json'), bad)
    writeJson(join(raw, 'deck_lock.json'), draftLock)
    const base = build(raw, original)
    base.splice(1, 2)
    runNode(base)
    assert.equal(
      read(join(original, 'quality.json')).composition.prompts.at(-1).id,
      'decision-proof',
    )
    const repaired = join(dir, 'repaired')
    runNode(build(a, repaired))
    const verify = [cli, 'verify-repair', approved, original, repaired]
    const scope = JSON.parse(runNode(verify).stdout)
    assert.deepEqual(Object.keys(scope.pixels), ['3'])
    assert.ok(scope.pixels[3].changed > 0)
    t.diagnostic(JSON.stringify(scope.pixels))
    const pair = join(dir, 'pair')
    const comparison = JSON.parse(runNode([...build(a, pair), '--explore-with', b]).stdout)
    assert.deepEqual(comparison.reused, [2, 3])
    assert.equal(existsSync(join(pair, 'a', 'create-binding.json')), false)
    assert.equal(existsSync(join(pair, 'b', 'create-binding.json')), false)
    const final = join(dir, 'final')
    const summary = JSON.parse(
      runNode([...build(b, final), '--selected-trial', join(pair, 'b')]).stdout,
    )
    assert.equal(summary.status, 'needs-visual-review')
    const evidence = read(join(final, 'design-inspect.json')).slides[2].shapes.find(
      (o) => o.textPreview === check.plan.copy.evidence,
    )
    assert.equal(evidence.fontFacts[0].font.effectiveSizePt, 36)
    assert.equal(summary.gates.find((g) => g.name === 'decision-readback').verified.length, 3)
    assert.equal(
      read(join(final, 'quality.json')).composition.prompts.some((p) => p.id === 'trial-selection'),
      true,
    )
    assert.equal(existsSync(join(dir, 'output.pptx')), false)
    assert.match(runNodeStatus([...verify.slice(0, -1), final], 1).stderr, /beyond approved text/)
    const review = join(final, 'visual_review.json')
    const approve = [...build(b, final), '--finalize', '--visual-review', review]
    writeJson(review, { artifacts: { candidate: join(pair, 'b', 'candidate.pptx') } })
    assert.match(runNodeStatus(approve, 1).stdout, /full rebuild/)
    writeJson(facts, { ...source, direction: 'max' })
    const rejected = runNodeStatus(
      [...build(b, final), '--finalize', '--visual-review', join(dir, 'unread.json')],
      1,
    )
    assert.match(rejected.stdout, /inputs or machine evidence changed/i)
    writeJson(facts, source)
    const { canonicalManifest, candidate, previews } = summary.artifacts
    const design = join(final, 'design_review.json')
    // Synthetic review fixture exercises the publication contract only.
    const report = designReviewFixture(captureVisualBinding(canonicalManifest, candidate))
    report.comparison = {
      reviewId: read(join(final, 'quality.json')).composition.reviewId,
      reference: 'Fixture A',
      kept: 'Wide cover',
      departure: 'Title position',
      revision: 'Restored comparison',
      responses: {
        'decision-opening': 'West 26',
        'decision-proof': 'East 32 and West 26',
        'trial-selection': 'Fixture B with wide cover',
      },
    }
    writeJson(design, report)
    const checks = [
      'titleWrap',
      'bodyReadability',
      'alignment',
      'spacing',
      'contrast',
      'chartTableLegibility',
      'repeatedLayoutRhythm',
      'placeholderResidue',
      'footerPageChrome',
      'assetFit',
      'textFit',
    ]
    runNode([
      skillPath('scripts/cli/review/visual-review.mjs'),
      '--mode',
      'create',
      '--candidate',
      candidate,
      '--manifest',
      canonicalManifest,
      '--previews',
      previews,
      '--design-review',
      design,
      '--output',
      review,
      '--slides-reviewed',
      '3',
      ...checks.flatMap((c) => ['--check', c + '=pass']),
    ])
    const incomplete = read(review)
    delete incomplete.designReview.comparison.responses['decision-proof']
    const fresh = read(review)
    assert.ok(fresh.designReview.comparison.reviewId)
    const stale = structuredClone(fresh)
    stale.designReview.comparison.reviewId = read(
      join(repaired, 'quality.json'),
    ).composition.reviewId
    writeJson(review, stale)
    assert.match(runNodeStatus(approve, 1).stdout, /Stale review/)
    writeJson(review, incomplete)
    assert.match(runNodeStatus(approve, 1).stdout, /Review decision-proof/i)
    writeJson(review, fresh)
    assert.equal(JSON.parse(runNode(approve).stdout).status, 'delivered')
    assert.deepEqual(readFileSync(join(dir, 'output.pptx')), readFileSync(candidate))
  },
)
