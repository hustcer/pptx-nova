// Read-only audit of a local formal replay. Never open ballots or modify a frozen study.
import { join } from 'node:path'
import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { canonicalSha256V1 as hash } from '../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { verifyMethod } from './lib/design-freeze.mjs'
import { need, same, read, evidence } from './lib/study-evidence.mjs'
import { replayArms, replaySummary } from './lib/replay-summary.mjs'

need(process.argv.length === 3, 'Usage: node tools/design-replay-report.mjs <formal-pack>')
const dir = resolve(process.argv[2])
const coordinator = read(join(dir, 'coordinator.json'))
const { config, tasks, records, assignments } = coordinator
const seal = read(join(dir, 'seal.json'))
const historical = read(
  new URL('./tests/fixtures/design-roadmap/formal-observations.json', import.meta.url),
)
const photos = read(new URL('./tests/fixtures/design-roadmap/photos.json', import.meta.url))
same(seal.coordinator, hash(coordinator), 'Changed coordinator')
const digest = verifyMethod(config.method)
same(seal.batch, hash({ digest, inputs: config.inputs }), 'Changed batch')
same(hash(tasks), config.method.briefs, 'Changed briefs')
same(assignments.length, 6, 'Incomplete assignment')
same(
  seal.packets,
  assignments.map((_, i) => fileSha256(join(dir, 'reader-' + (i + 1) + '.html'))),
  'Changed reader packet',
)
const rows = []
for (const { id, pages } of tasks) {
  const entry = records[id]
  same(entry.A.copy, entry.B.copy, 'Changed visual treatment copy')
  for (const arm of replayArms) {
    const folder = resolve(config[id][arm]),
      record = entry[arm]
    const bound = evidence(folder)
    for (const [key, value] of Object.entries(bound))
      same(value, record[key], 'Changed ' + id + ' ' + arm + ' ' + key)
    same(bound.pages.length, pages, 'Changed page count')
    same(record.source, entry.A.source, 'Source differs between arms')
    const study = read(join(folder, 'study.json'))
    const { performance } = read(join(folder, 'create-run-summary.json'))
    same(study.candidateHash, bound.pptx, 'Study candidate mismatch')
    same(study.sourceHash, fileSha256(folder + '.json'), 'Study input mismatch')
    same(record.source, hash(read(folder + '.json')), 'Changed source')
    if (id === 'earth') {
      for (const [name, photo] of Object.entries(photos))
        same(fileSha256(join(folder, name + '.jpg')), photo.sha256, 'Changed photograph: ' + name)
    }
    same(study.name, arm, 'Wrong study arm')
    for (const key of ['date', 'version', 'platform', 'node'])
      same(study[key], config.method[key], 'Mixed ' + key)
    const lock = read(join(folder, 'deck_lock.json'))
    same(lock.mode, 'express', 'Expected Express')
    same(
      lock.designStudy,
      { topic: id, name: arm, stage: 'trial', batch: seal.batch },
      'Unexpected study arm or batch',
    )
    same(study.modelCalls, 0, 'Unexpected model invocation')
    same(study.createCalls, 1, 'Unexpected Create count')
    same(performance.previewSlideCount, pages, 'Incomplete render')
    same(
      performance.previewRenderInvocations,
      performance.render.previewRenderInvocations,
      'Inconsistent render count',
    )
    need(
      Number.isFinite(performance.totalMs) &&
        performance.totalMs > 0 &&
        performance.renderMs <= performance.totalMs &&
        study.elapsedMs + 1 >= performance.totalMs,
      'Invalid runner timing',
    )
    rows.push({
      id,
      arm,
      pages,
      elapsedMs: study.elapsedMs,
      renders: performance.previewRenderInvocations,
      renderMs: performance.renderMs,
      matchesArchive: historical.topics[id]?.arms[arm] === bound.pptx,
      fallback: bound.fonts.some((f) => f.includes('glyph-fallback')),
    })
  }
}
console.log(
  JSON.stringify(
    { batch: seal.batch, archive: historical.run, ...replaySummary(rows), rows },
    null,
    2,
  ),
)
