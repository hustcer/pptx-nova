import { scoreCombination, scoreContinuity } from './lib/combination-votes.mjs'
import { continueStudy } from './lib/design-continuity.mjs'
import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { compose } from './lib/design-combine.mjs'
import { repairAll } from './lib/design-repair.mjs'
import { read } from './lib/study-evidence.mjs'
const [mode, root, out, input, ...rest] = process.argv.slice(2)
if (mode === 'score' && !root)
  console.log(JSON.stringify({ initial: scoreCombination(), followUp: scoreContinuity() }, null, 2))
else if (mode === 'compose' && root && !out) compose(resolve(root))
else if (mode === 'continuity' && root && out && !input) continueStudy(resolve(root), resolve(out))
else if (mode === 'repair' && root && out && !rest.length)
  repairAll(resolve(root), resolve(out), input ? read(input) : undefined)
else
  throw Error(
    'Usage: node tools/design-combine.mjs score | compose <fresh-dir> | repair <composition-dir> <fresh-dir> [diagnoses.json] | continuity <repair-dir> <fresh-dir>',
  )
