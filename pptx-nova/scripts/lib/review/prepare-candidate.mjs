import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { checkDelivery, runJson } from './delivery-gate.mjs'
import { openProof } from './clean-open-proof.mjs'
import { semanticValidationEvidence } from './semantic-evidence.mjs'

const digest = (path) => createHash('sha256').update(readFileSync(path)).digest('hex')
const identity = (i) => JSON.stringify([i.code, i.ruleId, i.part, i.message])
const actions = new Set(['repair-child-order', 'repair-relationships', 'repair-preset-adjustments'])

// Vision and validate are independent reports. Do not exempt a rule family,
// or let a single warning account for multiple findings.
export function coveredIssues(issues, findings) {
  if (!Array.isArray(issues) || !Array.isArray(findings)) return false
  const counts = new Map()
  for (const finding of findings) {
    const key = identity(finding)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return issues.every((issue) => {
    const key = identity(issue)
    if (!counts.get(key)) return false
    counts.set(key, counts.get(key) - 1)
    return true
  })
}

export function guardedOps(issues, sha256) {
  const unique = new Map()
  for (const { remediation: r } of issues) {
    if (
      r?.kind !== 'apply-to-document' ||
      r.target?.kind !== 'document' ||
      r.target.inputSha256 !== sha256 ||
      r.autoRetry !== true ||
      r.requiresRawXml !== false ||
      r.patch?.schemaVersion !== 'pptx-patch/v1' ||
      !Array.isArray(r.patch.ops)
    )
      continue
    if (
      !r.patch.ops.every(
        (op) =>
          op?.op === 'patch-ooxml' &&
          actions.has(op.action) &&
          op.xpath === '/' &&
          typeof op.target === 'string' &&
          /^[0-9a-f]{64}$/.test(op.expectedPartSha256),
      )
    )
      continue
    for (const op of r.patch.ops) unique.set(JSON.stringify(op), op)
  }
  return [...unique.values()]
}

// Only call with a fresh, run-owned candidate, before rendering or binding review.
// The original and all guarded repair evidence stay beside it for diagnosis.
export function prepareCandidate({ candidate, xdocBin = 'xdoc', workflow, native, pending = [] }) {
  const sha256 = digest(candidate)
  native ??= !!runJson(xdocBin, ['schema'])?.commands?.pptx?.subcommands?.validate
  if (!native) {
    if (pending.some((issues) => !Array.isArray(issues) || issues.length))
      throw Error('Semantic findings require native delivery validation')
    return
  }
  const before = runJson(
    xdocBin,
    ['pptx', 'validate', candidate, '--profile', 'delivery', '--json'],
    { inspectFailure: true },
  )
  if (
    before?.schemaVersion !== 'pptx-validation/v1' ||
    before.profile !== 'delivery' ||
    before.inputSha256 !== sha256 ||
    !Array.isArray(before.issues) ||
    !Number.isSafeInteger(before.slideCount) ||
    before.slideCount < 1 ||
    before.issues.some(
      (i) =>
        !i?.code ||
        !i.message ||
        !['error', 'warning'].includes(i.severity) ||
        i.code === 'issue-limit',
    ) ||
    before.status !== (before.issues.some((i) => i.severity === 'error') ? 'failed' : 'passed') ||
    pending.some((issues) => !coveredIssues(issues, before.issues))
  )
    throw Error('Incomplete or inconsistent pre-review validation')
  if (digest(candidate) !== sha256) throw Error('Candidate changed during pre-review validation')
  if (!before.issues.length) return
  const folder = mkdtempSync(join(dirname(candidate), 'validation-'))
  const save = (name, data) => {
    const path = join(folder, name + '.json')
    writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
    return path
  }
  save('before', before)
  const vision = runJson(xdocBin, ['pptx', 'vision-check', candidate, '--json'])
  if (
    vision.schemaVersion !== 'pptx-vision/v1' ||
    vision.status !== 'success' ||
    !semanticValidationEvidence(vision).valid ||
    digest(candidate) !== sha256
  )
    throw Error('Invalid repair evidence')
  const ops = guardedOps(
    vision.semanticIssues.filter((i) => coveredIssues([i], before.issues)),
    sha256,
  )
  let repairedSha256
  // Partial rewrites invalidate byte-specific evidence. Keep the proven
  // original when a blocking part has no guarded repair at all.
  const keepProven =
    before.issues.some((i) => i.severity === 'error' && !ops.some((op) => op.target === i.part)) &&
    openProof(sha256, readFileSync(candidate).length)
  if (ops.length && !keepProven) {
    const output = join(folder, 'repaired.pptx')
    const patch = save('patch', { schemaVersion: 'pptx-patch/v1', ops })
    const args = [
      'pptx',
      'apply',
      '--input',
      candidate,
      '--patch',
      patch,
      '--output',
      output,
      '--no-sidecar',
    ]
    for (const phase of ['dry-run', 'apply']) {
      const report = runJson(xdocBin, [
        ...args,
        ...(phase === 'dry-run' ? ['--dry-run'] : []),
        '--json',
      ])
      save(phase, report)
      if (
        report.schemaVersion !== 'pptx-' + phase + '/v1' ||
        report.status !== 'success' ||
        !coveredIssues(report.semanticIssues, before.issues) ||
        !Array.isArray(report.visualRisks) ||
        report.visualRisks.some((r) => r.severity !== 'low')
      )
        throw Error('Unsafe guarded repair: ' + phase)
    }
    const after = checkDelivery({
      candidate: output,
      expectedSha256: digest(output),
      expectedSlides: before.slideCount,
      xdocBin,
      workflow,
    })
    if (
      !coveredIssues(after.warnings, before.issues) ||
      after.warnings.length >= before.issues.length ||
      digest(candidate) !== sha256
    )
      throw Error('Repair introduced a finding or failed to reduce validation issues')
    const original = join(folder, 'original.pptx')
    if (existsSync(candidate + '.xdoc.json'))
      renameSync(candidate + '.xdoc.json', original + '.xdoc.json')
    renameSync(candidate, original)
    try {
      renameSync(output, candidate)
    } catch (error) {
      renameSync(original, candidate)
      if (existsSync(original + '.xdoc.json'))
        renameSync(original + '.xdoc.json', candidate + '.xdoc.json')
      throw error
    }
    repairedSha256 = after.sha256
  }
  const receipt = checkDelivery({
    candidate,
    expectedSha256: repairedSha256 ?? sha256,
    expectedSlides: before.slideCount,
    xdocBin,
    workflow,
  })
  save('after', receipt)
  return { ...receipt, repaired: !!repairedSha256, originalSha256: sha256, folder }
}
