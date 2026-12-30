import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  baselineReport,
  mark,
  sample,
  summarizeAttempt,
  validateProtocol,
} from '../../lib/create-baseline.mjs'
import { dispatch, brief } from '../fixtures/create-decisions.mjs'
import { runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'

const protocol = {
  brief,
  arm: 'B',
  route: 'native',
  scope: 'session',
  deckkit: 'editorial-photo',
  mode: 'express',
  pages: 6,
  fieldDate: '2026-12-28',
  model: 'fixture',
  fontFingerprint: 'fixture-fonts',
  assetPool: 'none',
}
const attempt = summarizeAttempt(
  {
    status: 'needs-visual-review',
    machineGatesPassed: true,
    gates: [{ name: 'apply', passed: true, outputExists: true, outputBytes: 1200 }],
    performance: { totalMs: 280 },
    phases: [
      { name: 'build', status: 'passed', durationMs: 55 },
      { name: 'apply', durationMs: 50 },
      { name: 'preview-render', durationMs: 125 },
    ],
  },
  300,
  0,
)
function session(id, end = 1000) {
  const trial = { id, protocol: { ...protocol }, events: [], attempts: [attempt] }
  for (const [at, stage] of [
    [0, 'planning'],
    [50, 'assets'],
    [70, 'trial'],
    [100, 'build'],
    [400, 'review'],
    [end, 'end'],
  ])
    mark(trial, at, stage)
  trial.finished = { outcome: 'delivered' }
  return trial
}

test('round-two reporting rejects inconsistent delivery flags before counting a success', () => {
  const root = mkdtempSync(join(tmpdir(), 'create-report-'))
  const folder = join(root, 'sales1')
  const measure = join(folder, 'work', 'measure')
  const run = join(measure, 'attempt-1')
  mkdirSync(run, { recursive: true })
  const state = session('stale')
  state.attempts = [{ ...attempt, run, candidateHash: '0'.repeat(64) }]
  writeJson(join(measure, 'session.json'), state)
  writeJson(join(folder, 'launch.json'), {})
  writeJson(join(run, 'create-run-summary.json'), {
    status: 'delivered',
    deliveryReady: false,
    machineGatesPassed: true,
    review: { completed: true },
    runDir: run,
    output: run + '.pptx',
  })
  const result = runNodeStatus(['tools/create-round2-report.mjs', root, 'sales1'], 1)
  assert.match(result.stderr, /Delivery status or path drift/)
})

function reportFixture() {
  const root = mkdtempSync(join(tmpdir(), 'create-auto-report-'))
  const folder = join(root, 'sales1')
  const measure = join(folder, 'work', 'measure')
  const prep = join(folder, 'work', 'prep1')
  mkdirSync(measure, { recursive: true })
  mkdirSync(prep)
  const state = session('auto')
  state.events = state.events.filter((e) => !['build', 'review'].includes(e.stage))
  state.attempts = []
  state.finished = { outcome: 'failed', reason: 'Stopped after preparation' }
  writeJson(join(measure, 'session.json'), state)
  writeJson(join(folder, 'launch.json'), {})
  writeFileSync(join(folder, 'events.jsonl'), JSON.stringify({ at: 0, line: '{}' }) + '\n')
  writeJson(join(folder, 'exit.json'), { started: 0, ended: 1000, code: 1 })
  const args = ['tools/create-round2-report.mjs', root, 'sales1']
  return { prep, args, work: join(folder, 'work') }
}

test('round-two reporting separates empty auto samples from missing trial evidence', () => {
  const { prep, args } = reportFixture()
  const path = join(prep, 'preflight.json')
  const hint = { page: 3, kind: 'short-last-line' }
  writeJson(path, { status: 'prepared', sampledPages: [], copyChecks: [{ ...hint, name: 'Body' }] })
  const [row] = JSON.parse(runNode(args).stdout).rows
  assert.deepEqual(row.preparations[0].sampledPages, [])
  assert.deepEqual(row.preparations[0].copyChecks, [hint])
  assert.equal(row.renders, 0)
  writeJson(path, { status: 'prepared', sampledPages: [2] })
  assert.match(runNodeStatus(args, 1).stderr, /Auto trial selection drift/)
  writeJson(path, { status: 'review-required' })
  assert.match(runNodeStatus(args, 1).stderr, /Missing local trial preview/)
  writeJson(path, { status: 'prepared', sampledPages: [] })
  mkdirSync(join(prep, 'trial-audit'))
  writeJson(join(prep, 'trial-audit', 'manifest.json'), {})
  assert.match(runNodeStatus(args, 1).stderr, /Missing local trial preview/)
  renameSync(path, join(prep, 'saved-preflight.json'))
  assert.match(runNodeStatus(args, 1).stderr, /Missing local trial preflight/)
})

test('round-two reporting separates a failed scout from full builds and preflights', () => {
  const { args, work } = reportFixture()
  const scout = join(work, 'scout1')
  mkdirSync(scout)
  writeJson(join(scout, 'trial.json'), { purpose: 'scout', deliveryReady: false })
  const report = {
    status: 'preview-unavailable',
    previewKit: 'cartesian',
    rendered: false,
    deliveryReady: false,
  }
  writeJson(join(scout, 'scout.json'), report)
  const [row] = JSON.parse(runNode(args).stdout).rows
  assert.equal(row.renders, 0)
  assert.deepEqual(row.preparations, [])
  assert.equal(row.scouts[0].status, report.status)
  writeJson(join(scout, 'scout.json'), { ...report, rendered: true })
  assert.match(runNodeStatus(args, 1).stderr, /manifest.json/)
})

test(
  'round-two reporting verifies a real scout PNG independently of preflight',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const { args, work } = reportFixture()
    const scout = join(work, 'scout1')
    const result = runNode(
      [
        skillPath('scripts/cli/create/express.mjs'),
        'scout',
        '--brief',
        '交接时，收件地址不符怎么办？',
        '--trace',
        '抵达→核对→相符交付',
        '--branch',
        '核对→地址不符→暂留→通知发件人',
        '--dir',
        scout,
        '--xdoc-bin',
        process.env.XDOC_TEST_BIN,
      ],
      { env: { ...process.env, XDOC_FIELD_DATE: protocol.fieldDate } },
    )
    const report = JSON.parse(result.stdout)
    assert.equal(report.rendered, true, result.stdout)
    const [row] = JSON.parse(runNode(args).stdout).rows
    assert.equal(row.scouts[0].decision, report.decision)
    assert.equal(row.renders, 0)
    assert.deepEqual(row.preparations, [])
    writeFileSync(report.png, 'stale')
    runNodeStatus(args, 1)
  },
)

test('session clock includes failed attempts and retries without counting rendering twice', () => {
  const state = session('review')
  delete state.finished
  state.events.pop()
  mark(state, 450, 'intervention', 'Review the data units')
  mark(state, 480, 'retry', 'Replace estimates with explicit rows')
  mark(state, 520, 'build')
  mark(state, 820, 'review')
  mark(state, 900, 'end')
  state.attempts.push(attempt)
  state.finished = { outcome: 'delivered' }
  const row = sample(state)
  assert.deepEqual(row.stages, {
    planning: 50,
    assets: 20,
    trial: 30,
    build: 600,
    review: 130,
    retry: 40,
    intervention: 30,
  })
  assert.deepEqual(row.interventions, ['Review the data units'])
  assert.deepEqual(
    [row.elapsedMs, row.retryMs, row.writeMs, row.renderMs, row.renders, row.builds],
    [900, 340, 100, 250, 2, 2],
  )
  assert.throws(() => mark(state, 1000, 'trial'), /closed/)
})

test('reports keep failures and candidates in the denominator and split every frozen condition', () => {
  const stopped = session('stopped')
  stopped.events = [
    { at: 0, stage: 'planning' },
    { at: 5000, stage: 'end' },
  ]
  stopped.attempts = []
  stopped.finished = { outcome: 'failed', failedAt: 'planning', reason: 'Incomplete data' }
  const candidate = session('awaiting', 1900)
  candidate.finished = { outcome: 'candidate' }
  const cases = [stopped, candidate, session('slow', 2000), session('fast')]
  const [report] = baselineReport(cases)
  assert.equal(report.successRate, 0.5)
  assert.deepEqual(report.all, { n: 4, p50Ms: 1900, p90Ms: 5000, maxMs: 5000, slowest: 'stopped' })
  assert.equal(report.successful.n, 2)
  assert.equal(report.samples[0].reason, 'Incomplete data')
  assert.equal(baselineReport([stopped])[0].successful, null)
  assert.throws(() => baselineReport([...cases, candidate]), /duplicate/)
  for (const [key, value] of Object.entries({
    fieldDate: '2026-12-27',
    fontFingerprint: 'alt',
    xdoc: 'test',
    arm: 'A',
    model: 'alt',
    mode: 'studio',
    assetPool: 'new',
    route: 'generated',
    brief: 'another task',
    deckkit: 'other',
  })) {
    const changed = session('changed')
    changed.protocol[key] = value
    assert.equal(baselineReport([...cases, changed]).length, 2)
  }
  candidate.protocol.scope = 'replay'
  assert.equal(sample(candidate).elapsedMs, 300)
  assert.equal(sample(candidate).stages, undefined)
  assert.equal(baselineReport([candidate])[0].successRate, 1)
})

test('bad clocks, invalid conditions and incomplete traces are rejected', () => {
  const failed = summarizeAttempt(
    {
      phases: [{ name: 'build', status: 'passed', durationMs: 45 }],
      error: { phase: 'check-lock' },
    },
    50,
    1,
  )
  assert.equal(failed.patchBuilt, true)
  assert.equal(failed.built, false)
  assert.throws(() => validateProtocol({ ...protocol, fieldDate: '2026-02-30' }), /field date/)
  assert.throws(() => validateProtocol({ ...protocol, model: '' }), /model/)
  const state = session('x')
  state.events[2].at = 3
  assert.throws(() => sample(state), /duration/)
  delete state.finished
  assert.throws(() => mark(state, 999, 'planning'), /backwards/)
  assert.throws(() => mark(state, 1100, 'retry'), /reason/)
  assert.throws(() => baselineReport([state]), /Finish/)
  assert.equal(summarizeAttempt(null, 10, 1, 'preflight error').reason, 'preflight error')
  assert.equal(
    summarizeAttempt(
      {
        phases: [{ name: 'preview-render', durationMs: 12 }],
        error: { phase: 'runner', message: 'blocked' },
      },
      20,
      1,
    ).failedAt,
    'preview-render',
  )
})

test(
  'live baseline retains a failed preflight and retries into an undelivered candidate',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'create-clock-')),
      run = join(dir, 'study')
    const p = join(dir, 'protocol.json'),
      c = join(dir, 'content.json'),
      l = join(dir, 'lock.json')
    const { content, lock } = dispatch('B')
    writeJson(p, protocol)
    writeJson(c, content)
    writeJson(l, { ...lock, visualPlanSha256: 'stale' })
    const call = (action, ...args) => ['tools/create-baseline.mjs', action, run, ...args]
    runNode(call('start', p))
    runNodeStatus(call('start', p), 1)
    runNodeStatus(call('build', c, l), 1)
    assert.match(runNodeStatus(call('build', c, l), 1).stderr, /retry/)
    runNode(call('mark', 'retry', 'reconcile outline digest'))
    writeJson(l, lock)
    runNode(call('build', c, l))
    runNode(call('finish'))
    const [result] = JSON.parse(runNode(call('report')).stdout)
    assert.equal(result.successRate, 0)
    const [row] = result.samples
    assert.equal(row.outcome, 'candidate')
    assert.equal(row.attempts[0].failedAt, 'preflight')
    assert.match(row.attempts[0].reason, /Outline changed/)
    assert.equal(row.builds, 1)
    assert.equal(row.renders, 1)
    assert.equal(row.attempts[1].passed, true)
    assert.deepEqual(row.attempts[1].sequences, [
      [1, 2, 3],
      [4, 5, 6],
    ])
    assert.equal(JSON.parse(readFileSync(join(run, 'session.json'))).attempts.length, 2)
  },
)

test('observer refuses a different runtime even when the version text agrees', () => {
  const dir = mkdtempSync(join(tmpdir(), 'create-drift-'))
  const file = (name) => join(dir, name)
  const call = (action, ...args) => ['tools/create-baseline.mjs', action, file('run'), ...args]
  const env = { ...process.env, XDOC_TEST_BIN: process.execPath }
  writeJson(file('protocol.json'), { ...protocol, xdocSha256: '0'.repeat(64) })
  const { lock, content } = dispatch('B')
  writeJson(file('content.json'), content)
  writeJson(file('lock.json'), lock)
  runNode(call('start', file('protocol.json')), { env })
  const failure = runNodeStatus(call('build', file('content.json'), file('lock.json')), 1, { env })
  assert.match(failure.stderr, /Runtime drift/)
  assert.equal(
    JSON.parse(readFileSync(file('run/session.json'))).attempts[0].failedAt,
    'observer-preflight',
  )
})

test('replays retain observer failures and explicit interruption instead of dropping samples', () => {
  const root = mkdtempSync(join(tmpdir(), 'replay-check-'))
  const p = join(root, 'protocol.json')
  writeJson(p, { ...protocol, scope: 'replay' })
  const run = join(root, 'missing'),
    interrupted = join(root, 'interrupted')
  const call = (action, folder, ...args) => ['tools/create-baseline.mjs', action, folder, ...args]
  // Only the version probe is needed for these pre-spawn failures.
  const env = { ...process.env, XDOC_TEST_BIN: process.execPath, PATH: '' }
  runNodeStatus(call('start', run, p), 1, {
    env: { ...env, XDOC_TEST_BIN: join(root, 'unavailable') },
  })
  runNode(call('start', run, p), { env })
  runNodeStatus(call('build', run, 'missing-content', join(root, 'missing-lock')), 1, { env })
  runNode(call('finish', run), { env })
  runNode(call('start', interrupted, p), { env })
  const file = join(interrupted, 'session.json')
  const state = JSON.parse(readFileSync(file))
  assert.equal(state.protocol.xdoc, process.version)
  mark(state, Date.now(), 'build')
  writeJson(file, state)
  runNodeStatus(call('finish', interrupted), 1, { env })
  runNode(call('finish', interrupted, 'Interrupted by operator'), { env })
  const [group] = JSON.parse(runNode(call('report', run, interrupted), { env }).stdout)
  assert.equal(group.all.n, 2)
  assert.equal(group.successRate, 0)
  assert.deepEqual(
    group.samples.map((s) => s.failedAt),
    ['observer-preflight', 'build'],
  )
  assert.match(group.samples[0].reason, /missing-lock/)
  assert.equal(group.samples[1].reason, 'Interrupted by operator')
})
