import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { approve, supply } from '../helpers/image-review.mjs'
import { writeJson, runNode, skillPath } from '../helpers/common.mjs'
import { json, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'

const live = { skip: !rasterAvailable }
function tour(t) {
  const f = fixture(t, 'host-native')
  f.config.studio = { maxRepairs: 3, maxCascadePlacements: 3 }
  f.config.hostPolicy = {
    allowReferenceUpload: true,
    roles: ['style', 'subject', 'composition'],
    maxReferences: 3,
  }
  f.config.budget.maxImages = f.config.budget.maxRequests = 10
  f.save()
  const brief = {
    schemaVersion: version('brief'),
    objective: 'Tour',
    subjects: [
      { id: 'guide', invariants: ['Yellow scarf'], allowedChanges: ['Pose'] },
      { id: 'visitor', invariants: ['Blue cap'] },
    ],
    scenes: [
      {
        id: 'hall',
        landmarks: ['Cabinet wall'],
        relations: ['Three desks facing the wall'],
        lighting: ['Cool ceiling lamps'],
        allowedChanges: ['Viewpoint'],
      },
    ],
    pages: Array.from({ length: 15 }, (_, i) => ({
      id: i === 0 ? 'cover' : 'p' + (i + 1),
      label: 'Hall',
      title: 'Stop ' + (i + 1),
      body: 'Look at the work area.',
      ...([0, 4, 8, 14].includes(i)
        ? {
            visual: {
              priority: 'required',
              role: 'demonstrate',
              purpose: 'Station ' + i,
              sourcePolicy: 'generate',
              caption: 'Hall ' + i,
              prompt: 'Guide arrives at station ' + i,
              guidance: { kind: 'architecture' },
              shot: 'wide',
              viewpoint: 'eye-level',
              continuityGroup: 'hall',
              subjectIds: i >= 8 ? ['guide', 'visitor'] : ['guide'],
            },
          }
        : {}),
    })),
  }
  const direct = (name = 'draft') => {
    writeJson(f.file('brief.json'), brief)
    return execute('direct', {
      brief: f.file('brief.json'),
      config: f.args.config,
      export: f.file(name),
    })
  }
  const run = (cmd, args = {}) => execute(cmd, { ...f.resume, ...args })
  const propose = (name, intent, placement = 'p15') => {
    const args = { placement, export: f.file(name) }
    if (intent) {
      args.intent = f.file(name + '-input.json')
      writeJson(args.intent, intent)
    }
    return run('revise', args)
  }
  return { f, brief, direct, run, propose }
}
async function start(t, refs = false, allowText = false) {
  const ctx = tour(t)
  const { f, direct, run } = ctx
  if (allowText) {
    f.config.hostPolicy.allowRevisionText = true
    f.save()
  }
  await direct()
  const file = (name) => f.file('draft/' + name + '.json')
  const plan = json(file('plan'))
  if (refs) {
    plan.items[1].references = [{ role: 'style', taskId: 'cover' }]
    writeJson(file('plan'), plan)
  }
  let result = await execute('run', {
    ...f.args,
    plan: file('plan'),
    content: file('content'),
    lock: file('deck_lock'),
  })
  let color = 1
  for (let pass = 0; pass < 2; pass++) {
    for (const r of json(result.requests).items) await supply(f, r, color++)
    await approve(f)
    if (!refs || pass) break
    result = await run('resolve')
  }
  await run('bind', { out: f.file('bound') })
  return ctx
}
const request = (f, name = 'before') => ({
  ...json(f.file(name + '/intent.json')),
  kind: 'viewpoint',
  goal: 'PRIVATE show the hall from outside',
  change: ['Frame through doorway'],
  preserve: ['Same desk count'],
  allowedChanges: ['Camera distance'],
  prompt: 'View the room through its open doorway',
  viewpoint: 'profile',
})

test('planning keeps scene, subject and lighting notes local until individually authorized', async (t) => {
  const { brief, direct, f } = tour(t)
  await direct()
  const preview = (name) => json(f.file(name + '/prompts.json')).tasks
  assert.equal(preview('draft').length, 4)
  assert.doesNotMatch(JSON.stringify(preview('draft')), /Cabinet wall|Yellow scarf|Cool ceiling/)
  brief.pages[4].visual.useSceneText = true
  await assert.rejects(direct('denied'), /scene text/i)
  f.config.hostPolicy.allowSceneText = true
  f.save()
  await direct('opt')
  const edited = preview('opt')
  assert.match(edited[1].prompt, /Cabinet wall/)
  assert.match(edited[1].prompt, /Cool ceiling lamps/)
  assert.doesNotMatch(edited[1].prompt, /Yellow scarf/)
  for (const i of [0, 2, 3]) assert.equal(edited[i].requestHash, preview('draft')[i].requestHash)
})

test(
  'long-range revision records the opening, latest, co-stars and frozen camera constraints',
  live,
  async (t) => {
    const { f, propose, run } = await start(t)
    const state = () => readFileSync(f.file('run/image_state.json'), 'utf8')
    const initial = state()
    await propose('before')
    const advice = json(f.file('before/advice.json'))
    assert.deepEqual(
      advice.context.map((p) => p.slide),
      [1, 5, 9],
    )
    assert.deepEqual(
      advice.subjects.map((s) => s.id),
      ['guide', 'visitor'],
    )
    const intent = request(f)
    await propose('after', intent)
    assert.equal(state(), initial)
    const plan = f.file('after/plan.json')
    const checks = json(plan).items.at(-1).placements[0].revisionChecks
    const prior = json(f.file('bound/image_binding.json')).rows
    assert.equal(checks.beforeHash, prior.at(-1).contentHash)
    const preview = json(f.file('after/prompts.json')).tasks.at(-1)
    assert.match(preview.prompt, /Side profile/)
    assert.doesNotMatch(preview.prompt, /PRIVATE|Same desk count|Cabinet wall/)
    const delta = await run('diff', { plan, placement: 'p15' })
    assert.deepEqual(delta.changed, ['p15'])
    assert.equal(delta.submissions, 1)
    const next = await run('resolve', { change: delta.change, only: 'p15' })
    const [r] = json(next.requests).items
    assert.equal(r.prompt, preview.prompt)
    await assert.rejects(supply(f, r, 4), /different image/)
    await supply(f, r, 8)
    await approve(f)
    await run('bind', { out: f.file('second') })
    const rows = json(f.file('second/image_binding.json')).rows
    assert.deepEqual(rows.slice(0, 3), prior.slice(0, 3))
    await assert.rejects(propose('stale', intent), /stale/i)
    const update = json(plan)
    update.subjects[1].invariants.push('Glasses')
    writeJson(f.file('subject.json'), update)
    const profile = await run('diff', {
      plan: f.file('subject.json'),
      scope: 'subject',
      subject: 'visitor',
    })
    assert.deepEqual(profile.subjectImpact.directSlides, [9, 15])
    await run('review', { export: f.file('comparison') })
    const html = readFileSync(f.file('comparison/compare.html'), 'utf8')
    assert.match(html, /Cool ceiling lamps/)
    assert.match(html, /Camera distance/)
    const deck = {
      evidence: 'test',
      media: { violations: [] },
      pages: rows.map((r) => ({ slide: r.index + 1, png: r.contentHash, rows: [r] })),
    }
    const form = reviewForm(deck)
    const link = form.continuity.find((l) => l.kind === 'revision')
    assert.deepEqual(link.allowedChanges, ['Camera distance'])
    assert.ok(link.checks.some((c) => c.trait.includes('Blue cap')))
    assert.ok(link.checks.some((c) => c.trait.includes('Cool ceiling lamps')))
    assert.deepEqual(
      form.continuity
        .filter((l) => l.kind === 'scene')
        .at(-1)
        .against.map((p) => p.slide),
      [1, 9],
    )
    Object.assign(form, { reviewer: 'vision', overview: 'Tour' })
    for (const p of form.pages) {
      for (const key in p.checks) p.checks[key] = 'Checked'
      for (const r of p.revisions ?? [])
        Object.assign(r, { matches: true, observation: 'Doorway visible' })
    }
    for (const l of form.continuity)
      for (const c of l.checks)
        Object.assign(c, { result: 'match', observation: 'Verified ' + c.trait })
    assert.equal(assessDeck(deck, form).status, 'reviewed')
    const lamp = link.checks.find((c) => c.trait.includes('Cool ceiling lamps'))
    lamp.result = 'drift'
    assert.equal(assessDeck(deck, form).status, 'needs-repair')
  },
)

test(
  'revision suggestions use authorized anchor roles and keep existing scene obligations',
  live,
  async (t) => {
    const { f, propose, run } = await start(t, true, true)
    await propose('before')
    const intent = { ...request(f), useRevisionText: true }
    const withRef = (taskId, role) => ({ ...intent, references: [{ taskId, role }] })
    for (const ref of [
      withRef('p9', 'subject'),
      withRef('cover', 'composition'),
      withRef('p15', 'style'),
    ])
      await assert.rejects(propose('reject', ref), /not eligible/)
    await assert.rejects(
      propose('conflict', { ...intent, allowedChanges: ['  BLUE   cap '] }),
      /protected trait/,
    )
    await assert.rejects(
      propose('ambiguous', { ...intent, preserve: ['frame through doorway'] }),
      /Duplicate/,
    )
    await propose('authorized', withRef('cover', 'subject'))
    const advice = json(f.file('authorized/advice.json'))
    assert.deepEqual(advice.suggestions, [{ role: 'subject', taskId: 'cover' }])
    await assert.rejects(
      propose('duplicate', {
        ...intent,
        references: [
          { role: 'subject', taskId: 'cover' },
          { role: 'style', taskId: 'cover' },
        ],
      }),
      /not eligible/,
    )
    await propose('light-original', undefined, 'p5')
    await propose(
      'light',
      {
        ...request(f, 'light-original'),
        kind: 'lighting',
        change: ['Sidelight'],
        prompt: 'Warm side light',
        useRevisionText: true,
      },
      'p5',
    )
    const lighting = json(f.file('light/prompts.json')).tasks.find((t) => t.id === 'p5')
    assert.match(lighting.prompt, /use the requested lighting/)
    assert.doesNotMatch(lighting.prompt, /match only the medium, palette and lighting/)
    const plan = f.file('authorized/plan.json')
    const tampered = json(plan)
    tampered.items.at(-1).subjectIds = ['guide']
    writeJson(f.file('removed.json'), tampered)
    await assert.rejects(
      run('diff', { plan: f.file('removed.json'), placement: 'p15' }),
      /preserve continuity/,
    )
    const delta = await run('diff', { plan, placement: 'p15' })
    const next = await run('resolve', { change: delta.change, only: 'p15' })
    const [r] = json(next.requests).items
    assert.equal(r.references[0].contentHash, advice.context[0].contentHash)
    assert.match(r.prompt, /camera position/)
    assert.match(r.prompt, /Same desk count/)
    assert.doesNotMatch(r.prompt, /PRIVATE|Yellow scarf|Cabinet wall/)
  },
)

async function renderReview(f, run, name, fail) {
  const base = f.file(name + '-bound') + '/'
  await run('bind', { out: base })
  const dir = f.file(name + '-create')
  runNode([
    skillPath('scripts/cli/create/run.mjs'),
    '--content',
    base + 'content.json',
    '--lock',
    base + 'deck_lock.json',
    '--assets',
    base + 'assets_manifest.json',
    '--image-binding',
    base + 'image_binding.json',
    '--run-dir',
    dir,
    '--output',
    dir + '.pptx',
    '--json',
  ])
  assert.ok(json(dir + '/create-run-summary.json').machineGatesPassed)
  await run('studio', { 'create-dir': dir, export: f.file(name + '-review') })
  const form = json(f.file(name + '-review/deck-review.json'))
  Object.assign(form, { reviewer: 'vision', overview: 'Synthetic workflow test' })
  for (const page of form.pages) {
    for (const k in page.checks) page.checks[k] = 'Test observation'
    for (const revision of page.revisions)
      Object.assign(revision, { matches: true, observation: 'Bay visible' })
  }
  for (const link of form.continuity)
    for (const c of link.checks) {
      const drift = fail && c.trait === 'Change: Chair side profile'
      Object.assign(c, {
        result: drift ? 'drift' : 'match',
        observation: drift ? 'Still frontal' : 'Synthetic comparison',
      })
    }
  const apply = f.file(name + '-apply.json')
  writeJson(apply, form)
  const result = await run('studio', { 'create-dir': dir, apply })
  assert.equal(result.status, fail ? 'needs-repair' : 'reviewed')
}

test(
  'Create and Studio keep a missed change blocking through a targeted retry',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.config.studio = { maxRepairs: 2, maxCascadePlacements: 1 }
    f.config.budget.maxRequests = f.config.budget.maxImages = 4
    f.save()
    const run = (cmd, args = {}) => execute(cmd, { ...f.resume, ...args })
    const propose = async (name, intent) => {
      const args = { placement: 'scene', export: f.file(name) }
      if (intent) {
        args.intent = f.file(name + '-input.json')
        writeJson(args.intent, intent)
      }
      await run('revise', args)
      return json(f.file(name + '/intent.json'))
    }
    const submit = async (result, n) => {
      await supply(f, json(result.requests).items[0], n)
      await approve(f)
    }
    await submit(await execute('run', f.args), 1)
    const intent = {
      ...(await propose('initial')),
      kind: 'viewpoint',
      goal: 'Side view with wheelchair bay',
      prompt: 'Blue waiting room chairs from the side with a wheelchair bay',
      change: ['Chair side profile', 'Wheelchair bay'],
      preserve: ['Blue chairs'],
    }
    await assert.rejects(propose('denied', { ...intent, useRevisionText: true }), /permission/)
    await propose('proposal', intent)
    const plan = f.file('proposal/plan.json')
    const delta = await run('diff', { plan, placement: 'scene' })
    await submit(await run('resolve', { change: delta.change, only: 'scene' }), 2)
    await renderReview(f, run, 'failed', true)
    const retry = await propose('retry')
    const advice = json(f.file('retry/advice.json'))
    assert.equal(advice.issues[0].continuity.trait, 'Change: Chair side profile')
    assert.ok(advice.steps.includes('verify-change'))
    retry.prompt = 'Camera at the end of the row, side profiles of blue chairs and a wheelchair bay'
    await assert.rejects(
      propose('weakened', { ...retry, change: ['Wheelchair bay'] }),
      /original revision/,
    )
    await propose('correction', retry)
    const revision = f.file('correction/plan.json')
    const checks = (p) => json(p).items[0].placements[0].revisionChecks
    assert.deepEqual(checks(revision), checks(plan))
    const repair = { placement: 'scene', revision }
    const preview = await run('repair', repair)
    assert.equal(preview.action, 'replace')
    await run('repair', { ...repair, change: preview.change })
    const retrying = await run('resolve')
    await assert.rejects(supply(f, json(retrying.requests).items[0], 2), /failed image/)
    await submit(retrying, 3)
    await renderReview(f, run, 'fixed', false)
  },
)

test('a shared picture splits once and keeps the other placement selected', live, async (t) => {
  const f = fixture(t, 'host-native')
  f.config.studio = { maxRepairs: 2, maxCascadePlacements: 1 }
  f.config.hostPolicy = { allowRevisionText: true }
  f.content.slides.push(structuredClone(f.content.slides[0]))
  f.lock.slides.push(structuredClone(f.lock.slides[0]))
  const item = f.plan.items[0]
  item.placements.push({ ...item.placements[0], slideKey: 'end', placementId: 'end' })
  f.plan.slideMap = { page: 0, end: 1 }
  f.save()
  const initial = await execute('run', f.args)
  await supply(f, json(initial.requests).items[0], 1)
  await approve(f)
  const run = (cmd, args) => execute(cmd, { ...f.resume, ...args })
  const placement = 'end'
  await run('revise', { placement, export: f.file('before') })
  const intent = {
    ...json(f.file('before/intent.json')),
    goal: '调整光照',
    kind: 'lighting',
    prompt: '晨光下的港湾',
    preserve: ['红色码头'],
    change: ['柔和的晨光'],
    useRevisionText: true,
  }
  writeJson(f.file('intent.json'), intent)
  await run('revise', { placement, intent: f.file('intent.json'), export: f.file('out') })
  const plan = f.file('out/plan.json')
  const delta = await run('diff', { plan, placement })
  assert.deepEqual(delta.changed, ['end'])
  assert.deepEqual(delta.reused, ['wind'])
  const next = await run('resolve', { change: delta.change, only: placement })
  const requests = json(next.requests).items
  assert.equal(requests.length, 1)
  assert.match(requests[0].prompt, /阴影和高光/)
  assert.match(requests[0].prompt, /必须保留：红色码头/)
})
