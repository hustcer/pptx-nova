import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { prepareTransfer, runTransfer, scoreTransfer } from './lib/transfer-run.mjs'
const [action, dir, out, ...rest] = process.argv.slice(2)
if (action === 'score' && !dir) console.log(JSON.stringify(scoreTransfer(), null, 2))
else if (action === 'prepare' && dir && !out) prepareTransfer(resolve(dir))
else if (action === 'repair' && dir && out && !rest.length) runTransfer(resolve(dir), resolve(out))
else throw Error('Usage: score | prepare <fresh-dir> | repair <input-dir> <fresh-dir>')
