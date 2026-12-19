import { deflateSync } from 'node:zlib'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { cartesianImageContent } from './asset-fixtures.mjs'
import { writeJson, skillPath } from './common.mjs'
import { version } from '../../../pptx-nova/scripts/lib/images/common.mjs'

export const rasterAvailable = spawnSync('xdoc', ['image', 'capabilities']).status === 0
function word(n) {
  const b = Buffer.alloc(4)
  b.writeUInt32BE(n)
  return b
}
function chunk(name, data) {
  const body = Buffer.concat([Buffer.from(name), data])
  let crc = -1
  for (const byte of body) {
    crc ^= byte
    for (let i = 0; i < 8; i++) crc = crc & 1 ? 0xedb88320 ^ (crc >>> 1) : crc >>> 1
  }
  return Buffer.concat([word(data.length), body, word(~crc >>> 0)])
}
export function png(w = 1200, h = 900, color = 0, alpha = 'solid') {
  const line = Buffer.alloc(w * 4 + 1)
  const [left, right] = {
    solid: [255, 255],
    clear: [0, 0],
    partial: [0, 255],
    haze: [254, 255],
    cutout: [0, 253],
    faint: [0, 120],
    trace: [255, 255],
  }[alpha]
  function row(y) {
    for (let x = 0; x < w; x++) {
      const opacity = alpha === 'trace' && x === 0 ? 0 : x < w / 2 ? left : right
      const rgb = typeof color === 'function' ? color(x, y) : color
      line.writeUInt32BE((rgb * 256 + opacity) >>> 0, 1 + 4 * x)
    }
    return Buffer.from(line)
  }
  const lines =
    typeof color === 'function'
      ? Array.from({ length: h }, (_, y) => row(y))
      : Array(h).fill(row(0))
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([word(w), word(h), Buffer.from([8, 6, 0, 0, 0])])),
    chunk('IDAT', deflateSync(Buffer.concat(lines))),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
// Two by one grayscale baseline JPEG with zero DC and end-of-block Huffman codes.
export function jpeg(direction, little = true) {
  const t = Buffer.from(
    little
      ? '49492a0008000000010012010300010000000100000000000000'
      : '4d4d002a00000008000101120003000000010001000000000000',
    'hex',
  )
  t[little ? 18 : 19] = direction
  const hex = (s) => Buffer.from(s, 'hex')
  return Buffer.concat([
    hex('ffd8ffe10022457869660000'),
    t,
    hex('ffdb004300'),
    Buffer.alloc(64, 1),
    hex('ffc0000b080001000201011100ffc400260001'),
    Buffer.alloc(16),
    hex('1001'),
    Buffer.alloc(16),
    hex('ffda0008010100003f003fffd9'),
  ])
}
export function fixture(t, mode = 'manual', pulse = false) {
  const root = mkdtempSync(join(tmpdir(), 'nova-images-'))
  t.after(() => rmSync(root, { force: true, recursive: true }))
  const kit = pulse ? 'midnight-pulse' : 'cartesian'
  const content = cartesianImageContent()
  if (pulse) {
    const c = JSON.parse(
      readFileSync(skillPath('assets/deckkits/midnight-pulse/examples/content.json')),
    )
    content.slides = [c.slides[0]]
    delete content.slides[0].data.emphasis
    content.slides[0].data.title = 'Access at sea'
    content.meta = { deckkit: kit, designScope: 'excerpt' }
  }
  const plan = {
    schemaVersion: version('plan'),
    deckkit: kit,
    style: { preset: 'editorial-photography' },
    items: [
      {
        id: 'wind',
        priority: 'required',
        purpose: 'Concept scene',
        sourcePolicy: 'generate',
        prompt: 'red',
        requestRatio: pulse ? '3:4' : '4:3',
        placements: [
          {
            placementId: 'scene',
            slideKey: 'page',
            slideType: content.slides[0].type,
            slotId: pulse ? 'cover.photo' : 'image.editorial',
            layoutId: pulse ? 'photoRail' : 'image-left',
            fitPolicy: pulse ? 'cover' : 'contain',
          },
        ],
      },
    ],
  }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: 'Image binding',
    artDirection: { mode: 'read' },
    outlinePath: 'outline.json',
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: kit },
    slides: [
      { type: content.slides[0].type, title: 'Access', purpose: 'Concept', rhythm: 'dense' },
    ],
  }
  const config = {
    schemaVersion: version('config'),
    mode,
    allowExternal: true,
    budget: { maxImages: 4, maxRequests: 5, maxRetriesPerImage: 1, maxConcurrency: 2 },
  }
  const file = (name) => join(root, name)
  const args = {
    'run-dir': file('run'),
    plan: file('plan.json'),
    lock: file('lock.json'),
    content: file('content.json'),
    config: file('config.json'),
    out: file('bound'),
  }
  const resume = { 'run-dir': args['run-dir'], config: args.config, resume: true }
  const save = () => {
    for (const [k, v] of Object.entries({ config, plan, lock, content })) writeJson(args[k], v)
  }
  save()
  return { root, file, config, plan, lock, content, args, resume, save }
}
