import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brief, dispatch } from '../fixtures/create-decisions.mjs'
import { imageSlotConflicts } from '../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs'
import {
  prepareExpressInputs,
  resolveExpressTargets,
} from '../../../pptx-nova/scripts/lib/create/express-inputs.mjs'
import { renderChanges } from '../../../pptx-nova/scripts/lib/create/express-changes.mjs'
import { reviewedSlideCount } from '../../../pptx-nova/scripts/lib/create/express-review.mjs'
import { contrastObjectHints } from '../../../pptx-nova/scripts/lib/create/express-contrast.mjs'
import { readBoundVisualEvidence } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  inspectTrialCopy,
  inspectTrialCrops,
  autoTrialPages,
  pdfFieldHint,
  projectPages,
  relatedNumericFields,
  revisionQueue,
} from '../../../pptx-nova/scripts/lib/create/express-trial.mjs'

function draft() {
  const { lock, content } = dispatch('B')
  const { outline, slides: _slides, visualPlanSha256: _hash, ...base } = lock
  return { brief, outline, content, lock: base }
}

test('Guide reads the registered schemas and examples without accepting path traversal', () => {
  const entry = fileURLToPath(
    new URL('../../../pptx-nova/scripts/cli/create/express.mjs', import.meta.url),
  )
  const guide = (kit, type) => {
    const args = [entry, 'guide', '--deckkit', kit]
    if (type) args.push('--types', type)
    return JSON.parse(execFileSync(process.execPath, args, { encoding: 'utf8', stdio: 'pipe' }))
  }
  const [page] = guide('editorial-photo', 'photoTableSlide').pages
  assert.ok(page.required.includes('rows'))
  assert.equal(page.example.type, 'photoTableSlide')
  assert.throws(() => guide('editorial-photo', '../other'), /Unsupported slide type/)
  const { pages, layoutRequirements } = guide('swiss-grid')
  assert.equal(pages.find((p) => p.type === 'swissClosingSlide').group, 'anchor')
  assert.ok(layoutRequirements.thresholds.some((t) => t.requiredGroups.includes('system')))
  const journal = guide('teal-journal')
  assert.ok(existsSync(journal.sample))
  const audience = journal.pages.find((p) => p.type === 'journalAudienceSlide')
  assert.ok(audience.allowedLayoutIds.includes('leadLeft'))
  assert.ok(!audience.allowedLayoutIds.includes('leadRight'))
  const { steps } = journal.pages.find((p) => p.type === 'journalJourneySlide').fieldDetails
  assert.ok(steps.perItem && steps.required.includes('measure'))
})

test('Reviewed slide count requires an exact count or a complete ordered page list', () => {
  assert.equal(reviewedSlideCount(3, 3), 3)
  assert.equal(reviewedSlideCount([1, 2, 3], 3), 3)
  for (const pages of [
    null,
    2,
    '3',
    [],
    [1, 2],
    [1, 2, 2],
    [1, 3, 2],
    [0, 1, 2],
    [1, '2', 3],
    Array(3),
  ])
    assert.throws(() => reviewedSlideCount(pages, 3), /slidesReviewed/)
  assert.throws(() => reviewedSlideCount([], 0), /slidesReviewed/)
})

test('Split headings keep both lines in the lock without adding unknown content fields', () => {
  const input = draft()
  const data = { titleA: 'South first', titleB: 'Check west next' }
  input.content.slides[5] = { type: 'swissClosingSlide', data }
  input.lock.deckkit.id = input.content.meta.deckkit = 'swiss-grid'
  const result = prepareExpressInputs(input)
  assert.equal(result.lock.slides[5].title, 'South first\nCheck west next')
  assert.deepEqual(result.content.slides[5].data, data)
  assert.equal(result.content.slides[5].title, undefined)
  input.outline.slides[5].title = 'Follow-up order'
  assert.equal(prepareExpressInputs(input).lock.slides[5].title, 'Follow-up order')
})

function tableDraft() {
  const input = draft()
  input.outline.visualPlan.requirements = [
    {
      id: 'timetable',
      kind: 'native-table',
      scope: [4],
      quote: 'individual departures',
      verify: 'Read the fourth departure',
    },
  ]
  input.outline.slides[3].objects = [
    { requirement: 'timetable', kind: 'native-table', target: 'unique' },
  ]
  return input
}

test('Only explicit unambiguous table and chart targets resolve, preserving the hashed outline', () => {
  const table = { op: 'add-table', slide: 3, name: 'Timetable' }
  const input = tableDraft()
  const original = structuredClone(input.outline)
  const result = prepareExpressInputs(input)
  resolveExpressTargets(result, { ops: [table, { ...table, slide: 2 }] })
  assert.deepEqual(result.errors, [])
  assert.deepEqual(result.lock.slides[3].targets, { timetable: ['Timetable'] })
  assert.deepEqual(result.outline, original)
  for (const ops of [
    [],
    [{ ...table, op: 'add-chart' }],
    [table, { ...table, name: 'Other' }],
    [{ ...table, name: '' }],
  ]) {
    const bad = prepareExpressInputs(input)
    resolveExpressTargets(bad, { ops })
    assert.match(bad.errors.join(' '), /exactly one named/)
  }
  input.outline.slides[3].targets = { timetable: ['Other'] }
  const conflict = prepareExpressInputs(input)
  resolveExpressTargets(conflict, { ops: [table] })
  assert.match(conflict.errors.join(' '), /conflicting named target/)
  delete input.outline.slides[3].targets
  delete input.outline.slides[3].objects[0].target
  const missing = prepareExpressInputs(input)
  resolveExpressTargets(missing, { ops: [table] })
  assert.match(missing.errors.join(' '), /needs distinct named targets/)
  input.outline.visualPlan.requirements[0].kind = 'native-chart'
  Object.assign(input.outline.slides[3].objects[0], { kind: 'native-chart', target: 'unique' })
  const chart = prepareExpressInputs(input)
  resolveExpressTargets(chart, { ops: [{ op: 'add-chart', slide: 3, name: 'Peak' }] })
  assert.deepEqual(chart.lock.slides[3].targets, { timetable: ['Peak'] })
})

test('Changed PNGs are positional hints, never an approval of unchanged pages', () => {
  const manifest = (letters) => ({
    subjects: [{ id: 'candidate', slideCount: letters.length }],
    artifacts: [...letters].map((l, i) => ({
      subjectId: 'candidate',
      slide: i + 1,
      sha256: l.repeat(64),
      mimeType: 'image/png',
    })),
    findings: [{ slide: 2, kind: 'contrast', message: 'unknown' }],
  })
  const a = manifest('abcde')
  const b = manifest('abcdf')
  assert.deepEqual(renderChanges(a, b), {
    previousCount: 5,
    changed: [5],
    neighbors: [4],
    previousFindings: a.findings,
  })
  assert.deepEqual(renderChanges(a, manifest('adcbe')).neighbors, [1, 3, 5])
  b.artifacts[1].slide = 3
  assert.throws(() => renderChanges(a, b), /complete previous/)
})

test('Speaker notes need narration, and every visual decision needs a distinct page identity', () => {
  const input = draft()
  input.lock.delivery = { notes: [{ pageId: 'day-1', text: 'Photo: Illustration CC0' }] }
  assert.match(prepareExpressInputs(input).errors.join(' '), /credit/)
  input.lock.delivery.notes[0].text = 'Dispatch a relief boat at gate B.\nPhoto: Illustration CC0'
  const result = prepareExpressInputs(input)
  assert.deepEqual(result.errors, [])
  assert.equal(result.lock.delivery.notes[0].title, 'Monday waits')
  input.outline.slides[1].pageId = 'day-1'
  assert.match(prepareExpressInputs(input).errors.join(' '), /unique stable/)
})

test('Prepare checks the composed motion patch and catches false native evidence before Create', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'nova-motion-'))
  const input = draft()
  const entry = fileURLToPath(
    new URL('../../../pptx-nova/scripts/cli/create/express.mjs', import.meta.url),
  )
  const prep = (dir, ...extra) => {
    writeFileSync(join(cwd, 'draft.json'), JSON.stringify(input))
    const result = spawnSync(
      process.execPath,
      [entry, 'prepare', '--draft', 'draft.json', '--dir', dir, ...extra],
      { cwd, encoding: 'utf8' },
    )
    assert.ok(result.stdout, result.stderr)
    return JSON.parse(result.stdout)
  }
  input.outline.visualPlan.requirements = [
    { id: 'move', kind: 'transition', quote: 'departures', scope: [2], verify: 'Check transition' },
  ]
  input.outline.slides[1].objects = [{ requirement: 'move', kind: 'transition' }]
  assert.match(prep('missing').errors.join(' '), /missing transition/)
  input.lock.delivery = { notes: [{ pageId: 'day-1', text: 'Watch the gate at shift change.' }] }
  writeFileSync(
    join(cwd, 'broken.json'),
    JSON.stringify({
      schemaVersion: 'pptx-patch/v1',
      ops: [{ op: 'set-slide-transition', slide: 6, kind: 'fade' }],
    }),
  )
  const issues = prep('out-of-range', '--choreography', 'broken.json').errors.join(' ')
  assert.match(issues, /0-based/)
  assert.doesNotMatch(issues, /speaker note order/)
  writeFileSync(
    join(cwd, 'motion.json'),
    JSON.stringify({
      schemaVersion: 'pptx-patch/v1',
      ops: [{ op: 'set-slide-transition', slide: 1, kind: 'fade' }],
    }),
  )
  const ok = prep('composed', '--choreography', 'motion.json')
  assert.deepEqual(ok.errors, [])
  assert.equal(ok.status, 'prepared')
  assert.ok(
    !JSON.parse(readFileSync(ok.staticPatch)).ops.some((op) => op.op === 'set-slide-transition'),
  )
  Object.assign(input.outline.slides[0].proofObject, {
    kind: 'native-diagram',
    reason: 'Locate the queue',
  })
  assert.match(
    prep('wrong', '--choreography', 'motion.json').errors.join(' '),
    /missing native-diagram/,
  )
  input.content.slides[0].data.title = 'x'.repeat(1000)
  input.outline.slides[2].title = 'Wrong title'
  const bad = prep('conflicts')
  assert.equal(bad.status, 'revise')
  assert.ok(bad.errors.some((e) => e.includes('conflicting title')))
  assert.ok(bad.errors.length >= 2)
})

test('Express derives shared fields without mutating the draft or accepting contradictions', () => {
  const input = draft()
  delete input.content.slides[0].pageId
  const prepared = prepareExpressInputs(input)
  assert.deepEqual(prepared.errors, [])
  assert.equal(prepared.lock.visualPlanSha256, dispatch('B').lock.visualPlanSha256)
  assert.deepEqual(prepared.lock.slides, dispatch('B').lock.slides)
  assert.equal(prepared.content.slides[0].pageId, 'day-1')
  assert.equal(input.content.slides[0].pageId, undefined)
  input.outline.slides[0].title = 'Wrong'
  input.content.slides[1].pageId = 'other'
  const errors = prepareExpressInputs(input).errors
  assert.match(errors.join(' '), /Slide 1: conflicting title/)
  assert.match(errors.join(' '), /Slide 2: conflicting pageId/)
  delete input.lock.artDirection.mode
  input.outline.slides[0].proofObject.readerTask = 'not-a-task'
  const combined = prepareExpressInputs(input).errors.join(' ')
  assert.match(combined, /artDirection.mode/)
  assert.match(combined, /readerTask/)
})

test('Cross-slot diagnosis preserves restrictions and lists all uses of the same asset', () => {
  const entry = { id: 'pond', pptxUse: { slotId: 'photo.1' } }
  const slides = [
    { imageSlots: { 'photo.1': 'pond' } },
    {},
    { imageSlots: { 'photo.1': 'hall', 'photo.2': 'pond' } },
  ]
  assert.deepEqual(imageSlotConflicts({ entries: [entry] }, slides), [
    {
      id: 'pond',
      registered: 'photo.1',
      placements: [
        { page: 1, slot: 'photo.1' },
        { page: 3, slot: 'photo.2' },
      ],
    },
  ])
  assert.equal(entry.pptxUse.slotId, 'photo.1')
  assert.deepEqual(imageSlotConflicts({ assets: [{ id: 'pond' }] }, slides), [])
})

test('Trial crops bind by page and picture, rank visible area and retain original caption context', () => {
  const slides = Array.from({ length: 6 }, (_, i) => ({
    data: { title: 'View ' + i, captions: ['Footbridge', 'Arch'] },
  }))
  const photo = (slide, name, crop) => [
    { op: 'add-image', slide, name },
    { op: 'set-image', slide, shape: { name }, crop },
  ]
  const patch = {
    ops: [
      ...photo(0, 'A', { top: 0.2, bottom: 0.2 }),
      ...photo(1, 'A', { left: 0.15, right: 0.15 }),
      ...photo(2, 'A', { left: 0.3, top: 0.3 }),
      ...photo(3, 'A', { bottom: 0.25, top: 0.2 }),
      ...photo(3, 'B', { top: 0.6 }),
      ...photo(4, 'A', { top: 0.42 }),
    ],
  }
  const checks = inspectTrialCrops(patch, slides)
  assert.deepEqual(
    checks.map((c) => [c.page, c.name]),
    [
      [1, 'A'],
      [3, 'A'],
      [4, 'A'],
      [4, 'B'],
      [5, 'A'],
    ],
  )
  assert.deepEqual(checks[3].captions, ['Footbridge', 'Arch'])
  assert.deepEqual(autoTrialPages(patch, slides.length, checks), [3, 4, 5])
  assert.deepEqual(autoTrialPages(patch, 1, checks), [])
})

test('Auto sampling ranks small numeric labels by original page and stays a subset', () => {
  const box = (slide, text, size = '12pt', name = 'Note') => [
    { op: 'set-text-frame', slide, shape: { name }, text },
    { op: 'set-run', slide, shape: { name }, font: { size } },
  ]
  const figures = '客流从120人增至150人，增长25%'
  const patch = {
    ops: [
      ...box(0, '查阅第3页 | 秋季', '10.5pt'),
      ...box(1, figures, '24pt'),
      ...box(2, figures),
      ...box(3, '仅一次换乘'),
      ...box(4, '5、8、9号线'),
      ...box(5, '8% to 16%'),
      ...box(6, '换乘占比从8％升到16％'),
      ...box(7, '晚班车次: 终点站等候15分钟', '10pt'),
      ...box(8, figures),
      ...box(8, figures, '11pt', 'Caption'),
    ],
  }
  const original = structuredClone(patch)
  assert.deepEqual(autoTrialPages(patch, 9), [3, 5, 7, 9])
  assert.deepEqual(patch, original)
  assert.deepEqual(autoTrialPages({ ops: box(0, figures) }, 1), [])
  assert.deepEqual(autoTrialPages({ ops: box(0, '等候时间') }, 2), [])
  assert.deepEqual(autoTrialPages({ ops: box(2, '第3至7天', '10.5pt') }, 6), [3])
  assert.deepEqual(
    autoTrialPages({ ops: [...box(0, '4—6月', '10.5pt'), ...box(1, figures)] }, 2),
    [2],
  )
  assert.deepEqual(autoTrialPages({ ops: [...box(0, figures), ...box(1, figures)] }, 3), [1])
})

test('Copy inspection identifies short endings and repeated long text only within a slide', () => {
  const line = '重新核对换乘时刻和站台安排'
  const frame = (name, text, slide = 0) => [
    { op: 'set-text-frame', slide, shape: { name }, text },
    { op: 'set-run', slide, shape: { name }, font: { size: '12pt' } },
  ]
  const ops = [
    ...frame('body', '请检查是否到\n站。'),
    ...frame('closing', line),
    ...frame('verdict', line),
    ...frame('verdict', line, 1),
    ...frame('first', '值班经理', 1),
    ...frame('second', '值班经理', 1),
  ]
  const data = { note: '请检查是否到站。', closing: line, verdict: line }
  assert.deepEqual(inspectTrialCopy({ ops }, [{ data }, { data }]), [
    { page: 1, kind: 'short-last-line', name: 'body', possibleFields: ['data.note'] },
    {
      page: 1,
      kind: 'repeated-text',
      names: ['closing', 'verdict'],
      possibleFields: ['data.closing', 'data.verdict'],
    },
  ])
})

test('Repeated labels suggest corresponding numeric fields without inventing findings', () => {
  const slides = ['旅客增加320人', '同比增长', '旅客减少120人', '旅客增加90人'].map((subtitle) => ({
    data: { subtitle, period: '本季度' },
  }))
  const ops = slides.flatMap(({ data }, slide) => {
    const shape = { name: 'S' + slide + (slide === 3 ? '_Title' : '_Subtitle') }
    return [
      { op: 'set-text-frame', slide, shape, text: data.subtitle + ' | 本季度' },
      { op: 'set-run', slide, shape, font: { size: '10.5pt' } },
    ]
  })
  const finding = {
    page: 1,
    kind: 'rendered-contrast-unverified',
    source: { shapeName: 'S0_Subtitle' },
  }
  assert.deepEqual(relatedNumericFields({ ops }, slides, [finding]), [
    { field: 'data.subtitle', pages: [1, 3] },
  ])
  assert.deepEqual(relatedNumericFields({ ops }, slides, [{ ...finding, source: null }]), [])
  assert.deepEqual(relatedNumericFields({ ops }, slides, [{ ...finding, kind: 'other' }]), [])
})

function prepareTrial(cwd, input, pages, xdocBin) {
  const entry = fileURLToPath(
    new URL('../../../pptx-nova/scripts/cli/create/express.mjs', import.meta.url),
  )
  writeFileSync(join(cwd, 'draft.json'), JSON.stringify(input))
  return spawnSync(
    process.execPath,
    [
      entry,
      'prepare',
      '--draft',
      'draft.json',
      '--dir',
      'prep',
      '--pages',
      pages,
      '--xdoc-bin',
      xdocBin,
    ],
    { cwd, encoding: 'utf8' },
  )
}

test('Auto preparation skips rendering without numeric risks and never grants delivery', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'nova-auto-'))
  const r = prepareTrial(cwd, tableDraft(), 'auto', 'missing-xdoc')
  assert.equal(r.status, 0, r.stderr || r.stdout)
  const info = JSON.parse(r.stdout)
  assert.deepEqual(info.sampledPages, [])
  assert.equal(info.preview, undefined)
  assert.equal(info.deliveryReady, false)
  assert.equal(existsSync(join(cwd, 'prep', 'selection.pptx')), false)
})

test(
  'Auto preparation projects a mixed numeric caption onto its original slide',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'nova-auto-live-'))
    const input = tableDraft()
    input.content.slides[1].data.source = '班次记录第12、13、14页'
    const r = prepareTrial(cwd, input, 'auto', process.env.XDOC_TEST_BIN)
    assert.ok(r.stdout, r.stderr)
    const info = JSON.parse(r.stdout)
    assert.deepEqual(info.sampledPages, [2], r.stdout)
    assert.deepEqual(
      info.preview.pages.map((p) => p.page),
      [2],
    )
    assert.equal(info.deliveryReady, false)
    assert.ok(existsSync(info.preview.pages[0].png))
    const passed = info.preview.decision === 'proceed'
    assert.equal(info.status, passed ? 'prepared' : 'review-required')
    assert.equal(r.status, passed ? 0 : 1)
    if (!passed) assert.deepEqual(info.revisionQueue.pages, [2])
  },
)

test(
  'A real trial PDF locates an isolated header fragment without assuming a stable object number',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'nova-label-'))
    const xdocBin = process.env.XDOC_TEST_BIN
    const input = tableDraft()
    const data = input.content.slides[3].data
    data.rows[0].start = '2月'
    data.rows[0].duration = '6月'
    const result = prepareTrial(cwd, input, '3,4', xdocBin)
    const dir = join(cwd, 'prep', 'trial-audit')
    assert.ok(existsSync(join(dir, 'manifest.json')), result.stderr || result.stdout)
    const { binding } = readBoundVisualEvidence(
      join(dir, 'manifest.json'),
      join(cwd, 'prep', 'selection.pptx'),
      'standard',
    )
    const pdf = binding.artifacts.find((a) => a.mimeType === 'application/pdf')
    const geometry = JSON.parse(
      execFileSync(xdocBin, [
        'pdf',
        'text-geometry',
        join(dir, pdf.path),
        '--pages',
        '2',
        '--text-style',
        '--json',
      ]),
    )
    const glyphs = geometry.pages[0].fragments
    const month = glyphs.find((g, i) => g.rawText === '月' && glyphs[i - 1]?.rawText === '2')
    assert.ok(Number.isInteger(month?.independentTextObject))
    // Exercise an isolation diagnostic independently of the runtime's actual verdict.
    const reason = 'cannot isolate PDF text ink for object ' + month.independentTextObject
    const targets = [{ slide: 2, risk: 'unknown', reason, findingId: 'fixture' }]
    const args = { targets, binding, dir, xdocBin }
    const hint = contrastObjectHints(args).get('fixture')
    assert.equal(hint.context, '2月')
    assert.deepEqual(pdfFieldHint(data, hint).possibleFields, ['data.rows[0].start'])
    assert.equal(contrastObjectHints({ ...args, xdocBin: join(cwd, 'missing') }).size, 0)
  },
)

test('Static selections retain original object identities and reject cross-slide operations', () => {
  const add = { op: 'add-slide', layout: 'blank' }
  const shape = { op: 'add-shape', slide: 2, name: 'third' }
  const patch = { schemaVersion: 1, ops: [add, add, add, shape] }
  const subset = projectPages(patch, 3, '3,1')
  assert.deepEqual(subset.pages, [1, 3])
  assert.deepEqual(subset.patch.ops, [add, add, { ...shape, slide: 1 }])
  assert.equal(shape.slide, 2)
  for (const selection of ['0', '1,1', '4', '1,2,3', '1,'])
    assert.throws(() => projectPages(patch, 3, selection))
  patch.ops.push({ op: 'set-slide-transition', slide: 1, kind: 'morph' })
  assert.throws(() => projectPages(patch, 3, '1'), /unsupported/)
  const failed = {
    findings: [2, 1, 2].map((slide) => ({ slide, kind: 'rendered-contrast-unverified' })),
  }
  assert.deepEqual(revisionQueue(failed, 3).prepareArgs, ['--pages', '1,2'])
  assert.equal(revisionQueue(failed, 2).prepareArgs, undefined)
  assert.deepEqual(
    revisionQueue({ findings: [1, 1, 2, 5].map((slide) => ({ slide, kind: 'contrast' })) }, 5),
    {
      pages: [1, 2, 5],
      neighbors: [3, 4],
      findings: [1, 2, 5].map((page) => ({ page, kinds: ['contrast'] })),
    },
  )
})

// Synthetic entries exercise the evidence contract only. They are never used to grade real decks.
function fixtureReview(w) {
  w.slidesReviewed = 6
  for (const key in w.checks) w.checks[key] = 'pass'
  const d = w.design
  const decision = {
    observation: 'fixture',
    decision: 'keep',
    action: 'fixture',
    recheck: 'fixture',
  }
  Object.assign(d.weakestSlide, decision, { slide: 1 })
  for (const c of d.criteria)
    Object.assign(c, { verdict: 'pass', slides: [1], observation: 'fixture' })
  for (const k of ['reference', 'kept', 'departure', 'revision']) d.comparison[k] = 'fixture'
  for (const { id, slides } of w.prompts) {
    const entry = d.comparison.responses[id]
    if (typeof entry === 'string') d.comparison.responses[id] = 'fixture'
    else {
      Object.assign(entry, decision, { slide: slides[0], sharedReference: 'fixture' })
      for (const item of entry.sequence ?? []) item.observation = 'fixture ' + item.slide
    }
  }
  d.unresolvedIssues = []
  for (const item of w.scores) Object.assign(item, { score: 8, evaluation: 'fixture' })
}

test(
  'Express live trial stays separate and only current completed evidence permits finish',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'nova-express-'))
    const file = (name) => join(cwd, name)
    const write = (name, data) => writeFileSync(file(name), JSON.stringify(data))
    const read = (name) => JSON.parse(readFileSync(file(name)))
    const command = (script, args, ok = true) => {
      const entry = fileURLToPath(
        new URL('../../../pptx-nova/scripts/cli/create/' + script + '.mjs', import.meta.url),
      )
      const r = spawnSync(
        process.execPath,
        [entry, ...args, '--xdoc-bin', process.env.XDOC_TEST_BIN],
        { cwd, encoding: 'utf8' },
      )
      assert.equal(r.status === 0, ok, cwd + ' ' + r.stderr.slice(-600) + r.stdout.slice(-800))
      return r
    }
    write('draft.json', tableDraft())
    const prep = command('express', [
      'prepare',
      '--draft',
      'draft.json',
      '--dir',
      'prep',
      '--pages',
      '2,5',
    ])
    const info = JSON.parse(prep.stdout)
    assert.equal(info.deliveryReady, false)
    assert.equal(read('prep/deck_lock.json').slides[3].targets.timetable.length, 1)
    assert.deepEqual(
      info.preview.pages.map((p) => p.page),
      [2, 5],
    )
    assert.ok(info.preview.pages.every((p) => existsSync(p.png)))
    const build = [
      '--content',
      info.content,
      '--lock',
      info.lock,
      '--output',
      'out.pptx',
      '--progress',
      'off',
      '--json',
      '--run-dir',
    ]
    command('run', [...build, 'prep'], false)
    command('run', [...build, 'run'])
    const w = read('run/express-review.json')
    assert.equal(w.slidesReviewed, null)
    assert.match(w.instructions.responses, /requirements/)
    assert.deepEqual(
      w.instructions.chooseSlideFor,
      w.prompts.filter((p) => p.slides.length > 1).map((p) => p.id),
    )
    const manifest = readFileSync(file('run/visual-evidence/manifest.json'))
    const finish = (ok = false) => {
      write('filled.json', w)
      const r = command(
        'express',
        ['finish', '--dir', 'run', '--review', 'filled.json', '--output', 'out.pptx'],
        ok,
      )
      assert.equal(existsSync(file('out.pptx')), ok)
      return r
    }
    finish()
    fixtureReview(w)
    const reviewId = w.design.comparison.reviewId
    w.design.comparison.reviewId = 'not-this-run'
    assert.match(finish().stderr, /Stale review/)
    w.design.comparison.reviewId = reviewId
    w.checks.textFit = 'na'
    assert.match(finish().stderr, /visual check/)
    w.checks.textFit = 'pass'
    w.slidesReviewed = [1, 2, 3, 4, 5, 5]
    assert.match(finish().stderr, /slidesReviewed/)
    w.slidesReviewed = [1, 2, 3, 4, 5, 6]
    w.design.unresolvedIssues = ['Pending repair']
    assert.match(finish().stderr, /unresolved/)
    w.design.unresolvedIssues = []
    const hash = w.design.manifestSha256
    w.design.manifestSha256 = 'stale'
    assert.match(finish().stderr, /stale/)
    w.design.manifestSha256 = hash
    w.scores[0].score = null
    assert.match(finish().stderr, /score/)
    w.scores[0].score = 8
    const result = JSON.parse(finish(true).stdout)
    assert.equal(result.status, 'delivered')
    assert.equal(result.processScorecard.computedWeightedScore, 8)
    assert.ok(Object.values(result.elapsedMs).every(Number.isFinite))
    assert.deepEqual(readFileSync(file('run/visual-evidence/manifest.json')), manifest)
    assert.deepEqual(readFileSync(file('out.pptx')), readFileSync(file('run/candidate.pptx')))
    const prior = readFileSync(file('out.pptx'))
    const again = command(
      'express',
      ['finish', '--dir', 'run', '--review', 'filled.json', '--output', 'out.pptx'],
      false,
    )
    assert.match(again.stderr, /unused output/)
    assert.deepEqual(readFileSync(file('out.pptx')), prior)
    const retry = [...build, 'retry', '--compare-run', 'run']
    retry[retry.indexOf('out.pptx')] = 'second.pptx'
    command('run', retry)
    const next = read('retry/express-review.json')
    assert.equal(next.changes.previousCount, 6)
    assert.notEqual(next.design.comparison.reviewId, reviewId)
    fixtureReview(next)
    write('second.json', next)
    const feedback = file('retry/skill-feedback.md')
    writeFileSync(feedback, 'Only a note, missing the scorecard.')
    command(
      'express',
      ['finish', '--dir', 'retry', '--review', 'second.json', '--output', 'second.pptx'],
      false,
    )
    assert.equal(existsSync(file('second.pptx')), false)
    assert.equal(readFileSync(feedback, 'utf8'), 'Only a note, missing the scorecard.')
  },
)

test('Express distinguishes editable bridge shapes from a promised native chart', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'express-bridge-'))
  const root = fileURLToPath(new URL('../../../pptx-nova/', import.meta.url))
  const entry = join(root, 'scripts/cli/create/express.mjs')
  const guide = JSON.parse(
    execFileSync(process.execPath, [entry, 'guide', '--deckkit', 'amber-ledger']),
  )
  const page = guide.pages.find((p) => p.type === 'amberBridgeSlide')
  assert.equal(page.proofObject.kind, 'editable-waterfall')
  const example = JSON.parse(
    readFileSync(join(root, 'assets/deckkits/amber-ledger/examples/content.json')),
  )
  const input = draft()
  input.lock.deckkit.id = 'amber-ledger'
  input.content = { meta: { designScope: 'excerpt' }, slides: [example.slides[4]] }
  input.outline.slides = input.outline.slides.slice(0, 1)
  const prepare = (dir) => {
    writeFileSync(join(cwd, 'draft.json'), JSON.stringify(input))
    const result = spawnSync(
      process.execPath,
      [entry, 'prepare', '--draft', 'draft.json', '--dir', dir],
      { cwd, encoding: 'utf8' },
    )
    assert.ok(result.stdout, result.stderr)
    return JSON.parse(result.stdout)
  }
  const mismatch = prepare('mismatch')
  assert.equal(mismatch.status, 'revise')
  assert.match(mismatch.errors.join(' '), /missing native-chart.*editable-waterfall.*reason/)
  const proof = input.outline.slides[0].proofObject
  proof.kind = page.proofObject.kind
  proof.reason = 'Each step explains the change from the previous total.'
  assert.deepEqual(prepare('corrected').errors, [])
})
