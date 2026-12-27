// Separate development cases. No reader packets or formal material here.
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { checkProductFrame } from './lib/studio-readback.mjs'
import { read, save, need, same } from './lib/study-evidence.mjs'
import { trialPlan, inspectTrial, arms } from './lib/transfer-trials.mjs'

need(
  process.argv.length === 3 && process.env.XDOC_TEST_BIN && process.env.XDOC_FIELD_DATE,
  'Set XDOC_TEST_BIN and XDOC_FIELD_DATE. Usage: node tools/transfer-pilot.mjs <fresh-dir>',
)
const root = resolveFilesystemPath(process.argv[2])
mkdirSync(root)
const rows = read(new URL('./tests/fixtures/design-roadmap/transfer-pilot.json', import.meta.url))
const results = {}
for (const task of rows) {
  const folder = join(root, task.id)
  mkdirSync(folder)
  const runner = studyRunner(folder)
  const group = (results[task.id] = {})
  const original = { ...task, pages: 2 }
  const revised = structuredClone(original)
  switch (task.category) {
    case 'business':
      revised.rows.reverse()
      revised.rows[0][1] = 120
      break
    case 'mechanism':
      revised.steps.unshift('清点')
      break
    case 'product':
      revised.offset = 1 - task.offset
      break
    case 'text':
      revised.items.reverse()
      break
  }
  function build(key, arm, input, base, builder) {
    builder.create(arm, input, trialPlan(input, arm, 'pilot'))
    group[key] = inspectTrial(join(base, arm), input, arm, 'pilot')
    if (task.category === 'product') {
      const { slides } = read(join(base, arm, 'design-inspect.json'))
      checkProductFrame(slides[1], input, arm === 'A')
    }
    console.log(task.id, key, 'verified')
  }
  for (const arm of arms) build(arm, arm, original, folder, runner)
  const revision = join(folder, 'revision')
  mkdirSync(revision)
  build('edit', 'B', revised, revision, studyRunner(revision))
  same(group.B.copy, group.A.copy, 'Visual variant changed words')
  same(group.B.bound.pages[0], group.edit.bound.pages[0], 'Unrelated opening changed')
  need(group.B.bound.pages[1] !== group.edit.bound.pages[1], 'Edit lost in render')
}
save(join(root, 'pilot.json'), results)
