#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { cliPath } from '../../lib/runtime/skill-paths.mjs'
import { prepareEvidenceOutputs } from '../../lib/runtime/evidence-output.mjs'
import { evaluateVisualEvidence, fileSha256 } from '../../lib/review/canonical-visual-evidence.mjs'
import { checkDelivery, checkedDeliveryBytes } from '../../lib/review/delivery-gate.mjs'
import { verifyRenderContext } from '../../lib/review/render-context.mjs'

const usage = `Usage:
  node deliver.mjs --workflow custom --candidate deck.pptx --manifest manifest.json
    --review visual_review.json --lock deck_lock.json --output final.pptx
    --report delivery.json [--xdoc-bin xdoc] [--json]
  node deliver.mjs --workflow refurbish --run-dir DIR --review REVIEW --output FINAL.pptx --report REPORT.json [--xdoc-bin PATH]
  node deliver.mjs --workflow <create|edit|translation|reconstruction|in-place> -- <workflow arguments>

Custom Create requires complete canonical Create evidence and a bound design and visual
review. Use the original workflow for registered builds, edits or source-based work.
Other routes retain their original arguments and status, including pending reviews.
`

const routes = new Map([
  ['create', ['create/run.mjs', '--finalize']],
  ['edit', ['edit/finalize.mjs']],
  ['translation', ['translation/run.mjs']],
  ['reconstruction', ['reconstruction/finalize.mjs']],
  ['in-place', ['reconstruction/in-place.mjs', 'finalize']],
])

function custom(args) {
  const keys = ['candidate', 'manifest', 'review', 'lock', 'output', 'report']
  const { values } = parseArgs({
    args,
    options: {
      ...Object.fromEntries([...keys, 'xdoc-bin'].map((key) => [key, { type: 'string' }])),
      json: { type: 'boolean' },
    },
  })
  for (const key of keys) {
    if (!values[key]) throw Error('Missing --' + key)
    values[key] = resolve(values[key])
  }
  const { candidate, manifest, review, lock, output, report } = values
  if (!/\.pptx$/i.test(output) || !/\.json$/i.test(report))
    throw Error('Expected a fresh .pptx output and .json report')
  const publisher = prepareEvidenceOutputs(candidate, { output, report })
  const inputs = [candidate, manifest, review, lock]
  const hashes = inputs.map(fileSha256)
  const plan = JSON.parse(readFileSync(lock))
  if (
    plan?.schemaVersion !== 'pptx-nova-deck-lock/v1' ||
    !Array.isArray(plan.slides) ||
    !plan.slides.length
  )
    throw Error('Expected a Create lock with a slide plan')
  if (plan.deckkit?.id || plan.delivery || plan.decisionProof)
    throw Error('Registered builds and delivery contracts require the Create finalizer')
  const integrity = checkDelivery({
    candidate,
    expectedSha256: hashes[0],
    expectedSlides: plan.slides.length,
    xdocBin: values['xdoc-bin'],
    workflow: 'custom',
  })
  verifyRenderContext(JSON.parse(readFileSync(manifest)))
  const gate = evaluateVisualEvidence(manifest, {
    candidate,
    review,
    requireCreate: true,
    expectedDesignMode: plan.artDirection?.mode ?? '',
  })
  if (!gate.deliveryAuthorized || gate.status !== 'passed')
    throw Error('Custom Create review: ' + gate.status + ' ' + gate.errors.join('; '))
  const binding = JSON.parse(readFileSync(review)).binding
  if (
    binding.slideCount !== integrity.slideCount ||
    inputs.some((file, i) => fileSha256(file) !== hashes[i])
  )
    throw Error('Stale delivery inputs or incomplete page coverage')
  const bytes = checkedDeliveryBytes(candidate, integrity)
  const result = {
    schemaVersion: 'pptx-nova-delivery/v1',
    status: 'delivered',
    output,
    integrity,
    manifestSha256: hashes[1],
    reviewSha256: hashes[2],
    lockSha256: hashes[3],
  }
  publisher.publish('output', bytes)
  publisher.publish('report', JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
}

function refurbish(args) {
  const keys = ['run-dir', 'review', 'output', 'report']
  const { values } = parseArgs({
    args,
    options: {
      ...Object.fromEntries([...keys, 'xdoc-bin'].map((key) => [key, { type: 'string' }])),
      json: { type: 'boolean' },
    },
  })
  for (const key of keys) if (!values[key]) throw Error('Missing --' + key)
  const root = resolve(values['run-dir'])
  if (!/\.pptx$/i.test(values.output) || !/\.json$/i.test(values.report))
    throw Error('Expected a fresh .pptx output and .json report')
  const child = spawnSync(
    process.execPath,
    [
      cliPath('review/compare-gate.mjs'),
      '--kind',
      'refurbish',
      '--run-dir',
      root,
      '--final-pptx-source',
      join(root, 'candidate.pptx'),
      '--final-pptx',
      values.output,
      '--visual-review',
      values.review,
      '--output',
      values.report,
      '--publish',
      '--xdoc-bin',
      values['xdoc-bin'] ?? 'xdoc',
      '--json',
    ],
    { stdio: 'inherit' },
  )
  if (child.error) throw child.error
  process.exitCode = child.status ?? 1
}

try {
  const [flag, workflow, ...args] = process.argv.slice(2)
  if (flag === '--help' || flag === '-h') console.log(usage)
  else if (flag !== '--workflow') throw Error(usage)
  else if (workflow === 'custom') custom(args)
  else if (workflow === 'refurbish') refurbish(args)
  else {
    if (!routes.has(workflow) || args.shift() !== '--' || !args.length) throw Error(usage)
    if (
      workflow === 'translation' &&
      (!args.includes('--visual-manifest') || !args.includes('--visual-review'))
    )
      throw Error('Translation delivery requires a reviewed visual manifest')
    const [script, ...prefix] = routes.get(workflow)
    const child = spawnSync(process.execPath, [cliPath(script), ...prefix, ...args], {
      stdio: 'inherit',
    })
    if (child.error) throw child.error
    process.exitCode = child.status ?? 1
  }
} catch (error) {
  console.error(JSON.stringify({ status: 'blocked', error: error.message }))
  process.exitCode = 1
}
