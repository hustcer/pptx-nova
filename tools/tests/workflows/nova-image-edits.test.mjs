import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { approve, supply } from '../helpers/image-review.mjs'
import { writeJson, skillPath, runNode } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json, hash } from '../../../pptx-nova/scripts/lib/images/common.mjs'

const live = { skip: !rasterAvailable }
async function receive(f, result, color) {
  for (const r of json(result.requests).items) await supply(f, r, color)
  return approve(f)
}
async function sharing(t) {
  const f = fixture(t, 'host-native')
  Object.assign(f.config.budget, { maxImages: 10, maxRequests: 10 })
  const item = f.plan.items[0]
  item.placements[0].continuityGroup = 'port'
  f.plan.slideMap = { page: 0 }
  for (const key of ['deck', 'ship', 'outside']) {
    f.plan.slideMap[key] = f.content.slides.length
    f.content.slides.push(structuredClone(f.content.slides[0]))
    f.lock.slides.push(structuredClone(f.lock.slides[0]))
    const placement = {
      ...item.placements[0],
      slideKey: key,
      placementId: key,
      continuityGroup: key === 'outside' ? 'other' : 'port',
    }
    if (key === 'deck') item.placements.push(placement)
    else f.plan.items.push({ ...item, id: key, placements: [placement] })
  }
  f.save()
  const start = await receive(f, await execute('run', f.args), 1)
  assert.equal(new Set(start.tasks.map((t) => t.contentHash)).size, 1)
  return { f, start }
}
function preview(f, plan, scope, id) {
  const path = f.file(scope + '-' + id + hash(plan) + '.json')
  writeJson(path, plan)
  return execute('diff', { ...f.resume, plan: path, scope, [scope]: id })
}
test(
  'asset scope covers all shared placements without touching independent equal bytes',
  live,
  async (t) => {
    const { f, start } = await sharing(t)
    const next = structuredClone(f.plan)
    next.items[0].prompt = 'night'
    await assert.rejects(preview(f, next, 'placement', 'scene'), /exceeds/)
    const diff = await preview(f, next, 'asset', 'wind')
    assert.deepEqual(diff.changed, ['scene', 'deck'])
    assert.deepEqual(
      diff.impact.map((p) => p.action),
      ['generate', 'generate', 'reuse', 'reuse'],
    )
    assert.equal(diff.submissions, 1)
    const apply = { ...f.resume, only: 'wind', change: diff.change }
    await execute('lock', { ...f.resume, task: 'wind' })
    await assert.rejects(execute('resolve', apply), /Locked/)
    await execute('unlock', { ...f.resume, task: 'wind' })
    const again = await preview(f, next, 'asset', 'wind')
    const done = await receive(f, await execute('resolve', { ...apply, change: again.change }), 2)
    assert.notEqual(done.tasks[0].versionId, start.tasks[0].versionId)
    assert.deepEqual(done.tasks.slice(1), start.tasks.slice(1))
    const cached = await preview(f, f.plan, 'asset', 'wind')
    assert.equal(cached.submissions, 0)
    assert.equal(cached.impact[0].action, 'cache-hit')
  },
)
test(
  'group rollback in a new process preserves newer copy, independent selections and spending',
  live,
  async (t) => {
    const { f, start } = await sharing(t)
    const plan = structuredClone(f.plan)
    for (const item of plan.items) item.prompt += ' dusk'
    await assert.rejects(preview(f, plan, 'continuity-group', 'port'), /exceeds/)
    plan.items[2].prompt = f.plan.items[2].prompt
    const diff = await preview(f, plan, 'continuity-group', 'port')
    assert.deepEqual(diff.changed, ['scene', 'deck', 'ship'])
    const changed = await receive(
      f,
      await execute('resolve', { ...f.resume, only: 'port', change: diff.change }),
      2,
    )
    assert.equal(changed.tasks[2].versionId, start.tasks[2].versionId)
    plan.items[2].prompt = 'wave'
    const other = await preview(f, plan, 'asset', 'outside')
    const last = await receive(
      f,
      await execute('resolve', { ...f.resume, only: 'outside', change: other.change }),
      3,
    )
    const content = f.file('updated.json')
    f.content.slides[0].data.title = 'Revised heading'
    writeJson(content, f.content)
    await execute('plan', { ...f.resume, content })
    await approve(f)
    const back = JSON.parse(
      runNode([
        skillPath('scripts/cli/images/restore.mjs'),
        '--run-dir',
        f.resume['run-dir'],
        '--config',
        f.args.config,
        '--history',
        last.history[0],
        '--scope',
        'continuity-group',
        '--continuity-group',
        'port',
        '--json',
      ]).stdout,
    )
    assert.equal(back.status, 'waiting-review')
    assert.equal(back.attempts, last.attempts)
    assert.equal(back.tasks[2].versionId, last.tasks[2].versionId)
    for (const i of [0, 1]) assert.equal(back.tasks[i].versionId, start.tasks[i].versionId)
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('restored') })
    assert.equal(json(f.file('restored/content.json')).slides[0].data.title, 'Revised heading')
  },
)
test(
  'reframing and migrating across kits preserve provenance, require reapproval and never submit',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    const start = await receive(f, await execute('run', f.args), 1)
    const plan = structuredClone(f.plan)
    const placement = plan.items[0].placements[0]
    placement.layoutId = 'image-right'
    const reframe = await preview(f, plan, 'placement', 'scene')
    assert.equal(reframe.impact[0].action, 'reframe')
    assert.equal(reframe.submissions, 0)
    runNode(['tools/nova-images-eval.mjs', '--out', f.file('dev')])
    const kit = 'editorial-photo'
    const slide = json(f.file('dev/offshore/content.json')).slides[2]
    plan.deckkit = kit
    Object.assign(placement, {
      slideType: slide.type,
      slotId: 'photo.1',
      layoutId: slide.layoutId,
      fitPolicy: 'cover',
    })
    const args = {
      ...f.resume,
      plan: f.file('dest.json'),
      content: f.file('copy.json'),
      lock: f.file('new-lock.json'),
    }
    const copy = { meta: { deckkit: kit, designScope: 'excerpt' }, slides: [slide] }
    writeJson(args.plan, plan)
    writeJson(args.content, copy)
    writeJson(args.lock, {
      ...f.lock,
      deckkit: { id: kit },
      slides: [{ ...f.lock.slides[0], type: slide.type }],
    })
    const diff = await execute('migrate', args)
    assert.equal(diff.submissions, 0)
    assert.equal(diff.impact[0].action, 'reframe')
    assert.ok(diff.impact[0].ppi >= 150)
    assert.equal((await execute('status', f.resume)).snapshot, start.snapshot)
    slide.data.title = 'Changed'
    writeJson(args.content, copy)
    await assert.rejects(execute('migrate', { ...args, change: diff.change }), /Stale/)
    const preview2 = await execute('migrate', args)
    const result = await execute('migrate', { ...args, change: preview2.change })
    assert.equal(result.status, 'waiting-review')
    assert.equal(result.tasks[0].versionId, start.tasks[0].versionId)
    await approve(f)
    const bound = await execute('bind', { ...f.resume, out: f.file('new') })
    assert.equal(bound.attempts, start.attempts)
    assert.equal((await execute('status', f.resume)).status, 'bound')
    assert.equal(json(f.file('new/content.json')).meta.deckkit, kit)
    runNode([
      skillPath('scripts/cli/create/run.mjs'),
      '--content',
      f.file('new/content.json'),
      '--lock',
      f.file('new/deck_lock.json'),
      '--assets',
      f.file('new/assets_manifest.json'),
      '--image-binding',
      f.file('new/image_binding.json'),
      '--run-dir',
      f.file('create'),
      '--output',
      f.file('migrated.pptx'),
      '--json',
    ])
    assert.equal(
      json(f.file('create/image-readback.json')).rows[0].contentHash,
      start.tasks[0].contentHash,
    )
  },
)

async function splitDeck(t) {
  const { f, start } = await sharing(t)
  const split = structuredClone(f.plan)
  const item = split.items[0]
  split.items.push({
    ...item,
    id: 'night',
    prompt: 'night',
    placements: item.placements.splice(1, 1),
  })
  const delta = await preview(f, split, 'placement', 'deck')
  const edited = await receive(
    f,
    await execute('resolve', { ...f.resume, only: 'deck', change: delta.change }),
    2,
  )
  return { f, start, edited }
}

test(
  'restoring a detached picture after reflow keeps the sibling approval and new title',
  live,
  async (t) => {
    const { f, start, edited } = await splitDeck(t)
    const content = f.file('reflow.json')
    f.content.slides[0].data.title = 'Current title'
    writeJson(content, f.content)
    await execute('plan', { ...f.resume, content })
    const before = await approve(f)
    const restored = await execute('restore', {
      ...f.resume,
      history: edited.history[0],
      placement: 'deck',
    })
    assert.deepEqual(restored.tasks[0], before.tasks[0])
    assert.equal(restored.tasks.at(-1).versionId, start.tasks[0].versionId)
    assert.equal(restored.pending, 1)
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('restored') })
    assert.equal(json(f.file('restored/content.json')).slides[0].data.title, 'Current title')
  },
)

test(
  'a rejected first variant cannot hide the selected history image after a copy change',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.plan.items[0].candidateCount = 2
    f.save()
    const result = await execute('run', f.args)
    for (const [i, r] of json(result.requests).items.entries()) await supply(f, r, i + 1)
    const form = json(f.file('run/review.json'))
    for (const [i, r] of form.entries.entries())
      Object.assign(r, {
        decision: i ? 'approved' : 'rejected',
        reviewer: 'human',
        observations: 'Test',
        rightsBasis: 'Test',
      })
    const apply = f.file('approval.json')
    writeJson(apply, form)
    const start = await execute('review', { ...f.resume, apply, 'auto-select': true })
    const content = f.file('new.json')
    f.content.slides[0].data.title = 'New title'
    writeJson(content, f.content)
    const reflow = await execute('plan', { ...f.resume, content })
    const back = await execute('restore', {
      ...f.resume,
      history: reflow.history[0],
      placement: 'scene',
    })
    assert.equal(back.tasks[1].versionId, start.tasks[1].versionId)
    assert.equal(back.pending, 1)
    assert.equal(back.status, 'waiting-review')
  },
)

test(
  'development group and linked subject scenarios complete within isolated budgets',
  live,
  async (t) => {
    for (const scope of ['continuity-group', 'subject']) {
      const f = fixture(t, 'host-native')
      runNode(['tools/nova-images-eval.mjs', '--out', f.file('dev')])
      const path = (k) => f.file('dev/offshore/' + k + '.json')
      const spec = json(path('edits')).cases.find((c) => c.scope === scope)
      assert.equal(json(path('plan')).budget.maxRequests, 5)
      f.config.budget = json(path(spec.source)).budget
      f.config.hostPolicy = {
        allowSubjectText: true,
        allowReferenceUpload: true,
        maxReferences: 2,
        roles: ['style', 'subject'],
      }
      f.save()
      let n = 0
      async function finish(result) {
        for (let i = 0; result.requests && i < 8; i++) {
          for (const request of json(result.requests).items) await supply(f, request, ++n)
          const reviewed = await approve(f)
          if (reviewed.tasks[0].status === 'approved' && reviewed.tasks[1].status === 'approved')
            await execute('select', {
              ...f.resume,
              task: 'cover',
              candidate: reviewed.tasks[0].candidateId,
              cascade: true,
            })
          result = await execute('resolve', f.resume)
        }
        assert.equal(result.status, 'selected')
        return result
      }
      const start = await finish(
        await execute('run', {
          ...f.args,
          plan: path(spec.source),
          lock: path('lock'),
          content: path('content'),
        }),
      )
      assert.equal(start.attempts, 4)
      const delta = await execute('diff', {
        ...f.resume,
        scope,
        [scope]: spec.id,
        plan: path(spec.revision),
      })
      assert.deepEqual(delta.changed, spec.changed)
      const changed = await finish(
        await execute('resolve', {
          ...f.resume,
          change: delta.change,
          only: spec.id,
          cascade: true,
        }),
      )
      assert.equal(changed.attempts, scope === 'subject' ? 8 : 6)
      const back = await execute('restore', {
        ...f.resume,
        scope,
        [scope]: spec.id,
        history: changed.history[0],
      })
      assert.equal(back.attempts, changed.attempts)
      assert.deepEqual(
        back.tasks.map((t) => t.versionId),
        start.tasks.map((t) => t.versionId),
      )
    }
  },
)

test(
  'redo after merging a split and editing copy retains the shared task approval',
  live,
  async (t) => {
    const { f, start, edited } = await splitDeck(t)
    const back = await execute('restore', {
      ...f.resume,
      history: edited.history[0],
      placement: 'deck',
    })
    const content = f.file('copy.json')
    f.content.slides[0].data.title = 'New title'
    writeJson(content, f.content)
    await execute('plan', { ...f.resume, content })
    await approve(f)
    const redo = await execute('restore', {
      ...f.resume,
      history: back.history.at(-1),
      placement: 'deck',
    })
    assert.equal(redo.tasks[0].status, 'selected')
    assert.equal(redo.tasks[0].versionId, start.tasks[0].versionId)
    assert.equal(redo.tasks.at(-1).versionId, edited.tasks.at(-1).versionId)
    assert.equal(redo.attempts, edited.attempts)
    assert.equal(redo.pending, 1)
    await approve(f)
    await execute('bind', { ...f.resume, out: f.file('redo') })
    assert.equal(json(f.file('redo/content.json')).slides[0].data.title, 'New title')
  },
)
