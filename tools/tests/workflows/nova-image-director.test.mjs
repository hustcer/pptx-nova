import { approve, supply } from '../helpers/image-review.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { fixture, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, runNode, skillPath } from '../helpers/common.mjs'
import { json, version } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'

function draft(t, mode = 'manual') {
  const f = fixture(t, mode)
  const brief = {
    schemaVersion: version('brief'),
    objective: 'PRIVATE objective',
    audience: 'PRIVATE readers',
    pages: ['establish', 'explain', 'demonstrate', 'context', 'atmosphere'].map((role, i) => ({
      id: 's' + i,
      label: 'River',
      title: 'PRIVATE page ' + i,
      body: 'From the bridge to the ferry.',
      visual: {
        role,
        sourcePolicy: 'generate',
        purpose: 'PRIVATE purpose ' + i,
        caption: 'PRIVATE caption ' + i,
        prompt: 'A ferry at pier ' + i,
        shot: 'wide',
        viewpoint: 'high',
        guidance: { kind: 'documentary', subjectCount: 1, depth: 'layered' },
      },
    })),
  }
  function direct(name = 'proposal', extra = {}) {
    writeJson(f.file('brief.json'), brief)
    return execute('direct', {
      brief: f.file('brief.json'),
      export: f.file(name),
      config: f.args.config,
      ...extra,
    })
  }
  return { f, brief, direct }
}

test('director selects by value and density, emits executable inputs and local-only previews', async (t) => {
  const { f, brief, direct } = draft(t)
  Object.assign(f.config.budget, { maxImages: 6, maxRequests: 6 })
  f.save()
  for (const [density, n] of Object.entries({
    'native-only': 0,
    minimal: 1,
    balanced: 3,
    rich: 4,
    immersive: 5,
  })) {
    brief.density = density
    brief.maxCandidates = 6
    const result = await direct(density)
    assert.equal(result.submissions, 0)
    const read = (name) => json(f.file(density + '/' + name + '.json'))
    const report = read('decisions')
    assert.equal(report.pages.filter((p) => p.selected).length, n)
    assert.equal(read('content').slides.length, 5)
    if (!n) {
      assert.equal(existsSync(f.file(density + '/plan.json')), false)
      continue
    }
    const tasks = read('prompts').tasks
    assert.doesNotMatch(JSON.stringify(tasks), /PRIVATE/)
    assert.match(tasks[0].prompt, /wide shot/i)
    assert.match(tasks[0].prompt, /high angle/i)
    // Windows stat mode bits do not represent group/other access in the file ACL.
    if (process.platform !== 'win32')
      assert.equal(statSync(f.file(density + '/prompts.json')).mode & 0o077, 0)
    assert.equal(read('plan').items.length, n)
    assert.ok(tasks.length <= 6)
    if (density === 'balanced') {
      const args = {
        ...f.args,
        plan: f.file(density + '/plan.json'),
        content: f.file(density + '/content.json'),
        lock: f.file(density + '/deck_lock.json'),
      }
      const run = await execute('plan', args)
      assert.equal(run.attempts, 0)
      assert.deepEqual(
        json(f.file('run/image_state.json')).tasks.map((t) => t.request.prompt),
        tasks.map((t) => t.prompt),
      )
    }
  }
})
test('director preserves required choices, rejects overcommit and honors local user assets', async (t) => {
  const { f, brief, direct } = draft(t, 'host-native')
  brief.maxCandidates = 1
  brief.pages[4].visual.priority = 'required'
  brief.pages[2].visual = {
    sourcePolicy: 'user',
    caption: 'Sample',
    purpose: 'Existing sample',
    role: 'demonstrate',
  }
  await direct()
  assert.deepEqual(
    json(f.file('proposal/plan.json')).items.map((i) => i.id),
    ['s2', 's4'],
  )
  brief.pages[1].visual.priority = 'required'
  await assert.rejects(direct('blocked'), /budget/i)
  assert.ok(!existsSync(f.file('blocked')))
  brief.density = 'native-only'
  await assert.rejects(direct('conflict'), /required/i)
})
test('opt-in guidance compiles approved vocabulary and reports only real prompt changes', async (t) => {
  const f = fixture(t)
  const item = f.plan.items[0],
    p = item.placements[0]
  p.shot = 'wide'
  const preview = async (name, prior) => {
    f.save()
    const { plan, content, lock, config } = f.args
    await execute('plan', {
      plan,
      content,
      lock,
      config,
      preview: f.file(name),
      ...(prior ? { previous: f.file(prior + '/prompts.json') } : {}),
    })
    return json(f.file(name + '/prompts.json'))
  }
  const before = await preview('one')
  assert.doesNotMatch(before.tasks[0].prompt, /wide shot/i)
  item.guidance = { kind: 'product', subjectCount: 2 }
  const next = await preview('two', 'one')
  assert.match(next.tasks[0].prompt, /wide shot/i)
  assert.match(next.tasks[0].prompt, /exactly 2/i)
  assert.equal(next.changes[0].status, 'changed')
  item.purpose = 'SECRET'
  assert.deepEqual((await preview('three', 'two')).changes, [])
  p.viewpoint = 'SECRET'
  await assert.rejects(preview('blocked'), /viewpoint/)
  assert.ok(!existsSync(f.file('run')))
})

test(
  'an authored proposal reaches the same prompts and picture objects through Create',
  { skip: !rasterAvailable },
  async (t) => {
    const { f, brief } = draft(t, 'host-native')
    brief.pages[0].id = 'cover'
    brief.pages[1].visual.unavailable = true
    const file = (n) => f.file('proposal/' + n + '.json')
    writeJson(f.file('brief.json'), brief)
    runNode([
      skillPath('scripts/cli/images/direct.mjs'),
      '--brief',
      f.file('brief.json'),
      '--config',
      f.args.config,
      '--export',
      f.file('proposal'),
      '--json',
    ])
    const args = {
      ...f.args,
      plan: file('plan'),
      content: file('content'),
      lock: file('deck_lock'),
    }
    const run = await execute('run', args)
    const requests = json(run.requests).items
    assert.deepEqual(
      requests.map((i) => i.prompt),
      json(file('prompts')).tasks.map((i) => i.prompt),
    )
    assert.equal(requests.length, 2)
    for (const [i, r] of requests.entries()) await supply(f, r, i + 1)
    await approve(f)
    const bound = await execute('bind', { ...f.resume, out: f.file('bound') })
    assert.equal(bound.attempts, 2)
    runNode([
      skillPath('scripts/cli/create/run.mjs'),
      '--content',
      f.file('bound/content.json'),
      '--lock',
      f.file('bound/deck_lock.json'),
      '--assets',
      f.file('bound/assets_manifest.json'),
      '--image-binding',
      f.file('bound/image_binding.json'),
      '--run-dir',
      f.file('create'),
      '--output',
      f.file('deck.pptx'),
      '--json',
    ])
    assert.equal(json(f.file('create/image-readback.json')).rows.length, 2)
    assert.deepEqual(json(f.file('create/check-lock.json')).warnings, [])
  },
)

test('native evidence is kept, decorative and duplicate scenes do not displace explanations', async (t) => {
  const { f, brief, direct } = draft(t)
  const example = json(skillPath('assets/deckkits/editorial-photo/examples/content.json'))
  brief.pages[1].visual.prompt = brief.pages[0].visual.prompt
  brief.pages[2].visual.purpose = brief.pages[2].title
  brief.pages[3].visual.role = 'decoration'
  brief.pages[4].visual.role = 'unrelated'
  for (const type of ['photoChartSlide', 'photoTableSlide']) {
    const { data } = example.slides.find((s) => s.type === type)
    brief.pages.push({ id: type, ...data })
  }
  await direct()
  assert.deepEqual(
    json(f.file('proposal/decisions.json'))
      .pages.slice(1, 5)
      .map((p) => p.reason),
    ['repeated-visual', 'repeats-copy', 'decoration', 'unrelated'],
  )
  assert.deepEqual(
    json(f.file('proposal/content.json'))
      .slides.slice(-2)
      .map((s) => s.type),
    ['photoChartSlide', 'photoTableSlide'],
  )
  brief.pages[0].visual.evidence = true
  await assert.rejects(direct('bad'), /authorized original/)
})

test('strict upper bounds and new copy do not escalate a prompt preview to a provider call', async (t) => {
  const { f, brief, direct } = draft(t, 'api')
  Object.assign(f.config, {
    provider: 'studio',
    providers: {
      studio: {
        type: 'openai-images',
        apiKeyEnv: 'OFFLINE_TEST',
        model: 'model',
        baseUrl: 'http://127.0.0.1:1',
        sizes: [
          { width: 2048, height: 1152 },
          { width: 1600, height: 1200 },
        ],
        maxMicrosPerRequest: 50000,
      },
    },
  })
  f.config.budget.maxCostUSD = 0.149999
  f.save()
  const result = await direct()
  assert.equal(result.candidates, 2)
  const preview = json(f.file('proposal/prompts.json'))
  assert.doesNotMatch(JSON.stringify(preview), /127\.0|OFFLINE_TEST|PRIVATE/)
  brief.pages[0].visual.prompt = '清晨，一艘渡船接近浮桥'
  brief.pages[1].visual.unavailable = true
  await direct('second', { previous: f.file('proposal/prompts.json') })
  const next = json(f.file('second/prompts.json'))
  assert.match(next.tasks[0].prompt, /远景。高角度俯拍/)
  assert.deepEqual(
    next.changes.map((c) => c.status),
    ['changed', 'added', 'removed'],
  )
  assert.ok(!existsSync(f.file('run')))
})

test('plain copy yields private medium and shot suggestions without making unapproved tasks', async (t) => {
  const { f, brief, direct } = draft(t)
  brief.audience = '儿童'
  for (const p of brief.pages) delete p.visual
  brief.pages[1].title = '船闸原理'
  brief.pages[2].title = '运量增长 12%'
  const result = await direct()
  assert.equal(result.status, 'native-only')
  const decisions = json(f.file('proposal/decisions.json'))
  assert.equal(decisions.pages[0].suggestion.kind, 'character')
  assert.equal(decisions.pages[1].suggestion.shot, 'detail')
  assert.equal(decisions.pages[2].suggestion.medium, 'chart')
  assert.deepEqual(json(f.file('proposal/prompts.json')).tasks, [])
  await assert.rejects(direct(), /exist/i)
  await assert.rejects(direct('invalid', { resume: true }), /Unexpected option/)
})

test('a large guided subject gets a feasible alternative to a full title overlay', async (t) => {
  const { f, brief, direct } = draft(t)
  brief.pages[0].visual.guidance.widthPercent = 85
  await direct()
  const tasks = json(f.file('proposal/prompts.json')).tasks
  assert.match(tasks[0].prompt, /about 85%/)
  assert.doesNotMatch(tasks[0].prompt, /title area/)
})

test('different approved viewpoints of a repeated scene survive deduplication', async (t) => {
  const { f, brief, direct } = draft(t)
  brief.pages[1].visual.prompt = brief.pages[0].visual.prompt
  brief.pages[1].visual.viewpoint = 'profile'
  await direct()
  const tasks = json(f.file('proposal/prompts.json')).tasks
  assert.equal(tasks.length, 3)
  assert.match(tasks[1].prompt, /Side profile/)
})

test('reject malformed comparison inputs and a changed verification configuration', async (t) => {
  const { f, direct } = draft(t)
  writeJson(f.file('prior.json'), { schemaVersion: version('prompts'), tasks: [{}] })
  await assert.rejects(direct('bad', { previous: f.file('prior.json') }), /prior/)
  await assert.rejects(
    execute(
      'plan',
      {
        plan: f.args.plan,
        lock: f.args.lock,
        content: f.args.content,
        config: f.args.config,
        preview: f.file('preview'),
      },
      'mismatch',
    ),
    /configuration changed/,
  )
  assert.ok(!existsSync(f.file('bad')))
})

test('guide enforces shared camera and transparency constraints and localizes six scene kinds', async (t) => {
  const { f, brief, direct } = draft(t)
  const v = brief.pages[0].visual
  for (const kind of [
    'documentary',
    'product',
    'architecture',
    'character',
    'science',
    'concept',
  ]) {
    v.guidance.kind = kind
    v.prompt = '两艘船靠近码头'
    v.guidance.subjectCount = 2
    await direct(kind)
    const task = json(f.file(kind + '/prompts.json')).tasks[0]
    assert.match(task.prompt, /主要主体数量严格为 2/)
    assert.doesNotMatch(task.prompt, /undefined|PRIVATE/)
  }
  const item = f.plan.items[0]
  item.guidance = v.guidance
  item.background = 'transparent'
  f.save()
  await assert.rejects(execute('plan', f.args), /Transparent artwork/)
  const { plan, content, lock } = f.args
  const p = item.placements[0]
  delete item.background
  p.shot = 'wide'
  item.placements.push({ ...p, placementId: 'other', slideKey: 'next', shot: 'detail' })
  f.plan.slideMap = { page: 0, next: 1 }
  f.content.slides.push(structuredClone(f.content.slides[0]))
  f.lock.slides.push(structuredClone(f.lock.slides[0]))
  f.save()
  await assert.rejects(
    execute('plan', { plan, content, lock, config: f.args.config, preview: f.file('shared') }),
    /Conflicting shot/,
  )
})

test('required pictures survive fallback and reserve their first candidate before any variants', async (t) => {
  const { brief, direct, f } = draft(t)
  const first = brief.pages[0].visual
  Object.assign(first, { priority: 'required', unavailable: true })
  await assert.rejects(direct('required'), /required picture/)
  first.unavailable = false
  first.guidance.widthPercent = 85
  first.requestRatio = '16:9'
  await assert.rejects(direct('narrow'), /No feasible/)
  assert.equal(existsSync(f.file('narrow')), false)
  delete first.requestRatio
  brief.pages[3].visual.priority = 'required'
  brief.maxCandidates = 3
  brief.pages[1].visual.unavailable = true
  brief.pages[2].visual.unavailable = true
  await direct()
  const { items } = json(f.file('proposal/plan.json'))
  assert.deepEqual(
    items.map((i) => [i.id, i.candidateCount]),
    [
      ['s0', 2],
      ['s3', 1],
    ],
  )
  assert.equal(items[0].requestRatio, '1:1')
})

test('brief and regular plan use the same guidance contract and reject unrecognized controls', async (t) => {
  const { f, brief, direct } = draft(t)
  const schema = (name) =>
    json(skillPath('assets/schemas/image-' + name + '.schema.json')).properties
  assert.deepEqual(
    schema('brief').pages.items.properties.visual.properties.guidance,
    schema('plan').items.items.properties.guidance,
  )
  brief.pages[0].visual.guidance.privateNote = 'PRIVATE'
  await assert.rejects(direct(), /unexpected field/)
  assert.ok(!existsSync(f.file('proposal')))
})

test('API preview lists serialized text and reference fields without credentials or selected bytes', async (t) => {
  const { f, brief, direct } = draft(t, 'api')
  const provider = {
    apiKeyEnv: 'OFFLINE_TEST',
    model: 'model',
    sizes: [
      { width: 2048, height: 1152, ratio: '16:9', tier: '2K' },
      { width: 1600, height: 1200, ratio: '4:3', tier: '2K' },
    ],
    referencePolicy: { allowReferenceUpload: true, roles: ['style'], maxReferences: 1 },
  }
  Object.assign(f.config, { provider: 'studio', providers: { studio: provider } })
  brief.pages.length = 2
  for (const [type, text, image] of [
    ['openai-images', 'prompt', 'image[]'],
    ['gemini', 'input[].text', 'input[].data'],
    ['seedream', 'prompt', 'image'],
  ]) {
    provider.type = type
    f.save()
    await direct(type)
    const file = (name) => f.file(type + '/' + name + '.json')
    const plan = json(file('plan'))
    plan.items[1].references = [{ role: 'style', taskId: 's0' }]
    writeJson(file('anchored'), plan)
    const preview = f.file(type + '-preview')
    await execute('plan', {
      plan: file('anchored'),
      config: f.args.config,
      content: file('content'),
      lock: file('deck_lock'),
      preview,
    })
    const report = json(preview + '/prompts.json')
    assert.ok(report.tasks[0].outboundFields.includes(text))
    assert.ok(!report.tasks[0].outboundFields.includes(image))
    assert.ok(report.tasks[1].outboundFields.includes(image))
    assert.doesNotMatch(JSON.stringify(report), /OFFLINE_TEST|authorization|PRIVATE|base64/)
  }
})

test('direct checks known host pixels before choosing a full-page image or authorizing generation', async (t) => {
  const { f, brief, direct } = draft(t, 'host-native')
  brief.pages = brief.pages.slice(0, 2)
  const large = { width: 1536, height: 1024 }
  for (const { visual } of brief.pages)
    Object.assign(visual, { priority: 'required', requestRatio: '3:2', expectedPixels: large })
  await assert.rejects(direct('full'), /No feasible image dimensions.*s0/)
  delete brief.pages[0].visual
  const result = await direct('split')
  assert.equal(result.submissions, 0)
  const tasks = json(f.file('split/prompts.json')).tasks
  assert.equal(tasks.length, 1)
  assert.ok(!JSON.stringify(tasks).includes('expectedPixels'))
  assert.deepEqual(json(f.file('split/decisions.json')).pages[1].expectedPixels, large)
  const visual = brief.pages[1].visual
  visual.expectedPixels = { width: 1536, height: 1536 }
  await assert.rejects(direct('wrong-ratio'), /expectedPixels/)
  visual.expectedPixels = { width: 300, height: 200 }
  await assert.rejects(direct('small'), /No feasible image dimensions/)
  f.config.mode = 'manual'
  f.save()
  await assert.rejects(direct('unsupported'), /expectedPixels/)
})
