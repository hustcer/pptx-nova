import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { deflateSync } from 'node:zlib'
import { cliPath } from '../../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'

function pngChunk(name, bytes) {
  const body = Buffer.concat([Buffer.from(name), bytes])
  let crc = 0xffffffff
  for (const byte of body) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  const chunk = Buffer.alloc(bytes.length + 12)
  chunk.writeUInt32BE(bytes.length)
  body.copy(chunk, 4)
  chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, chunk.length - 4)
  return chunk
}

function writePng(root, path, width, height, pixel) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width)
  ihdr.writeUInt32BE(height, 4)
  ihdr.set([8, 6], 8)
  const scanline = width * 4 + 1
  const raw = Buffer.alloc(scanline * height)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) raw.set(pixel(x, y), y * scanline + 1 + 4 * x)
  }
  const bytes = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
  writeFileSync(join(root, path), bytes, { flag: 'wx' })
  return { path, sha256: createHash('sha256').update(bytes).digest('hex') }
}

const xdoc = process.env.XDOC_TEST_BIN
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const save = (path, value) => writeFileSync(path, JSON.stringify(value))

test(
  'movable layers preserve original-grid registration and independent reveal evidence',
  {
    skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64',
  },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-layer-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const run = join(root, 'run')
    const config = join(root, 'config')
    mkdirSync(config)
    const [width, height] = [28, 20]
    const [left, top, w, h] = [2, 2, 23, 16]
    const box = [left, top, w, h]
    const upper = [12, 7, 3, 5]
    const isUpper = (x, y) => x >= 12 && x < 15 && y >= 7 && y < 12
    const floor = (x, y) => [24 + x * 3, 38 + y * 4, 89, 255]
    const front = (x, y) => {
      if (x < 4 || y < 4 || x > 15 || y > 12) return [0, 0, 0, 0]
      const alpha = x === 4 || y === 4 || x === 15 || y === 12 ? 128 : 255
      return [90 + x * 8, 74 + y * 8, 30 + ((x * y * 19) % 160), alpha]
    }
    const binary = (white) => (white ? [255, 255, 255, 255] : [0, 0, 0, 255])
    writePng(root, 'source.png', width, height, (x, y) => {
      if (isUpper(x, y)) return [33, 220, 105, 255]
      const fg = front(x - left - 1, y - top)
      return floor(x, y).map((value, i) =>
        i === 3 ? 255 : Math.round((fg[3] * fg[i] + (255 - fg[3]) * value) / 255),
      )
    })
    const spec = join(root, 'request.json')
    save(spec, {
      schemaVersion: 'reconstruction-request/v1',
      dpi: 72,
      canvas: { widthPt: 280, heightPt: 200 },
      sources: [{ path: 'source.png', ocrRegions: [] }],
    })
    const invoke = (action, args) => {
      const result = spawnSync(
        process.execPath,
        [cliPath(`reconstruction/${action}.mjs`), '--xdoc-bin', xdoc, '--run-dir', run, ...args],
        {
          env: { ...process.env, XDOC_CONFIG_PATH: config },
          encoding: 'utf8',
          timeout: 30_000,
        },
      )
      assert.ifError(result.error)
      return result
    }
    const success = (action, args) => {
      const result = invoke(action, args)
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout)
    }
    success('prepare', ['--spec', spec])
    const plate = writePng(run, 'plate.png', w, h, (x, y) => floor(left + x, top + y))
    const foreground = writePng(run, 'front.png', w, h, front)
    const mask = writePng(run, 'mask.png', width, height, (x, y) => binary(!isUpper(x, y)))
    const occlusion = writePng(run, 'occlusion.png', w, h, (x, y) =>
      binary(isUpper(left + x, top + y)),
    )
    const reveal = writePng(run, 'reveal.png', w, h, (x, y) => floor(left + x, top + y))
    const upperPlate = writePng(run, 'upper.png', upper[2], upper[3], (x, y) =>
      floor(upper[0] + x, upper[1] + y),
    )
    const plan = json(join(run, 'reconstruction-plan.draft.json'))
    plan.pages[0] = {
      ...plan.pages[0],
      surface: 'source-raster',
      limits: [],
      objects: [
        {
          objectId: 'front',
          kind: 'image',
          box,
          asset: foreground,
          basis: 'Known foreground fixture',
          repair: {
            method: 'compose',
            rect: box,
            crop: plate,
            mask,
            basis: 'Clear only the lower layer',
          },
          layer: {
            reveal,
            occlusion,
            occludedBy: 'upper',
            basis: 'Known visible occlusion',
            revealBasis: 'Original fixture ground truth',
          },
        },
        {
          objectId: 'upper',
          kind: 'shape',
          preset: 'rect',
          box: upper,
          basis: 'Known upper rectangle',
          fill: { type: 'solid', color: '21DC69' },
          repair: {
            method: 'compose',
            rect: upper,
            crop: upperPlate,
            basis: 'Clear upper rectangle',
          },
        },
      ],
    }
    const planPath = join(run, 'plan.json')
    const args = ['--plan', planPath]
    const wrongOrder = structuredClone(plan)
    wrongOrder.pages[0].objects.reverse()
    save(planPath, wrongOrder)
    assert.match(invoke('build', args).stderr, /must overlap and be layered above/)
    const wrongOccluder = structuredClone(plan)
    wrongOccluder.pages[0].objects[1].preset = 'ellipse'
    save(planPath, wrongOccluder)
    assert.match(invoke('build', args).stderr, /occluder must be an opaque solid rectangle/)
    const wrongReveal = structuredClone(plan)
    wrongReveal.pages[0].objects[0].layer.reveal = foreground
    save(planPath, wrongReveal)
    assert.match(invoke('build', args).stderr, /differs from the reference/)
    save(planPath, plan)
    const { report } = success('build', args)
    const record = json(report)
    const stage = record.stages[0]
    const [registered] = stage.registeredLayers
    assert.equal(registered.registration.registration.transform.tx, 1)
    assert.equal(registered.registration.registration.evidence.occludedPixels, 15)
    assert.equal(registered.reveal.report.difference.changedInside, 0)
    assert.equal(registered.registration.sources.background, registered.exposed.sha256)
    assert(stage.repairs.every(({ report: repair }) => repair.difference.changedOutside === 0))
    assert.equal(success('build', [...args, '--resume', report]).report, report)

    const wrongBackground = structuredClone(record)
    const reference = stage.background.path.replace(/background\.png$/, 'reference.png')
    const sourceSha = createHash('sha256')
      .update(readFileSync(join(run, reference)))
      .digest('hex')
    wrongBackground.stages[0].background = {
      ...stage.background,
      path: reference,
      sha256: sourceSha,
    }
    wrongBackground.stages[0].backgroundFit.outputSha256 = sourceSha
    save(report, wrongBackground)
    assert.match(
      invoke('build', [...args, '--resume', report]).stderr,
      /Candidate background media changed/,
    )

    const altered = structuredClone(record)
    altered.stages[0].registeredLayers[0].exposed = registered.file
    save(report, altered)
    assert.match(
      invoke('build', [...args, '--resume', report]).stderr,
      /unbound registered layer evidence/,
    )
    delete altered.stages[0].registeredLayers[0].registration.registration.transform
    altered.stages[0].registeredLayers[0].exposed = registered.exposed
    save(report, altered)
    assert.match(
      invoke('build', [...args, '--resume', report]).stderr,
      /unbound registered layer evidence/,
    )
    const inconsistent = structuredClone(record)
    inconsistent.stages[0].registeredLayers[0].registration.registration.evidence.visiblePixels = 0
    save(report, inconsistent)
    assert.match(
      invoke('build', [...args, '--resume', report]).stderr,
      /unbound registered layer evidence/,
    )
    stage.registeredLayers = []
    save(report, record)
    assert.match(
      invoke('build', [...args, '--resume', report]).stderr,
      /incomplete registered layer evidence/,
    )
  },
)
