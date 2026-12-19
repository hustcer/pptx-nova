import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { approve, supply } from '../helpers/image-review.mjs'
import { writeJson, runNode, skillPath } from '../helpers/common.mjs'
import { json, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { historyId } from '../../../pptx-nova/scripts/lib/images/history.mjs'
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

async function renderReview(f, run, name, expectedFailure) {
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
      const drift = expectedFailure === 'reviewer' && c.trait === 'Change: Chair side profile'
      Object.assign(c, {
        result: drift ? 'drift' : 'match',
        observation: drift ? 'Still frontal' : 'Synthetic comparison',
      })
    }
  const apply = f.file(name + '-apply.json')
  writeJson(apply, form)
  const result = await run('studio', { 'create-dir': dir, apply })
  assert.equal(result.status, expectedFailure ? 'needs-repair' : 'reviewed')
}

test(
  'Create and Studio keep a missed change blocking through a targeted retry',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.config.studio = { maxRepairs: 2, maxCascadePlacements: 1 }
    f.config.hostPolicy = { allowReferenceUpload: true, roles: ['subject'], maxReferences: 1 }
    f.plan.subjects = [{ id: 'chairs', invariants: ['Blue seats'] }]
    f.plan.items[0].subjectIds = ['chairs']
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
      referenceStrategy: 'require',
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
    await renderReview(f, run, 'failed', 'reviewer')
    const retry = await propose('retry')
    const advice = json(f.file('retry/advice.json'))
    assert.equal(advice.issues[0].continuity.trait, 'Change: Chair side profile')
    assert.ok(advice.steps.includes('verify-change'))
    assert.equal(advice.referenceSlots, 0)
    assert.equal(advice.referencePlan.status, 'original')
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
    assert.equal(
      json(retrying.requests).items[0].references[0].contentHash,
      checks(plan).beforeHash,
    )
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

test('reference-first direction prioritizes recurring co-stars and reports coverage before any submission', async (t) => {
  const { f, direct, brief } = tour(t)
  const output = (name, file) => json(f.file(name + '/' + file + '.json'))
  await direct()
  assert.equal(output('draft', 'plan').items[1].references, undefined)
  assert.equal(output('draft', 'decisions').pages[4].referencePlan.status, 'suggested')
  brief.referenceStrategy = 'prefer'
  f.config.hostPolicy.maxReferences = 1
  f.save()
  const result = await direct('preferred')
  assert.equal(result.submissions, 0)
  const items = output('preferred', 'plan').items
  assert.equal(items[0].references, undefined)
  assert.deepEqual(items[1].references, [{ role: 'subject', taskId: 'cover' }])
  assert.deepEqual(items[3].references, [{ role: 'subject', taskId: 'p9' }])
  const decision = output('preferred', 'decisions').pages[14].referencePlan
  assert.deepEqual(decision.uncovered, ['scene:hall'])
  assert.ok(decision.checks.includes('Relation: Three desks facing the wall'))
  assert.doesNotMatch(
    JSON.stringify(output('preferred', 'prompts')),
    /Yellow scarf|Cabinet wall|Three desks/,
  )
  f.config.hostPolicy.allowReferenceUpload = false
  f.save()
  await direct('fallback')
  assert.equal(output('fallback', 'decisions').pages[4].referencePlan.status, 'text-only')
  assert.equal(output('fallback', 'plan').items[1].references, undefined)
  brief.referenceStrategy = 'require'
  await assert.rejects(direct('strict'), /reference required/i)
})

test(
  'a scoped revision can condition on its approved original without creating a self dependency',
  live,
  async (t) => {
    const { f, propose, run } = await start(t)
    await propose('old')
    const intent = { ...request(f, 'old'), referenceStrategy: 'require' }
    await propose('new', intent)
    const original = json(f.file('bound/image_binding.json')).rows.at(-1)
    const plan = f.file('new/plan.json')
    const item = json(plan).items.at(-1)
    assert.equal(item.references, undefined)
    const pin = item.placements[0].revisionChecks.originalReference
    assert.equal(pin.role, 'subject')
    const preview = json(f.file('new/prompts.json')).tasks.at(-1)
    assert.deepEqual(preview.references, [{ role: 'subject', contentHash: original.contentHash }])
    const tampered = json(plan)
    tampered.items.at(-1).placements[0].revisionChecks.originalReference.history = '0'.repeat(64)
    writeJson(f.file('tampered.json'), tampered)
    await assert.rejects(
      run('diff', { plan: f.file('tampered.json'), placement: 'p15' }),
      /original reference/i,
    )
    const diff = await run('diff', { plan, placement: 'p15' })
    assert.deepEqual(diff.changed, ['p15'])
    const next = await run('resolve', { only: 'p15', change: diff.change })
    const [r] = json(next.requests).items
    assert.deepEqual(r.references, [
      { role: 'subject', format: 'png', contentHash: original.contentHash },
    ])
    assert.equal(r.prompt, preview.prompt)
    await supply(f, r, 9)
    await run('review', { export: f.file('compare') })
    assert.match(readFileSync(f.file('compare/compare.html'), 'utf8'), /subject ← original/)
    await approve(f)
    await run('bind', { out: f.file('edited') })
    const history = f.file('run/history-' + pin.history + '.json')
    const record = json(history)
    writeJson(history, { ...record, bound: null })
    await assert.rejects(run('status'), /changed original reference history/i)
    writeJson(history, record)
    const last = json(f.file('edited/image_binding.json')).rows.at(-1)
    assert.equal(last.revisionChecks.originalReference.history, pin.history)
    const restored = await run('restore', { history: pin.history, placement: 'p15' })
    assert.equal(restored.tasks.at(-1).contentHash, original.contentHash)
  },
)

test(
  'a selected image without upload consent stays private even in a hand-edited proposal',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.config.hostPolicy = { allowReferenceUpload: true, roles: ['composition'], maxReferences: 1 }
    f.config.studio = { maxRepairs: 1, maxCascadePlacements: 1 }
    f.save()
    const result = await execute('run', f.args)
    await supply(f, json(result.requests).items[0], 1)
    const form = json(f.file('run/review.json'))
    assert.equal(form.entries[0].allowReference, false)
    Object.assign(form.entries[0], {
      decision: 'approved',
      reviewer: 'human',
      observations: 'Display only',
      rightsBasis: 'Test',
    })
    writeJson(f.file('checked.json'), form)
    const run = (cmd, args) => execute(cmd, { ...f.resume, ...args })
    await run('review', { apply: f.file('checked.json'), 'auto-select': true })
    const placement = 'scene'
    await run('revise', { placement, export: f.file('old') })
    const intent = {
      ...json(f.file('old/intent.json')),
      kind: 'action',
      prompt: 'Boat in motion',
      goal: 'Moving boat',
      change: ['Wake'],
      preserve: ['Harbor'],
      referenceStrategy: 'prefer',
    }
    const propose = (name, input) => {
      writeJson(f.file('intent.json'), input)
      return run('revise', { placement, intent: f.file('intent.json'), export: f.file(name) })
    }
    await propose('proposal', intent)
    const advice = json(f.file('proposal/advice.json')).referencePlan
    assert.equal(advice.status, 'text-only')
    assert.equal(advice.reason, 'original-not-approved')
    await assert.rejects(
      propose('strict', { ...intent, referenceStrategy: 'require' }),
      /original-not-approved/,
    )
    const plan = json(f.file('proposal/plan.json'))
    const checks = plan.items[0].placements[0].revisionChecks
    assert.equal(checks.originalReference, undefined)
    checks.originalReference = {
      role: 'composition',
      format: 'png',
      history: historyId(json(f.file('run/image_state.json'))),
    }
    writeJson(f.file('forged.json'), plan)
    await assert.rejects(
      run('diff', { plan: f.file('forged.json'), placement }),
      /Reference permission/,
    )
  },
)

test(
  'automatic anchors wait for selection and use the correct multi-subject original',
  live,
  async (t) => {
    const { f, brief, direct, run } = tour(t)
    f.config.hostPolicy.maxReferences = 1
    f.save()
    brief.referenceStrategy = 'require'
    await direct()
    const file = (name) => f.file('draft/' + name + '.json')
    let result = await execute('run', {
      ...f.args,
      plan: file('plan'),
      content: file('content'),
      lock: file('deck_lock'),
    })
    const hashes = new Map()
    let color = 1
    for (const wave of [['cover'], ['p5', 'p9'], ['p15']]) {
      const requests = json(result.requests).items
      assert.deepEqual(
        requests.map((r) => r.taskId),
        wave,
      )
      for (const r of requests) {
        if (r.taskId !== 'cover')
          assert.equal(r.references[0].contentHash, hashes.get(r.taskId === 'p15' ? 'p9' : 'cover'))
        await supply(f, r, color++)
        hashes.set(r.taskId, json(f.file('receipt.json')).contentHash)
      }
      await approve(f)
      if (wave[0] !== 'p15') result = await run('resolve')
    }
    await run('bind', { out: f.file('bound') })
    assert.equal(json(f.file('bound/image_binding.json')).rows.at(-1).references[0].taskId, 'p9')
  },
)

test('composition guidance requires a shared scene with compatible camera settings', async (t) => {
  const { f, brief, direct } = tour(t)
  brief.referenceStrategy = 'prefer'
  for (const page of brief.pages) if (page.visual) delete page.visual.subjectIds
  delete brief.subjects
  brief.pages[8].visual.viewpoint = 'profile'
  await direct()
  const { items } = json(f.file('draft/plan.json'))
  assert.deepEqual(items[1].references, [{ role: 'composition', taskId: 'cover' }])
  assert.equal(items[2].references, undefined)
  assert.deepEqual(json(f.file('draft/decisions.json')).pages[8].referencePlan.uncovered, [
    'scene:hall',
  ])
  brief.referenceStrategy = 'require'
  await assert.rejects(direct('strict'), /Reference required for p9/)
})

test(
  'local edits stay pinned through Create, a clean review, forced repair and remeasurement',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.config.studio = { maxRepairs: 2, maxCascadePlacements: 1 }
    f.config.hostPolicy = {
      allowRevisionText: true,
      allowReferenceUpload: true,
      roles: ['composition'],
      maxReferences: 1,
    }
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
    const scene = (shift, edited) => (x, y) => {
      if (edited && x >= 50 && x < 150 && y >= 50 && y < 150) return 0x80dbeb
      x -= shift
      if (x >= 440 && x < 500 && y >= 420 && y < 495)
        return x < 460 && y < 455 ? 0xa28ad1 : 0xf7ca72
      return 0x1e324b
    }
    const submit = async (result, pixels) => {
      const req = json(result.requests).items[0]
      await supply(f, req, pixels)
      await approve(f)
      return req
    }
    await submit(await execute('run', f.args), scene(0, false))
    const localEdit = {
      width: 1200,
      height: 900,
      editable: [[50, 50, 100, 100]],
      targets: ['Cyan square'],
      protected: [[420, 400, 100, 120]],
      tolerancePx: 5,
    }
    const intent = {
      ...(await propose('initial')),
      kind: 'action',
      goal: 'Repaint the tile',
      prompt: 'Sky blue tile',
      change: ['Blue tile'],
      preserve: ['Gold marker'],
      localEdit,
    }
    assert.deepEqual(json(f.file('initial/advice.json')).sourcePixels, { width: 1200, height: 900 })
    await assert.rejects(
      propose('bad', { ...intent, localEdit: { ...localEdit, width: 1199 } }),
      /dimensions/,
    )
    await assert.rejects(
      propose('flat', { ...intent, localEdit: { ...localEdit, protected: [[700, 600, 50, 50]] } }),
      /distinctive/,
    )
    await assert.rejects(propose('bad-kind', { ...intent, kind: 'viewpoint' }), /detail or action/)
    await assert.rejects(
      propose('no-pin', { ...intent, useRevisionText: true }),
      /original reference/,
    )
    await propose('private', intent)
    assert.doesNotMatch(JSON.stringify(json(f.file('private/prompts.json'))), /420,400|Cyan square/)
    await propose('proposal', { ...intent, useRevisionText: true, referenceStrategy: 'require' })
    const plan = f.file('proposal/plan.json')
    const delta = await run('diff', { plan, placement: 'scene' })
    const req = await submit(
      await run('resolve', { change: delta.change, only: 'scene' }),
      scene(24, true),
    )
    assert.match(req.prompt, /420,400,100,120/)
    assert.match(req.prompt, /50,50,100,100\] → Cyan square/)
    await run('review', { export: f.file('compared') })
    assert.match(readFileSync(f.file('compared/compare.html'), 'utf8'), /anchor-drift/)
    await renderReview(f, run, 'shifted', 'machine')
    const html = readFileSync(f.file('shifted-review/index.html'), 'utf8')
    assert.match(html, /Δx 24 Δy 0/)
    assert.match(html, /Verify Cyan square in/)
    assert.match(html, /viewBox="0 0 1200 900"/)
    const retry = await propose('retry')
    const advice = json(f.file('retry/advice.json'))
    assert.equal(advice.issues[0].localEditReport.tracks[0].dx, 24)
    assert.equal(advice.localEditBaseline.contentHash, req.references[0].contentHash)
    assert.notEqual(advice.beforeHash, advice.localEditBaseline.contentHash)
    assert.ok(advice.steps.includes('inspect-local-edit'))
    assert.deepEqual(retry.localEdit, localEdit)
    retry.prompt = 'Paint the tile sky blue in its original position'
    retry.useRevisionText = true
    await assert.rejects(
      propose('weakened', { ...retry, localEdit: { ...localEdit, tolerancePx: 30 } }),
      /original revision/,
    )
    await propose('correction', retry)
    const repair = { placement: 'scene', revision: f.file('correction/plan.json') }
    const preview = await run('repair', repair)
    await run('repair', { ...repair, change: preview.change })
    const fixed = await submit(await run('resolve'), scene(0, true))
    assert.deepEqual(fixed.references, req.references)
    await renderReview(f, run, 'fixed', false)
    const row = json(f.file('fixed-bound/image_binding.json')).rows[0]
    assert.equal(row.localEditReport.status, 'stable')
    assert.equal(row.localEditReport.outside, 0)
    assert.equal(row.revisionChecks.beforeHash, req.references[0].contentHash)
  },
)
