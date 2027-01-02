// B01/B02. Run once per binary in a fresh directory, with identical inputs.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { readPptxPackage } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { developmentPlan } from './lib/design-wave.mjs'

function density(kind, count, pages = 1, active = 1) {
  const ops = Array.from({ length: pages }, () => ({ op: 'add-slide', layout: 'blank' }))
  for (let i = 0; i < count; i++) {
    const slide = Math.floor((i * active) / count),
      name = 'v' + i
    const style = { fill: { type: 'solid', color: '3E6B68' }, line: { noLine: true } }
    const geometry =
      kind === 'C'
        ? {
            op: 'add-freeform',
            path: {
              width: 100,
              height: 100,
              commands: [
                { type: 'move', x: 0, y: 100 },
                { type: 'cubic', x1: 20, y1: 0, x2: 80, y2: 0, x: 100, y: 100 },
                { type: 'close' },
              ],
            },
          }
        : { op: 'add-shape', kind: 'rectangle' }
    ops.push({
      ...geometry,
      slide,
      name,
      as: name,
      x: 20 + 14 * (i % 32) + 'pt',
      y: 20 + 14 * Math.floor(i / 32) + 'pt',
      w: '10pt',
      h: '10pt',
      ...(kind === 'A' ? style : {}),
    })
    if (kind !== 'A') ops.push({ op: 'set-shape', slide, shape: { ref: name }, ...style })
  }
  return { schemaVersion: 'pptx-patch/v1', ops }
}

// Millisecond operation timings are diagnostic. Only wall time includes startup,
// patch parsing, post-apply checks, JSON output and (on apply) packaging.
function blocks(results) {
  const rows = {}
  let index = -1
  for (const { op, durationMs } of results) {
    if (op === 'add-slide') continue
    if (op !== 'set-shape') index++
    const bucket = Math.floor(index / 32)
    const series = (rows[op] ??= [])
    series[bucket] = (series[bucket] ?? 0) + durationMs
  }
  return rows
}

function validateSlides(out, patch, grid) {
  const pkg = readPptxPackage(out)
  const slides = pkg.slides()
  assert.equal(slides.length, patch.ops.filter((o) => o.op === 'add-slide').length)
  if (!grid) return
  for (const [i, slide] of slides.entries()) {
    const root = pkg.partTree(slide.part)
    const child = (node, local) =>
      node.children.find((n) => n.uri === root.uri && n.local === local)
    const tree = child(child(root, 'cSld'), 'spTree')
    const names = tree.children
      .filter((n) => n.uri === root.uri && n.local === 'sp')
      .map(
        (shape) =>
          child(child(shape, 'nvSpPr'), 'cNvPr').attrs.find((a) => !a.uri && a.local === 'name')
            ?.value,
      )
    assert.deepEqual(
      names,
      patch.ops.filter((o) => o.slide === i && o.as).map((o) => o.as),
    )
  }
}

function benchmark(bin, dir, id) {
  const match = /^([ABC])([1-9]\d*)(?:x(1|2|4|8|16))?$/.exec(id)
  if (id !== 'operations' && (!match || +match[2] > 1024 || +match[2] < +(match[3] ?? 1)))
    throw Error('Invalid case: ' + id)
  const file = join(dir, id + '.json')
  const patch = match
    ? density(match[1], +match[2], match[3] ? 16 : 1, +(match[3] ?? 1))
    : developmentPlan('operations', 'A').plan.patch
  writeFileSync(file, JSON.stringify(patch), { flag: 'wx' })
  const times = { dry: [], apply: [] }
  for (let i = 0; i < 4; i++) {
    for (const mode of i % 2 ? ['apply', 'dry'] : ['dry', 'apply']) {
      const out = file + '.' + i + '.pptx'
      const args = [
        'pptx',
        'apply',
        '-p',
        file,
        '--detail',
        'summary',
        '--json',
        ...(mode === 'dry' ? ['--dry-run'] : ['--no-sidecar', '-o', out]),
      ]
      const start = performance.now()
      const raw = execFileSync(bin, args, { maxBuffer: 16 * 1024 * 1024 })
      const ms = performance.now() - start
      writeFileSync(file + '.' + i + '.' + mode + '.json', raw)
      const report = JSON.parse(raw)
      assert.equal(report.status, 'success')
      assert.deepEqual(report.semanticIssues, [])
      assert.equal(report.opResults.length, patch.ops.length)
      if (i)
        times[mode].push({
          ms: Math.round(ms),
          reportBytes: raw.length,
          by32: match ? blocks(report.opResults) : undefined,
        })
      if (mode === 'apply') validateSlides(out, patch, Boolean(match))
    }
  }
  const median = (rows) => rows.map((r) => r.ms).sort((a, b) => a - b)[1]
  return { id, dryMs: median(times.dry), applyMs: median(times.apply), times }
}

const [bin, dir, ...cases] = process.argv.slice(2)
if (!dir || !cases.length)
  throw Error(
    'Usage: node tools/benchmark-patch-density.mjs BIN NEW_DIR operations A32 B128 C256 A256x16',
  )
mkdirSync(dir)
const version = execFileSync(bin, ['--version'], { encoding: 'utf8' }).trim()
for (const id of cases) {
  const result = benchmark(bin, dir, id)
  writeFileSync(join(dir, id + '.timing.json'), JSON.stringify({ version, ...result }, null, 2))
  console.log(id, result.dryMs, result.applyMs)
}
