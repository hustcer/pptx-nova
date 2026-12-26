import { readdirSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { renderContextForDate } from '../../pptx-nova/scripts/lib/review/render-context.mjs'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { read, need, same } from './study-evidence.mjs'
import { validateBriefs } from './design-ballot.mjs'
const root = fileURLToPath(new URL('../../', import.meta.url))
const files = [
  'tools/design-wave.mjs',
  'tools/design-blind.mjs',
  'tools/design-freeze.mjs',
  ...[
    'design-freeze',
    'design-wave',
    'design-directions',
    'design-ballot',
    'design-review-page',
    'study-evidence',
    'study-runner',
    'route-baseline',
  ].map((x) => 'tools/lib/' + x + '.mjs'),
  'tools/tests/helpers/operations-pilot.mjs',
  'tools/tests/helpers/common.mjs',
  ...['briefs', 'photos', 'operations', 'route'].map(
    (x) => 'tools/tests/fixtures/design-roadmap/' + x + '.json',
  ),
  'pptx-nova/assets/deckkits/catalog.json',
]
function digest(names) {
  return hash(names.toSorted().map((file) => [file, fileSha256(join(root, file))]))
}
export function scoringIdentity() {
  return digest([
    'tools/design-blind.mjs',
    'tools/lib/design-ballot.mjs',
    'tools/lib/design-review-page.mjs',
    'tools/lib/design-freeze.mjs',
  ])
}
export function method() {
  const tasks = read(join(root, 'tools/tests/fixtures/design-roadmap/briefs.json'))
  validateBriefs(tasks)
  const bin = process.env.XDOC_TEST_BIN,
    date = process.env.XDOC_FIELD_DATE
  need(
    bin && isAbsolute(bin) && /^\d{4}-\d\d-\d\d$/.test(date),
    'Set absolute XDOC_TEST_BIN and XDOC_FIELD_DATE',
  )
  renderContextForDate(date)
  const trees = [
    'scripts',
    'assets/deckkits/cartesian',
    'assets/deckkits/shared',
    'assets/deckkits/schemas',
  ]
  const modules = trees.flatMap((t) => {
    const base = 'pptx-nova/' + t
    return readdirSync(join(root, base), { recursive: true })
      .filter((p) => /\.(mjs|json)$/.test(p))
      .map((p) => base + '/' + p.split('\\').join('/'))
  })
  return {
    schema: 'pptx-nova-blind-method/v1',
    method: digest(files),
    scoring: scoringIdentity(),
    runtime: digest(modules),
    briefs: hash(tasks),
    heldOut: tasks.filter((t) => t.split === 'holdout').map((t) => t.id),
    node: process.version,
    platform: process.platform,
    version: execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim(),
    binary: fileSha256(bin),
    date,
    conditions:
      'Frozen authored copy, no model during replay. Cartesian in reading mode. No per-arm asset swaps.',
    treatments: [
      'A baseline',
      'B fixed copy and evidence, visual change only',
      'C conclusion first, same required facts',
    ],
    holdout:
      'One shared A/B input and one C copy per topic. No changes to layout code or thresholds. Record every failed build. Only factual or mechanical input repairs may be rerun in fresh directories.',
    review:
      'Six independent readers. Single exposures first, two per arm. Balanced pairs. Four votes win. No pilot or partial ballots.',
    thresholds:
      'B beauty 8/12 and all categories. C preference 8/12 with nondecreasing accuracy and lower median correct latency. No automated promotion.',
  }
}
export function verifyMethod(record) {
  same(record, method(), 'Frozen method or runtime changed. Start a separate round.')
  return hash(record)
}
