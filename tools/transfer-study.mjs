// This wave is isolated from the archived twelve topics. Only the reader
// HTML files leave the coordinator, never the mapping, sources or hashes.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { canonicalSha256V1 as hash } from '../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { method } from './lib/design-freeze.mjs'
import { schedule, validateBriefs } from './lib/design-ballot.mjs'
import { reviewPage } from './lib/design-review-page.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { read, save, need, same, pagePath } from './lib/study-evidence.mjs'
import { arms, trialPlan, inspectTrial } from './lib/transfer-trials.mjs'
import { transferScore, verifyReview } from './lib/transfer-ballot.mjs'
import { replaySummary } from './lib/replay-summary.mjs'

const [action, location, ...args] = process.argv.slice(2)
need(
  location && { freeze: 0, build: 0, pack: 1, check: 0, score: 6 }[action] === args.length,
  'Usage: transfer-study.mjs freeze|build|pack|check|score <round-dir> [review.json | six ballots]',
)
const root = resolve(location)
const path = (file) => join(root, file + '.json')
const identity = (files) => hash(files.map((f) => fileSha256(new URL(f, import.meta.url))))
const scoring = identity([
  'transfer-study.mjs',
  'lib/transfer-ballot.mjs',
  'lib/design-ballot.mjs',
  'lib/design-review-page.mjs',
  'lib/study-evidence.mjs',
])
function freeze() {
  const { runtime, method: base, node, platform, version, binary, date } = method()
  const tasks = read(
    new URL('./tests/fixtures/design-roadmap/transfer-briefs.json', import.meta.url),
  ).map((t) => ({
    ...t,
    pages: 2,
    language: 'mixed',
    assets: [],
    required: [t.brief, t.detail],
  }))
  validateBriefs(tasks)
  return {
    schema: 'transfer-study/v1',
    base,
    runtime,
    node,
    platform,
    version,
    binary,
    date,
    scoring,
    experiment: identity([
      'lib/transfer-exhibits.mjs',
      'lib/transfer-trials.mjs',
      'lib/replay-summary.mjs',
    ]),
    conditions:
      'Static two-page synthetic Cartesian excerpts. Fixed inputs, no model calls. A standard wide, B new arrangement with identical words, C B with a conclusion heading.',
    criteria:
      'Six independent readers. B beauty needs 8 topics and all categories. C understanding needs 8 topics by correct count, then faster median only if both perfect. No accuracy loss and lower median correct time. Report preference separately. No automatic promotion.',
    tasks,
  }
}
if (action === 'freeze') {
  const manifest = freeze()
  mkdirSync(root)
  save(path('method'), manifest)
  console.log(hash(manifest))
  process.exit(0)
}
const manifest = read(path('method')),
  batch = hash(manifest),
  tasks = manifest.tasks
const output = join(root, 'packets')
const packet = (i) => join(output, 'reader-' + (i + 1) + '.html')
const packetHashes = () => Array.from({ length: 6 }, (_, i) => fileSha256(packet(i)))
const armFolder = (id, arm) => join(root, 'candidates', id, arm)
function inspect() {
  const results = {},
    rows = []
  for (const t of tasks) {
    const group = (results[t.id] = {})
    for (const arm of arms) {
      const r = inspectTrial(armFolder(t.id, arm), t, arm, batch)
      same([r.version, r.bound.date], [manifest.version, manifest.date], 'Changed version or date')
      group[arm] = r
      const { elapsedMs, renderMs, renders } = r
      rows.push({ id: t.id, arm, pages: t.pages, elapsedMs, renders, renderMs })
      same(r.bound.declared, group.A.bound.declared, 'Mixed fonts')
    }
    same(group.A.copy, group.B.copy, 'Changed visual copy: ' + t.id)
    same(group.A.bound.pages[0], group.B.bound.pages[0], 'Visual cover drift')
    same(group.B.bound.pages[1], group.C.bound.pages[1], 'Conclusion arm changed evidence')
    need(
      group.A.bound.pages[1] !== group.B.bound.pages[1] &&
        group.B.bound.pages[0] !== group.C.bound.pages[0],
      'No treatment difference',
    )
  }
  const { matchesArchive: _archive, ...cost } = replaySummary(rows)
  return { batch, results, cost }
}
if (action === 'score') {
  const coordinator = read(path('coordinator')),
    seal = read(path('seal'))
  same(scoring, manifest.scoring, 'Changed scoring')
  same(
    seal,
    { batch, packets: packetHashes(), coordinator: hash(coordinator) },
    'Changed reader pack',
  )
  same(coordinator.batch, batch, 'Wrong batch')
  same(coordinator.report, hash(read(path('report'))), 'Changed report')
  verifyReview(tasks, coordinator.review, batch)
  const report = transferScore(
    tasks,
    coordinator.assignments,
    args.map((f) => read(resolve(f))),
  )
  console.log(JSON.stringify({ batch, ...report }, null, 2))
  process.exit(0)
}
same(freeze(), manifest, 'Changed freeze. Start a fresh round.')
if (action === 'build') {
  mkdirSync(join(root, 'candidates'))
  for (const [index, t] of tasks.entries()) {
    const dir = join(root, 'candidates', t.id)
    mkdirSync(dir)
    const runner = studyRunner(dir)
    for (let i = 0; i < arms.length; i++) {
      const arm = arms[(i + index) % arms.length]
      const r = runner.create(arm, t, trialPlan(t, arm, batch))
      console.log(t.id, arm, r.elapsedMs)
    }
  }
  same(freeze(), manifest, 'Changed during build')
  save(path('report'), inspect())
  const notes = Object.fromEntries(
    tasks.map((t) => [
      t.id,
      { facts: false, copy: false, conditions: false, assets: false, observation: '' },
    ]),
  )
  save(path('review-template'), { batch, notes })
} else {
  const report = read(path('report'))
  same(inspect(), report, 'Changed candidate or timing')
  if (action === 'pack') {
    const review = read(resolve(args[0]))
    verifyReview(tasks, review, batch)
    const assignments = schedule(tasks)
    const coordinator = { batch, review, report: hash(report), assignments }
    const images = {},
      decks = {}
    for (const { id, pages } of tasks) {
      decks[id] = {}
      for (const arm of arms) {
        decks[id][arm] = Array.from({ length: pages }, (_, i) => {
          const key = randomUUID()
          const file = join(armFolder(id, arm), pagePath(i + 1))
          same(fileSha256(file), report.results[id][arm].bound.pages[i], 'Changed page')
          images[key] = 'data:image/png;base64,' + readFileSync(file, 'base64')
          return key
        })
      }
    }
    mkdirSync(output)
    save(path('coordinator'), coordinator)
    for (const [i, { token, single, pairs }] of assignments.entries()) {
      const rounds = [...single, ...pairs].map(({ id, arm, sides, options }) => {
        const { audience, question } = tasks.find((t) => t.id === id)
        return {
          audience,
          ...(options ? { question, options } : {}),
          decks: (sides ?? [arm]).map((a) => decks[id][a]),
        }
      })
      const html = reviewPage({
        token,
        rounds,
        images: Object.fromEntries(
          Object.keys(images)
            .sort()
            .map((k) => [k, images[k]]),
        ),
      })
      writeFileSync(packet(i), html, { flag: 'wx' })
    }
    save(path('seal'), { batch, packets: packetHashes(), coordinator: hash(coordinator) })
  }
  const coordinator = read(path('coordinator'))
  same(coordinator.report, hash(report), 'Changed report')
  same(
    read(path('seal')),
    { batch, packets: packetHashes(), coordinator: hash(coordinator) },
    'Broken seal',
  )
  console.log(
    JSON.stringify({ batch, cost: report.cost, packets: 6, readerResults: 'not assessed' }),
  )
}
