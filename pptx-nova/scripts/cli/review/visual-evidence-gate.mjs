#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { evaluateVisualEvidence } from '../../lib/review/canonical-visual-evidence.mjs'
import { textFitNote } from '../../lib/review/text-fit.mjs'
import { evaluateTranslationVisualEvidence } from '../../lib/translation/visual-acceptance.mjs'

const usage = `Usage:
  node <skill-root>/scripts/cli/review/visual-evidence-gate.mjs --manifest <path> [options]

Options:
  --manifest <path>  Canonical pptx-visual-evidence/v1 manifest.
  --candidate <path> Current PPTX, required for Create, translation and rendered contrast.
  --reference <path> Regression source for comparing explicit text sizes against the candidate.
  --review <path>    Actual visual review bound by --candidate and --manifest.
  --rendered-contrast <standard|strict|off>  Require the exact audit mode.
  --translation-evidence <path>
                    Hash-bound translation evidence from cli/translation/run.mjs.
                    Accept expected text pixel changes after Agent review, without user approval.
  --lock <path>      Run deck_lock.json, required to authorize a reviewed Create.
  --output <path>    Optional persisted gate report.
  --json             Print the gate report as JSON.
  --help             Show this help.

Exit status:
  0  applicable canonical and review requirements passed
  2  invalid command arguments
  3  invalid or inconsistent evidence manifest
  4  Native stop or blocked text evidence
  5  applicable workflow still requires human confirmation
  6  candidate checks passed; actual visual review is still required
  7  translation visual review passed; complete machine workflow/publication evidence is missing
`

function parseArgs(argv) {
  const args = { manifest: '', output: '', candidate: '', review: '', lock: '', json: false }
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index]
    if (arg === '--help' || arg === '-h') {
      process.stdout.write(usage)
      process.exit(0)
    } else if (arg === '--json') {
      args.json = true
    } else if (
      [
        '--manifest',
        '--reference',
        '--output',
        '--candidate',
        '--review',
        '--rendered-contrast',
        '--lock',
        '--translation-evidence',
      ].includes(arg)
    ) {
      const value = argv[index + 1]
      if (!value || value.startsWith('--')) throw new Error(`${arg} requires a value`)
      args[arg === '--translation-evidence' ? 'translationEvidence' : arg.slice(2)] = value
      index += 1
    } else {
      throw new Error(`Unknown option: ${arg}`)
    }
  }
  if (!args.manifest) throw new Error('--manifest is required')
  if (args.reference && (!args.candidate || args.translationEvidence))
    throw Error('--reference requires --candidate and is implicit with --translation-evidence')
  if (
    args['rendered-contrast'] &&
    !['standard', 'strict', 'off'].includes(args['rendered-contrast'])
  )
    throw new Error('Invalid --rendered-contrast mode')
  if (args.translationEvidence && (!args.candidate || args.lock))
    throw new Error(
      '--translation-evidence requires --candidate and cannot be combined with --lock',
    )
  return args
}

function writeReport(args, report) {
  const text = `${JSON.stringify(report, null, 2)}\n`
  if (args.output) writeFileSync(resolve(args.output), text)
  if (args.json) process.stdout.write(text)
  else {
    process.stdout.write(`Visual evidence gate: ${report.status}\n`)
    process.stdout.write(`Action: ${report.decision?.action ?? 'invalid'}\n`)
    if (report.textFit) {
      const {
        outcome,
        measuredFrames,
        measuredCells,
        comparedCells,
        renderedFonts,
        verifiedWeights,
        findings,
      } = report.textFit
      process.stdout.write(
        `Text fit: ${outcome} (${measuredFrames} frames, ${measuredCells} cells measured, ${comparedCells} cells compared, ${verifiedWeights}/${renderedFonts} font weights verified, ${findings.length} findings)\n`,
      )
      for (const item of findings.slice(0, 10)) process.stdout.write(textFitNote(item) + '\n')
    }
    const c = report.renderedContrast
    if (c)
      process.stdout.write(
        `Rendered contrast: ${c.outcome} (${c.measuredObjects} measured, ${c.high} high, ${c.medium} medium, ${c.low} low, ${c.gaps} gaps)\n`,
      )
  }
}

try {
  const args = parseArgs(process.argv.slice(2))
  const path = resolve(args.manifest)
  if (!existsSync(path)) throw new Error(`visual evidence manifest does not exist: ${path}`)
  const expectedDesignMode = args.lock
    ? (JSON.parse(readFileSync(resolve(args.lock), 'utf8'))?.artDirection?.mode ?? '')
    : ''
  const evaluate = args.translationEvidence
    ? evaluateTranslationVisualEvidence
    : evaluateVisualEvidence
  const report = evaluate(path, {
    candidate: args.candidate,
    reference: args.reference,
    review: args.review,
    requireCreate: Boolean(args.lock),
    expectedDesignMode,
    expectedMode: args['rendered-contrast'],
    translationEvidence: args.translationEvidence,
  })
  writeReport(args, report)
  if (report.status === 'invalid') process.exit(3)
  if (report.status === 'blocked') process.exit(4)
  if (report.status === 'needs-visual-review') process.exit(6)
  if (report.status === 'needs-machine-completion') process.exit(7)
  if (report.deliveryAuthorized) process.exit(0)
  if (report.decision?.action === 'stop') process.exit(4)
  if (report.decision?.action === 'require-human-confirmation') process.exit(5)
  process.exit(3)
} catch (error) {
  console.error(`[error] ${error.message}`)
  process.exit(2)
}
