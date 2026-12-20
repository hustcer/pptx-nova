import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { existsSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { repoRoot, writeJson, skillPath, runNodeStatus } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { verifyInputs, verifyPictures } from '../../../pptx-nova/scripts/lib/images/binding.mjs'
import { version, json, digest, hash } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { routeFor } from '../../../pptx-nova/scripts/lib/images/providers.mjs'
import { resolveQueue } from '../../../pptx-nova/scripts/lib/images/queue.mjs'

async function httpFixture(t, handler, type = 'openai-images') {
  const f = fixture(t, 'api')
  const calls = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const call = { path: req.url, headers: req.headers, body: JSON.parse(body) }
    calls.push(call)
    handler(res, call, calls.length)
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const env = 'NOVA_IMAGE_MOCK_KEY'
  const prev = process.env[env]
  process.env[env] = 'only-for-loopback'
  t.after(() => {
    server.close()
    if (prev === undefined) delete process.env[env]
    else process.env[env] = prev
  })
  const provider = {
    type,
    model: 'mock',
    baseUrl: 'http://127.0.0.1:' + server.address().port,
    apiKeyEnv: env,
    sizes: [{ width: 1200, height: 900, ratio: '4:3', tier: '1K' }],
  }
  Object.assign(f.config, { provider: 'test', providers: { test: provider } })
  f.save()
  return { ...f, calls }
}
function send(res, bytes) {
  res.end(
    JSON.stringify({ data: [{ b64_json: bytes.toString('base64') }], usage: { output_tokens: 7 } }),
  )
}
async function approve(f) {
  const review = json(f.file('run/review.json'))
  for (const e of review.entries)
    Object.assign(e, {
      reviewer: 'vision',
      decision: 'approved',
      observations: 'Synthetic contract fixture',
      rightsBasis: 'Synthetic input',
    })
  writeJson(f.file('check.json'), review)
  return execute('run', { ...f.resume, review: f.file('check.json') })
}
function boundArgs(f, dir = 'bound') {
  return {
    lock: f.file(dir + '/deck_lock.json'),
    content: f.file(dir + '/content.json'),
    assets: f.file(dir + '/assets_manifest.json'),
    imageBinding: f.file(dir + '/image_binding.json'),
  }
}
async function supply(f, bytes) {
  const request = json(f.file('run/requests.json')).items[0]
  const receipt = {
    schemaVersion: version('receipt'),
    taskId: request.taskId,
    requestHash: request.requestHash,
    contentHash: digest(bytes),
    source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'Synthetic test input' },
  }
  writeJson(f.file('receipt.json'), receipt)
  writeFileSync(f.file('input.png'), bytes)
  const args = { ...f.resume, receipt: f.file('receipt.json'), file: f.file('input.png') }
  return execute('import', args)
}
const live = { skip: !rasterAvailable }
test('offline planning never uses ambient credentials and cannot escalate via project settings', async (t) => {
  const f = fixture(t)
  const r = await execute('run', f.args)
  assert.equal(r.status, 'waiting-input')
  assert.equal(r.attempts, 0)
  assert.equal(existsSync(f.args.out), false)
  assert.throws(() => routeFor({ ...f.config, mode: 'api', allowExternal: false }), /permission/)
  assert.throws(() => routeFor(f.config, { budget: { maxImages: 900 } }), /raise/)
  const link = f.file('outside')
  symlinkSync(f.args.plan, link)
  writeJson(f.file('receipt.json'), {
    schemaVersion: version('receipt'),
    taskId: 'wind',
    requestHash: r.tasks[0].requestHash,
    contentHash: '0'.repeat(64),
    source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'test' },
  })
  await assert.rejects(
    execute('import', { ...f.resume, receipt: f.file('receipt.json'), file: link }),
    /regular file/,
  )
  f.lock.artDirection = {}
  f.save()
  await assert.rejects(execute('resolve', f.resume), /artDirection/)
})
test(
  'manual and host import check receipt and review against the actual approved bytes',
  live,
  async (t) => {
    const hashes = []
    for (const mode of ['manual', 'host-native']) {
      const f = fixture(t, mode)
      const r = await execute('run', f.args)
      assert.equal(r.status, 'waiting-input')
      assert.equal((await execute('run', f.resume)).attempts, mode === 'manual' ? 0 : 1)
      await assert.rejects(supply(f, png(64, 64)), /ratio|PPI/)
      await supply(f, png())
      const review = json(f.file('run/review.json'))
      review.entries[0].contentHash = '0'.repeat(64)
      writeJson(f.file('stale.json'), review)
      await assert.rejects(
        execute('review', { ...f.resume, apply: f.file('stale.json') }),
        /invalid|Stale/,
      )
      assert.equal((await approve(f)).status, 'bound')
      const args = boundArgs(f),
        binding = verifyInputs(args)
      hashes.push(binding.rows[0].placementHash)
      assert.throws(() => verifyInputs({ ...args, imageBinding: '' }), /image-binding/)
      const altered = structuredClone(binding)
      altered.rows[0].review.observations = 'altered'
      writeJson(args.imageBinding, altered)
      assert.throws(() => verifyInputs(args), /binding changed/)
      writeJson(args.imageBinding, binding)
      const asset = json(args.assets)
      writeFileSync(f.file('bound/assets/' + asset.entries[0].path), png(1200, 900, 4))
      assert.throws(() => verifyInputs(args), /bytes/)
      asset.entries = []
      writeJson(args.assets, asset)
      assert.throws(() => verifyInputs(args), /changed/)
    }
    assert.equal(hashes[0], hashes[1])
  },
)
test(
  'OpenAI mock changes red to blue under the same id once, with idempotent resume',
  live,
  async (t) => {
    const red = png(1200, 900, 0xff0000),
      blue = png(1200, 900, 255)
    const f = await httpFixture(t, (res, call) =>
      send(res, call.body.prompt.includes('red.') ? red : blue),
    )
    assert.equal((await execute('run', f.args)).status, 'waiting-review')
    assert.equal(f.calls[0].path, '/images/generations')
    assert.equal(f.calls[0].body.size, '1200x900')
    await approve(f)
    assert.equal(verifyInputs(boundArgs(f)).rows[0].contentHash, digest(red))
    const next = structuredClone(f.plan)
    next.items[0].prompt = 'blue'
    writeJson(f.file('next.json'), next)
    const diff = await execute('diff', {
      ...f.resume,
      plan: f.file('next.json'),
      scope: 'placement',
      placement: 'scene',
    })
    assert.equal(diff.submissions, 1)
    await assert.rejects(
      execute('resolve', { ...f.resume, change: diff.change, only: 'other' }),
      /placement/,
    )
    assert.equal(f.calls.length, 1)
    await execute('resolve', { ...f.resume, change: diff.change, only: 'scene' })
    await execute('resolve', f.resume)
    assert.equal(f.calls.length, 2)
    assert.equal(json(f.file('run/image_state.json')).tasks[0].candidate.contentHash, digest(blue))
    f.resume.out = f.file('blue')
    assert.equal((await approve(f)).status, 'bound')
    const blueArgs = boundArgs(f, 'blue')
    assert.equal(verifyInputs(blueArgs).rows[0].contentHash, digest(blue))
    assert.equal(verifyInputs(boundArgs(f)).rows[0].contentHash, digest(red))
    assert.ok(!readFileSync(f.file('run/image_state.json'), 'utf8').includes('only-for-loopback'))
  },
)
test('Gemini mixed output, 429 retry and strict micro-dollar reservation', live, async (t) => {
  const f = await httpFixture(
    t,
    (res, c, i) => {
      if (i === 1) {
        res.writeHead(429, { 'retry-after': '0' })
        res.end()
        return
      }
      res.end(
        JSON.stringify({
          steps: [
            {
              type: 'model_output',
              content: [
                { type: 'text', text: 'ignore' },
                { type: 'image', data: png().toString('base64') },
              ],
            },
          ],
        }),
      )
    },
    'gemini',
  )
  f.config.budget.maxCostUSD = 0.01
  f.config.providers.test.maxMicrosPerRequest = 5000
  f.save()
  assert.equal((await execute('run', f.args)).status, 'waiting-review')
  assert.equal(f.calls.length, 2)
  assert.equal(f.calls[0].path, '/interactions')
  assert.equal(f.calls[0].body.response_format.aspect_ratio, '4:3')
  assert.equal(f.calls[0].headers['x-goog-api-key'], 'only-for-loopback')
})
test('bad provider responses, missing images, credential failure and unknown outcomes never publish', async (t) => {
  for (const [reply, status] of [
    [(res) => send(res, png(64, 64)), 'blocked'],
    [(res) => res.end('{}'), 'blocked'],
    [
      (res) => {
        res.writeHead(401)
        res.end()
      },
      'blocked',
    ],
    [(res) => res.destroy(), 'unknown-outcome'],
  ]) {
    const f = await httpFixture(t, reply)
    const result = await execute('run', f.args)
    assert.equal(result.status, status)
    await execute('resolve', f.resume)
    assert.equal(f.calls.length, 1)
    assert.equal(existsSync(f.args.out), false)
  }
})
function double(f, same) {
  f.content.slides.push(structuredClone(f.content.slides[0]))
  f.lock.slides.push(structuredClone(f.lock.slides[0]))
  const other = structuredClone(f.plan.items[0])
  other.id = 'ship'
  if (!same) other.prompt = 'ship'
  Object.assign(other.placements[0], { placementId: 'boat', slideKey: 'second' })
  f.plan.slideMap = { page: 0, second: 1 }
  f.plan.items.push(other)
  f.save()
}
test(
  'deduplication, concurrency budget and interrupted reservations survive restart',
  live,
  async (t) => {
    for (const same of [true, false]) {
      const f = await httpFixture(t, (res) => send(res, png()))
      f.config.budget.maxRequests = 1
      double(f, same)
      const r = await execute('run', f.args)
      assert.equal(f.calls.length, 1)
      assert.equal(r.status, same ? 'waiting-review' : 'blocked')
    }
    const f = await httpFixture(t, (res) => send(res, png()))
    await execute('plan', f.args)
    const file = f.file('run/image_state.json'),
      state = json(file)
    state.tasks[0].status = 'running'
    state.ledger.push({
      task: 'wind',
      requestHash: state.tasks[0].requestHash,
      key: 'attempt',
      status: 'running',
    })
    writeJson(file, state)
    assert.equal((await execute('resolve', f.resume)).status, 'unknown-outcome')
    assert.equal(f.calls.length, 0)
  },
)
test('reordering and updating copy reuses selected media with a fresh review', live, async (t) => {
  const f = await httpFixture(t, (res) => send(res, png()))
  double(f, false)
  await execute('run', f.args)
  await approve(f)
  const paths = { ...f.resume, out: f.file('reordered') }
  f.content.slides.reverse()
  f.content.slides[0].data.title = 'Revised'
  f.plan.slideMap = { page: 1, second: 0 }
  for (const [k, v] of Object.entries({ plan: f.plan, content: f.content, lock: f.lock })) {
    paths[k] = f.file('next-' + k + '.json')
    writeJson(paths[k], v)
  }
  const result = await execute('plan', paths)
  assert.equal(result.status, 'waiting-review')
  assert.equal(result.submissions, 0)
  f.resume.out = paths.out
  assert.equal((await approve(f)).status, 'bound')
  assert.deepEqual(
    json(f.file('reordered/image_binding.json')).rows.map((r) => r.index),
    [1, 0],
  )
  assert.equal(f.calls.length, 2)
})
test('one host handoff supplies two placements without double charging', live, async (t) => {
  const f = fixture(t, 'host-native')
  double(f, true)
  const first = await execute('run', f.args)
  assert.equal(first.attempts, 1)
  assert.equal(json(first.requests).items.length, 1)
  await supply(f, png())
  const final = await approve(f)
  assert.equal(final.status, 'bound')
  const { rows } = verifyInputs(boundArgs(f))
  assert.equal(rows.length, 2)
  assert.equal(rows[0].contentHash, rows[1].contentHash)
  assert.notEqual(rows[0].placementHash, rows[1].placementHash)
})
test('a 16:9 request cannot deliver a 64x64 image', async (t) => {
  const f = await httpFixture(t, (res) => send(res, png(64, 64)))
  f.plan.items[0].requestRatio = '16:9'
  f.plan.items[0].placements[0].maxEmptyFraction = 0.3
  f.config.providers.test.sizes = [{ width: 1600, height: 900, ratio: '16:9' }]
  f.save()
  const result = await execute('run', f.args)
  assert.equal(f.calls[0].body.size, '1600x900')
  assert.equal(result.status, 'blocked')
  assert.equal(existsSync(f.args.out), false)
})
test('retry limits survive resume and strict cost limits hold before submission', async (t) => {
  for (const rate of [true, false]) {
    const f = await httpFixture(t, (res) => {
      res.writeHead(429)
      res.end()
    })
    if (rate) f.config.budget.maxRetriesPerImage = 0
    else {
      f.config.budget.maxCostUSD = 0.001
      f.config.providers.test.maxMicrosPerRequest = 1001
    }
    f.save()
    assert.equal((await execute('run', f.args)).status, 'blocked')
    await execute('run', f.resume)
    assert.equal(f.calls.length, Number(rate))
  }
})
test('resume honors the longest cooldown even when earlier submissions finish last', async (t) => {
  const now = Date.now()
  const state = {
    ledger: [
      { status: 'rate-limited', requestHash: 'a', retryAt: now + 120000, concurrency: 1 },
      { status: 'rate-limited', requestHash: 'b', retryAt: now - 1000, concurrency: 2 },
    ],
    tasks: [{ id: 'c', status: 'planned', requestHash: 'c', request: { mode: 'api' } }],
  }
  const route = {
    apiKeyEnv: 'NOVA_IMAGE_MOCK_KEY',
    budget: { maxConcurrency: 4, maxRetriesPerImage: 2 },
  }
  const f = await httpFixture(t, () => assert.fail('unexpected submission'))
  await resolveQueue({ state, route, root: f.file('run'), persist() {} })
  assert.equal(state.tasks[0].notBefore, now + 120000)
  assert.equal(state.ledger.length, 2)
})
test('a missing credential does not hide the first billable submission', async (t) => {
  const f = await httpFixture(t, (res) => {
    res.writeHead(400).end()
  })
  f.config.providers.test.maxMicrosPerRequest = 1234
  f.save()
  delete process.env.NOVA_IMAGE_MOCK_KEY
  const pending = await execute('run', f.args)
  assert.equal(pending.attempts, 0)
  assert.deepEqual(pending.submissionRange, [1, 1])
  assert.equal(pending.estimatedMaxMicros, 1234)
  process.env.NOVA_IMAGE_MOCK_KEY = 'only-for-loopback'
  const result = await execute('resolve', f.resume)
  assert.equal(result.reservedMicros, 1234)
  assert.equal(f.calls.length, 1)
})
test('a provider cooldown or authorization failure stops the queue across resume', async (t) => {
  for (const code of [401, 429]) {
    const f = await httpFixture(t, (res) => {
      res.writeHead(code, { 'retry-after': '60' })
      res.end()
    })
    f.config.budget.maxConcurrency = 1
    double(f, false)
    await execute('run', f.args)
    await execute('resolve', f.resume)
    assert.equal(f.calls.length, 1)
  }
})
test(
  'manual commands agree with Express, reject stale metadata and preserve old outputs',
  live,
  async (t) => {
    const f = fixture(t)
    await execute('plan', f.args)
    await execute('resolve', f.resume)
    await supply(f, png())
    const out = f.file('export')
    await execute('review', { ...f.resume, export: out })
    const review = json(f.file('export/review.json')),
      e = review.entries[0]
    Object.assign(e, {
      reviewer: 'human',
      decision: 'approved',
      observations: 'Synthetic contract fixture',
      rightsBasis: 'Synthetic input',
    })
    writeJson(f.file('checked.json'), review)
    assert.equal(
      (await execute('review', { ...f.resume, apply: f.file('checked.json') })).status,
      'approved',
    )
    await execute('select', { ...f.resume, task: e.taskId, candidate: e.candidateId })
    const path = f.file('run/image_state.json'),
      state = json(path)
    const changed = structuredClone(state)
    changed.tasks[0].candidate.format = 'jpeg'
    writeJson(path, changed)
    await assert.rejects(execute('bind', f.resume), /metadata/)
    assert.equal(existsSync(f.args.out), false)
    writeJson(path, state)
    await execute('bind', f.resume)
    const original = verifyInputs(boundArgs(f))
    const g = fixture(t)
    await execute('run', g.args)
    await supply(g, png())
    await approve(g)
    assert.equal(verifyInputs(boundArgs(g)).rows[0].candidateId, original.rows[0].candidateId)
    assert.equal((await execute('run', f.resume)).status, 'bound')
    assert.equal(
      (await execute('run', { ...f.resume, review: f.file('checked.json') })).status,
      'bound',
    )
  },
)
test(
  'real Create checks mandatory image, native caption, geometry and media before publication',
  live,
  async (t) => {
    for (const pulse of [false, true]) {
      const f = fixture(t, 'manual', pulse)
      await execute('run', f.args)
      await supply(f, pulse ? png(900, 1200) : png())
      await approve(f)
      const args = boundArgs(f)
      const command = [
        skillPath('scripts/cli/create/run.mjs'),
        '--content',
        args.content,
        '--lock',
        args.lock,
        '--assets',
        args.assets,
        '--output',
        f.file('final.pptx'),
        '--run-dir',
        f.file('create'),
        '--json',
      ]
      const missing = runNodeStatus([...command, '--run-dir', f.file('without-binding')], 1)
      assert.match(missing.stdout, /image-binding/)
      const run = runNodeStatus([...command, '--image-binding', args.imageBinding], 0)
      assert.equal(JSON.parse(run.stdout).machineGatesPassed, true)
      const artifacts = {
        patch: f.file('create/patch.json'),
        candidate: f.file('create/candidate.pptx'),
      }
      const missingFinal = runNodeStatus(
        [...command, '--finalize', '--visual-review', f.file('check.json')],
        1,
      )
      assert.match(missingFinal.stdout, /inputs or machine evidence changed/)
      const patch = json(artifacts.patch)
      patch.ops = patch.ops.filter((op) => op.op !== 'add-image')
      writeJson(artifacts.patch, patch)
      assert.throws(() => verifyPictures(args, artifacts), /Missing/)
      assert.equal(existsSync(f.file('final.pptx')), false)
    }
  },
)

function renderShared(f, dir) {
  const args = boundArgs(f, dir)
  const run = f.file('render-' + dir)
  const result = runNodeStatus(
    [
      skillPath('scripts/cli/create/run.mjs'),
      '--content',
      args.content,
      '--lock',
      args.lock,
      '--assets',
      args.assets,
      '--image-binding',
      args.imageBinding,
      '--run-dir',
      run,
      '--output',
      f.file(dir + '.pptx'),
      '--json',
    ],
    0,
  )
  assert.equal(JSON.parse(result.stdout).machineGatesPassed, true)
  const artifacts = { candidate: run + '/candidate.pptx', patch: run + '/patch.json' }
  const pkg = readPptxPackage(artifacts.candidate)
  return new Map(
    verifyPictures(args, artifacts).rows.map((row) => [
      row.placementId,
      {
        media: row.contentHash,
        slide: digest(pkg.partBytes(row.part)),
      },
    ]),
  )
}

function shared(f) {
  double(f, true)
  const item = f.plan.items[0]
  item.placements.push(f.plan.items.pop().placements[0])
  f.content.slides.push(structuredClone(f.content.slides[0]))
  f.lock.slides.push(structuredClone(f.lock.slides[0]))
  f.plan.slideMap.third = 2
  item.placements.push({ ...item.placements[0], placementId: 'last', slideKey: 'third' })
  f.save()
  return item
}

test('shared generation finds a compatible layout or fails before submission', async (t) => {
  const f = await httpFixture(t, () => assert.fail('Unexpected API call'))
  const item = shared(f)
  item.placements[1].layoutId = 'image-right'
  f.save()
  await assert.rejects(execute('run', f.args), /compatible facing/)
  item.placements[0].layoutId = item.placements[2].layoutId = 'auto'
  f.save()
  const planned = await execute('plan', f.args)
  assert.deepEqual(
    planned.tasks[0].placements.map((p) => p.layout),
    Array(3).fill('image-right'),
  )
  assert.equal(planned.submissions, 1)
  assert.equal(f.calls.length, 0)
})

test(
  'split the middle placement, retain the other reviews and restore without billing',
  live,
  async (t) => {
    const f = await httpFixture(t, (res, _, i) => send(res, png(1200, 900, i)))
    const item = shared(f)
    await execute('run', f.args)
    await approve(f)
    const original = verifyInputs(boundArgs(f)).rows
    const plan = f.file('split.json')
    f.plan.items.push({
      ...item,
      id: 'night',
      placements: item.placements.splice(1, 1),
      prompt: 'night',
    })
    writeJson(plan, f.plan)
    const args = { ...f.resume, plan, placement: 'boat' }
    await execute('lock', { ...f.resume, task: 'wind' })
    await assert.rejects(execute('diff', args), /Locked image/)
    await execute('unlock', { ...f.resume, task: 'wind' })
    const diff = await execute('diff', args)
    assert.deepEqual(diff.changed, ['boat'])
    assert.deepEqual(diff.reused, ['wind'])
    assert.equal(diff.submissions, 1)
    const r = await execute('resolve', { ...f.resume, only: 'boat', change: diff.change })
    assert.equal(r.pending, 1)
    assert.equal(r.history.length, 1)
    f.resume.out = f.file('night')
    await approve(f)
    const revised = verifyInputs(boundArgs(f, 'night')).rows
    for (const row of original) {
      const other = revised.find((p) => p.placementId === row.placementId)
      if (row.placementId === 'boat') assert.notEqual(row.contentHash, other.contentHash)
      else {
        assert.equal(other.contentHash, row.contentHash)
        assert.equal(other.placementHash, row.placementHash)
      }
    }
    const before = renderShared(f, 'bound'),
      after = renderShared(f, 'night')
    for (const id of ['scene', 'last']) assert.deepEqual(after.get(id), before.get(id))
    assert.notEqual(after.get('boat').media, before.get('boat').media)
    await execute('lock', { ...f.resume, task: 'night' })
    const restore = { ...f.resume, placement: 'boat', history: r.history[0] }
    await assert.rejects(execute('restore', restore), /Locked image/)
    await execute('unlock', { ...f.resume, task: 'night' })
    const back = await execute('restore', restore)
    assert.equal(back.attempts, 2)
    assert.equal(back.status, 'selected')
    assert.equal(back.tasks[0].contentHash, original[0].contentHash)
    assert.equal((await execute('run', { ...f.resume, out: f.file('restored') })).status, 'bound')
    const redo = await execute('restore', { ...restore, history: back.history.at(-1) })
    assert.equal(
      redo.tasks.find((t) => t.id === 'night').contentHash,
      revised.find((p) => p.placementId === 'boat').contentHash,
    )
    assert.equal(redo.attempts, 2)
    assert.equal(f.calls.length, 2)
    writeJson(f.file('run/history-' + restore.history + '.json'), {})
    await assert.rejects(execute('restore', restore), /missing|Changed history/)
  },
)

test(
  'independent candidates support private comparison, explicit switching, locks and rollback',
  live,
  async (t) => {
    const f = await httpFixture(t, (res, _, i) => send(res, png(1200, 900, i)))
    f.plan.items[0].candidateCount = 2
    f.save()
    const r = await execute('run', f.args)
    assert.equal(r.placements, 1)
    assert.equal(r.pending, 2)
    assert.equal(r.storyboard[0].placements.length, 1)
    assert.equal(f.calls.length, 2)
    await execute('review', { ...f.resume, export: f.file('compare') })
    const html = readFileSync(f.file('compare/compare.html'), 'utf8')
    assert.equal(html.match(/<figure>/g).length, 2)
    assert.equal(html.match(/class="window"/g).length, 2)
    assert.ok(html.includes('scene · image-left'))
    const [a, b] = r.tasks
    assert.notEqual(a.candidateId, b.candidateId)
    await assert.rejects(
      execute('select', { ...f.resume, task: 'wind', candidate: b.candidateId }),
      /approved/,
    )
    assert.equal((await approve(f)).status, 'approved')
    await assert.rejects(execute('bind', f.resume), /selected/)
    const pick = (c) => execute('select', { ...f.resume, task: 'wind', candidate: c.candidateId })
    await pick(a)
    await execute('bind', f.resume)
    assert.equal(verifyInputs(boundArgs(f)).rows[0].candidateId, a.candidateId)
    await execute('lock', { ...f.resume, task: 'wind' })
    await assert.rejects(pick(b), /Locked image/)
    await execute('unlock', { ...f.resume, task: 'wind' })
    const switched = await pick(b)
    assert.equal(switched.status, 'selected')
    assert.equal(switched.history.length, 1)
    await execute('bind', { ...f.resume, out: f.file('second') })
    assert.equal(json(f.file('second/image_binding.json')).rows[0].candidateId, b.candidateId)
    const restored = await execute('restore', {
      ...f.resume,
      placement: 'scene',
      history: switched.history[0],
    })
    assert.equal(restored.tasks.find((t) => t.status === 'selected').candidateId, a.candidateId)
    assert.equal(f.calls.length, 2)
  },
)

test(
  'host variants have distinct handoffs and auto-select only the sole approval',
  live,
  async (t) => {
    const f = fixture(t, 'host-native')
    f.plan.items[0].candidateCount = 2
    f.save()
    const r = await execute('run', f.args)
    const [a, b] = json(r.requests).items
    assert.notEqual(a.filename, b.filename)
    await supply(f, png())
    await supply(f, png(1200, 900, 2))
    const review = json(f.file('run/review.json'))
    for (const [i, e] of review.entries.entries())
      Object.assign(e, {
        reviewer: 'human',
        decision: i ? 'approved' : 'rejected',
        observations: 'Check edge',
        rightsBasis: 'Test',
      })
    writeJson(f.file('reviewed.json'), review)
    const result = await execute('run', { ...f.resume, review: f.file('reviewed.json') })
    assert.equal(result.status, 'bound')
    assert.equal(result.attempts, 2)
    assert.equal(verifyInputs(boundArgs(f)).rows[0].candidateId, review.entries[1].candidateId)
  },
)

test('candidate limits and request budgets apply before spending', live, async (t) => {
  const f = await httpFixture(t, (res) => send(res, png()))
  f.plan.items[0].candidateCount = 5
  f.save()
  await assert.rejects(execute('run', f.args), /out of range/)
  f.plan.items[0].candidateCount = 2
  f.config.budget.maxImages = 1
  f.save()
  const result = await execute('run', f.args)
  assert.equal(result.attempts, 1)
  assert.equal(result.tasks[1].status, 'blocked')
  assert.equal(f.calls.length, 1)
})

test(
  'API probe stays offline by default and limits each explicit probe to one attempt',
  live,
  async (t) => {
    for (const type of ['openai-images', 'gemini', 'seedream']) {
      const f = await httpFixture(
        t,
        (res) => {
          if (type === 'gemini')
            res.end(
              JSON.stringify({
                steps: [
                  {
                    type: 'model_output',
                    content: [{ type: 'image', data: png().toString('base64') }],
                  },
                ],
              }),
            )
          else send(res, png())
        },
        type,
      )
      const probe = (name, ...flags) =>
        promisify(execFile)(
          process.execPath,
          [
            'tools/nova-images-probe.mjs',
            '--config',
            f.args.config,
            '--out',
            f.file(name),
            ...flags,
          ],
          { cwd: repoRoot },
        )
      await probe('preview')
      await assert.rejects(probe('uncapped', '--live'), /maxCostUSD/)
      assert.equal(f.calls.length, 0)
      f.config.budget.maxCostUSD = 0.01
      f.config.providers.test.maxMicrosPerRequest = 10000
      f.save()
      const { stdout } = await probe('live', '--live')
      assert.ok(!stdout.includes('only-for-loopback'))
      const evidence = json(f.file('live/probe.json'))
      assert.equal(evidence.status, 'waiting-review')
      assert.equal(evidence.attempts, 1)
      assert.ok(evidence.elapsedMs >= 0)
      assert.equal(evidence.reservationMicros, 10000)
      assert.equal(evidence.contentHash, digest(png()))
      await assert.rejects(probe('live', '--live'), /EEXIST/)
      assert.equal(f.calls.length, 1)
    }
  },
)

test(
  'scoped execution does not submit another planned task and adding a candidate keeps the old approval',
  live,
  async (t) => {
    const f = await httpFixture(t, (res, _, i) => send(res, png(1200, 900, i)))
    double(f, false)
    await execute('plan', f.args)
    const change = async (name) => {
      const plan = f.file(name + '.json')
      writeJson(plan, f.plan)
      const diff = await execute('diff', { ...f.resume, plan, placement: 'scene' })
      assert.equal(diff.submissions, 1)
      return execute('resolve', { ...f.resume, change: diff.change, only: 'scene' })
    }
    f.plan.items[0].prompt = 'new view'
    const first = await change('edit')
    f.resume.out = f.args.out
    assert.equal(first.tasks[1].status, 'planned')
    assert.equal(f.calls.length, 1)
    await execute('resolve', f.resume)
    await approve(f)
    f.plan.items[0].candidateCount = 2
    const added = await change('compare')
    assert.deepEqual(
      added.tasks.map((t) => t.status),
      ['approved', 'validated', 'selected'],
    )
    assert.equal((await approve(f)).status, 'approved')
    assert.equal(f.calls.length, 3)
  },
)

test('a pinned probe rejects changed configuration before the first submission', async (t) => {
  const f = await httpFixture(t, () => assert.fail('unexpected submission'))
  const expected = hash(f.config)
  f.config.providers.test.model = 'changed'
  f.save()
  await assert.rejects(execute('run', f.args, expected), /configuration changed/)
  assert.equal(f.calls.length, 0)
})

test('restoring one placement keeps a later revision of another placement', live, async (t) => {
  const f = await httpFixture(t, (res, _, i) => send(res, png(1200, 900, i)))
  double(f, false)
  await execute('run', f.args)
  const original = await approve(f)
  let last
  for (const i of [0, 1]) {
    const item = f.plan.items[i]
    const placement = item.placements[0].placementId
    item.prompt += ' new'
    const plan = f.file(placement + '.json')
    writeJson(plan, f.plan)
    const diff = await execute('diff', { ...f.resume, plan, placement })
    await execute('resolve', { ...f.resume, change: diff.change, only: placement })
    f.resume.out = f.file('bound-' + i)
    last = await approve(f)
  }
  const args = { ...f.resume, history: last.history[0] }
  await assert.rejects(execute('restore', args), /placement/)
  const back = await execute('restore', { ...args, placement: 'scene' })
  assert.equal(back.tasks[0].versionId, original.tasks[0].versionId)
  assert.equal(back.tasks[1].versionId, last.tasks[1].versionId)
  assert.equal(back.attempts, 4)
  assert.equal((await execute('bind', { ...f.resume, out: f.file('restored') })).status, 'bound')
  assert.equal(f.calls.length, 4)
})

test(
  'split across layouts keeps the original generation and a blocked sibling stays blocked',
  live,
  async (t) => {
    const f = await httpFixture(t, (res, _, i) => {
      if (i === 2) {
        res.writeHead(400)
        res.end()
        return
      }
      send(res, png(1200, 900, i))
    })
    f.config.budget.maxConcurrency = 1
    const item = shared(f)
    item.candidateCount = 2
    f.plan.deckkit = f.content.meta.deckkit = f.lock.deckkit.id = 'editorial-photo'
    const sample = json(skillPath('assets/deckkits/editorial-photo/examples/content.json'))
    f.content.slides = [3, 2, 3].map((i) => sample.slides[i])
    f.content.slides.forEach((s, i) => {
      f.lock.slides[i].type = s.type
      Object.assign(item.placements[i], {
        slideType: s.type,
        layoutId: s.layoutId,
        slotId: 'photo.1',
        fitPolicy: i === 1 ? 'cover' : 'contain',
      })
    })
    f.save()
    const first = await execute('run', f.args)
    assert.equal(first.tasks[1].status, 'blocked')
    await approve(f)
    await execute('select', { ...f.resume, task: item.id, candidate: first.tasks[0].candidateId })
    await execute('bind', f.resume)
    f.plan.items.push({
      ...item,
      id: 'night',
      placements: item.placements.splice(1, 1),
      candidateCount: 1,
      prompt: 'night',
    })
    const plan = f.file('split.json')
    writeJson(plan, f.plan)
    const diff = await execute('diff', { ...f.resume, plan, placement: 'boat' })
    assert.deepEqual(diff.changed, ['boat'])
    const r = await execute('resolve', { ...f.resume, only: 'boat', change: diff.change })
    assert.deepEqual(
      r.tasks.map((t) => t.status),
      ['selected', 'blocked', 'validated'],
    )
    assert.notEqual(r.tasks[0].requestHash, first.tasks[0].requestHash)
    assert.equal(r.tasks[0].versionId, first.tasks[0].versionId)
    f.resume.out = f.file('revised')
    assert.equal((await approve(f)).status, 'bound')
    const rows = verifyInputs(boundArgs(f, 'revised')).rows
    assert.equal(rows[0].requestHash, first.tasks[0].requestHash)
    assert.equal(f.calls.length, 3)
  },
)

test(
  'seedream uses one explicit raster and retains bounded accounting without leaking remote fields',
  live,
  async (t) => {
    const f = await httpFixture(
      t,
      (res) =>
        res.end(
          JSON.stringify({
            data: [{ b64_json: png(1200, 900, 0, 'partial').toString('base64') }],
            usage: {
              generated_images: 1,
              input_images: 0,
              total_tokens: 42,
              detail: 'private',
              input_tokens: -2,
            },
          }),
        ),
      'seedream',
    )
    f.config.providers.test.transparent = true
    Object.assign(f.plan.items[0], { prompt: '海面上的船', background: 'transparent' })
    f.save()
    assert.equal((await execute('run', f.args)).status, 'waiting-review')
    const [call] = f.calls
    assert.equal(call.headers.authorization, 'Bearer only-for-loopback')
    assert.equal(call.path, '/images/generations')
    assert.match(call.body.prompt, /海面上的船/)
    assert.deepEqual(
      { ...call.body, prompt: null },
      {
        prompt: null,
        model: 'mock',
        size: '1200x900',
        response_format: 'b64_json',
        output_format: 'png',
        background: 'transparent',
        sequential_image_generation: 'disabled',
      },
    )
    const [row] = json(f.file('run/image_state.json')).ledger
    assert.deepEqual(row.usage, { generated_images: 1, input_images: 0, total_tokens: 42 })
  },
)
test('auto cannot promote a simulated service or rely on project certification', async (t) => {
  const f = await httpFixture(t, () => assert.fail('unexpected call'), 'seedream')
  Object.assign(f.config, { mode: 'auto', allowedModes: ['api', 'manual'] })
  f.save()
  const info = await execute('doctor', { config: f.args.config })
  assert.equal(info.mode, 'manual')
  assert.equal(info.providers.test.autoEligible, false)
  assert.equal(info.providers.test.verification, 'simulated')
  assert.equal(info.providers.test.model, 'mock')
  assert.ok(!JSON.stringify(info).includes('only-for-loopback'))
  assert.equal((await execute('run', f.args)).status, 'waiting-input')
  f.config.providers.test.verified = true
  f.save()
  await assert.rejects(execute('doctor', { config: f.args.config }), /unexpected field/)
  assert.equal(f.calls.length, 0)
})

test(
  'seedream downloads only from pinned origins without forwarding headers, redirects or signed links',
  live,
  async (t) => {
    for (const mode of [
      'ok',
      'redirect',
      'unauthorized',
      'wrong-mime',
      'oversize',
      'blob',
      'credentials',
    ]) {
      const f = fixture(t, 'api')
      const calls = []
      const server = createServer((req, res) => {
        calls.push({
          method: req.method,
          key: req.headers.authorization,
          path: req.url,
          ledger: json(f.file('run/image_state.json')).ledger[0],
        })
        if (req.method === 'POST') {
          const url =
            mode === 'unauthorized'
              ? 'http://127.0.0.1:1/forbidden'
              : (mode === 'blob' ? 'blob:' : '') +
                origin.replace('://', mode === 'credentials' ? '://user:password@' : '://') +
                '/asset?secret=signed-value'
          res.setHeader('x-request-id', 'download-test')
          res.end(JSON.stringify({ data: [{ url }], usage: { generated_images: 1 } }))
        } else if (mode === 'redirect') {
          res.writeHead(302, { location: origin + '/other' })
          res.end()
        } else {
          res.writeHead(200, { 'content-type': mode === 'wrong-mime' ? 'text/html' : 'image/png' })
          res.end(mode === 'oversize' ? Buffer.alloc(16 * 1024 ** 2 + 1) : png())
        }
      })
      server.listen(0, '127.0.0.1')
      await once(server, 'listening')
      const origin = 'http://127.0.0.1:' + server.address().port
      const env = 'TEST_DOWNLOAD_' + server.address().port
      process.env[env] = 'local-only-secret'
      t.after(() => {
        server.close()
        delete process.env[env]
      })
      const profile = {
        type: 'seedream',
        model: 'mock',
        baseUrl: origin,
        apiKeyEnv: env,
        sizes: [{ width: 1200, height: 900 }],
        downloadOrigins: [origin],
      }
      Object.assign(f.config, { provider: 'test', providers: { test: profile } })
      f.save()
      const result = await execute('run', f.args)
      assert.equal(result.status, mode === 'ok' ? 'waiting-review' : 'blocked', mode)
      await execute('resolve', f.resume)
      assert.equal(calls.length, ['credentials', 'unauthorized', 'blob'].includes(mode) ? 1 : 2)
      assert.equal(calls[1]?.key, undefined)
      if (calls[1]) {
        assert.equal(calls[1].ledger.download, 'pending')
        assert.equal(calls[1].ledger.remoteId, 'download-test')
        assert.equal(calls[1].ledger.usage.generated_images, 1)
      }
      assert.doesNotMatch(
        readFileSync(f.file('run/image_state.json'), 'utf8'),
        /signed-value|local-only-secret/,
      )
      assert.equal(json(f.file('run/image_state.json')).ledger[0].usage.generated_images, 1)
    }
  },
)
test('an explicit quota denial is not retried as a throttle across resume', async (t) => {
  const f = await httpFixture(t, (res) => {
    res.writeHead(429)
    res.end(JSON.stringify({ error: { code: 'insufficient_quota', message: 'do not log' } }))
  })
  f.config.budget.maxConcurrency = 1
  double(f, false)
  const r = await execute('run', f.args)
  assert.equal(r.status, 'blocked')
  await execute('resolve', f.resume)
  assert.equal(f.calls.length, 1)
  assert.doesNotMatch(readFileSync(f.file('run/image_state.json'), 'utf8'), /do not log/)
})
test(
  'reference probe pins size, approval, budget and original bytes before its single follow-up',
  live,
  async (t) => {
    const f = await httpFixture(t, (res, c, i) => send(res, png(1200, 900, i)), 'seedream')
    Object.assign(f.config.providers.test, {
      maxMicrosPerRequest: 5000,
      referencePolicy: { allowReferenceUpload: true, roles: ['style'], maxReferences: 1 },
    })
    f.config.budget.maxCostUSD = 0.005
    f.save()
    const probe = (name, ...flags) =>
      promisify(execFile)(
        process.execPath,
        [
          'tools/nova-images-probe.mjs',
          '--config',
          f.args.config,
          '--out',
          f.file(name),
          '--reference',
          ...flags,
        ],
        { cwd: repoRoot },
      )
    await assert.rejects(probe('wrong', '--size', '1x1'), /configured/)
    await assert.rejects(probe('under', '--live'), /maxCostUSD/)
    assert.equal(f.calls.length, 0)
    f.config.budget.maxCostUSD = 0.01
    f.save()
    const start = (...flags) => probe('two', '--size', '1200x900', '--live', ...flags)
    await start()
    assert.equal(f.calls.length, 1)
    const form = json(f.file('two/images/review.json'))
    const review = f.file('approve.json')
    writeJson(review, form)
    await assert.rejects(start('--review', review), /approval/)
    assert.equal(f.calls.length, 1)
    Object.assign(form.entries[0], {
      reviewer: 'vision',
      decision: 'approved',
      allowReference: true,
      observations: 'Fixture',
      rightsBasis: 'Synthetic',
      continuity: { subject: 'teapot', style: 'orange', action: 'upright' },
    })
    writeJson(review, form)
    await start('--review', review)
    assert.equal(f.calls.length, 2)
    assert.equal(
      f.calls[1].body.image,
      'data:image/png;base64,' + png(1200, 900, 1).toString('base64'),
    )
    const record = json(f.file('two/reference-probe.json'))
    assert.equal(record.attempts, 2)
    assert.equal(record.anchorHash, digest(png(1200, 900, 1)))
    await assert.rejects(start('--review', review), /consumed/)
    assert.equal(f.calls.length, 2)
  },
)

test('empty provider templates remain offline and auto falls through to allowed host handoff', async (t) => {
  const f = fixture(t, 'manual')
  const config = f.file('template.json')
  const report = await execute('doctor', { init: true, config })
  assert.deepEqual(Object.keys(report.providers), ['studio', 'google', 'ark'])
  assert.equal(report.providers.ark.configured, false)
  await assert.rejects(execute('doctor', { init: true, config }), /EEXIST/)
  const template = json(config)
  Object.assign(template, {
    mode: 'auto',
    allowedModes: ['api', 'host-native', 'manual'],
    provider: 'ark',
    allowExternal: true,
  })
  writeJson(config, template)
  assert.equal((await execute('doctor', { config })).mode, 'host-native')
  template.allowExternal = false
  writeJson(config, template)
  assert.equal((await execute('doctor', { config })).mode, 'manual')
})
test('seedream rejects extra images, inconsistent usage and unrequested links without reissuing', async (t) => {
  const b64_json = png().toString('base64')
  for (const reply of [
    { data: [{ b64_json }, { b64_json }] },
    { data: [{ b64_json }], usage: { generated_images: 2 } },
    { data: [{ b64_json, url: 'https://example.invalid/image' }] },
    { data: [{ b64_json, error: { code: 'rejected' } }] },
    { data: [{ url: 'https://example.invalid/image' }] },
  ]) {
    const f = await httpFixture(t, (res) => res.end(JSON.stringify(reply)), 'seedream')
    assert.equal((await execute('run', f.args)).status, 'blocked')
    await execute('resolve', f.resume)
    assert.equal(f.calls.length, 1)
  }
})
