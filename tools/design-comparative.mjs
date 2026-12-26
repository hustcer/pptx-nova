import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { same } from './lib/study-evidence.mjs'
import { fixture, renderComparisons } from './lib/comparative-run.mjs'
import { scoreComparisons } from './lib/comparative-score.mjs'
import { exportReview, exportPackets } from './lib/comparative-review.mjs'
const [action, dir, out, ...rest] = process.argv.slice(2)
if (action === 'score' && !dir) console.log(JSON.stringify(scoreComparisons(), null, 2))
else if (action === 'replay' && dir && !out)
  same(renderComparisons(resolve(dir)), fixture('observations'), 'Render drift')
else if (action === 'packets' && dir && out && !rest.length)
  exportPackets(resolve(dir), resolve(out))
else if (action === 'review' && dir && out && !rest.length) exportReview(resolve(dir), resolve(out))
else
  throw Error(
    'Usage: score | replay <fresh-dir> | packets <render-dir> <fresh-dir> | review <render-dir> <fresh-dir>',
  )
