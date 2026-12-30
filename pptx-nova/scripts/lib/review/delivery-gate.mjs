import { commandInvocation } from '../runtime/runner-runtime.mjs'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { openProof, reviewableFinding } from './clean-open-proof.mjs'
import { readPptxPackage, verifyDrawingGeometry, verifyZipArchive } from '../pptx/pptx-package.mjs'

const hash = (bytes) => createHash('sha256').update(bytes).digest('hex')

export function runJson(bin, args, { inspectFailure = false } = {}) {
  const command = commandInvocation(bin, args)
  const result = spawnSync(command.bin, command.args, {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 32 * 1024 * 1024,
  })
  if (result.error) throw result.error
  let data
  try {
    data = JSON.parse(result.stdout)
  } catch {
    throw Error('Invalid xdoc ' + args[0] + ' response: ' + result.stderr.slice(0, 500))
  }
  if (result.status !== 0) {
    if (
      inspectFailure &&
      result.status === 3 &&
      data?.status === 'failed' &&
      data.issues?.some?.((issue) => issue?.severity === 'error')
    )
      return data
    const issue = data?.issues?.find?.((i) => i?.severity === 'error')
    throw Error(
      'xdoc ' + args[0] + ' failed: ' + JSON.stringify(issue ?? result.stderr.slice(0, 500)),
    )
  }
  if (inspectFailure && data?.status !== 'passed')
    throw Error('Inconsistent validation exit status')
  return data
}

export function completeDeliveryReport(report, sha256) {
  return (
    report?.schemaVersion === 'pptx-validation/v1' &&
    report.profile === 'delivery' &&
    report.inputSha256 === sha256 &&
    Number.isSafeInteger(report.slideCount) &&
    report.slideCount > 0 &&
    Array.isArray(report.issues) &&
    report.issues.every(
      (issue) =>
        issue?.code &&
        issue.code !== 'issue-limit' &&
        issue.message &&
        ['error', 'warning'].includes(issue.severity),
    ) &&
    report.status === (report.issues.some((i) => i.severity === 'error') ? 'failed' : 'passed')
  )
}

// Called only after the workflow has authorized these exact bytes. This receipt
// attests package integrity; it cannot authorize a workflow or replace review.
export function checkDelivery({
  candidate,
  expectedSha256,
  expectedSlides,
  xdocBin = 'xdoc',
  workflow,
}) {
  const bytes = readFileSync(candidate)
  const sha256 = hash(bytes)
  if (sha256 !== expectedSha256) throw Error('Delivery candidate differs from reviewed bytes')
  verifyZipArchive(bytes, { requireCrc: true })
  verifyDrawingGeometry(bytes)
  const schema = runJson(xdocBin, ['schema'])
  const actions = schema?.commands?.pptx?.subcommands
  if (
    schema?.schemaVersion !== 'cli-agent/v1' ||
    !schema.version ||
    !actions?.inspect ||
    !actions.apply
  )
    throw Error('Cannot establish xdoc delivery capabilities')
  const native = Object.hasOwn(actions, 'validate')
  const proof = openProof(sha256, bytes.length)
  let slideCount, warnings
  if (native) {
    const report = runJson(
      xdocBin,
      ['pptx', 'validate', candidate, '--profile', 'delivery', '--json'],
      { inspectFailure: !!proof },
    )
    if (
      !completeDeliveryReport(report, sha256) ||
      report.issues.some(
        (issue) => issue.severity === 'error' && !(proof && reviewableFinding(issue)),
      )
    )
      throw Error('Invalid, blocked or stale xdoc delivery validation')
    slideCount = report.slideCount
    warnings = report.issues.map((issue) =>
      issue.severity === 'error'
        ? { ...issue, severity: 'warning', originalSeverity: 'error', basis: 'live-clean-open' }
        : issue,
    )
  } else {
    // Older published command catalogs predate native validation. Never retry a
    // failed validator through this branch.
    slideCount = readPptxPackage(bytes).deliverySlides().length
    warnings = [
      {
        code: 'legacy-package-checks',
        message:
          'Native delivery validation unavailable; checked ZIP, geometry, relationships and slide registry.',
      },
    ]
  }
  if (
    !Number.isSafeInteger(slideCount) ||
    slideCount < 1 ||
    (expectedSlides !== undefined && slideCount !== expectedSlides)
  )
    throw Error('Invalid or unexpected delivery slide count: ' + slideCount)
  if (hash(readFileSync(candidate)) !== sha256)
    throw Error('Candidate changed during delivery checks')
  if (native && warnings.length) {
    const groups = new Map()
    for (const warning of warnings) {
      const key = warning.ruleId || warning.code
      if (!groups.has(key)) groups.set(key, { count: 0, warning })
      groups.get(key).count++
    }
    for (const [key, { count, warning }] of groups)
      console.error('[PPTX warning]', key, '×' + count, warning.part, warning.message)
  }
  return {
    schemaVersion: 'pptx-nova-delivery-integrity/v1',
    workflow,
    status: 'passed',
    sha256,
    byteLength: bytes.length,
    slideCount,
    xdocVersion: schema.version,
    cleanOpenProof: proof,
    validator: native ? 'pptx-validation/v1' : 'legacy-opc',
    warnings,
  }
}

export function checkedDeliveryBytes(candidate, receipt) {
  const bytes = readFileSync(candidate)
  if (receipt?.status !== 'passed' || hash(bytes) !== receipt.sha256)
    throw Error('Delivery bytes changed after validation')
  return bytes
}
