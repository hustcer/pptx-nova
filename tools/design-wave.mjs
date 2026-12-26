import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { waveIds, developmentIds, developmentPlan, formalPlan } from './lib/design-wave.mjs'
import { verifyMethod } from './lib/design-freeze.mjs'
import { canonicalSha256V1 as hash } from '../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { need, read, same, save, evidence } from './lib/study-evidence.mjs'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { header } from '../pptx-nova/scripts/lib/images/raster.mjs'

const [, , directory, photoDir, only, freezePath, inputPath] = process.argv
const full = only === '--full'
need(
  directory &&
    photoDir &&
    (!only || developmentIds.includes(only) || (full && freezePath && inputPath)),
  'Usage: node tools/design-wave.mjs <fresh-dir> <photo-dir> [topic | --full method.json copy.json]',
)
const root = resolveFilesystemPath(directory)
mkdirSync(root)
function photos(_, dir) {
  const files = read(new URL('./tests/fixtures/design-roadmap/photos.json', import.meta.url))
  const entries = Object.entries(files).map(([id, { url, credit, sha256, downloadSha256 }]) => {
    const path = id + '.jpg',
      input = join(photoDir, path)
    same(fileSha256(input), downloadSha256 ?? sha256, 'Incorrect source ' + id)
    const original = readFileSync(input)
    const bytes = downloadSha256 ? original.subarray(0, -2) : original
    writeFileSync(join(dir, path), bytes, { flag: 'wx' })
    same(fileSha256(join(dir, path)), sha256, 'Incorrect image ' + id)
    const { width, height } = header(bytes)
    return {
      id,
      kind: 'image',
      status: 'available',
      path,
      source: { kind: 'web', url, credit, sha256: downloadSha256 ?? sha256 },
      licenseRisk: 'low',
      pptxUse: { slotId: 'image.editorial', sourcePixels: { width, height }, fitPolicy: 'contain' },
    }
  })
  const out = join(dir, 'assets_manifest.json')
  save(out, { schemaVersion: 'pptx-nova-assets-manifest/v1', entries })
  return out
}
const config = {}
let batch
if (full) {
  config.method = read(freezePath)
  const digest = verifyMethod(config.method)
  config.inputs = read(inputPath)
  same(
    Object.keys(config.inputs).sort(),
    [...config.method.heldOut].sort(),
    'Missing or extra held-out inputs',
  )
  batch = hash({ digest, inputs: config.inputs })
  save(join(root, 'batch.json'), { batch, ...config })
}
for (const id of full ? [...developmentIds, ...config.method.heldOut] : only ? [only] : waveIds) {
  const base = join(root, id)
  mkdirSync(base)
  const runner = studyRunner(base)
  const row = {
    fixedCopyReviewed: false,
    factsReviewed: false,
    assetsReviewed: false,
    conditionsReviewed: false,
  }
  for (const arm of ['A', 'B', 'C']) {
    const { source, plan } = full ? formalPlan(id, arm, config.inputs) : developmentPlan(id, arm)
    plan.lock.designStudy = { topic: id, name: arm, stage: 'trial', ...(full ? { batch } : {}) }
    const run = runner.create(arm, source, plan, photos)
    row[arm] = join(base, arm)
    evidence(row[arm])
    console.log(id, arm, run.elapsedMs, run.candidateHash)
  }
  config[id] = row
}
if (full) verifyMethod(config.method)
save(join(root, 'config-template.json'), config)
