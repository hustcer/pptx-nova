// Rehearse the roadmap examples through the unmodified standard Create gates.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { moveStations, comparePhotos, compareRoutes } from './lib/route-edits.mjs'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { cliPath } from '../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { routeExhibit } from '../pptx-nova/assets/deckkits/cartesian/exhibit.mjs'
import { header } from '../pptx-nova/scripts/lib/images/raster.mjs'
import { planRouteStudy } from '../pptx-nova/scripts/lib/create/route-study.mjs'
import { operationsSource } from './tests/helpers/operations-pilot.mjs'
import { routeBaseline } from './lib/route-baseline.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
const here = fileURLToPath(new URL('.', import.meta.url))
const read = (p) => JSON.parse(readFileSync(p))
const [mode, directory] = process.argv.slice(2)
if (
  (mode === 'photos' && !process.argv[4]) ||
  !directory ||
  !['baseline', 'route', 'photos'].includes(mode)
)
  throw Error('Usage: node tools/route-study.mjs baseline|route|photos <fresh-dir> [photo-dir]')
const root = resolveFilesystemPath(directory)
mkdirSync(root)
const bin = process.env.XDOC_TEST_BIN || 'xdoc'
const env = { ...process.env, XDOC_FIELD_DATE: process.env.XDOC_FIELD_DATE || '2026-12-26' }
const run = (program, args) =>
  execFileSync(program, args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 })
const cli = (name, ...args) => run(process.execPath, [cliPath('create/' + name + '.mjs'), ...args])
const write = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const version = run(bin, ['--version']).trim()
writeFileSync(
  join(root, 'capabilities.json'),
  run(bin, [
    'schema',
    '--mode',
    'ops',
    '--ops',
    'add-freeform,add-connector,set-shape,add-image',
    '--minimal',
  ]),
)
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
function create(name, source, plan) {
  const start = performance.now()
  const dir = join(root, name),
    file = (key) => join(dir, key + '.json'),
    input = join(root, name + '.json'),
    output = join(dir, 'output.pptx')
  write(input, source)
  const extra = []
  if (plan) {
    mkdirSync(dir)
    if (source.photo) extra.push('--assets', preparePhoto(name, dir))
    const { content, lock } = plan
    lock.output = { runDir: dir, finalPptx: output }
    write(file('outline'), lock.slides)
    write(file('deck_lock'), lock)
    write(file('content'), content)
  } else {
    cli('story', '--requests', input, dir)
    extra.push('--request-source', input)
  }
  const args = [
    '--xdoc-bin',
    bin,
    '--run-dir',
    dir,
    '--content',
    file('content'),
    '--lock',
    file('deck_lock'),
    '--output',
    output,
    '--json-full',
    '--progress',
    'off',
    ...extra,
  ]
  const result = JSON.parse(cli('run', ...args))
  if (!result.machineGatesPassed || result.status !== 'needs-visual-review')
    throw Error(name + ' requires a canonical candidate')
  if (run(bin, ['--version']).trim() !== version) throw Error('Runtime changed during replay')
  const phases = result.phases.map((p) => p.name)
  const manifest = read(join(dir, 'visual-evidence/manifest.json'))
  const renderedFonts = [
    ...new Set(
      manifest.evidence.flatMap((e) => {
        const f = e.metrics?.renderedFont
        return f ? [f.requested + ' → ' + f.resolved + ' (' + f.status + ')'] : []
      }),
    ),
  ]
  const record = {
    name,
    renderedFonts,
    version,
    node: process.version,
    platform: process.platform,
    date: env.XDOC_FIELD_DATE,
    model: 'Frozen authored inputs, no model calls during replay',
    sourceHash: fileSha256(input),
    candidateHash: fileSha256(join(dir, 'candidate.pptx')),
    design: read(file('design-plan')).designVersion,
    fonts: read(file('deck_lock')).fonts,
    elapsedMs: Math.round(performance.now() - start),
    createCalls: 1,
    phases,
    phaseCalls: phases.length,
    storyCalls: plan ? 0 : 1,
    modelCalls: 0,
    warnings: result.warnings,
    gates: result.gates,
    args,
  }
  write(file('study'), record)
  console.log(name, record.elapsedMs, record.candidateHash, phases)
}
if (mode === 'baseline') {
  create('operations', operationsSource())
  const task = fixture('route')
  create('route', task, routeBaseline(task))
}

if (mode === 'route') {
  const task = fixture('route')
  create('route', task, planRouteStudy(task))
  moveStations(join(root, 'route'), (args) => run(bin, args))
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
