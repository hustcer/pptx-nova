import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { approve, supply } from '../helpers/image-review.mjs'
import { writeJson } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import {
  artDirection,
  colorSample,
  imageConsensus,
} from '../../../pptx-nova/scripts/lib/images/art-direction.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
import { makeTasks } from '../../../pptx-nova/scripts/lib/images/layout.mjs'

const sample = (pixel) => colorSample({ width: 40, height: 40, pixel })
test('uncertain pictures abstain and only unique selections form a strict colour majority', () => {
  const warm = sample(() => 0xff8833),
    cool = sample(() => 0x2244bb)
  const row = (contentHash, sample, status = 'selected') => ({ contentHash, sample, status })
  const votes = [
    row('a', warm),
    row('a', warm),
    row('c', cool),
    row('d', warm, 'approved'),
    row('e', warm, 'rejected'),
  ]
  assert.equal(sample((x) => (x < 20 ? 0xff8833 : 0x2244bb)).family, null)
  assert.equal(sample((x) => (x === 0 ? 0xff9900 : -1)).family, null)
  assert.equal(sample(() => 0x00aa00).family, null)
  assert.equal(imageConsensus(votes).majority, null)
  assert.equal(imageConsensus(votes.slice(0, 2)).majority, null)
  votes.push(row('b', warm))
  const result = imageConsensus(votes)
  assert.equal(result.majority, 'warm')
  assert.equal(result.pictures.length, 4)
  assert.equal(result.votes.warm, 2)
  assert.match(result.pictures[2].warnings[0], /Different/)
  assert.equal(imageConsensus([...votes, row('f', null)]).majority, null)
  const bright = imageConsensus([
    row('a', cool),
    row('b', cool),
    row(
      'c',
      sample(() => 0xffffff),
    ),
  ])
  assert.equal(bright.pictures[2].warnings.length, 3)
})

function setup(t) {
  const f = fixture(t)
  const deckkit = 'editorial-photo'
  f.plan.deckkit = f.lock.deckkit.id = deckkit
  f.config.studio = { maxRepairs: 2, maxCascadePlacements: 2 }
  f.content.meta = { deckkit, photoPalette: 'auto' }
  f.plan.paletteSource = 'images'
  f.plan.slideMap = { a: 0, b: 1, c: 2 }
  f.content.slides = []
  f.lock.slides = []
  f.plan.scenes = [
    {
      id: 'hall',
      landmarks: ['Ring lamp'],
      relations: ['Cabinet below lamp'],
      allowedChanges: ['Distance'],
    },
  ]
  f.plan.items = ['a', 'b', 'c'].map((id, i) => {
    const type = i ? 'photoStorySlide' : 'photoCoverSlide',
      title = 'Architecture ' + id
    f.content.slides.push({
      type,
      layoutId: 'auto',
      data: { title, label: 'Tour', body: 'Cooling fins', captions: ['Cabinet'] },
    })
    f.lock.slides.push({ type, title })
    return {
      id,
      requestRatio: '4:3',
      sourcePolicy: 'manual',
      purpose: title,
      priority: 'required',
      placements: [
        {
          placementId: id,
          slideKey: id,
          continuityGroup: 'hall',
          slotId: 'photo.1',
          slideType: type,
          layoutId: 'auto',
          minEffectivePpi: 65,
          maxEmptyFraction: 0.5,
          maxCropFraction: 0.6,
        },
      ],
    }
  })
  f.save()
  return f
}

test('scene profiles need two slides, a Studio reviewer and distinct constraints', (t) => {
  const { plan, content, config } = setup(t)
  const build = () => makeTasks(plan, content, config)
  assert.throws(() => makeTasks(plan, content, {}), /Studio/)
  const tasks = build()
  const source = structuredClone(plan)
  delete source.scenes
  assert.deepEqual(
    makeTasks(source, content, config).map((t) => t.request),
    tasks.map((t) => t.request),
  )
  plan.scenes[0].allowedChanges = [' ring lamp ']
  assert.throws(build, /Duplicate visual/)
  plan.scenes[0].allowedChanges = []
  plan.scenes[0].id = 'other'
  assert.throws(build, /two slides/)
})

test(
  'a scoped swap retains the bound palette, validates the original and gates scene and edit details',
  { skip: !rasterAvailable },
  async (t) => {
    const f = setup(t)
    const run = (cmd, args) => execute(cmd, { ...f.resume, ...args })
    const start = await execute('run', f.args)
    for (const [i, r] of json(start.requests).items.entries())
      await supply(f, r, [0x1133dd, 0x2244bb, 0xee6622][i])
    await approve(f)
    await run('review', { direction: 'images', export: f.file('preview') })
    const proposal = json(f.file('preview/palette.json'))
    const result = await run('bind', { out: f.file('bound') })
    assert.deepEqual(json(f.file('bound/palette.json')), proposal)
    assert.ok(result.storyboard.every((p) => p.palette === 'azure'))
    const read = (dir) => json(f.file(dir + '/content.json')).meta.photoPalette
    assert.equal(read('bound'), 'azure')
    assert.equal(json(f.args.content).meta.photoPalette, 'auto')
    const rows = json(f.file('bound/image_binding.json')).rows
    const inputs = { content: f.content, plan: f.plan }
    const samples = () =>
      rows.map((r) => ({
        task: r.taskId,
        status: 'selected',
        contentHash: r.contentHash,
        options: [],
      }))
    f.plan.style.palette = ['#888888']
    assert.equal(
      artDirection({ inputs, root: f.file('run') }, samples(), 'images').suggested,
      'graphite',
    )
    delete f.plan.style.palette
    const p = f.plan.items[1].placements[0]
    f.plan.items[1].variant = 1
    p.revisionGoal = 'A view through the door'
    p.revisionChecks = {
      beforeHash: rows[0].contentHash,
      change: ['Doorway'],
      preserve: ['Three desks'],
    }
    const diff = () => {
      const plan = f.file('new.json')
      writeJson(plan, f.plan)
      return run('diff', { placement: 'b', plan })
    }
    await assert.rejects(diff(), /selected original/)
    p.revisionChecks.beforeHash = rows[1].contentHash
    const delta = await diff()
    assert.deepEqual(delta.changed, ['b'])
    const next = await run('resolve', { change: delta.change, only: 'b' })
    await supply(f, json(next.requests).items[0], 0xff8844)
    await approve(f)
    await run('bind', { out: f.file('second') })
    const palette = json(f.file('second/palette.json'))
    assert.equal(palette.majority, 'warm')
    assert.equal(palette.frozen, true)
    assert.equal(read('second'), 'azure')
    const revised = json(f.file('second/image_binding.json')).rows
    const deck = {
      evidence: 'test',
      media: { violations: [] },
      pages: revised.map((r, i) => ({ slide: i + 1, png: String(i), rows: [r] })),
    }
    const review = reviewForm(deck)
    Object.assign(review, { reviewer: 'human', overview: 'Tour' })
    for (const page of review.pages) for (const key in page.checks) page.checks[key] = 'Visible'
    assert.ok(review.pages[1].checks['palette/b'])
    Object.assign(review.pages[1].revisions[0], { matches: true, observation: 'Doorway visible' })
    const links = review.continuity
    const edit = links.find((l) => l.kind === 'revision')
    assert.equal(edit.against[0].contentHash, rows[1].contentHash)
    assert.equal(edit.target.contentHash, revised[1].contentHash)
    const scene = links.filter((l) => l.kind === 'scene').at(-1)
    assert.deepEqual(
      scene.against.map((p) => p.slide),
      [1, 2],
    )
    for (const l of links)
      for (const c of l.checks)
        Object.assign(c, { result: 'match', observation: 'Visible ' + c.trait })
    assert.equal(assessDeck(deck, review).status, 'reviewed')
    scene.checks[1].result = 'uncertain'
    edit.checks[1].result = 'drift'
    assert.deepEqual(
      assessDeck(deck, review).diagnostics.map((d) => [d.code, d.placementId]),
      [
        ['meaning', 'b'],
        ['composition', 'c'],
      ],
    )
    edit.checks[1].result = 'obscured'
    assert.equal(assessDeck(deck, review).diagnostics[0].code, 'crop')
    edit.checks[0].observation = ' '
    assert.throws(() => assessDeck(deck, review), /observation/)
    edit.against[0].contentHash = rows[0].contentHash
    assert.throws(() => assessDeck(deck, review), /Stale/)
  },
)

test(
  'a saffron picture binding can be reopened for review',
  { skip: !rasterAvailable },
  async (t) => {
    const f = setup(t)
    f.content.meta.photoPalette = 'saffron'
    f.save()
    const start = await execute('run', f.args)
    for (const [i, r] of json(start.requests).items.entries())
      await supply(f, r, [0x1133dd, 0x2244bb, 0xee6622][i])
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('bound') })
    await execute('review', { ...f.resume, direction: 'images', export: f.file('reopened') })
    assert.equal(json(f.file('reopened/palette.json')).suggested, 'saffron')
  },
)
