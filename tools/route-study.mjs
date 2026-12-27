// Rehearse the roadmap examples through the unmodified standard Create gates.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { moveStations, comparePhotos, compareRoutes } from './lib/route-edits.mjs'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { directionPlan } from './lib/design-directions.mjs'
import { verifyRehearsal } from './lib/route-rehearsal.mjs'
import { routeExhibit } from '../pptx-nova/assets/deckkits/cartesian/exhibit.mjs'
import { header } from '../pptx-nova/scripts/lib/images/raster.mjs'
import { planRouteStudy } from '../pptx-nova/scripts/lib/create/route-study.mjs'
import { routeChoreography } from '../pptx-nova/scripts/lib/create/route-motion.mjs'
import { operationsSource } from './tests/helpers/operations-pilot.mjs'
import { routeBaseline } from './lib/route-baseline.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
const here = fileURLToPath(new URL('.', import.meta.url))
const read = (p) => JSON.parse(readFileSync(p))
const [mode, directory] = process.argv.slice(2)
if (
  (mode === 'photos' && !process.argv[4]) ||
  !directory ||
  !['baseline', 'route', 'photos', 'continuity', 'motion', 'rehearsal'].includes(mode)
)
  throw Error(
    'Usage: node tools/route-study.mjs baseline|route|photos|continuity|motion|rehearsal <fresh-dir> [photo-dir]',
  )
const root = resolveFilesystemPath(directory)
mkdirSync(root)
const { create: build, xdoc } = studyRunner(root)
function create(name, source, plan) {
  const record = build(name, source, plan, preparePhoto)
  console.log(name, record.elapsedMs, record.candidateHash, record.phases)
}
const write = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const fixture = (name) => read(join(here, 'tests/fixtures/design-roadmap', name + '.json'))
function preparePhoto(name, dir) {
  const path = 'subject.jpg'
  const download = resolveFilesystemPath(process.argv[4] + '/' + name + '.jpg')
  const { downloadSha256, sha256, url, credit } = fixture('photos')[name]
  if (fileSha256(download) !== (downloadSha256 ?? sha256))
    throw Error('Unexpected photographic input: ' + name)
  const bytes = readFileSync(download)
  // This particular Apollo 8 download has two trailing bytes after the JPEG end marker.
  writeFileSync(join(dir, path), downloadSha256 ? bytes.subarray(0, -2) : bytes, { flag: 'wx' })
  const { width, height } = header(readFileSync(join(dir, path)))
  const manifest = join(dir, 'assets_manifest.json')
  const { slotId, kind, fitPolicy } = routeExhibit.photo
  write(manifest, {
    schemaVersion: 'pptx-nova-assets-manifest/v1',
    entries: [
      {
        id: 'subject',
        kind,
        path,
        status: 'available',
        source: { kind: 'web', url, credit, sha256: downloadSha256 ?? sha256 },
        licenseRisk: 'low',
        pptxUse: {
          slotId,
          sourcePixels: { width, height },
          fitPolicy,
        },
      },
    ],
  })
  return manifest
}
if (mode === 'baseline') {
  create('operations', operationsSource())
  const task = fixture('route')
  create('route', task, routeBaseline(task))
}

function createEdition(name, plan, animated) {
  const { routeStudy } = plan.lock
  if (animated) plan.choreography = routeChoreography(routeStudy)
  create(name, routeStudy.task, plan)
}

if (mode === 'continuity' || mode === 'motion' || mode === 'rehearsal') {
  const { plan } = directionPlan('route', 'compare', true)
  if (mode === 'rehearsal') {
    rehearse(plan)
    rehearse(planRouteStudy(fixture('print-proof')))
  } else createEdition('compare', plan, mode === 'motion')
}

function rehearse(plan) {
  const { task } = plan.lock.routeStudy
  createEdition(task.id + '-motion', structuredClone(plan), true)
  createEdition(task.id + '-reduced', plan, false)
  write(join(root, task.id + '-rehearsal.json'), verifyRehearsal(root, task, xdoc))
}

if (mode === 'route') {
  const task = fixture('route')
  create('route', task, planRouteStudy(task))
  moveStations(join(root, 'route'), xdoc)
  const alternate = fixture('alternate-route')
  create('alternate', alternate, planRouteStudy(alternate))
  compareRoutes(root)
}

if (mode === 'photos') {
  for (const [name, record] of Object.entries(fixture('photos'))) {
    const { sha256, credit, anchor, span } = record,
      photo = { sha256, credit, anchor, span }
    const task = { ...fixture('photo-route'), photo: { id: 'subject', ...photo } }
    create(name, task, planRouteStudy(task))
  }
  comparePhotos(root)
}
