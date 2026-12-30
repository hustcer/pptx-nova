#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { deliveryPlan } from '../../lib/create/delivery-proof.mjs'
import { assessVisualPlan, checkLockedPlan } from '../../lib/create/visual-plan.mjs'
import { verifyRepair } from '../../lib/create/repair-scope.mjs'
import {
  planDecision,
  decisionChanges,
  repairDecision,
  protectDecisionCopy,
} from '../../lib/create/decision-proof.mjs'

const usage = `Usage: node scripts/cli/create/decision.mjs plan source.json
       node scripts/cli/create/decision.mjs check source.json deck_lock.json content.json
       node scripts/cli/create/decision.mjs repair source.json deck_lock.json content.json checked.json fresh-directory
       node scripts/cli/create/decision.mjs verify-repair checked.json before-run after-run`
const read = (p) => JSON.parse(readFileSync(p, 'utf8'))
function revisedOutline(lockPath, original, content, result) {
  if (!Object.hasOwn(original, 'visualPlanSha256')) {
    checkLockedPlan(original, lockPath, content)
    return result.lock.slides
  }
  const outline = read(resolve(dirname(lockPath), original.outlinePath))
  checkLockedPlan({ ...original, outline }, lockPath, content)
  for (const change of result.changes) {
    const { page, lockFields, before, after } = change
    const slide = outline.slides[page - 1]
    protectDecisionCopy(change, slide)
    if (lockFields.includes('title')) {
      const note = result.lock.delivery?.notes?.find((item) => item.pageId === slide.pageId)
      if (note?.title === before) {
        protectDecisionCopy(change, note)
        note.title = after
      }
    }
    for (const key of lockFields) {
      if (!Object.hasOwn(slide, key)) continue
      if (slide[key] !== before)
        throw Error('Reconcile the conflicting outline field on page ' + page + ': ' + key)
      slide[key] = after
    }
  }
  const plan = assessVisualPlan(outline)
  if (plan.errors.length) throw Error(plan.errors.join('; '))
  result.lock.visualPlanSha256 = plan.planSha256
  const planning = checkLockedPlan({ ...result.lock, outline }, lockPath, result.content)
  deliveryPlan(result.lock, result.content, planning)
  return outline
}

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
  const original = read(lock)
  const input = read(content)
  const result = repairDecision(read(source), original, input, read(checked))
  if (!result.changes.length) return { status: 'unchanged' }
  const dir = resolve(path)
  if (Object.hasOwn(result.lock, 'outline'))
    throw Error(
      'Use outlinePath and lock.slides for generated repairs, or revise embedded outlines manually',
    )
  const outline = revisedOutline(lock, original, input, result)
  result.lock.output = { runDir: dir, finalPptx: join(dir, 'output.pptx') }
  result.lock.outlinePath = 'outline.json'
  result.lock.contentPath = 'content.json'
  mkdirSync(dir)
  for (const [key, value] of Object.entries({
    outline,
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
