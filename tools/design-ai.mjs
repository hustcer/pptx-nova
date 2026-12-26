import { read, need } from './lib/study-evidence.mjs'
import { scoreAI, verifyPages } from './lib/design-ai-review.mjs'
const [root, ...extra] = process.argv.slice(2)
need(!extra.length, 'Usage: node tools/design-ai.mjs [formal-candidate-root]')
const report = scoreAI(
  read(new URL('./tests/fixtures/design-roadmap/ai-ballots.json', import.meta.url)),
)
if (root) report.verifiedPages = verifyPages(root)
console.log(JSON.stringify(report, null, 2))
