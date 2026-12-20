import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { fixture, rasterAvailable, png } from '../helpers/image-inputs.mjs'
import { supply, approve } from '../helpers/image-review.mjs'
import { writeJson, skillPath } from '../helpers/common.mjs'
import { contrastBox, detectSubjects } from '../../../pptx-nova/scripts/lib/images/subjects.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json, digest, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
import { storyboard } from '../../../pptx-nova/scripts/lib/images/storyboard.mjs'
import { previewPlacement } from '../../../pptx-nova/scripts/lib/images/framing.mjs'

test('placement preview rejects a single change to the wrong target', () => {
  const target = { task: 'art', placementId: 'hero', contentHash: 'original' }
  const strategy = { layoutId: 'hero-split', fitPolicy: 'cover' }
  const item = { id: target.task, placements: [{ placementId: target.placementId }] }
  const ctx = { inputs: { plan: { items: [item] } } }
  const preview = () => ({
    report: { changed: ['other'], submissions: 0, cascade: [] },
    tasks: [{ id: item.id, candidate: target, actual: [{ ...target, ...strategy }] }],
  })
  assert.throws(() => previewPlacement(ctx, preview, target, strategy), /Requires additional work/)
  assert.deepEqual(item.placements, [{ placementId: 'hero' }])
})

const live = { skip: !rasterAvailable }
async function photo(t, layoutId = 'hero-split', flexible = false, cutout = false) {
  const f = fixture(t, 'host-native')
  f.plan.deckkit = f.content.meta.deckkit = f.lock.deckkit.id = 'editorial-photo'
  const slide = json(skillPath('assets/deckkits/editorial-photo/examples/content.json')).slides[0]
  slide.layoutId = flexible ? 'auto' : layoutId
  slide.data.title = '夜间观测 Night Watch'
  f.content.slides = [slide]
  f.lock.slides[0].type = slide.type
  Object.assign(f.plan.items[0].placements[0], {
    slideType: slide.type,
    slotId: 'photo.1',
    layoutId,
    fitPolicy: 'cover',
    minEffectivePpi: 80,
    maxCropFraction: 0.5,
    maxEmptyFraction: 0.35,
  })
  f.save()
  await execute('run', f.args)
  const request = json(f.file('run/requests.json')).items[0]
  if (cutout) {
    const file = f.file('cutout.png'),
      receipt = f.file('cutout.json'),
      bytes = png(1200, 900, 0, 'cutout')
    writeFileSync(file, bytes)
    writeJson(receipt, {
      schemaVersion: version('receipt'),
      taskId: request.taskId,
      requestHash: request.requestHash,
      contentHash: digest(bytes),
      source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'Test' },
    })
    await execute('import', { ...f.resume, file, receipt })
  } else await supply(f, request, 1)
  await approve(f)
  const status = await execute('review', { ...f.resume, export: f.file('first') })
  const form = json(f.file('first/framing.json'))
  const framing = f.file('boxes.json')
  return {
    ...f,
    status,
    form,
    check: (dir = 'next') => {
      writeJson(framing, form)
      return execute('review', { ...f.resume, export: f.file(dir), framing })
    },
  }
}
test(
  'framing export repairs a clipped right subject with the original bytes and requires review',
  live,
  async (t) => {
    const f = await photo(t)
    assert.match(f.status.storyboard[0].warnings.join(' '), /Unmeasured crop/)
    assert.match(f.status.storyboard[0].warnings.join(' '), /Wrapped title/)
    f.form.entries[0].protectedRegions = [[0.8, 0.2, 0.19, 0.4]]
    await f.check()
    const [row] = json(f.file('next/framing-report.json')).entries
    assert.equal(row.action, 'reposition')
    assert.ok(row.before[0].retention < 0.5)
    assert.equal(row.after[0].retention, 1)
    assert.match(readFileSync(f.file('next/compare.html'), 'utf8'), /Proposed/)
    const delta = await execute('diff', {
      ...f.resume,
      plan: f.file('next/' + row.plan),
      placement: 'scene',
    })
    assert.equal(delta.submissions, 0)
    assert.deepEqual(delta.changed, ['scene'])
    const r = await execute('resolve', { ...f.resume, change: delta.change, only: 'scene' })
    assert.equal(r.status, 'waiting-review')
    assert.equal(r.attempts, f.status.attempts)
    await assert.rejects(f.check('stale'), /Stale framing/)
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('rebound') })
    const [bound] = json(f.file('rebound/image_binding.json')).rows
    assert.equal(bound.contentHash, f.form.entries[0].contentHash)
    assert.equal(bound.fit.crop.right, 0)
  },
)
test(
  'wide measured subject uses legal contain, stale or malformed measurements fail',
  live,
  async (t) => {
    const f = await photo(t),
      e = f.form.entries[0]
    e.protectedRegions = [[0, 0, 1, 1]]
    await f.check()
    assert.equal(json(f.file('next/framing-report.json')).entries[0].action, 'contain')
    e.protectedRegions = [[0.8, 0, 0.4, 1]]
    await assert.rejects(f.check('bad'), /box/)
    e.contentHash = '0'.repeat(64)
    await assert.rejects(f.check('wrong'), /Stale framing/)
  },
)
test('title plates block a proposal when the subject is hidden', live, async (t) => {
  const f = await photo(t, 'hero-full')
  f.form.entries[0].protectedRegions = [[0.1, 0.35, 0.15, 0.2]]
  await f.check()
  const [r] = json(f.file('next/framing-report.json')).entries
  assert.equal(r.action, 'blocked')
  assert.ok(r.before[0].occluded)
  assert.equal(r.plan, undefined)
})
test('native rhythm diagnostics catch alternating repeated layouts and duplicate titles', () => {
  const pages = storyboard(
    {
      slides: ['statement', 'editorial-right', 'statement', 'editorial-right'].map(
        (layoutId, i) => ({
          layoutId,
          type: i % 2 ? 'photoStorySlide' : 'photoStatementSlide',
          data: { title: i % 2 ? 'B' : 'A' },
        }),
      ),
    },
    [],
  )
  assert.match(pages[3].warnings.join(' '), /Repeated layout pair/)
  assert.match(pages[2].warnings.join(' '), /Repeated title/)
  assert.match(pages[2].warnings.join(' '), /Repeated statement/)
})
test('Studio requires a specific decision on the requested revision and routes mismatches to repair', () => {
  const deck = {
    evidence: 'a',
    pages: [
      { slide: 1, png: 'b', rows: [{ placementId: 'scene', revisionGoal: 'Show a side view' }] },
    ],
    media: { violations: [] },
  }
  const review = reviewForm(deck)
  Object.assign(review, { overview: 'Page comparison', reviewer: 'human' })
  const p = review.pages[0]
  for (const k of Object.keys(p.checks)) p.checks[k] = 'Compared'
  assert.throws(() => assessDeck(deck, review), /revision/)
  p.revisions[0].matches = false
  p.revisions[0].observation = 'Front view only'
  const r = assessDeck(deck, review)
  assert.equal(r.status, 'needs-repair')
  assert.equal(r.diagnostics[0].placementId, 'scene')
  p.revisions[0].matches = true
  p.revisions[0].goal = 'other'
  assert.throws(() => assessDeck(deck, review), /revision/)
})
test(
  'a measured layout variation respects content constraints, existing locks and safe areas',
  live,
  async (t) => {
    const f = await photo(t, 'hero-split', true)
    const e = f.form.entries[0]
    e.protectedRegions = [[0.7, 0.35, 0.14, 0.16]]
    e.varyLayout = true
    await f.check()
    const [r] = json(f.file('next/framing-report.json')).entries
    assert.equal(r.action, 'relayout')
    assert.equal(r.layoutId, 'hero-full')
    assert.equal(r.after[0].passed, true)
    await execute('lock', { ...f.resume, task: 'wind' })
    await f.check('locked')
    const [locked] = json(f.file('locked/framing-report.json')).entries
    assert.equal(locked.action, 'blocked')
    assert.match(locked.reason, /Locked/)
    const fixed = await photo(t)
    Object.assign(fixed.form.entries[0], { protectedRegions: e.protectedRegions, varyLayout: true })
    await fixed.check()
    assert.equal(json(fixed.file('next/framing-report.json')).entries[0].action, 'blocked')
  },
)
test('goals require Studio before requesting an image and survive binding', live, async (t) => {
  const f = fixture(t, 'host-native')
  f.plan.items[0].placements[0].revisionGoal = 'View the seats from the side'
  f.save()
  await assert.rejects(execute('run', f.args), /Studio/)
  f.config.studio = { maxRepairs: 2, maxCascadePlacements: 1 }
  f.save()
  const start = await execute('run', f.args)
  await supply(f, json(start.requests).items[0], 1)
  await approve(f)
  await execute('bind', { ...f.resume, out: f.file('bound') })
  assert.equal(
    json(f.file('bound/image_binding.json')).rows[0].revisionGoal,
    'View the seats from the side',
  )
})
test('duplicate and tampered measurements cannot authorize a repair export', live, async (t) => {
  const f = await photo(t)
  const [e] = f.form.entries
  e.protectedRegions = [[0.3, 0.35, 0.1, 0.2]]
  await f.check('safe')
  const [kept] = json(f.file('safe/framing-report.json')).entries
  assert.equal(kept.action, 'keep')
  assert.equal(kept.plan, undefined)
  f.form.entries.push(e)
  await assert.rejects(f.check('duplicate'), /Duplicate framing/)
  f.form.entries.pop()
  const path = f.file('run/image_state.json'),
    state = json(path)
  state.tasks[0].actual[0].fit.crop.left = 0
  writeJson(path, state)
  await assert.rejects(f.check('changed'), /Stale comparison geometry/)
})

test(
  'local subject suggestions require scoped review and keep measured corrections distinct',
  live,
  async (t) => {
    const f = await photo(t, 'hero-split', false, true)
    const args = { ...f.resume, 'detect-subjects': true }
    await assert.rejects(execute('status', args), /detect-subjects/)
    await execute('review', { ...args, export: f.file('proposal') })
    const [e] = json(f.file('proposal/framing.json')).entries
    f.form.entries = [e]
    assert.equal(e.suggestion.method, 'alpha')
    assert.deepEqual(e.suggestion.regions, [[0.5, 0, 0.5, 1]])
    assert.deepEqual(e.protectedRegions, [])
    assert.match(readFileSync(f.file('proposal/compare.html'), 'utf8'), /Subject proposal/)
    await assert.rejects(f.check('pending'), /Review each/)
    Object.assign(e, { reviewer: 'human', decision: 'accept' })
    await f.check('confirmed')
    const [row] = json(f.file('confirmed/framing-report.json')).entries
    assert.equal(row.action, 'reposition')
    assert.equal(row.after[0].retention, 1)
    e.suggestion.regions[0][0] = 0.1
    await assert.rejects(f.check('tamper'), /Stale subject/)
    e.suggestion.regions[0][0] = 0.5
    e.decision = 'reject'
    await f.check('ignored')
    assert.equal(json(f.file('ignored/framing-report.json')).entries[0].action, 'rejected')
    Object.assign(e, {
      decision: 'adjust',
      reviewer: 'vision',
      protectedRegions: [[0.3, 0.3, 0.1, 0.1]],
    })
    await f.check('corrected')
    assert.equal(json(f.file('corrected/framing-report.json')).entries[0].action, 'keep')
  },
)
test(
  'uniform images require a manual measurement and cannot be accepted as detections',
  live,
  async (t) => {
    assert.deepEqual(detectSubjects(png(100, 100, 0, 'clear')).regions, [])
    const f = await photo(t)
    await execute('review', { ...f.resume, export: f.file('detect'), 'detect-subjects': true })
    const [e] = json(f.file('detect/framing.json')).entries
    assert.equal(e.suggestion.method, 'manual')
    f.form.entries = [{ ...e, decision: 'accept', reviewer: 'vision' }]
    await assert.rejects(f.check('accept'), /No detected subject/)
  },
)
test('contrast analysis separates the foreground, edge clusters and ambiguous scenes', () => {
  const measure = (pixel) => contrastBox({ width: 128, height: 128, pixel })
  const subject = (x, y) => x >= 60 && x < 100 && y >= 40 && y < 80
  const simple = measure((x, y) => (subject(x, y) ? 0x992211 : 0xffffff))
  assert.equal(simple.method, 'border-contrast')
  const [x, y, w, h] = simple.regions[0]
  assert.ok(x <= 60 / 128 && x + w >= 100 / 128 && y <= 40 / 128 && y + h >= 80 / 128)
  const detail = measure((x, y) => (subject(x, y) ? ((x + y) % 2) * 0xffffff : x * 0x010101))
  assert.equal(detail.method, 'edge-density')
  assert.equal(detail.confidence, 'low')
  assert.equal(measure((x, y) => ((x + y) % 2) * 0xffffff).method, 'manual')
})

async function direction(f, name, scenes, direction = 'auto') {
  const out = f.file(name)
  const args = { ...f.resume, export: out, direction }
  if (scenes) {
    args.scenes = f.file(name + '.json')
    writeJson(args.scenes, scenes)
  }
  await execute('review', args)
  return json(out + (scenes ? '/direction.json' : '/scenes.json'))
}
function markScene(e, rect = [0.08, 0.35, 0.18, 0.22]) {
  Object.assign(e, {
    reviewer: 'vision',
    decision: 'confirmed',
    varyLayout: true,
    varyFit: true,
    observation: 'Face and waving hand checked against original.',
    regions: [
      { kind: 'face', label: '<Face>', rect },
      { kind: 'hand', label: 'hand', rect: [0.3, 0.4, 0.07, 0.08] },
    ],
  })
}
test(
  'semantic comparison can move a cover plate, keeps all boxes, and exports only a verified one-place edit',
  live,
  async (t) => {
    const f = await photo(t, 'hero-full', true)
    const scenes = await direction(f, 'measure')
    assert.match(readFileSync(f.file('measure/compare.html'), 'utf8'), /scenes\.json/)
    markScene(scenes.entries[0])
    const report = await direction(f, 'direct', scenes)
    const [entry] = report.entries
    assert.ok(entry.before[0].occluded)
    assert.equal(entry.recommended.layoutId, 'hero-right')
    assert.ok(entry.recommended.coverage.every((b) => b.passed))
    assert.ok(entry.options.length > 1)
    const delta = await execute('diff', {
      ...f.resume,
      plan: f.file('direct/' + entry.plan),
      placement: 'scene',
    })
    assert.equal(delta.submissions, 0)
    assert.deepEqual(delta.changed, ['scene'])
    assert.equal(
      json(f.file('direct/' + entry.plan)).items[0].placements[0].crop.protectedRegions.length,
      2,
    )
    assert.doesNotMatch(readFileSync(f.file('direct/compare.html'), 'utf8'), /<Face>/)
    await execute('lock', { ...f.resume, task: 'wind' })
    await assert.rejects(direction(f, 'locked', scenes), /Stale/)
  },
)

test(
  'direction requires complete reviewed scene identities and never changes fixed content',
  live,
  async (t) => {
    const f = await photo(t, 'hero-full')
    const form = await direction(f, 'ask')
    const e = form.entries[0]
    await assert.rejects(direction(f, 'pending', form), /Review every/)
    markScene(e)
    const check = (id, change, pattern) =>
      assert.rejects(direction(f, id, { ...form, entries: [{ ...e, ...change }] }), pattern)
    await check('stale', { placementHash: 'a'.repeat(64) }, /Stale/)
    await check('silent', { observation: ' ' }, /observation/)
    await check('extra', { override: true }, /Unexpected/)
    await check(
      'kind',
      { regions: [{ kind: 'logo', label: 'untrusted', rect: [0, 0, 1, 1] }] },
      /kind/,
    )
    await check(
      'invalid',
      { regions: [{ kind: 'face', label: 'A', rect: [0.8, 0, 0.5, 1] }] },
      /box/,
    )
    await check('many', { regions: Array(33).fill(e.regions[0]) }, /semantic regions/)
    await check('skip', { decision: 'skip' }, /skipped/)
    const [r] = (await direction(f, 'fixed', form)).entries
    assert.equal(r.options.length, 0)
    assert.equal(r.plan, undefined)
    Object.assign(e, { decision: 'skip', varyLayout: false, varyFit: false, regions: [] })
    const manual = await direction(f, 'manual', form)
    assert.equal(manual.entries[0].action, 'manual')
    assert.equal(manual.art.distinctImages, 0)
    await assert.rejects(execute('status', { ...f.resume, direction: 'auto' }), /direction/)
    await assert.rejects(direction(f, 'badmode', undefined, 'unknown'), /direction/)
  },
)

test(
  'multi-candidate direction ranks complete visible windows before approval and preserves the ledger',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.plan.deckkit = f.content.meta.deckkit = f.lock.deckkit.id = 'editorial-photo'
    const slide = json(skillPath('assets/deckkits/editorial-photo/examples/content.json')).slides[0]
    f.content.slides = [slide]
    f.lock.slides[0].type = slide.type
    f.plan.items[0].candidateCount = 2
    Object.assign(f.plan.items[0].placements[0], {
      slideType: slide.type,
      slotId: 'photo.1',
      layoutId: 'hero-full',
      fitPolicy: 'cover',
      minEffectivePpi: 70,
      maxCropFraction: 0.5,
    })
    f.save()
    const start = await execute('run', f.args)
    for (const [i, r] of json(start.requests).items.entries()) await supply(f, r, i + 1)
    const before = json(f.file('run/image_state.json'))
    const scenes = await direction(f, 'inspect')
    assert.equal(scenes.entries.length, 2)
    for (const [i, e] of scenes.entries.entries()) {
      markScene(e)
      e.regions = [{ kind: 'product', label: 'device', rect: [i ? 0.65 : 0.1, 0.32, 0.2, 0.2] }]
    }
    await assert.rejects(
      direction(f, 'dupe', { ...scenes, entries: [scenes.entries[1], scenes.entries[1]] }),
      /duplicate/,
    )
    const report = await direction(f, 'rank', scenes)
    assert.deepEqual(
      report.ranking[0].ranked.map((r) => r.candidateId),
      [scenes.entries[1].candidateId],
    )
    assert.ok(report.entries.every((e) => !e.plan))
    assert.deepEqual(json(f.file('run/image_state.json')), before)
  },
)

test(
  'review exports palette content separately and preserves the original run',
  live,
  async (t) => {
    const f = await photo(t)
    const scenes = await direction(f, 'observe')
    markScene(scenes.entries[0])
    const report = await direction(f, 'colors', scenes, 'documentary')
    assert.equal(report.paletteContent, 'palette-content.json')
    assert.notEqual(
      json(f.file('colors/palette-content.json')).meta.photoPalette,
      f.content.meta.photoPalette,
    )
    assert.deepEqual(json(f.args.content), f.content)
  },
)
