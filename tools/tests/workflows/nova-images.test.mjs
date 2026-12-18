import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { existsSync, readFileSync, writeFileSync, symlinkSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, skillPath, runNodeStatus } from '../helpers/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { verifyInputs, verifyPictures } from '../../../pptx-nova/scripts/lib/images/binding.mjs'
import { version, json, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { routeFor } from '../../../pptx-nova/scripts/lib/images/providers.mjs'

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
function boundArgs(f) {
  return {
    lock: f.file('bound/deck_lock.json'),
    content: f.file('bound/content.json'),
    assets: f.file('bound/assets_manifest.json'),
    imageBinding: f.file('bound/image_binding.json'),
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
    const blueArgs = Object.fromEntries(
      Object.entries(boundArgs(f)).map(([k, path]) => [k, path.replace('/bound/', '/blue/')]),
    )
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
