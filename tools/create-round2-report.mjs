// Join Codex CLI events to the observer's stage boundaries without exporting prompts or logs.
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { verifyRenderContext } from '../pptx-nova/scripts/lib/review/render-context.mjs'
import {
  readBoundVisualEvidence,
  verifyVisualReview,
} from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { projectPages } from '../pptx-nova/scripts/lib/create/express-trial.mjs'
import { baselineReport, need, sample } from './lib/create-baseline.mjs'
import { readZipEntries, readZipEntry } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'

const [root, ...names] = process.argv.slice(2)
need(root, 'Provide the study root and optionally one or more completed sample names')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const sessions = new Set()
const data = names.length
  ? names
  : ['photo', 'ink', 'rag', 'sales'].flatMap((group) => [1, 2, 3].map((i) => group + i))
const states = data.map((name) => read(join(root, name, 'work/measure/session.json')))
const groups = baselineReport(states)
const labels = new Map(states.map((state, i) => [state.id, data[i]]))

function tools(dir, state) {
  const lines = readFileSync(join(dir, 'events.jsonl'), 'utf8').trim().split('\n').filter(Boolean)
  const events = lines.map((line) => {
    const record = JSON.parse(line)
    return { at: record.at, ...JSON.parse(record.line) }
  })
  const threads = events.filter((e) => e.type === 'thread.started')
  const delivered = state.finished.outcome === 'delivered'
  need(threads.length <= 1 && (!delivered || threads[0]?.thread_id), 'Invalid session identity')
  need(!sessions.has(threads[0]?.thread_id), 'Duplicate session')
  if (threads.length) sessions.add(threads[0].thread_id)
  const turns = events.filter((e) => e.type === 'turn.completed')
  need(turns.length <= 1, 'Expected one turn per session')
  const calls = {},
    byStage = {}
  let commands = 0,
    failedCommands = 0
  for (const { at, type, item } of events) {
    if (type === 'item.completed' && item.type === 'command_execution') {
      commands++
      if (item.exit_code !== 0) failedCommands++
    }
    if (type !== 'item.started' || item.type !== 'tool_call') continue
    const stage = state.events.findLast((e) => e.at <= at)?.stage ?? 'unknown'
    byStage[stage] = (byStage[stage] ?? 0) + 1
    calls[item.tool] = (calls[item.tool] ?? 0) + 1
  }
  const exit = read(join(dir, 'exit.json'))
  const turn = turns[0]
  need(!delivered || (exit.code === 0 && turn?.usage), 'Incomplete CLI telemetry for ' + dir)
  const finish = events.findLast(
    (e) =>
      e.type === 'item.completed' &&
      e.item?.type === 'command_execution' &&
      delivered &&
      e.item.exit_code === 0 &&
      e.item.command.includes(' finish --dir') &&
      e.item.aggregated_output?.includes('"elapsedMs"'),
  )
  const measured = finish?.item.aggregated_output.match(
    /"elapsedMs":\s*(\{\s*"review":\s*\d+,\s*"feedback":\s*\d+,\s*"publish":\s*\d+\s*\})/,
  )
  return {
    exit: exit.code,
    signal: exit.signal,
    cliMs: exit.ended - exit.started,
    turnMs: turn ? turn.at - exit.started : null,
    usage: turn?.usage ?? null,
    calls,
    byStage,
    commands,
    failedCommands,
    // Redirected/truncated stdout cannot establish an exact finish split.
    ...(measured
      ? { finishMs: JSON.parse(measured[1]), afterFinishCommandMs: exit.ended - finish.at }
      : {}),
  }
}

// Scope: literal element prefixes emitted by the frozen xdoc writer.
function objects(path) {
  const entries = readZipEntries(path)
  const pages = { charts: [], tables: [], pictures: [], groups: [], morph: [], timing: [] }
  const media = [...entries.keys()].filter((name) => name.startsWith('ppt/media/')).length
  const tags = {
    charts: 'c:chart',
    tables: 'a:tbl',
    pictures: 'p:pic',
    groups: 'p:grpSp',
    morph: 'p159:morph',
    timing: 'p:timing',
  }
  for (const [name, entry] of entries) {
    const match = name.match(/^ppt\/slides\/slide(\d+)\.xml$/)
    if (!match) continue
    const xml = readZipEntry(entry).toString()
    for (const [key, tag] of Object.entries(tags)) {
      if (new RegExp('<' + tag + '[\\s/>]').test(xml)) pages[key].push(Number(match[1]))
    }
  }
  for (const pageList of Object.values(pages)) pageList.sort((a, b) => a - b)
  return { media, ...pages }
}

function evidence(attempt, untilNextBuildMs, protocol) {
  const { run, candidateHash, deckkit, failedAt, elapsedMs, built, passed } = attempt
  const base = {
    deckkit,
    elapsedMs,
    built,
    passed,
    failedAt,
    candidateHash,
    reason: attempt.reason,
    untilNextBuildMs,
  }
  const summaryPath = run && join(run, 'create-run-summary.json')
  if (!summaryPath || !existsSync(summaryPath)) {
    need(!passed, 'Missing summary for passed attempt')
    return base
  }
  const summary = read(summaryPath)
  const { composition, artifacts } = summary
  const delivered = summary.status === 'delivered'
  if (delivered || summary.deliveryReady)
    need(
      delivered &&
        summary.deliveryReady === true &&
        passed &&
        candidateHash &&
        summary.machineGatesPassed === true &&
        summary.review?.completed === true &&
        summary.runDir === run &&
        summary.output === run + '.pptx',
      'Delivery status or path drift',
    )
  if (candidateHash) need(digest(artifacts.candidate) === candidateHash, 'Candidate drift')
  if (delivered) need(digest(summary.output) === candidateHash, 'Output drift')
  let render
  if (artifacts.canonicalManifest && existsSync(artifacts.canonicalManifest)) {
    try {
      const { manifest, binding } = readBoundVisualEvidence(
        artifacts.canonicalManifest,
        artifacts.candidate,
        summary.contrastMode,
      )
      verifyRenderContext(manifest, protocol)
      need(binding.slideCount === protocol.pages, 'Page count drift')
      if (delivered) verifyVisualReview(summary.review.artifact, binding, { mode: 'create' })
      render = { pages: binding.slideCount, decision: manifest.decision.action }
    } catch (error) {
      if (passed) throw error
      render = { error: error.message }
    }
  } else need(!passed, 'Missing canonical evidence for passed attempt')
  const vision = artifacts.vision && existsSync(artifacts.vision) ? read(artifacts.vision) : null
  const choices = composition?.decisions
  return {
    ...base,
    runtime: attempt.runtime,
    render,
    changes: attempt.changes?.changed,
    affected: attempt.revisionQueue?.pages,
    expressFinish: Boolean(
      summary.deliveryReady && summary.review?.artifact?.includes('/express-review-'),
    ),
    status: summary.status,
    vision: vision?.summary.bySeverity,
    ...(candidateHash ? { objects: objects(artifacts.candidate) } : {}),
    forms: composition?.forms,
    structures: composition?.structures,
    sequences: attempt.sequences,
    decisions: choices?.map((d) => [d.readerTask, d.kind, d.evidenceCheck]) ?? null,
  }
}

function trialEvidence(folder, protocol) {
  const audit = join(folder, 'trial-audit')
  const { manifest, binding } = readBoundVisualEvidence(
    join(audit, 'manifest.json'),
    join(folder, 'selection.pptx'),
    'standard',
  )
  verifyRenderContext(manifest, protocol)
  const images = binding.artifacts
    .filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
    .sort((a, b) => a.slide - b.slide)
  need(manifest.policyId === 'pptx-visual-oracle-create/v1', 'Unexpected trial policy')
  return { manifest, binding, images }
}

function scoutEvidence(folder, protocol) {
  const report = read(join(folder, 'scout.json'))
  const { status, previewKit, rendered, decision } = report
  need(
    report.deliveryReady === false && previewKit && typeof rendered === 'boolean',
    'Invalid scout report',
  )
  if (rendered) {
    const { manifest, binding, images } = trialEvidence(folder, protocol)
    need(
      binding.slideCount === 1 &&
        images.length === 1 &&
        realpathSync(report.png) === realpathSync(join(folder, 'trial-audit', images[0].path)) &&
        decision === manifest.decision.action &&
        status === (decision === 'proceed' ? 'preview' : 'review-required'),
      'Scout evidence drift',
    )
  } else {
    need(status === 'preview-unavailable' && !report.png && !decision, 'Invalid failed scout')
  }
  return { status, previewKit, rendered, decision }
}

// Count saved preflight reports separately. A failed input can cost time without
// producing a Create attempt. Local renders never belong to the full-deck counts.
function localTrials(dir, protocol) {
  const work = join(dir, 'work')
  const scouts = []
  const preparations = readdirSync(work, { withFileTypes: true }).flatMap((entry) => {
    if (!entry.isDirectory()) return []
    const folder = join(work, entry.name)
    const path = join(folder, 'preflight.json')
    const audit = join(folder, 'trial-audit')
    const manifestPath = join(audit, 'manifest.json')
    const marker = join(folder, 'trial.json')
    if (existsSync(marker) && read(marker).purpose === 'scout') {
      need(!existsSync(path), 'Conflicting scout and preparation reports')
      scouts.push({ name: entry.name, ...scoutEvidence(folder, protocol) })
      return []
    }
    if (!existsSync(path)) {
      need(!existsSync(manifestPath), 'Missing local trial preflight in ' + folder)
      return []
    }
    const { status, errors, preview, sampledPages, copyChecks } = read(path)
    if (!preview)
      need(
        status !== 'review-required' && !existsSync(manifestPath),
        'Missing local trial preview in ' + folder,
      )
    const localPages = preview?.pages.map((p) => p.page)
    if (sampledPages !== undefined)
      need(isDeepStrictEqual(sampledPages, localPages ?? []), 'Auto trial selection drift')
    if (preview) {
      const { manifest, binding, images } = trialEvidence(folder, protocol)
      need(
        binding.slideCount === localPages.length &&
          images.length === localPages.length &&
          images.every(
            (image, i) =>
              realpathSync(preview.pages[i].png) === realpathSync(join(audit, image.path)),
          ) &&
          localPages.length < protocol.pages &&
          localPages.every(
            (p, i) => Number.isInteger(p) && p > (localPages[i - 1] ?? 0) && p <= protocol.pages,
          ) &&
          isDeepStrictEqual(
            preview.findings.map((f) => [f.page, f.kind]),
            manifest.findings.map((f) => [localPages[f.slide - 1], f.kind]),
          ) &&
          preview.decision === manifest.decision.action &&
          status === (preview.decision === 'proceed' ? 'prepared' : 'review-required'),
        'Local trial evidence drift',
      )
      const selection = projectPages(
        read(join(folder, 'static.patch.json')),
        protocol.pages,
        localPages.join(','),
      )
      need(
        isDeepStrictEqual(selection.patch, read(join(folder, 'selection.patch.json'))),
        'Local trial patch drift',
      )
    }
    return [
      {
        name: entry.name,
        status,
        errors: errors?.length,
        copyChecks: copyChecks?.map(({ page, kind }) => ({ page, kind })),
        sampledPages,
        localPages,
        flaggedPages: preview && [...new Set(preview.findings.map((f) => f.page))],
        decision: preview?.decision,
      },
    ]
  })
  return { preparations, scouts }
}

function row(state) {
  const name = labels.get(state.id)
  const dir = resolve(root, name)
  const { commit, cli, xdoc, workflow } = read(join(dir, 'launch.json'))
  const starts = state.events.filter((e) => e.stage === 'build')
  const {
    outcome,
    failedAt,
    reason,
    stoppedAt,
    elapsedMs,
    stages,
    patches,
    builds,
    renders,
    writeMs,
    renderMs,
    retryMs,
    interventions,
    retries,
    attempts,
  } = sample(state)
  need(Object.values(stages).reduce((a, b) => a + b, 0) === elapsedMs, 'Stage time mismatch')
  const results = attempts.map((attempt, i) =>
    evidence(attempt, starts[i + 1] ? starts[i + 1].at - starts[i].at : null, state.protocol),
  )
  if (outcome === 'delivered') need(results.at(-1).status === 'delivered', 'Delivery status drift')
  return {
    name,
    workflow,
    ...localTrials(dir, state.protocol),
    beforeFirstBuildMs: starts.length ? starts[0].at - state.events[0].at : null,
    commit,
    cli,
    xdoc,
    outcome,
    failedAt,
    reason,
    stoppedAt,
    elapsedMs,
    stages,
    patches,
    builds,
    renders,
    writeMs,
    renderMs,
    retryMs,
    interventions: interventions.length,
    retries,
    ...tools(dir, state),
    attempts: results,
  }
}

const rows = states.map(row)
const summary = groups.map(({ protocol, successRate, all, successful }) => {
  for (const stats of [all, successful]) if (stats) stats.slowest = labels.get(stats.slowest)
  return { protocol, successRate, all, successful }
})
console.log(JSON.stringify({ summary, rows }, null, 2))
