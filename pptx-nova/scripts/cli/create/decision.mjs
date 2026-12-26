#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { verifyRepair } from '../../lib/create/repair-scope.mjs'
import { planDecision, decisionChanges, repairDecision } from '../../lib/create/decision-proof.mjs'

const usage = `Usage: node scripts/cli/create/decision.mjs plan source.json
       node scripts/cli/create/decision.mjs check source.json deck_lock.json content.json
       node scripts/cli/create/decision.mjs repair source.json deck_lock.json content.json checked.json fresh-directory
       node scripts/cli/create/decision.mjs verify-repair checked.json before-run after-run`
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
function main([action, ...args]) {
  if (action === '--help') return usage
  if (action === 'verify-repair' && args.length === 3) {
    const [checked, before, after] = args
    return verifyRepair(read(checked), resolve(before), resolve(after))
  }
  const [source, lock, content, checked, path] = args
  if (action === 'plan' && args.length === 1) return planDecision(read(source))
  if (action === 'check' && args.length === 3)
    return decisionChanges(read(source), read(lock), read(content))
  if (action !== 'repair' || args.length !== 5) throw Error(usage)
  const result = repairDecision(read(source), read(lock), read(content), read(checked))
  if (!result.changes.length) return { status: 'unchanged' }
  const dir = resolve(path)
  if (Object.hasOwn(result.lock, 'outline'))
    throw Error(
      'Use outlinePath and lock.slides for generated repairs, or revise embedded outlines manually',
    )
  result.lock.output = { runDir: dir, finalPptx: join(dir, 'output.pptx') }
  result.lock.outlinePath = 'outline.json'
  result.lock.contentPath = 'content.json'
  mkdirSync(dir)
  for (const [key, value] of Object.entries({
    outline: result.lock.slides,
    deck_lock: result.lock,
    content: result.content,
    'decision-changes': result.changes,
  }))
    writeFileSync(join(dir, key + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  return { status: 'revised-inputs', directory: dir, changes: result.changes }
}
try {
  const result = main(process.argv.slice(2))
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
