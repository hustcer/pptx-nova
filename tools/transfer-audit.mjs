// Supplement the frozen CLI without changing its identity, assignments or thresholds.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { checkProductFrame } from './lib/studio-readback.mjs'
import { need, read } from './lib/study-evidence.mjs'

const [action, dir, ...files] = process.argv.slice(2)
need(
  dir && ((action === 'check' && !files.length) || (action === 'score' && files.length === 6)),
  'Usage: transfer-audit.mjs check <round-dir> | score <round-dir> <six ballots>',
)
const root = resolveFilesystemPath(dir)
const frozen = fileURLToPath(new URL('./transfer-study.mjs', import.meta.url))
const result = JSON.parse(
  execFileSync(process.execPath, [frozen, action, root, ...files], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  }),
)

if (action === 'check') {
  let checked = 0
  for (const task of read(join(root, 'method.json')).tasks) {
    if (task.category !== 'product') continue
    for (const arm of ['A', 'B', 'C']) {
      const { slides } = read(join(root, 'candidates', task.id, arm, 'design-inspect.json'))
      checkProductFrame(slides[1], task, arm === 'A')
      checked++
    }
  }
  result.productViewsChecked = checked
} else {
  // Frozen 'tie' includes every outcome without an outright A/B or A/C winner.
  for (const row of result.reports) {
    row.breakdown = {}
    for (const arm of ['B', 'C']) {
      const votes = row.votes.filter((v) => v.arm === arm)
      const counts = {}
      for (const field of ['beauty', 'preference']) {
        const tally = { A: 0, [arm]: 0, tie: 0 }
        for (const v of votes) tally[v[field]]++
        let outcome = 'no-majority'
        if (tally.A > 3) outcome = 'A'
        else if (tally[arm] > 3) outcome = arm
        else if (tally.A === tally[arm] || tally.tie > 3) outcome = 'tie'
        counts[field] = { tally, outcome }
      }
      row.breakdown[arm] = counts
    }
  }
}
console.log(JSON.stringify(result, null, 2))
