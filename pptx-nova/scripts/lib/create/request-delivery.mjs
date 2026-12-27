import { isDeepStrictEqual } from 'node:util'
import { designHash } from '../../../assets/deckkits/shared/design-contract.mjs'
import { DESIGN } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { captureVisualBinding, fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { requestTargetResolution } from './request-readback.mjs'
import {
  isRequestStory,
  checkRequestStory,
  planRequestStory,
  changedRequestBindings,
} from './request-story.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))

// Only open fixed artifact names next to the operator-supplied receipt.
// Never follow paths embedded in a prior lock, binding or source brief.
function previousPlan(args, scope) {
  if (!args.previousBinding) return
  try {
    const dir = dirname(args.previousBinding)
    const receipt = read(args.previousBinding)
    if (
      receipt.schemaVersion !== 'pptx-nova-create-binding/v1' ||
      !receipt.requestSource ||
      receipt.assets ||
      receipt.lock !== join(dir, 'deck_lock.json') ||
      receipt.content !== join(dir, 'content.json')
    )
      return
    function matches(name, file = join(dir, name)) {
      const entries = receipt.files.filter((f) => f.path === join(dir, name))
      return entries.length === 1 && entries[0].sha256 === fileSha256(file)
    }
    const summary = read(join(dir, 'create-run-summary.json'))
    const draft =
      args.previousDeck === join(dir, 'candidate.pptx') && summary.status === 'needs-visual-review'
    const delivered =
      summary.status === 'delivered' &&
      summary.deliveryReady === true &&
      args.previousDeck !== join(dir, 'candidate.pptx') &&
      summary.output === receipt.output
    if (!draft && !delivered) return
    const sources = receipt.files.filter((f) => f.path === receipt.requestSource)
    if (
      sources.length !== 1 ||
      sources[0].sha256 !== fileSha256(join(dir, 'request-source.json')) ||
      ![
        'request-source.json',
        'content.json',
        'request-evidence.json',
        'outline.json',
        'design-inspect.json',
        'design-contract.json',
        join('visual-evidence', 'manifest.json'),
      ].every((name) => matches(name)) ||
      !matches('candidate.pptx', args.previousDeck) ||
      !matches('deck_lock.json') ||
      !matches('design-plan.json') ||
      !matches('patch.json')
    )
      return
    const lock = read(join(dir, 'deck_lock.json'))
    const story = lock.requestStory
    if (!isDeepStrictEqual(scope, story.scope)) return
    const content = read(join(dir, 'content.json'))
    const patch = read(join(dir, 'patch.json'))
    const prior = records(dir)
    checkRequestStory(lock, content, patch, read(join(dir, 'request-source.json')), prior)
    const design = read(join(dir, 'design-plan.json'))
    if (
      design.designId !== DESIGN.id ||
      design.designVersion !== DESIGN.version ||
      design.contractHash !== designHash(DESIGN) ||
      design.contractHash !== designHash(read(join(dir, 'design-contract.json'))) ||
      design.contentHash !== designHash(content) ||
      design.patchHash !== designHash(patch)
    )
      return
    const visual = captureVisualBinding(
      join(dir, 'visual-evidence', 'manifest.json'),
      args.previousDeck,
      summary.contrastMode,
    )
    return {
      patch,
      inspect: read(join(dir, 'design-inspect.json')),
      evidence: prior.mapping.evidence,
      sourceLabel: story.input.sourceLabel,
      visual,
    }
  } catch {
    // Missing or malformed provenance cannot authorize a rebuild.
  }
}

function requireEdit(args, source) {
  if (!existsSync(source)) throw Error('Provide the current PPTX before attempting Edit')
  mkdirSync(args.runDir, { recursive: true })
  const dir = mkdtempSync(join(args.runDir, 'edit-handoff-'))
  const next = {
    workflow: 'edit',
    source,
    sha256: fileSha256(source),
    nextAction: 'refresh-inspect',
    reference: 'references/edit/edit-contract.md',
  }
  try {
    const inspect = execFileSync(args.xdocBin, ['pptx', 'inspect', source, '--json'], {
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const current = JSON.parse(inspect)
    if (Array.isArray(current.slides) && fileSha256(source) === next.sha256) {
      next.inspectPath = join(dir, 'inspect.json')
      writeFileSync(next.inspectPath, inspect, { flag: 'wx' })
      Object.assign(next, requestTargetResolution(current, read(args.lock).requestStory))
      next.nextAction = next.targets
        ? 'verify-targets-and-prepare-edit-contract'
        : 'stop-unresolved-targets'
    }
  } catch {
    // An unavailable inspector cannot authorize regeneration.
  }
  const path = join(dir, 'edit-handoff.json')
  writeFileSync(path, JSON.stringify(next, null, 2) + '\n', { flag: 'wx' })
  throw Error('Existing deck changed or lacks a matching Create binding. Use Edit: ' + path)
}

export function guardRequestFiles(args, content, artifacts) {
  const lock = read(args.lock)
  if (
    !isRequestStory(content) &&
    !Object.hasOwn(lock, 'requestStory') &&
    !args.requestSource &&
    !args.previousDeck &&
    !args.previousBinding
  )
    return
  if (!isRequestStory(content) || !lock.requestStory || !args.requestSource)
    throw Error('Request story requires --request-source, generated content and lock')
  if (args.previousBinding && !args.previousDeck)
    throw Error('--previous-binding requires --previous-deck')
  const previous = args.previousDeck && previousPlan(args, lock.requestStory.scope)
  if (args.previousDeck && !previous) requireEdit(args, args.previousDeck)
  if (existsSync(args.output) && !args.previousDeck) requireEdit(args, args.output)
  if (args.overwrite || existsSync(args.output))
    throw Error('Request stories require a new output path. Use Edit for an existing file.')
  if (
    !args.finalize &&
    Object.values(artifacts).some((path) => lstatSync(path, { throwIfNoEntry: false }))
  )
    throw Error('Request stories require a fresh run directory')
  if (
    args.lock !== join(args.runDir, 'deck_lock.json') ||
    args.content !== join(args.runDir, 'content.json')
  )
    throw Error('Use the request story directory as --run-dir')
  const reserved = new Set([...Object.values(artifacts), join(args.runDir, 'request-source.json')])
  if (reserved.has(args.output)) throw Error('Use a separate output path')
  for (const path of [args.requestSource, args.previousBinding, args.previousDeck].filter(
    Boolean,
  )) {
    if (reserved.has(path)) throw Error('Request inputs cannot use a reserved run artifact path')
  }
  if (args.choreography || args.assets || args.imageBinding)
    throw Error('Request stories support static reading without external assets only')
  if (previous) {
    const current = planRequestStory(read(args.requestSource), lock.requestStory.scope)
    const objects = changedRequestBindings(current, previous.patch)
    return {
      changed: objects.map((o) => o.name),
      inspect: previous.inspect,
      visual: previous.visual,
      impact: requestImpact(previous, current, objects),
    }
  }
}

function requestImpact(previous, current, objects) {
  const before = previous.evidence
  const after = current.evidence
  // Both plans require exactly Q1 through Q4 in that order, even for shuffled source rows.
  const rows = after.rows.flatMap((row, i) =>
    isDeepStrictEqual(before.rows[i], row) ? [] : [{ before: before.rows[i], after: row }],
  )
  const context = (evidence, sourceLabel) => ({
    sourceLabel,
    sourceHash: evidence.sourceHash,
    period: evidence.period,
    population: evidence.population,
    inputDecimals: evidence.inputDecimals,
  })
  const claims = []
  for (let i = 0; i < Math.max(before.claims.length, after.claims.length); i++) {
    if (!isDeepStrictEqual(before.claims[i], after.claims[i]))
      claims.push({ index: i, before: before.claims[i] ?? null, after: after.claims[i] ?? null })
  }
  return {
    previousDeckSha256: previous.visual.candidateSha256,
    before: context(before, previous.sourceLabel),
    after: context(after, current.lock.requestStory.input.sourceLabel),
    rows,
    claims,
    objects,
  }
}

// Both manifests have already passed canonical artifact and coverage checks.
export function verifyRequestPages(summary, revision, current) {
  const hashes = (manifest) =>
    new Map(
      manifest.artifacts
        .filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
        .map((a) => [a.slide, a.sha256]),
    )
  const before = hashes(revision.visual)
  const after = hashes(current)
  if (before.size !== after.size || before.size !== revision.inspect.slides.length)
    throw Error('Request slide count changed')
  const affected = new Set(revision.impact.objects.map((o) => o.slide + 1))
  const unchangedPages = []
  for (let slide = 1; slide <= before.size; slide++) {
    const sha256 = before.get(slide)
    if (!sha256 || !after.has(slide)) throw Error('Missing request PNG on slide ' + slide)
    if (affected.has(slide)) continue
    if (after.get(slide) !== sha256) throw Error('Unrelated request PNG changed on slide ' + slide)
    unchangedPages.push({ slide, sha256 })
  }
  summary.changedObjects = revision.changed
  summary.requestRevision = { ...revision.impact, affectedSlides: [...affected], unchangedPages }
}

function records(dir) {
  return {
    outline: read(join(dir, 'outline.json')),
    mapping: read(join(dir, 'request-evidence.json')),
  }
}
export function verifyRequestSource(args, artifacts) {
  if (!args.requestSource) return
  const input = read(args.requestSource)
  checkRequestStory(
    read(args.lock),
    read(args.content),
    read(artifacts.patch),
    input,
    records(args.runDir),
  )
  if (fileSha256(args.requestSource) !== fileSha256(join(args.runDir, 'request-source.json')))
    throw Error('Request source snapshot changed')
  return input
}
