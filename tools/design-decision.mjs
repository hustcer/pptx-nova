import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { protocol } from './lib/decision-study.mjs'
import { same, read } from './lib/study-evidence.mjs'
import { auditDecision, prepareCases, runDecisions, fixture } from './lib/decision-run.mjs'
import { scoreDecisions } from './lib/decision-score.mjs'

const [action, dir, ...rest] = process.argv.slice(2)
if (action === 'prompt' && !dir) console.log(protocol.full)
else if (action === 'plan' && dir && rest.length === 1)
  console.log(JSON.stringify(auditDecision(read(resolve(dir)), read(resolve(rest[0]))), null, 2))
else if (action === 'score' && !dir) console.log(JSON.stringify(scoreDecisions(), null, 2))
else if (action === 'replay' && dir && !rest.length) {
  const input = resolve(dir)
  prepareCases(input)
  const result = runDecisions(input, input + '/edits')
  same(result, fixture('observations'), 'Changed native evidence')
} else
  throw Error('Usage: prompt | plan <inspect.json> <proposal.json> | score | replay <fresh-dir>')
