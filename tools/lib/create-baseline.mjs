// Separate a replay of prepared inputs from a timed authoring session. A
// finalized Create summary includes the first invocation's time again.
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'

export function need(test, message) {
  if (!test) throw Error(message)
}
export const nonblank = (s) => typeof s === 'string' && s.trim().length > 0

export function validateProtocol(p) {
  for (const key of [
    'brief',
    'model',
    'fontFingerprint',
    'assetPool',
    'arm',
    'deckkit',
    'fieldDate',
  ])
    need(nonblank(p?.[key]), 'Missing protocol field ' + key)
  need(['express', 'studio'].includes(p.mode), 'Expected express or studio')
  need(['session', 'replay'].includes(p.scope), 'Expected session or replay')
  need(['native', 'photo-search', 'generated', 'mixed'].includes(p.route), 'Unknown asset route')
  need(Number.isInteger(p.pages) && p.pages > 0, 'Expected positive page count')
  need(
    /^\d{4}-\d{2}-\d{2}$/.test(p.fieldDate) &&
      new Date(p.fieldDate).toISOString().slice(0, 10) === p.fieldDate,
    'Invalid field date',
  )
}

export function summarizeAttempt(summary, elapsedMs, exitCode, error) {
  const phases = summary?.phases ?? []
  const duration = (name) =>
    phases.filter((p) => p.name === name).reduce((total, p) => total + p.durationMs, 0)
  const passed =
    exitCode === 0 &&
    summary?.status === 'needs-visual-review' &&
    summary.machineGatesPassed === true
  const failure = summary?.error
  return {
    elapsedMs,
    exitCode,
    passed,
    runnerMs: summary?.performance?.totalMs ?? null,
    patchBuilt: phases.some((p) => p.name === 'build' && p.status === 'passed'),
    built:
      summary?.gates?.some(
        (g) => g.name === 'apply' && g.passed && g.outputExists && g.outputBytes > 0,
      ) ?? false,
    writeMs: duration('apply'),
    renderMs: duration('preview-render'),
    renderCount: phases.filter((p) => p.name === 'preview-render').length,
    ...(passed
      ? {}
      : {
          failedAt:
            failure?.phase === 'runner'
              ? (phases.at(-1)?.name ?? 'runner')
              : (failure?.phase ?? phases.at(-1)?.name ?? 'preflight'),
          reason: failure?.message || error || summary?.status || 'No Create summary',
        }),
  }
}

export function mark(state, at, stage, reason) {
  need(!state.finished, 'Session already closed')
  need(
    [
      'planning',
      'assets',
      'trial',
      'review',
      'retry',
      'intervention',
      'publish',
      'build',
      'stopped',
      'end',
    ].includes(stage),
    'Unknown stage',
  )
  if (['retry', 'intervention'].includes(stage))
    need(nonblank(reason), 'Give a reason for ' + stage)
  const last = state.events.at(-1)
  need(Number.isSafeInteger(at) && at >= (last?.at ?? 0), 'Clock moved backwards')
  state.events.push({ at, stage, ...(reason ? { reason } : {}) })
}

export function sample(state) {
  validateProtocol(state.protocol)
  const { attempts, events, finished, protocol } = state
  need(finished && events.at(-1)?.stage === 'end', 'Finish each session before reporting')
  need(['candidate', 'delivered', 'failed'].includes(finished.outcome), 'Invalid outcome')
  need(
    finished.outcome === 'failed' ? nonblank(finished.reason) : attempts.at(-1)?.passed,
    'Missing failure reason or passing attempt',
  )
  need(
    events.filter((e) => e.stage === 'build').length === attempts.length,
    'Incomplete attempt log',
  )
  for (const attempt of attempts)
    for (const key of ['elapsedMs', 'writeMs', 'renderMs', 'renderCount'])
      need(Number.isFinite(attempt[key]) && attempt[key] >= 0, 'Invalid attempt metric ' + key)
  const stages = {}
  let retryMs = 0,
    retrying = false
  for (let i = 0; i < events.length - 1; i++) {
    const { at, stage } = events[i]
    const ms = events[i + 1].at - at
    need(Number.isSafeInteger(ms) && ms >= 0, 'Invalid stage duration')
    stages[stage] = (stages[stage] ?? 0) + ms
    if (stage === 'retry') retrying = true
    if (retrying) retryMs += ms
    if (stage === 'build') retrying = false
  }
  const total = (key) => attempts.reduce((sum, a) => sum + a[key], 0)
  const replay = protocol.scope === 'replay'
  const elapsedMs = replay ? total('elapsedMs') : events.at(-1).at - events[0].at
  need(!replay || attempts.length === 1, 'A replay measures one Create invocation')
  return {
    id: state.id,
    ...finished,
    elapsedMs,
    attempts,
    patches: attempts.filter((a) => a.patchBuilt).length,
    builds: attempts.filter((a) => a.built).length,
    renders: total('renderCount'),
    writeMs: total('writeMs'),
    renderMs: total('renderMs'),
    ...(replay
      ? {}
      : {
          stages,
          retryMs,
          interventions: events.filter((e) => e.stage === 'intervention').map((e) => e.reason),
          retries: events.filter((e) => e.stage === 'retry').map((e) => e.reason),
        }),
  }
}

function timings(rows) {
  if (!rows.length) return null
  const sorted = [...rows].sort((a, b) => a.elapsedMs - b.elapsedMs)
  const p = (q) => sorted[Math.ceil(sorted.length * q) - 1].elapsedMs
  return { n: rows.length, p50Ms: p(0.5), p90Ms: p(0.9), maxMs: p(1), slowest: sorted.at(-1).id }
}

export function baselineReport(states) {
  const ids = new Set(),
    groups = new Map()
  for (const state of states) {
    need(nonblank(state.id) && !ids.has(state.id), 'Missing or duplicate session ID')
    ids.add(state.id)
    const row = sample(state)
    const key = hash(state.protocol)
    if (!groups.has(key)) groups.set(key, { protocol: state.protocol, samples: [] })
    groups.get(key).samples.push(row)
  }
  return [...groups.values()].map(({ protocol, samples }) => {
    const target = protocol.scope === 'session' ? 'delivered' : 'candidate'
    const successful = samples.filter((s) => s.outcome === target)
    return {
      protocol,
      target,
      successRate: successful.length / samples.length,
      all: timings(samples),
      successful: timings(successful),
      samples,
    }
  })
}
