// At most one paid submission per invocation. A reference requires a separate reviewed step.
import { parseArgs } from 'node:util'
import { join, resolve } from 'node:path'
import { mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { configure, routeFor } from '../pptx-nova/scripts/lib/images/providers.mjs'
import { execute } from '../pptx-nova/scripts/lib/images/workflow.mjs'
import {
  ensure,
  hash,
  json,
  save,
  version,
  required,
} from '../pptx-nova/scripts/lib/images/common.mjs'
import { cartesianImageContent } from './tests/helpers/asset-fixtures.mjs'

async function probe() {
  const { values: a } = parseArgs({
    options: {
      config: { type: 'string' },
      out: { type: 'string' },
      live: { type: 'boolean' },
      transparent: { type: 'boolean' },
      size: { type: 'string' },
      reference: { type: 'boolean' },
      review: { type: 'string' },
    },
  })
  const config = resolve(required(a.config, '--config'))
  const dir = resolve(required(a.out, '--out'))
  const initial = configure(config)
  const route = routeFor(initial)
  const runStep = (cmd, args) => execute(cmd, { ...args, config }, hash(initial))
  ensure(initial.mode === 'api' && route.mode === 'api', 'An explicit API route is required')
  const doctor = await runStep('doctor')
  ensure(doctor.status === 'checked', 'Missing xdoc image capabilities')
  const runtime = spawnSync('xdoc', ['--version'], { encoding: 'utf8', timeout: 10000 })
  ensure(runtime.status === 0, 'Cannot identify xdoc runtime')
  const resume = !!a.review
  ensure(!resume || (a.reference && a.live), 'Use --review with --reference --live')
  const size = a.size && route.sizes.find((s) => s.width + 'x' + s.height === a.size)
  ensure(a.size === undefined || size, 'Choose a configured --size WIDTHxHEIGHT')
  const limit = a.reference ? 2 : 1
  const content = cartesianImageContent()
  const type = content.slides[0].type
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: 'Private adapter check',
    artDirection: { mode: 'read' },
    outlinePath: 'outline.json',
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    slides: [{ type, title: 'Concept', purpose: 'Image check', rhythm: 'dense' }],
  }
  const plan = {
    schemaVersion: version('plan'),
    deckkit: 'cartesian',
    style: { preset: 'material-render' },
    budget: { maxImages: limit, maxRequests: limit, maxConcurrency: 1, maxRetriesPerImage: 0 },
    items: [
      {
        id: 'probe',
        priority: 'required',
        purpose: 'Check a single synthetic object',
        sourcePolicy: 'generate',
        prompt: 'A single orange ceramic teapot with the handle and spout fully visible.',
        requestRatio: size ? (size.ratio ?? size.width + ':' + size.height) : '4:3',
        ...(a.transparent ? { background: 'transparent' } : {}),
        placements: [
          {
            placementId: 'probe',
            slideKey: 'sample',
            slideType: type,
            slotId: 'image.editorial',
            layoutId: 'image-left',
            fitPolicy: 'contain',
            maxEmptyFraction: 0.85,
          },
        ],
      },
    ],
  }
  if (a.reference) {
    const second = structuredClone(plan.items[0])
    second.id = 'variation'
    second.prompt = 'A side view of the same ceramic teapot, with its lid next to it.'
    second.references = [{ taskId: 'probe', role: 'style' }]
    Object.assign(second.placements[0], { slideKey: 'second', placementId: 'variation' })
    plan.slideMap = { sample: 0, second: 1 }
    plan.items.push(second)
    lock.slides.push(structuredClone(lock.slides[0]))
    content.slides.push(structuredClone(content.slides[0]))
  }
  if (!resume) mkdirSync(dir, { mode: 0o700 })
  const run = join(dir, 'images')
  const args = { 'run-dir': run }
  for (const [key, value] of Object.entries({ lock, plan, content })) {
    args[key] = join(dir, key + '.json')
    if (resume) ensure(hash(json(args[key])) === hash(value), 'Probe inputs changed')
    else save(dir, key + '.json', value)
  }
  const preflight = await runStep(resume ? 'status' : 'plan', args)
  const state = () => json(join(run, 'image_state.json'))
  const index = resume ? 1 : 0
  const current = state()
  const request = current.tasks[index].request
  if (size)
    ensure(
      hash(request.size) === hash(size),
      'Requested size not selected; isolate it in the provider configuration',
    )
  if (resume) {
    const first = json(join(dir, 'probe.json'))
    ensure(
      first.status === 'waiting-review' &&
        first.attempts === 1 &&
        first.xdoc === runtime.stdout.trim() &&
        first.snapshot === preflight.snapshot &&
        current.ledger.length === 1 &&
        current.tasks[0].status === 'validated' &&
        first.contentHash === current.tasks[0].candidate?.contentHash,
      'Stale or already consumed anchor probe',
    )
    const entries = json(a.review).entries
    ensure(
      entries?.length === 1 &&
        entries[0].taskId === 'probe' &&
        entries[0].decision === 'approved' &&
        entries[0].allowReference === true,
      'Explicit reference approval required',
    )
  }
  const price = route.maxMicrosPerRequest
  const cap = route.budget.maxCostUSD
  const withinStrictBudget =
    cap !== undefined &&
    Number.isSafeInteger(price) &&
    price > 0 &&
    limit * price <= Math.round(cap * 1e6)
  const report = {
    schemaVersion: 'nova-image-probe/v1',
    date: new Date().toISOString(),
    xdoc: runtime.stdout.trim(),
    formats: doctor.imageCapabilities,
    provider: route.type,
    snapshot: preflight.snapshot,
    capabilityId: doctor.providers[initial.provider].capabilityId,
    reference: !!a.reference,
    stage: resume ? 'reference' : 'generation',
    maxAttempts: limit,
    anchorHash: resume ? current.tasks[0].candidate.contentHash : undefined,
    model: route.model,
    endpointOrigin: new URL(route.baseUrl).origin,
    protocol: request.protocol,
    requestHash: preflight.tasks[index].requestHash,
    size: request.size,
    format: request.format,
    background: request.background,
    credentialsPresent: doctor.credentialsPresent,
    withinStrictBudget,
    estimatedMaxMicros: preflight.estimatedMaxMicros,
    attempts: current.ledger.length,
    status: 'preflight',
    visualReview: 'not-performed',
  }
  const output = resume ? 'reference-probe.json' : 'probe.json'
  save(dir, output, report)
  if (a.live) {
    ensure(
      doctor.credentialsPresent && withinStrictBudget,
      'Live mode requires credentials, maxCostUSD and a covered maxMicrosPerRequest',
    )
    const start = performance.now()
    if (resume) {
      const approved = await runStep('review', {
        ...args,
        apply: resolve(a.review),
        'auto-select': true,
      })
      ensure(
        approved.tasks[0].status === 'selected' &&
          approved.tasks[1].referenceInputs?.[0]?.contentHash === report.anchorHash,
        'Anchor was not selected',
      )
    }
    const result = await runStep('resolve', args)
    const { ledger, tasks } = state()
    const row = ledger[index],
      candidate = tasks[index].candidate
    Object.assign(report, {
      attempts: ledger.length,
      requestHash: row?.requestHash ?? report.requestHash,
      elapsedMs: Math.round(performance.now() - start),
      status: result.status,
      httpStatus: row?.httpStatus,
      reservationMicros: row?.reservedMicros,
      usage: row?.usage,
      remoteId: row?.remoteId,
      download: row?.download,
      reason: tasks[index].reason,
      actualPixels: candidate?.sourcePixels,
      contentHash: candidate?.contentHash,
    })
    save(dir, output, report)
    if (result.status !== 'waiting-review') process.exitCode = 2
  }
  console.log(JSON.stringify(report, null, 2))
}
probe().catch((error) => {
  console.error(error instanceof SyntaxError ? 'Malformed input' : error.message)
  process.exitCode = 1
})
