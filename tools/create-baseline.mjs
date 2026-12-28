// Developer-side observer. Never finalizes a candidate or writes a review.
import { randomUUID } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { cliPath } from '../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { parseArgs } from 'node:util'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  baselineReport,
  mark,
  need,
  nonblank,
  summarizeAttempt,
  validateProtocol,
} from './lib/create-baseline.mjs'

const usage = `node tools/create-baseline.mjs
  start DIR protocol.json
  mark DIR planning|assets|trial|review|retry|intervention|publish [reason]
  build DIR content.json deck_lock.json [--assets PATH] [--choreography PATH] [--proof-source PATH]
  finish DIR [failure reason]
  report DIR [DIR...]`
const runner = cliPath('create/run.mjs')
const xdoc = process.env.XDOC_TEST_BIN || 'xdoc'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const runtime = () => execFileSync(xdoc, ['--version'], { encoding: 'utf8' }).trim()
const print = (obj) => console.log(JSON.stringify(obj, null, 2))

function prepareBuild(protocol, content, lock, values) {
  const locked = read(lock)
  const kit = locked.deckkit?.id
  const inputs = { content: fileSha256(content), lock: fileSha256(lock), assets: null }
  const extra = Object.entries(values).flatMap(([key, file]) => {
    inputs[key] = fileSha256(file)
    return ['--' + key, resolve(file)]
  })
  if (locked.outlinePath && !locked.outline)
    inputs.outline = fileSha256(resolve(lock, '..', locked.outlinePath))
  if (protocol.scope === 'replay') protocol.inputs = inputs
  if (protocol.xdocSha256)
    need(
      isAbsolute(xdoc) && fileSha256(xdoc) === protocol.xdocSha256,
      'Runtime drift: restore the pinned XDOC_TEST_BIN before building',
    )
  const version = runtime()
  need(
    version === protocol.xdoc && process.version === protocol.node,
    `Runtime drift: expected ${protocol.xdoc} / ${protocol.node}, got ${version} / ${process.version}`,
  )
  need(
    locked.mode === protocol.mode &&
      nonblank(kit) &&
      (protocol.deckkit === 'auto' || kit === protocol.deckkit) &&
      read(content).slides.length === protocol.pages,
    'Mode, kit or page count drift',
  )
  return { kit, inputs, extra }
}

function main([action, dir, ...args]) {
  if (action === '--help') return console.log(usage)
  need(dir, usage)
  if (action === 'report')
    return print(baselineReport([dir, ...args].map((d) => read(join(d, 'session.json')))))
  const root = resolve(dir),
    path = join(root, 'session.json')
  const save = (state) => writeFileSync(path, JSON.stringify(state, null, 2) + '\n')
  if (action === 'start') {
    need(args.length === 1, usage)
    const protocol = read(args[0])
    validateProtocol(protocol)
    const state = {
      id: randomUUID(),
      protocol: {
        ...protocol,
        node: process.version,
        platform: process.platform + '-' + process.arch,
        xdoc: runtime(),
      },
      events: [],
      attempts: [],
    }
    mark(state, Date.now(), 'planning')
    mkdirSync(root)
    save(state)
    return
  }
  const state = read(path)
  const { protocol, attempts, events } = state
  const replay = protocol.scope === 'replay'
  need(!state.finished, 'Session already closed')
  if (events.at(-1).stage === 'build') {
    need(
      action === 'finish' && nonblank(args.join(' ')),
      'Build still open. To close an interrupted build, finish with a reason.',
    )
    attempts.push({
      ...summarizeAttempt(null, Date.now() - events.at(-1).at, null, args.join(' ')),
      failedAt: 'build',
    })
  }
  if (action === 'mark') {
    need(!replay && args.length && !['build', 'stopped', 'end'].includes(args[0]), usage)
    mark(state, Date.now(), args[0], args.slice(1).join(' '))
  } else if (action === 'build') {
    need(args.length >= 2, usage)
    const { values } = parseArgs({
      args: args.slice(2),
      options: {
        assets: { type: 'string' },
        choreography: { type: 'string' },
        'proof-source': { type: 'string' },
      },
    })
    const lastBuild = events.findLastIndex((e) => e.stage === 'build')
    if (attempts.length)
      need(
        !replay && events.slice(lastBuild + 1).some((e) => e.stage === 'retry'),
        'Mark retry with a reason before rebuilding a session',
      )
    const [content, lock] = args.slice(0, 2).map((a) => resolve(a))
    const run = join(root, 'attempt-' + (attempts.length + 1))
    need(!existsSync(run), 'Use a fresh attempt directory')
    const checking = Date.now()
    let prepared
    try {
      prepared = prepareBuild(protocol, content, lock, values)
    } catch (error) {
      const end = Date.now()
      mark(state, checking, 'build')
      attempts.push({
        ...summarizeAttempt(null, end - checking, null, error.message),
        failedAt: 'observer-preflight',
      })
      mark(state, end, 'stopped')
      save(state)
      throw error
    }
    const { kit, inputs, extra } = prepared
    const previous =
      !replay &&
      protocol.mode === 'express' &&
      attempts.findLast((a) => a.run && existsSync(join(a.run, 'visual-evidence/manifest.json')))
    if (previous) extra.push('--compare-run', previous.run)
    const start = Date.now()
    mark(state, start, 'build')
    save(state)
    const result = spawnSync(
      process.execPath,
      [
        runner,
        '--xdoc-bin',
        xdoc,
        '--deckkit',
        kit,
        '--content',
        content,
        '--lock',
        lock,
        '--run-dir',
        run,
        '--output',
        run + '.pptx',
        ...extra,
        '--progress',
        'off',
        '--json-full',
      ],
      {
        env: { ...process.env, XDOC_FIELD_DATE: protocol.fieldDate },
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    )
    const end = Date.now()
    const file = join(run, 'create-run-summary.json')
    let summary
    try {
      summary = existsSync(file) ? read(file) : JSON.parse(result.stdout)
    } catch {
      /* keep process errors below */
    }
    const attempt = summarizeAttempt(
      summary,
      end - start,
      result.status,
      result.error?.message || result.stderr?.trim(),
    )
    attempts.push({
      ...attempt,
      run,
      inputs,
      deckkit: kit,
      runtime: { node: process.version, xdoc: protocol.xdoc },
      ...(summary?.review?.changes ? { changes: summary.review.changes } : {}),
      ...(summary?.revisionQueue ? { revisionQueue: summary.revisionQueue } : {}),
      ...(summary?.review?.worksheet ? { worksheet: summary.review.worksheet } : {}),
      structures: summary?.composition?.structures,
      sequences: summary?.composition?.prompts
        .filter((p) => p.requiresSequenceReview)
        .map((p) => p.slides),
      ...(attempt.passed ? { candidateHash: fileSha256(join(run, 'candidate.pptx')) } : {}),
    })
    mark(state, end, attempt.passed ? 'review' : 'stopped')
    print(attempts.at(-1))
    if (!attempt.passed) process.exitCode = 1
  } else if (action === 'finish') {
    const last = attempts.at(-1)
    const reason = args.join(' ')
    const stage = events.at(-1).stage
    need(last || (!replay && nonblank(reason)), 'Record the reason for stopping before Create')
    let finished
    if (reason || !last?.passed) {
      finished = {
        outcome: 'failed',
        failedAt: stage === 'stopped' || !reason ? last.failedAt : stage,
        reason: reason || last.reason,
      }
    } else {
      const summary = read(join(last.run, 'create-run-summary.json'))
      const delivered = summary.deliveryReady === true && summary.status === 'delivered'
      need(
        summary.runDir === last.run &&
          fileSha256(summary.artifacts.candidate) === last.candidateHash,
        'Create candidate changed',
      )
      if (delivered)
        need(fileSha256(summary.output) === last.candidateHash, 'Delivered file changed')
      need(!replay || !delivered, 'Replays stop at the candidate')
      finished = delivered ? { outcome: 'delivered' } : { outcome: 'candidate', stoppedAt: stage }
    }
    mark(state, Date.now(), 'end')
    state.finished = finished
  } else throw Error(usage)
  save(state)
}
try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
