// Local distribution only. Never share the coordinator file with readers.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { join } from 'node:path'
import { resolveFilesystemPath as resolve } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { canonicalSha256V1 as hash } from '../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { evidence, need, pagePath, read, same, save } from './lib/study-evidence.mjs'
import { schedule, score, validateBriefs } from './lib/design-ballot.mjs'
import { reviewPage } from './lib/design-review-page.mjs'
import { directions } from './lib/design-directions.mjs'
import { waveIds, wavePlan, formalPlan } from './lib/design-wave.mjs'
import { verifyMethod, scoringIdentity } from './lib/design-freeze.mjs'
import { verifyProductTitle } from '../pptx-nova/scripts/lib/create/product-study.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const briefs = read(new URL('./tests/fixtures/design-roadmap/briefs.json', import.meta.url))
validateBriefs(briefs)
const [mode, path, out, ...rest] = process.argv.slice(2)
need(
  ['pilot', 'wave', 'pack', 'score'].includes(mode) && path && out,
  'Usage: pilot <study-root> <fresh-dir> | wave|pack <config.json> <fresh-dir> | score <pack-dir> <ballot.json> ...',
)
const pilot = mode === 'pilot'
const wave = mode === 'wave'
const tasksFor = (practice, subset) =>
  briefs.filter((t) => (practice ? t.fixture : !subset || waveIds.includes(t.id)))
function waveProof(id, arm, dir, batch, inputs) {
  const { source, plan } = batch ? formalPlan(id, arm, inputs) : wavePlan(id, arm)
  same(read(dir + '.json'), source, 'Changed wave input')
  const lock = read(join(dir, 'deck_lock.json'))
  delete lock.output
  same(
    lock,
    {
      ...plan.lock,
      designStudy: { topic: id, name: arm, stage: 'trial', ...(batch ? { batch } : {}) },
    },
    'Unexpected wave lock',
  )
  same(read(join(dir, 'content.json')), plan.content, 'Changed wave treatment')
  if (id === 'earth') {
    const photos = read(new URL('./tests/fixtures/design-roadmap/photos.json', import.meta.url))
    const assets = join(dir, 'assets_manifest.json')
    const binding = read(join(dir, 'create-binding.json')).files.find((e) => e.path === assets)
    same(binding?.sha256, fileSha256(assets), 'Changed photo manifest')
    const entries = read(assets).entries
    for (const [name, photo] of Object.entries(photos)) {
      same(entries.find((e) => e.id === name)?.path, name + '.jpg', 'Unexpected photograph')
      same(fileSha256(join(dir, name + '.jpg')), photo.sha256, 'Changed photograph')
    }
  }
  const slides = read(join(dir, 'design-inspect.json')).slides
  if (plan.lock.productStudy) verifyProductTitle(slides, plan.lock.productStudy)
  const copy = slides.map((s) =>
    s.shapes
      .map((sh) =>
        sh.textPreview
          ?.replace(/(?<=\p{Script=Han})\s+(?=\p{Script=Han})/gu, '')
          .replace(/\s+/gu, ' ')
          .trim(),
      )
      .filter((t) => t && !(id === 'route' && t === '→'))
      .sort(),
  )
  const patch = read(join(dir, 'patch.json'))
  const notes = patch.ops.filter((o) => o.op === 'set-slide-notes')
  const charts = patch.ops.filter((o) => o.op === 'add-chart').map((o) => [o.slide, o.data])
  if (charts.length) {
    const bound = read(join(dir, 'create-binding.json')).files
    for (const name of ['design-model.json', 'design-readback.json']) {
      const file = join(dir, name)
      same(bound.find((e) => e.path === file)?.sha256, fileSha256(file), 'Missing chart evidence')
    }
    const proof = read(join(dir, 'design-readback.json'))
    need(
      proof.status === 'pass' && proof.checkedCharts === charts.length,
      'Chart readback incomplete',
    )
  }
  if (id === 'operations')
    same(patch, JSON.parse(JSON.stringify(plan.patch)), 'Operations plan drift')
  return { source: hash(source), copy: hash({ copy, notes, charts }) }
}
function prepare() {
  const root = resolve(out)
  const tasks = tasksFor(pilot, wave)
  const config = pilot ? null : read(resolve(path))
  let batch
  if (mode === 'pack') {
    const digest = verifyMethod(config.method)
    batch = hash({ digest, inputs: config.inputs })
    same(
      Object.keys(config.inputs).sort(),
      [...config.method.heldOut].sort(),
      'Unexpected formal inputs',
    )
  }
  const records = {},
    decks = {},
    images = {}
  for (const t of tasks) {
    const { id } = t
    const entry = config?.[id]
    if (!pilot)
      need(
        entry?.fixedCopyReviewed === true &&
          entry.factsReviewed === true &&
          entry.assetsReviewed === true &&
          entry.conditionsReviewed === true,
        'Review source, constraints, copy and assets: ' + id,
      )
    const folders =
      id === 'operations' ? ['trial/paired', 'trial/single'] : ['trial/baseline', 'trial/path']
    if (pilot) {
      const { final } = read(join(resolve(path), id, 'decision.json'))
      need(
        Object.hasOwn(directions[id], final.name) && final.name !== 'baseline',
        'Unknown final direction',
      )
      folders.push('final/' + final.name)
    }
    const rows = {}
    const urls = {}
    for (const [i, arm] of ['A', 'B', 'C'].entries()) {
      const dir = pilot ? join(resolve(path), id, folders[i]) : resolve(entry[arm])
      const proof = evidence(dir)
      same(proof.pages.length, t.pages, 'Page count differs for ' + id)
      const version = read(join(dir, 'xdoc-capabilities.json')).xdoc.version
      need(version, 'Missing runtime')
      rows[arm] = { ...proof, version }
      if (wave || batch) {
        if (batch) {
          same(version, config.method.version, 'Wrong frozen binary version')
          same(proof.date, config.method.date, 'Wrong frozen date')
        }
        Object.assign(rows[arm], waveProof(id, arm, dir, batch, config.inputs))
        same(rows[arm].source, rows.A.source, 'Wave source mismatch')
        if (arm === 'B') same(rows.A.copy, rows.B.copy, 'Wave A/B copy differs')
      }
      if (i)
        for (const key of ['version', 'date', 'declared'])
          same(rows.A[key], rows[arm][key], 'Mixed conditions: ' + id)
      if (pilot) {
        const lock = read(join(dir, 'deck_lock.json'))
        same(
          lock.designStudy,
          { topic: id, stage: folders[i].split('/')[0], name: folders[i].split('/')[1] },
          'Unexpected pilot arm',
        )
        const source = read(dir + '.json')
        const story = lock.requestStory?.input ?? lock.routeStudy?.task
        if (id === 'operations') same(source, story, 'Operations source changed')
        if (id === 'route' && i) same(source.source, story.source, 'Route source changed')
        const data = read(join(dir, 'content.json')).slides.map((s) => {
          const { specimen: _specimen, ...copy } = s.data
          return copy
        })
        rows[arm].source = hash(source)
        rows[arm].copy = hash(data)
        if (i) same(rows.A.source, rows[arm].source, 'Different source')
        if (i === 1) same(rows.A.copy, rows.B.copy, 'A/B copy differs')
      }
      urls[arm] = proof.pages.map((_, j) => {
        const key = randomUUID()
        images[key] =
          'data:image/png;base64,' + readFileSync(join(dir, pagePath(j + 1))).toString('base64')
        return key
      })
    }
    need(
      new Set(Object.values(rows).map((r) => hash(r.pages))).size === 3,
      'Identical treatments for ' + id,
    )
    records[id] = rows
    decks[id] = urls
  }
  mkdirSync(root, { mode: 0o700 })
  const assignments = schedule(tasks)
  const coordinator = { tasks, assignments, records, pilot, wave, config }
  save(join(root, 'coordinator.json'), coordinator)
  for (const [index, { token, single, pairs }] of assignments.entries()) {
    const rounds = [...single, ...pairs].map(({ id, options, arm, sides }) => {
      const { audience, question } = tasks.find((t) => t.id === id)
      return {
        audience,
        ...(options ? { options, question } : {}),
        decks: (sides ?? [arm]).map((a) => decks[id][a]),
      }
    })
    writeFileSync(
      join(root, 'reader-' + (index + 1) + '.html'),
      reviewPage({
        token,
        rounds,
        images: Object.fromEntries(
          Object.keys(images)
            .sort()
            .map((key) => [key, images[key]]),
        ),
      }),
      { flag: 'wx' },
    )
  }
  if (batch)
    save(join(root, 'seal.json'), {
      batch,
      coordinator: hash(coordinator),
      packets: assignments.map((_, i) => fileSha256(join(root, 'reader-' + (i + 1) + '.html'))),
    })
}
if (mode === 'score') {
  const coordinator = read(join(resolve(path), 'coordinator.json'))
  const { tasks, assignments, pilot: practice, wave: subset } = coordinator
  if (!practice && !subset) {
    const seal = read(join(resolve(path), 'seal.json'))
    same(seal.coordinator, hash(coordinator), 'Changed formal assignment or evidence')
    same(coordinator.config.method.scoring, scoringIdentity(), 'Changed scoring rules')
    same(
      seal.packets,
      assignments.map((_, i) => fileSha256(join(resolve(path), 'reader-' + (i + 1) + '.html'))),
      'Changed formal reader packet',
    )
    same(
      seal.batch,
      hash({ digest: hash(coordinator.config.method), inputs: coordinator.config.inputs }),
      'Changed batch',
    )
  }
  same(tasks, tasksFor(practice, subset), 'Brief set changed')
  const result = score(
    tasks,
    assignments,
    [out, ...rest].map((file) => read(resolve(file))),
  )
  if (!practice && !subset) result.batch = read(join(resolve(path), 'seal.json')).batch
  console.log(JSON.stringify(result, null, 2))
} else prepare()
