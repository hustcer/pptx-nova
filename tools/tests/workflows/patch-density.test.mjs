import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test from 'node:test'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'

const bin = process.env.XDOC_TEST_BIN
test(
  'density controls preserve ordered shapes and a missing final ref cannot publish a partial deck',
  { skip: !bin },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'density-'))
    const run = join(dir, 'run')
    execFileSync(process.execPath, [
      fileURLToPath(new URL('../../benchmark-patch-density.mjs', import.meta.url)),
      bin,
      run,
      'A32',
      'B32',
      'C32x2',
    ])
    const slide = (id) =>
      readPptxPackage(join(run, id + '.json.1.pptx')).partBytes('ppt/slides/slide1.xml')
    assert.ok(slide('A32').equals(slide('B32')))
    const patch = JSON.parse(readFileSync(join(run, 'C32x2.json')))
    const out = join(dir, 'candidate.pptx')
    const sidecar = out + '.xdoc.json'
    execFileSync(bin, ['pptx', 'apply', '-p', join(run, 'A32.json'), '-o', out, '--json'])
    const original = [out, sidecar].map((file) => readFileSync(file))
    const index = patch.ops.length
    patch.ops.push({ op: 'set-shape', slide: 1, shape: { ref: 'missing' }, x: '1pt' })
    const bad = join(dir, 'bad.json')
    writeFileSync(bad, JSON.stringify(patch))
    const fresh = join(dir, 'fresh.pptx')
    for (const target of [fresh, out]) {
      const result = spawnSync(
        bin,
        ['pptx', 'apply', '-p', bad, '-o', target, '--overwrite', '--json'],
        { encoding: 'utf8' },
      )
      assert.notEqual(result.status, 0)
      const { error } = JSON.parse(result.stdout || result.stderr)
      assert.equal(error.opIndex, index)
      assert.equal(error.details.reason, 'target-not-found')
    }
    assert.ok(!existsSync(fresh) && !existsSync(fresh + '.xdoc.json'))
    assert.deepEqual(
      [out, sidecar].map((file) => readFileSync(file)),
      original,
    )
  },
)
