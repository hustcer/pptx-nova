#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { scenePatch } from '../../lib/create/pilot-scene.mjs'
import {
  pilotWorksheet,
  pilotReceipt,
  checkPilot,
  rejectedFile,
  verifyExpansion,
  verifyRenderedAnchors,
  pilotBoard,
} from '../../lib/create/pilot-review.mjs'
import { evaluateVisualEvidence } from '../../lib/review/canonical-visual-evidence.mjs'
import { semanticValidationEvidence } from '../../lib/review/semantic-evidence.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const write = (path, value) =>
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
function render(scene, dir, approval, xdoc) {
  const pilot = approval && verifyExpansion(approval, scene, 'scene')
  if (!pilot && scene.slides?.length !== 3)
    throw Error('Render exactly three pages before expansion')
  const patch = scenePatch(scene)
  mkdirSync(dir)
  const path = (name) => join(dir, name)
  write(path('scene.json'), scene)
  write(path('patch.json'), patch)
  const candidate = path('candidate.pptx')
  function run(name, ...args) {
    const report = JSON.parse(
      execFileSync(xdoc, ['pptx', ...args, '--json'], {
        maxBuffer: 64 * 1024 * 1024,
        encoding: 'utf8',
      }),
    )
    write(path(name + '.json'), report)
    if (report.status !== 'success') throw Error(name + ' failed')
    return report
  }
  for (const dry of [true, false]) {
    const r = run(
      dry ? 'dry-run' : 'apply',
      'apply',
      '-p',
      path('patch.json'),
      '-o',
      candidate,
      ...(dry ? ['--dry-run'] : []),
    )
    if (
      !Array.isArray(r.semanticIssues) ||
      r.semanticIssues.length !== 0 ||
      !Array.isArray(r.visualRisks) ||
      r.visualRisks.some((x) => !['low', 'info'].includes(x.severity))
    )
      throw Error('Check semantic issues and visual risks')
  }
  const inspect = run('design-inspect', 'inspect', candidate)
  if (inspect.slides.length !== scene.slides.length) throw Error('Slide count changed')
  for (const [i, page] of scene.slides.entries()) {
    const shapes = inspect.slides[i].shapes
    for (const obj of page.objects) {
      const shape = shapes.find((x) => x.name === obj.name)
      if (
        !shape ||
        (obj.path ? shape.freeform?.status !== 'supported' : shape.textPreview !== obj.text)
      )
        throw Error('Native readback mismatch: ' + obj.name)
    }
  }
  const v = run('vision', 'vision-check', candidate)
  if (
    v.summary.bySeverity.high !== 0 ||
    v.summary.bySeverity.medium !== 0 ||
    semanticValidationEvidence(v).passed !== true
  )
    throw Error('Inspect vision.json before retrying')
  const evidence = path('visual-evidence')
  run(
    'preview',
    'visual-audit',
    '--candidate',
    candidate,
    '--visual-mode',
    'create',
    '--rendered-contrast',
    'standard',
    '--output-dir',
    evidence,
  )
  const gate = evaluateVisualEvidence(join(evidence, 'manifest.json'), {
    candidate,
    requireCreate: true,
    expectedMode: 'standard',
  })
  write(path('visual-evidence-gate.json'), gate)
  if (gate.status !== 'needs-visual-review')
    throw Error('Inspect visual-evidence-gate.json: ' + gate.status)
  if (pilot) verifyRenderedAnchors(pilot, dir, 'scene')
  if (scene.slides.length === 3)
    write(path('pilot-receipt.json'), { digest: pilotReceipt(dir, scene) })
  return { status: 'study-only', dir, deliveryReady: false }
}

const usage =
  'pilot.mjs render <scene.json> <new-dir> [approval.json] [--xdoc-bin <path>] | prepare <brief.json> <worksheet.json> | decide <worksheet.json> <decision.json>'
function main(args) {
  let xdoc = 'xdoc'
  if (args[0] === 'render' && args.at(-2) === '--xdoc-bin') {
    xdoc = args.pop()
    args.pop()
    if (!xdoc) throw Error(usage)
  }
  const [command, input, output, approval, ...extra] = args
  if (command === '--help') return { usage }
  if (!input || !output || extra.length || (approval && command !== 'render')) throw Error(usage)
  if (command === 'render')
    return render(read(input), resolve(output), approval && read(approval), xdoc)
  if (command === 'prepare') {
    const sheet = pilotWorksheet(resolve(input))
    writeFileSync(output + '.html', pilotBoard(sheet), { flag: 'wx' })
    write(output, sheet)
    return { status: 'review-required', output }
  }
  if (command === 'decide') {
    const dir = dirname(resolve(output))
    const result = checkPilot(resolve(input), dir)
    write(output, result)
    if (result.status !== 'expand') {
      const sheet = read(input)
      for (const key of ['a', 'b']) {
        if (result.choice !== 'neither' && !sheet[key].pages.some((p) => p.verdict === 'redo'))
          continue
        const marker = rejectedFile(dir, sheet.evidence[key])
        if (!existsSync(marker)) write(marker, result)
      }
      process.exitCode = 2
    }
    return result
  }
  throw Error(usage)
}
try {
  console.log(JSON.stringify(main(process.argv.slice(2)), null, 2))
} catch (e) {
  console.error(e.message)
  process.exitCode = 1
}
