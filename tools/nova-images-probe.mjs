// One explicit, capped image request using the production adapter and decoder.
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
    },
  })
  const config = resolve(required(a.config, '--config'))
  const dir = resolve(required(a.out, '--out'))
  const initial = configure(config)
  const route = routeFor(initial)
  const runStep = (cmd, args) => execute(cmd, { ...args, config }, hash(initial))
  ensure(route.mode === 'api', 'An explicit API route is required')
  const doctor = await runStep('doctor')
  ensure(doctor.status === 'checked', 'Missing xdoc image capabilities')
  const runtime = spawnSync('xdoc', ['--version'], { encoding: 'utf8', timeout: 10000 })
  ensure(runtime.status === 0, 'Cannot identify xdoc runtime')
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
    budget: { maxImages: 1, maxRequests: 1, maxConcurrency: 1, maxRetriesPerImage: 0 },
    items: [
      {
        id: 'probe',
        priority: 'required',
        purpose: 'Check a single synthetic object',
        sourcePolicy: 'generate',
        prompt: 'A single orange ceramic teapot with the handle and spout fully visible.',
        requestRatio: '4:3',
        ...(a.transparent ? { background: 'transparent' } : {}),
        placements: [
          {
            placementId: 'probe',
            slideKey: 'sample',
            slideType: type,
            slotId: 'image.editorial',
            layoutId: 'image-left',
            fitPolicy: 'contain',
            maxEmptyFraction: 0.5,
          },
        ],
      },
    ],
  }
  mkdirSync(dir, { mode: 0o700 })
  const run = join(dir, 'images')
  const args = { 'run-dir': run }
  for (const [key, value] of Object.entries({ lock, plan, content })) {
    args[key] = join(dir, key + '.json')
    save(dir, key + '.json', value)
  }
  const preflight = await runStep('plan', args)
  const state = () => json(join(run, 'image_state.json'))
  const request = state().tasks[0].request
  const price = route.maxMicrosPerRequest
  const cap = route.budget.maxCostUSD
  const withinStrictBudget =
    cap !== undefined && Number.isSafeInteger(price) && price > 0 && price <= Math.round(cap * 1e6)
  const report = {
    schemaVersion: 'nova-image-probe/v1',
    date: new Date().toISOString(),
    xdoc: runtime.stdout.trim(),
    formats: doctor.imageCapabilities,
    provider: route.type,
    model: route.model,
    endpointOrigin: new URL(route.baseUrl).origin,
    protocol: request.protocol,
    requestHash: preflight.tasks[0].requestHash,
    size: request.size,
    format: request.format,
    background: request.background,
    credentialsPresent: doctor.credentialsPresent,
    withinStrictBudget,
    estimatedMaxMicros: preflight.estimatedMaxMicros,
    attempts: 0,
    status: 'preflight',
    visualReview: 'not-performed',
  }
  save(dir, 'probe.json', report)
  if (a.live) {
    ensure(
      doctor.credentialsPresent && withinStrictBudget,
      'Live mode requires credentials, maxCostUSD and a covered maxMicrosPerRequest',
    )
    const start = performance.now()
    const result = await runStep('resolve', { 'run-dir': run })
    const { ledger, tasks } = state()
    const row = ledger[0],
      candidate = tasks[0].candidate
    Object.assign(report, {
      attempts: ledger.length,
      elapsedMs: Math.round(performance.now() - start),
      status: result.status,
      httpStatus: row?.httpStatus,
      reservationMicros: row?.reservedMicros,
      usage: row?.usage,
      reason: tasks[0].reason,
      actualPixels: candidate?.sourcePixels,
      contentHash: candidate?.contentHash,
    })
    save(dir, 'probe.json', report)
    if (result.status !== 'waiting-review') process.exitCode = 2
  }
  console.log(JSON.stringify(report, null, 2))
}
probe().catch((error) => {
  console.error(error instanceof SyntaxError ? 'Malformed input' : error.message)
  process.exitCode = 1
})
