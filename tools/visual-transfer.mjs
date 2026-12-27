// Repository-only, synthetic P1 regression. Never change kit readiness here.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { need, read, save, same } from './lib/study-evidence.mjs'
import { reviseStudio, studioPlan } from './lib/studio-transfer.mjs'
import { compareStudio, inspectStudio } from './lib/studio-readback.mjs'

const [, , out] = process.argv
need(out && process.argv.length === 3, 'Usage: node tools/visual-transfer.mjs <fresh-directory>')
need(
  process.env.XDOC_FIELD_DATE && process.env.XDOC_TEST_BIN,
  'Set XDOC_FIELD_DATE and XDOC_TEST_BIN',
)
const root = resolve(out)
mkdirSync(root)
const runner = studyRunner(root)
const source = read(
  new URL('./tests/fixtures/design-roadmap/studio-transfer.json', import.meta.url),
)
const pairs = {}
for (const id of ['editorial-photo', 'cartesian']) {
  const pair = {}
  for (const [arm, input] of [
    ['base', source],
    ['edit', reviseStudio(source)],
  ]) {
    const name = id + '-' + arm
    runner.create(name, input, studioPlan(input, id))
    pair[arm] = inspectStudio(join(root, name), id, input)
    console.log(name, pair[arm].bound.pages.length, 'pages checked')
  }
  compareStudio(pair.base, pair.edit)
  pairs[id] = pair
}
for (const arm of ['base', 'edit']) {
  const a = pairs['editorial-photo'][arm],
    b = pairs.cartesian[arm]
  for (const key of ['leader', 'step', 'order'])
    same(a.facts[key], b.facts[key], 'Inconsistent ' + key)
  same(a.bound.date, b.bound.date, 'Field date differs')
}
save(join(root, 'transfer.json'), {
  version: runner.version,
  pairs,
  visualReviewRequired: true,
  limits: [
    'Synthetic studio brief only',
    'Cartesian framing uses symbolic rectangles',
    'No playback or reader votes',
  ],
})
