import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { limits } from '../reconstruction/io.mjs'
import { cliPath } from '../runtime/skill-paths.mjs'

export function runtimeReport(xdoc, args, schema, { allowIssues = false } = {}) {
  let value
  try {
    value = xdoc.json([...args, '--json'])
  } catch (error) {
    let diagnostic
    try {
      diagnostic = JSON.parse(error.stdout)?.error
    } catch {
      throw error
    }
    if (!diagnostic?.message) throw error
    throw new Error(`Native ${args[1]} failed: ${diagnostic.message}`, { cause: error })
  }
  if (
    value.schemaVersion !== schema ||
    value.status !== 'success' ||
    (['pptx-dry-run/v1', 'pptx-apply/v1'].includes(schema) &&
      !Array.isArray(value.semanticIssues)) ||
    (!allowIssues && value.semanticIssues?.length)
  )
    throw new Error(`Native ${args[1]} did not return a passing ${schema} report`)
  return value
}

export function nodeCli(action, args, env = process.env) {
  return JSON.parse(
    execFileSync(process.execPath, [cliPath(action), ...args, '--json'], {
      env,
      encoding: 'utf8',
      timeout: limits.timeoutMs,
      maxBuffer: limits.jsonBytes,
    }),
  )
}

export function gateContract(
  out,
  candidate,
  { name = 'edit-contract-gate.json', executable = 'xdoc' } = {},
) {
  const report = nodeCli(
    'edit/contract-gate.mjs',
    [
      '--contract',
      join(out, 'edit-contract.json'),
      '--candidate',
      candidate,
      '--output',
      join(out, name),
    ],
    { ...process.env, XDOC_BIN: executable },
  )
  if (!report.agentGate?.passed)
    throw new Error(
      `Edit Contract did not pass: ${report.blockers.map(({ code }) => code).join(', ')} (${join(out, name)})`,
    )
  return report
}
