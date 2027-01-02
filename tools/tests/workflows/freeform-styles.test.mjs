import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  buildRouteStudy,
  planRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { createNativeArtworkPatch } from '../../../pptx-nova/assets/deckkits/shared/native-artwork.mjs'
import { lighthouse } from '../../../pptx-nova/assets/examples/create/lighthouse.mjs'
import { scenePatch } from '../../../pptx-nova/scripts/lib/create/pilot-scene.mjs'
import { lampProfile } from '../../../pptx-nova/scripts/lib/create/measured-illustration.mjs'

// Reference authoring path for XML, inspect and rendered comparisons only.
function separateStyles(patch) {
  return {
    ...patch,
    ops: patch.ops.flatMap((op) => {
      if (op.op !== 'add-freeform') return [op]
      const { fill, line, effect, ...shape } = op
      assert.ok(fill && line)
      return [
        shape,
        { op: 'set-shape', slide: op.slide, shape: { name: op.name }, fill, line, effect },
      ]
    }),
  }
}

test(
  'inline freeform styles preserve native slide XML, inspect and preview',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'freeform-styles-'))
    const run = (args) =>
      execFileSync(process.env.XDOC_TEST_BIN, args, {
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
      })
    const task = JSON.parse(
      readFileSync(new URL('../fixtures/design-roadmap/route.json', import.meta.url)),
    )
    const { content, lock } = planRouteStudy(task)
    const artwork = createNativeArtworkPatch({
      slide: 0,
      frame: [1, 1, 3, 2],
      kind: 'connections',
      palette: { surface: 'FFFFFF', ink: '112233', accent: 'AABBCC', secondary: 'DDEEFF' },
    })
    artwork.ops.unshift({ op: 'add-slide', layout: 'blank' })
    const lamp = lampProfile({
      slide: 0,
      name: 'Lamp',
      box: [5, 1, 2, 4],
      extended: true,
      line: { color: '146C94', width: '2pt' },
    })
    const styled = {
      schemaVersion: artwork.schemaVersion,
      ops: [
        artwork.ops[0],
        lamp,
        {
          ...artwork.ops.find((op) => op.fill?.type === 'solid'),
          effect: {
            shadow: { color: '112233', blur: '4pt', distance: '2pt', angle: 45 },
            softEdge: { radius: '1pt' },
          },
          fill: {
            type: 'gradient',
            angle: 90,
            stops: [
              { position: 0, color: '00A099' },
              { position: 1, color: '112233' },
            ],
          },
          line: { color: '123456', width: '2pt', dash: 'dash' },
        },
      ],
    }
    for (const [name, input] of [
      ['artwork', artwork],
      ['effects', styled],
      ['pilot', scenePatch(lighthouse())],
      ['route', buildRouteStudy(content, lock).patch],
    ]) {
      function render(mode, body) {
        const file = join(dir, name + mode),
          out = file + '.pptx'
        const json = JSON.stringify(body)
        writeFileSync(file + '.json', json)
        const args = ['pptx', 'apply', '-p', file + '.json', '-o', out, '--json']
        const times = []
        for (const flags of [['--dry-run'], []]) {
          const start = performance.now()
          const report = JSON.parse(run([...args, ...flags]))
          times.push(Math.round(performance.now() - start))
          assert.equal(report.status, 'success')
          assert.deepEqual(report.semanticIssues, [])
        }
        t.diagnostic(
          JSON.stringify({
            name,
            mode,
            ops: body.ops.length,
            bytes: Buffer.byteLength(json),
            ms: times,
          }),
        )
        const pkg = readPptxPackage(out)
        const inspect = JSON.parse(run(['pptx', 'inspect', out, '--json']))
        run(['pptx', 'preview', out, '--output-dir', file, '--dpi', '144', '--json'])
        const png = readdirSync(file)
          .filter((f) => f.endsWith('.png'))
          .sort()
        assert.equal(png.length, pkg.slides().length)
        return {
          slides: inspect.slides,
          xml: pkg.slides().map((s) => pkg.partBytes(s.part)),
          png: png.map((f) => readFileSync(join(file, f))),
        }
      }
      const controls = separateStyles(input)
      assert.ok(controls.ops.length > input.ops.length)
      assert.deepEqual(render('inline', input), render('separate', controls))
    }
  },
)
