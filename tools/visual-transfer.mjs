// Repository-only, synthetic P1 regression. Never change kit readiness here.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DESIGN } from '../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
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
// Isolated diagnostic copies only. Hide labels using the actual native fills,
// so the original candidate and the blind reader renders are never modified.
function maskedView(name, index, original) {
  const folder = join(root, name),
    out = join(root, name + '-mask')
  mkdirSync(out)
  const shapes = read(join(folder, 'design-inspect.json')).slides[index].shapes
  const ops = read(join(folder, 'patch.json'))
    .ops.filter((o) => o.slide === index && o.op === 'set-run')
    .map((o) => ({
      ...o,
      font: { color: shapes.find((s) => s.name === o.shape.name).fillColor ?? DESIGN.colors.bg },
    }))
  need(ops.length > 0, 'Missing text runs')
  const patch = join(out, 'mask.json'),
    deck = join(out, 'diagnostic.pptx'),
    file = join(folder, 'candidate.pptx')
  save(patch, { schemaVersion: 'pptx-patch/v1', ops })
  const args = ['pptx', 'apply', '-i', file, '-p', patch, '-o', deck, '--json']
  runner.xdoc([...args, '--dry-run'])
  runner.xdoc(args)
  runner.xdoc([
    'pptx',
    'preview',
    deck,
    '--slides',
    String(index + 1),
    '--output-dir',
    join(out, 'render'),
    '--json',
  ])
  same(fileSha256(file), original, 'Original changed during masking')
}
for (const id of ['editorial-photo', 'cartesian']) {
  const pair = {}
  for (const [arm, input] of [
    ['base', source],
    ['edit', reviseStudio(source)],
  ]) {
    const name = id + '-' + arm
    runner.create(name, input, studioPlan(input, id))
    pair[arm] = inspectStudio(join(root, name), id, input)
    if (id === 'cartesian') maskedView(name, input.order.indexOf('framing'), pair[arm].bound.pptx)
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
    'Cartesian framing uses a schematic bottle, not a photograph',
    'No playback or reader votes',
  ],
})
