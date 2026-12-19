import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { writeFileSync, readFileSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, skillPath } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json, version, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { verifyInputs } from '../../../pptx-nova/scripts/lib/images/binding.mjs'

const live = { skip: !rasterAvailable }
const policy = {
  allowReferenceUpload: true,
  roles: ['style', 'subject', 'composition'],
  maxReferences: 3,
}
const continuity = { subject: 'Yellow hull', action: 'Approaching', style: 'Morning light' }
function scenes(t, count = 2, mode = 'host-native') {
  const f = fixture(t, mode)
  if (mode === 'host-native') f.config.hostPolicy = { ...policy }
  f.config.budget = { maxImages: 12, maxRequests: 12, maxConcurrency: 1, maxRetriesPerImage: 0 }
  f.plan.subjects = [{ id: 'boat', invariants: ['Yellow hull'], allowedChanges: ['Weather'] }]
  f.plan.slideMap = {}
  for (let i = 0; i < count; i++) {
    if (i) {
      f.content.slides.push(structuredClone(f.content.slides[0]))
      f.lock.slides.push(structuredClone(f.lock.slides[0]))
      f.plan.items.push(structuredClone(f.plan.items[0]))
    }
    const item = f.plan.items[i],
      id = 's' + i
    Object.assign(item, { id, subjectIds: ['boat'], prompt: 'Boat at sea ' + i })
    Object.assign(item.placements[0], { placementId: id, slideKey: id, continuityGroup: 'vessel' })
    f.plan.slideMap[id] = i
    if (i) item.references = [{ role: 'style', taskId: 's' + (i - 1) }]
  }
  f.save()
  return f
}
async function api(t, type = 'openai-images', count = 2, colors = []) {
  const f = scenes(t, count, 'api')
  const calls = []
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const bytes = Buffer.concat(chunks)
    const form = req.headers['content-type'].startsWith('multipart')
      ? await new Response(bytes, { headers: req.headers }).formData()
      : null
    const body = form ? null : JSON.parse(bytes)
    const images = form
      ? await Promise.all(
          form.getAll('image[]').map(async (b) => digest(Buffer.from(await b.arrayBuffer()))),
        )
      : type === 'seedream'
        ? [body.image ?? []].flat().map((s) => digest(Buffer.from(s.split(',')[1], 'base64')))
        : (body.input ?? [])
            .filter((x) => x.type === 'image')
            .map((x) => digest(Buffer.from(x.data, 'base64')))
    calls.push({
      path: req.url,
      images,
      prompt: form?.get('prompt') ?? body.prompt ?? body.input[0].text,
    })
    const data = png(1200, 900, colors[calls.length - 1] ?? calls.length).toString('base64')
    res.end(
      JSON.stringify(
        type === 'gemini'
          ? { steps: [{ type: 'model_output', content: [{ type: 'image', data }] }] }
          : { data: [{ b64_json: data }] },
      ),
    )
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const env = 'NOVA_REF_TEST_' + server.address().port
  process.env[env] = 'loopback'
  t.after(() => {
    server.close()
    delete process.env[env]
  })
  const provider = {
    type,
    model: 'mock',
    baseUrl: 'http://127.0.0.1:' + server.address().port,
    apiKeyEnv: env,
    sizes: [{ width: 1200, height: 900, ratio: '4:3', tier: '1K' }],
    referencePolicy: { ...policy },
    maxMicrosPerRequest: 1000,
  }
  Object.assign(f.config, { provider: 'test', providers: { test: provider } })
  f.config.budget.maxCostUSD = 0.012
  f.save()
  return { ...f, calls, provider }
}
function decisions(f, edit = () => {}) {
  const review = json(f.file('run/review.json'))
  for (const e of review.entries) {
    Object.assign(e, {
      reviewer: 'human',
      decision: 'approved',
      observations: 'Synthetic images only',
      rightsBasis: 'Test data',
    })
    if (e.continuity) e.continuity = continuity
    if ('allowReference' in e) e.allowReference = true
    edit(e)
  }
  const path = f.file('checked.json')
  writeJson(path, review)
  return path
}
const approve = (f) => execute('run', { ...f.resume, review: decisions(f) })
function importImage(f, request, bytes) {
  const receipt = f.file('receipt.json'),
    file = f.file('input.png')
  writeFileSync(file, bytes)
  writeJson(receipt, {
    schemaVersion: version('receipt'),
    taskId: request.taskId,
    requestHash: request.requestHash,
    contentHash: digest(bytes),
    source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'Generated test fixture' },
  })
  return execute('import', { ...f.resume, receipt, file })
}

test('reject missing, cyclic, duplicate, untrusted and unsupported dependencies before submitting', async (t) => {
  for (const [change, pattern] of [
    [(f, a) => (a.references = [{ taskId: 's1', role: 'style' }]), /cycle/],
    [(f, a, b) => (b.references[0].taskId = 'unknown'), /Unknown reference/],
    [(f, a, b) => b.references.push(b.references[0]), /Duplicate reference/],
    [(f, a) => (a.sourcePolicy = 'user'), /generated concept/],
    [
      (f, a, b) => {
        b.references[0].role = 'subject'
        delete a.subjectIds
      },
      /shared subject/,
    ],
    [(f) => delete f.config.hostPolicy.allowReferenceUpload, /unavailable/],
    [(f, a) => (a.useSubjectText = true), /explicit permission/],
    [(f, a, b) => (b.references[0].required = false), /fallback/],
    [(f, a, b) => (b.references[0].url = 'https://invalid.example'), /unexpected field/],
  ]) {
    const f = scenes(t)
    change(f, ...f.plan.items)
    f.save()
    await assert.rejects(execute('run', f.args), pattern)
  }
})

test('optional unsupported references use explicit text without creating a dependency', async (t) => {
  const f = scenes(t)
  f.config.hostPolicy.roles = ['composition']
  const b = f.plan.items[1]
  b.references[0].required = false
  b.references[0].fallback = 'Pale sunrise'
  f.save()
  const r = await execute('run', f.args)
  assert.equal(r.attempts, 2)
  assert.deepEqual(r.tasks[1].fallbackRoles, ['style'])
  const { items } = json(r.requests)
  assert.match(items[1].prompt, /Pale sunrise/)
  assert.ok(!items[1].references)
  assert.doesNotMatch(items[1].prompt, /Yellow hull|Weather/)
})

for (const type of ['openai-images', 'gemini', 'seedream'])
  test(
    type + ' sends two approved images in role order and binds three pictures',
    live,
    async (t) => {
      const f = await api(t, type, 3)
      const [a, b, c] = f.plan.items
      delete b.references
      c.references = [
        { taskId: b.id, role: 'subject' },
        { taskId: a.id, role: 'style' },
      ]
      c.useSubjectText = true
      f.provider.referencePolicy.allowSubjectText = true
      f.plan.items = [c, a, b]
      f.save()
      const planned = await execute('plan', f.args)
      assert.deepEqual(planned.submissionRange, [2, 3])
      assert.equal(planned.estimatedMaxMicros, 3000)
      const first = await execute('run', f.resume)
      assert.equal(first.tasks[0].status, 'waiting-reference')
      assert.equal(first.tasks[0].requestHash, null)
      assert.equal(f.calls.length, 2)
      assert.doesNotMatch(f.calls[0].prompt, /Yellow hull/)
      await assert.rejects(
        execute('run', { ...f.resume, review: decisions(f, (e) => (e.allowReference = false)) }),
        /permission/,
      )
      await assert.rejects(
        execute('run', { ...f.resume, review: decisions(f, (e) => delete e.continuity) }),
        /Continuity/,
      )
      assert.equal(f.calls.length, 2)
      const next = await approve(f)
      assert.equal(next.pending, 1)
      assert.equal(f.calls.length, 3)
      assert.deepEqual(f.calls[2].images, [first.tasks[2].contentHash, first.tasks[1].contentHash])
      assert.equal(
        f.calls[2].path,
        type === 'gemini'
          ? '/interactions'
          : type === 'seedream'
            ? '/images/generations'
            : '/images/edits',
      )
      assert.match(
        f.calls[2].prompt,
        /Yellow hull.*Weather.*Reference 1: preserve.*Reference 2: match/,
      )
      const final = await approve(f)
      assert.equal(final.status, 'bound')
      assert.equal(final.reservedMicros, 3000)
      const binding = verifyInputs({
        content: f.file('bound/content.json'),
        assets: f.file('bound/assets_manifest.json'),
        lock: f.file('bound/deck_lock.json'),
        imageBinding: f.file('bound/image_binding.json'),
      })
      assert.equal(binding.rows.length, 3)
      assert.equal(binding.rows[0].requestHash, next.tasks[0].requestHash)
      assert.equal((await execute('run', f.resume)).attempts, 3)
    },
  )

test(
  'host handoff waits for selection and rejects a receipt from the previous branch',
  live,
  async (t) => {
    const f = scenes(t)
    f.plan.items[0].candidateCount = 2
    f.save()
    const first = await execute('run', f.args)
    const requests = json(first.requests).items
    assert.equal(requests.length, 2)
    for (const [i, r] of requests.entries()) await importImage(f, r, png(1200, 900, i))
    const reviewed = await approve(f)
    const select = (i, cascade = false) =>
      execute('select', {
        ...f.resume,
        task: 's0',
        candidate: reviewed.tasks[i].candidateId,
        cascade,
      })
    await select(0)
    const r = await execute('resolve', f.resume)
    const stale = json(r.requests).items[0]
    assert.equal(stale.references[0].contentHash, reviewed.tasks[0].contentHash)
    await assert.rejects(select(1), /cascade/)
    await select(1, true)
    assert.equal(json(r.requests).items.length, 0)
    await execute('resolve', f.resume)
    await assert.rejects(importImage(f, stale, png()), /Stale/)
    const current = json(r.requests).items[0]
    assert.notEqual(current.requestHash, stale.requestHash)
    await importImage(f, current, png())
    assert.equal((await approve(f)).status, 'bound')
  },
)

test(
  'only changed reference bytes invalidate direct consumers, independent branches survive',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 4, [1, 2, 3, 4, 5, 4])
    f.plan.items[0].candidateCount = 2
    delete f.plan.items[3].references
    f.save()
    await execute('run', f.args)
    const r = await approve(f)
    const select = (i) =>
      execute('select', {
        ...f.resume,
        task: 's0',
        candidate: r.tasks[i].candidateId,
        cascade: true,
      })
    await select(0)
    await execute('resolve', f.resume)
    await approve(f)
    const bound = await approve(f)
    assert.equal(bound.status, 'bound')
    assert.equal(f.calls.length, 5)
    await execute('lock', { ...f.resume, task: 's2' })
    await assert.rejects(select(1), /Locked image/)
    await execute('unlock', { ...f.resume, task: 's2' })
    const changed = await select(1)
    assert.deepEqual(
      changed.tasks.map((t) => t.status),
      ['approved', 'selected', 'planned', 'waiting-reference', 'selected'],
    )
    assert.equal(changed.tasks[4].versionId, bound.tasks[4].versionId)
    await execute('resolve', f.resume)
    f.resume.out = f.file('second')
    const accepted = await approve(f)
    assert.equal(accepted.status, 'bound')
    assert.equal(accepted.tasks[3].versionId, bound.tasks[3].versionId)
    assert.equal(f.calls.length, 6)
  },
)

test(
  'rejected anchor leaves its branch paused while an independent branch finishes',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 3)
    delete f.plan.items[2].references
    f.save()
    await execute('run', f.args)
    const r = await execute('run', {
      ...f.resume,
      review: decisions(f, (e) => {
        if (e.taskId === 's0') e.decision = 'rejected'
      }),
    })
    assert.deepEqual(
      r.tasks.map((t) => t.status),
      ['rejected', 'waiting-reference', 'selected'],
    )
    await assert.rejects(execute('bind', f.resume), /selected/)
    assert.equal(f.calls.length, 2)
  },
)

test('reference byte and approval checks run before downstream billing', live, async (t) => {
  for (const tamper of [
    'bytes',
    'rights',
    'inputs',
    'ledger',
    'budget',
    'reviewer',
    'observations',
  ]) {
    const f = await api(t)
    if (tamper === 'budget') f.config.budget.maxCostUSD = 0.001
    f.save()
    const first = await execute('run', f.args)
    await execute('review', { ...f.resume, apply: decisions(f), 'auto-select': true })
    const file = f.file('run/image_state.json'),
      state = json(file)
    if (tamper === 'bytes') writeFileSync(f.file('run/' + first.tasks[0].contentHash), png())
    if (tamper === 'rights') state.tasks[0].review.allowReference = false
    if (tamper === 'inputs') state.tasks[1].referenceInputs[0].contentHash = '0'.repeat(64)
    if (tamper === 'ledger') state.ledger = []
    if (['reviewer', 'observations'].includes(tamper)) delete state.tasks[0].review[tamper]
    writeJson(file, state)
    if (['budget', 'bytes'].includes(tamper)) {
      const result = await execute('resolve', f.resume)
      assert.equal(result.status, 'blocked')
      assert.match(result.tasks[1].reason, /hash changed|Budget exhausted/)
    } else
      await assert.rejects(
        execute('resolve', f.resume),
        /permission|reference inputs|generation receipt|reviewer|observations/,
      )
    assert.equal(f.calls.length, 1)
  }
})

test(
  'scoped anchor change previews downstream impact and requires explicit cascade',
  live,
  async (t) => {
    const f = await api(t)
    await execute('run', f.args)
    await approve(f)
    const initial = await approve(f)
    const plan = f.file('revised.json')
    f.plan.items[0].prompt = 'New light'
    writeJson(plan, f.plan)
    const delta = await execute('diff', { ...f.resume, plan, placement: 's0' })
    assert.deepEqual(delta.cascade, ['s1'])
    assert.deepEqual(delta.externalCascade, ['s1'])
    assert.equal(delta.impact[1].action, 'waiting-reference')
    assert.deepEqual(delta.submissionRange, [1, 2])
    const args = { ...f.resume, only: 's0', change: delta.change }
    await assert.rejects(execute('resolve', args), /cascade/)
    assert.equal(f.calls.length, 2)
    const result = await execute('resolve', { ...args, cascade: true })
    assert.equal(result.tasks[1].status, 'waiting-reference')
    assert.equal(f.calls.length, 3)
    await approve(f)
    f.resume.out = f.file('new')
    const bound = await approve(f)
    assert.equal(bound.status, 'bound')
    assert.equal(f.calls.length, 4)
    assert.notEqual(bound.tasks[1].requestHash, initial.tasks[1].requestHash)
    await assert.rejects(
      execute('restore', { ...f.resume, placement: 's0', history: bound.history[0] }),
      /reference inputs/,
    )
    assert.equal((await execute('status', f.resume)).status, 'bound')
    const content = f.file('reflow.json')
    f.content.slides[0].data.title = 'Updated copy'
    writeJson(content, f.content)
    await execute('plan', { ...f.resume, content })
    await approve(f)
    f.resume.out = f.file('post-reflow')
    await approve(f)
    await assert.rejects(
      execute('restore', { ...f.resume, placement: 's0', history: bound.history[0] }),
      /reference inputs/,
    )
    assert.equal((await execute('status', f.resume)).tasks[1].versionId, bound.tasks[1].versionId)
    assert.equal(f.calls.length, 4)
  },
)

test(
  'same-byte anchor switch keeps approvals and review export shows subject comparisons',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 2, [1, 1, 2])
    f.plan.items[0].candidateCount = 2
    f.plan.subjects[0].invariants = ['Hull <tag> & rail']
    f.save()
    const first = await execute('run', f.args)
    await approve(f)
    const choose = (i) =>
      execute('select', { ...f.resume, task: 's0', candidate: first.tasks[i].candidateId })
    await choose(0)
    await execute('resolve', f.resume)
    const bound = await approve(f)
    const again = await choose(1)
    assert.equal(again.tasks[1].versionId, bound.tasks[1].versionId)
    assert.equal(again.status, 'selected')
    assert.equal(again.submissions, 0)
    await execute('review', { ...f.resume, export: f.file('compare') })
    const html = readFileSync(f.file('compare/compare.html'), 'utf8')
    assert.match(html, /Hull &lt;tag&gt; &amp; rail/)
    assert.match(html, /style ← s0/)
    assert.ok(html.includes('src="s0-' + first.tasks[1].candidateId + '.png" alt="style reference'))
    assert.equal(f.calls.length, 3)
  },
)

test(
  'reflow keeps cascade protection for manual and automatic anchor switches',
  live,
  async (t) => {
    const f = await api(t, 'gemini')
    f.plan.items[0].candidateCount = 2
    f.save()
    const first = await execute('run', f.args)
    await approve(f)
    await execute('select', { ...f.resume, task: 's0', candidate: first.tasks[0].candidateId })
    await execute('resolve', f.resume)
    await approve(f)
    const plan = f.file('profile.json')
    f.plan.subjects[0].invariants.push('Two rails')
    writeJson(plan, f.plan)
    const next = await execute('plan', { ...f.resume, plan, out: f.file('next') })
    const review = decisions(f, (entry) => {
      if (entry.candidateId === next.tasks[0].candidateId) entry.decision = 'rejected'
    })
    await assert.rejects(execute('run', { ...f.resume, review }), /cascade/)
    await assert.rejects(
      execute('review', { ...f.resume, apply: review, 'auto-select': true }),
      /cascade/,
    )
    assert.equal((await execute('status', f.resume)).pending, 2)
    await execute('review', { ...f.resume, apply: review })
    const select = { ...f.resume, task: 's0', candidate: next.tasks[1].candidateId }
    await assert.rejects(execute('select', select), /cascade/)
    const changed = await execute('select', { ...select, cascade: true })
    assert.equal(changed.tasks[2].status, 'planned')
    assert.equal(f.calls.length, 3)
  },
)

test('local profile edits recheck only linked tasks without regenerating', live, async (t) => {
  const f = await api(t, 'gemini', 3)
  delete f.plan.items[2].references
  delete f.plan.items[2].subjectIds
  f.save()
  await execute('run', f.args)
  await approve(f)
  await approve(f)
  f.plan.subjects[0].invariants.push('Two rails')
  const file = f.file('profile.json')
  writeJson(file, f.plan)
  f.resume.out = f.file('reflow')
  const r = await execute('plan', { ...f.resume, plan: file })
  assert.deepEqual(
    r.tasks.map((t) => t.status),
    ['validated', 'waiting-reference', 'selected'],
  )
  assert.equal((await approve(f)).pending, 1)
  assert.equal((await approve(f)).status, 'bound')
  assert.equal(f.calls.length, 3)
})

test(
  'a three-level change updates each dependent hash, then returns to cached results without spending',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 3)
    f.plan.items[0].candidateCount = 2
    f.save()
    const first = await execute('run', f.args)
    await approve(f)
    const pick = (i) =>
      execute('select', {
        ...f.resume,
        task: 's0',
        candidate: first.tasks[i].candidateId,
        cascade: true,
      })
    async function deliver(i, out) {
      await pick(i)
      await execute('resolve', f.resume)
      await approve(f)
      f.resume.out = f.file(out)
      const result = await approve(f)
      assert.equal(result.status, 'bound')
      return result.tasks.map((t) => t.versionId)
    }
    const original = await deliver(0, 'a')
    const revised = await deliver(1, 'b')
    assert.notEqual(original[2], revised[2])
    assert.notEqual(original[3], revised[3])
    assert.equal(f.calls.length, 6)
    assert.deepEqual(await deliver(0, 'c'), original)
    assert.equal(f.calls.length, 6)
  },
)

test('reference limits reserve required slots before optional ones', async (t) => {
  const f = scenes(t, 3)
  f.config.hostPolicy.maxReferences = 1
  const [, b, c] = f.plan.items
  delete b.references
  c.references = [
    { taskId: 's0', role: 'style', required: false, fallback: 'Soft light' },
    { taskId: 's1', role: 'composition' },
  ]
  f.save()
  const r = await execute('plan', f.args)
  assert.deepEqual(r.tasks[2].waitingFor, ['s1'])
  assert.deepEqual(r.tasks[2].fallbackRoles, ['style'])
  assert.equal(r.tasks[0].anchor, undefined)
  assert.equal(r.tasks[1].anchor, true)
  assert.match(
    json(f.file('run/image_state.json')).tasks[2].request.prompt,
    /Reference 1: follow.*Soft light/,
  )
})

test('fallback-only cycles create no edges and send no images', async (t) => {
  const f = scenes(t)
  delete f.config.hostPolicy
  for (const [i, item] of f.plan.items.entries())
    item.references = [
      { taskId: 's' + (1 - i), role: 'style', required: false, fallback: 'Blue sky' },
    ]
  f.save()
  const result = await execute('run', f.args)
  assert.equal(result.deferred, 0)
  assert.equal(result.attempts, 2)
  assert.ok(
    json(result.requests).items.every((r) => !r.references && r.prompt.includes('Blue sky')),
  )
})

test(
  'editing an anchor with a pending host receipt requires cascade confirmation',
  live,
  async (t) => {
    const f = scenes(t)
    const r = await execute('run', f.args)
    await importImage(f, json(r.requests).items[0], png())
    const dependent = await approve(f)
    assert.equal(dependent.tasks[1].status, 'waiting-input')
    const plan = f.file('night.json')
    f.plan.items[0].prompt = 'Night'
    writeJson(plan, f.plan)
    const delta = await execute('diff', { ...f.resume, plan, placement: 's0' })
    assert.deepEqual(delta.cascade, ['s1'])
    await assert.rejects(
      execute('resolve', { ...f.resume, only: 's0', change: delta.change }),
      /cascade/,
    )
    assert.equal(json(dependent.requests).items[0].requestHash, dependent.tasks[1].requestHash)
    const replacement = await execute('resolve', {
      ...f.resume,
      only: 's0',
      change: delta.change,
      cascade: true,
    })
    await importImage(f, json(replacement.requests).items[0], png())
    const resumed = await execute('review', {
      ...f.resume,
      apply: decisions(f),
      'auto-select': true,
    })
    assert.equal(json(resumed.requests).items[0].requestHash, dependent.tasks[1].requestHash)
    assert.equal(resumed.attempts, 3)
  },
)

test(
  'a subject edit changes only linked prompts while preserving the independent page',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 4)
    f.provider.referencePolicy.allowSubjectText = true
    for (const [i, item] of f.plan.items.entries()) {
      delete item.references
      if (i < 3) item.useSubjectText = true
      else delete item.subjectIds
    }
    f.save()
    await execute('run', f.args)
    const original = await approve(f)
    const plan = f.file('subject.json')
    f.plan.subjects[0].invariants = ['Blue hull']
    writeJson(plan, f.plan)
    const args = { ...f.resume, scope: 'subject', subject: 'boat', plan }
    const delta = await execute('diff', args)
    assert.deepEqual(delta.changed, ['s0', 's1', 's2'])
    assert.deepEqual(delta.subjectImpact.directSlides, [1, 2, 3])
    assert.deepEqual(delta.subjectImpact.cascadeSlides, [])
    assert.equal(delta.submissions, 3)
    const result = await execute('resolve', { ...f.resume, change: delta.change, only: 'boat' })
    assert.equal(result.tasks[3].versionId, original.tasks[3].versionId)
    assert.equal(result.pending, 3)
    assert.equal(f.calls.length, 7)
    for (const c of f.calls.slice(4)) assert.match(c.prompt, /Blue hull/)
    f.resume.out = f.file('blue')
    assert.equal((await approve(f)).status, 'bound')
    const restored = await execute('restore', {
      ...f.resume,
      scope: 'subject',
      subject: 'boat',
      history: result.history[0],
    })
    assert.deepEqual(
      restored.tasks.map((t) => t.versionId),
      original.tasks.map((t) => t.versionId),
    )
    assert.equal(restored.attempts, 7)
    f.plan.items[3].prompt = 'unrelated edit'
    const rogue = f.file('rogue.json')
    writeJson(rogue, f.plan)
    await assert.rejects(execute('diff', { ...args, plan: rogue }), /only one existing profile/)
  },
)

test(
  'splitting a referenced picture preserves the actual generation on narrower placements',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 4)
    f.plan.deckkit = f.content.meta.deckkit = f.lock.deckkit.id = 'editorial-photo'
    const sample = json(skillPath('assets/deckkits/editorial-photo/examples/content.json'))
    f.content.slides = [3, 3, 2, 3].map((i) => sample.slides[i])
    for (const [i, s] of f.content.slides.entries()) {
      f.lock.slides[i].type = s.type
      Object.assign(f.plan.items[i].placements[0], {
        slideType: s.type,
        layoutId: s.layoutId,
        slotId: 'photo.1',
        fitPolicy: i === 2 ? 'cover' : 'contain',
      })
    }
    const item = f.plan.items[1]
    item.placements.push(...f.plan.items.splice(2).map((i) => i.placements[0]))
    f.save()
    await execute('run', f.args)
    await approve(f)
    const initial = await approve(f)
    const plan = f.file('narrow.json')
    f.plan.items.push({
      ...item,
      id: 'split',
      placements: item.placements.splice(1, 1),
      prompt: 'new scene',
    })
    writeJson(plan, f.plan)
    const delta = await execute('diff', { ...f.resume, placement: 's2', plan })
    assert.deepEqual(delta.changed, ['s2'])
    assert.equal(delta.submissions, 1)
    const result = await execute('resolve', { ...f.resume, only: 's2', change: delta.change })
    assert.equal(result.tasks[1].versionId, initial.tasks[1].versionId)
    assert.equal(result.tasks[1].status, 'selected')
    f.resume.out = f.file('split')
    assert.equal((await approve(f)).status, 'bound')
    assert.equal(f.calls.length, 3)
  },
)

test('new references cannot invalidate the approval of an out-of-scope image', live, async (t) => {
  const f = scenes(t)
  delete f.plan.items[1].references
  f.save()
  await execute('plan', f.args)
  f.plan.items[1].references = [{ taskId: 's0', role: 'style' }]
  const plan = f.file('link.json')
  writeJson(plan, f.plan)
  await assert.rejects(execute('diff', { ...f.resume, plan, placement: 's1' }), /exceeds placement/)
})

test(
  'subject preview distinguishes a co-star from a transitive consumer and a group-only page',
  live,
  async (t) => {
    const f = await api(t, 'gemini', 4)
    f.provider.referencePolicy.allowSubjectText = true
    f.plan.subjects.push({ id: 'motor', invariants: ['Silver casing'] })
    f.plan.items[0].subjectIds.push('motor')
    f.plan.items[0].useSubjectText = true
    for (const item of f.plan.items.slice(1)) delete item.subjectIds
    delete f.plan.items[3].references
    f.save()
    await execute('run', f.args)
    await approve(f)
    for (let i = 0; i < 2; i++) {
      await execute('resolve', f.resume)
      await approve(f)
    }
    f.plan.subjects[0].invariants = ['Blue hull']
    const plan = f.file('subject.json')
    writeJson(plan, f.plan)
    const result = await execute('diff', { ...f.resume, scope: 'subject', subject: 'boat', plan })
    assert.deepEqual(result.subjectImpact, {
      directSlides: [1],
      cascadeSlides: [2, 3],
      sharedSubjects: ['motor'],
    })
    assert.deepEqual(result.externalCascade, ['s1', 's2'])
    assert.deepEqual(result.reused, ['s3'])
    assert.equal(f.calls.length, 4)
  },
)

for (const type of ['openai-images', 'gemini', 'seedream'])
  test(
    type + ' preserves live anchor order and appends the selected original on revision',
    live,
    async (t) => {
      const f = await api(t, type)
      f.config.studio = { maxRepairs: 1, maxCascadePlacements: 1 }
      f.save()
      const first = await execute('run', f.args)
      const second = await approve(f)
      await approve(f)
      const run = (cmd, a) => execute(cmd, { ...f.resume, ...a })
      const placement = 's1'
      await run('revise', { placement, export: f.file('before') })
      const intent = f.file('intent.json')
      writeJson(intent, {
        ...json(f.file('before/intent.json')),
        kind: 'action',
        goal: 'Private instruction',
        change: ['Arrive at harbor'],
        preserve: ['Yellow hull'],
        prompt: 'Boat mooring at pier',
        referenceStrategy: 'prefer',
      })
      await run('revise', { placement, intent, export: f.file('proposal') })
      const prompt = json(f.file('proposal/prompts.json')).tasks[1]
      assert.deepEqual(prompt.references, [
        { role: 'style', taskId: 's0' },
        { role: 'subject', contentHash: second.tasks[1].contentHash },
      ])
      const diff = await run('diff', { placement, plan: f.file('proposal/plan.json') })
      assert.equal(f.calls.length, 2)
      const result = await run('resolve', { only: placement, change: diff.change })
      assert.equal(f.calls.length, 3)
      assert.deepEqual(f.calls[2].images, [first.tasks[0].contentHash, second.tasks[1].contentHash])
      assert.equal(f.calls[2].prompt, prompt.prompt)
      assert.doesNotMatch(prompt.prompt, /Private instruction|Yellow hull|Arrive at harbor/)
      assert.equal(result.reservedMicros, 3000)
    },
  )

test(
  'prefer can fall back to an authorized subject while require insists on the original',
  live,
  async (t) => {
    const f = await api(t, 'openai-images', 3)
    f.config.studio = { maxRepairs: 1, maxCascadePlacements: 1 }
    delete f.plan.items[2].references
    f.save()
    const first = await execute('run', f.args)
    const review = decisions(f, (e) => {
      if (e.taskId === 's2') e.allowReference = false
    })
    await execute('run', { ...f.resume, review })
    await approve(f)
    const placement = 's2'
    const propose = (name, intent) =>
      execute('revise', { ...f.resume, placement, intent, export: f.file(name) })
    await propose('before')
    const intent = f.file('intent.json')
    const request = {
      ...json(f.file('before/intent.json')),
      goal: 'Enter the harbor',
      kind: 'action',
      change: ['Docking'],
      preserve: ['Hull'],
      prompt: 'Boat entering the harbor',
    }
    writeJson(intent, { ...request, referenceStrategy: 'require' })
    await assert.rejects(propose('blocked', intent), /original-not-approved/)
    writeJson(intent, { ...request, referenceStrategy: 'prefer' })
    await propose('after', intent)
    assert.equal(json(f.file('after/advice.json')).referencePlan.status, 'related')
    const diff = await execute('diff', { ...f.resume, placement, plan: f.file('after/plan.json') })
    await execute('resolve', { ...f.resume, change: diff.change, only: placement })
    assert.deepEqual(f.calls.at(-1).images, [first.tasks[0].contentHash])
  },
)
