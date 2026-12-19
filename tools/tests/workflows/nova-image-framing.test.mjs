import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { supply, approve } from '../helpers/image-review.mjs'
import { writeJson, skillPath } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
import { storyboard } from '../../../pptx-nova/scripts/lib/images/storyboard.mjs'

const live = { skip: !rasterAvailable }
async function photo(t, layoutId = 'hero-split', flexible = false) {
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
  await supply(f, json(f.file('run/requests.json')).items[0], 1)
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
