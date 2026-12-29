// P2-3 controlled study. Keep experimental geometry out of the production kit.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { studioPlan } from './lib/studio-transfer.mjs'

const source = new URL('./tests/fixtures/design-roadmap/studio-transfer.json', import.meta.url)
const { content, lock, choreography } = studioPlan(
  JSON.parse(readFileSync(source)),
  'editorial-photo',
)
const out = process.argv[2]
if (!out) throw Error('Pass a fresh output directory')
mkdirSync(out)
function save(name, value) {
  writeFileSync(join(out, name + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
}
save('lock', lock)
save('motion', choreography)
save('baseline', content)

function rectangle(id, tone, x, y, w, h) {
  return {
    id,
    tone,
    points: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
  }
}

function landscape(original, variant) {
  const layers = []
  for (let i = 0; i < 4; i++) {
    const [sky, house, door] = original.slice(i * 3, i * 3 + 3)
    const [x, y] = sky.points[0]
    function layer(id, tone, points) {
      layers.push({ id: id + i, tone, points: points.map(([u, v]) => [x + u, y + v]) })
    }
    layers.push(sky)
    layer('ridge', 'line', [
      [0, 265],
      [104, 130],
      [262, 319],
      [384, 201],
      [486, 268],
      [486, 465],
      [0, 465],
    ])
    layers.push(house, door)
    if (variant === 'blocked')
      layer('bank', 'accent', [
        [0, 210],
        [76, 255],
        [320, 465],
        [0, 465],
      ])
    if (variant !== 'ridge')
      layer('slope', 'signal', [
        [486, 254],
        [486, 465],
        [variant === 'blocked' ? 214 : 350, 465],
        [413, 389],
      ])
  }
  return layers
}

function proof(steps) {
  // Narrow the flanking arrows around their new common horizontal axis.
  for (const step of [steps[0], steps[2]]) {
    step.points = step.points.map(([x, y]) => [x, Math.round(500 + (y - 650) * 0.52)])
  }
  return [
    ...steps,
    rectangle('print', 'mist', 394, 105, 212, 790),
    rectangle('image', 'line', 406, 155, 188, 540),
    {
      id: 'studio',
      tone: 'sea',
      points: [
        [471, 695],
        [471, 385],
        [500, 310],
        [529, 385],
        [529, 695],
      ],
    },
    rectangle('entry', 'signal', 494, 565, 12, 130),
    {
      id: 'hill',
      tone: 'accent',
      points: [
        [594, 485],
        [594, 695],
        [548, 695],
      ],
    },
    ...['mint', 'line', 'signal', 'accent', 'sea', 'ink'].map((tone, i) => {
      const edge = (n) => Math.round(406 + (n * 188) / 6)
      return rectangle('tone' + i, tone, edge(i), 743, edge(i + 1) - edge(i), 97)
    }),
  ]
}

for (const variant of ['blocked', 'ridge', 'mixed']) {
  const candidate = structuredClone(content)
  const frame = candidate.slides.find((s) => s.pageId === 'framing').data
  const workflow = candidate.slides.find((s) => s.pageId === 'proof').data
  frame.artwork = landscape(frame.artwork, variant)
  workflow.artwork = proof(workflow.artwork)
  save(variant, candidate)
}
