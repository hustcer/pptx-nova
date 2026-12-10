import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

const checker = fileURLToPath(
  new URL('../../../pptx-nova/scripts/cli/create/check-lock.mjs', import.meta.url),
)

test('check-lock requires media assets only in authored operation slots', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'nova-lock-assets-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const write = (name, value) => {
    const path = join(directory, name)
    writeFileSync(path, JSON.stringify(value))
    return path
  }
  const lock = write('lock.json', {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'studio',
    canvas: { format: 'ppt169' },
    deckkit: { id: 'cartesian' },
    typography: { body: 'Arial, sans-serif' },
    colors: { text: '111111' },
    deckProfile: { primary: 'general-business' },
    slides: [
      {
        slideType: 'cartesianStatementSlide',
        title: 'Assets are scoped',
        claimTitle: 'Assets are scoped',
        proofObject: { kind: 'statement' },
        rhythm: 'anchor',
        layoutIntent: 'statement',
      },
    ],
  })
  const assets = write('assets.json', { schemaVersion: 'pptx-nova-assets-manifest/v1', assets: [] })
  const video = { op: 'add-video', posterFrame: { path: 'poster.png' } }
  const ole = { op: 'add-ole-object', icon: { path: 'icon.png' } }
  const data = {
    op: 'bind-data',
    data: { video, ole, image: { assetSource: { path: 'record.png' } } },
  }
  const run = (ops) => {
    const patch = write('patch.json', { schemaVersion: 'pptx-patch/v1', ops })
    const result = spawnSync(
      process.execPath,
      [checker, '--lock', lock, '--patch', patch, '--assets', assets, '--json'],
      { encoding: 'utf8', timeout: 10000 },
    )
    assert.equal(result.error, undefined)
    return { status: result.status, errors: JSON.parse(result.stdout).errors }
  }

  const slide = { op: 'add-slide' }
  assert.deepEqual(run([slide, data]), { status: 0, errors: [] })
  const checked = run([
    slide,
    data,
    { op: 'if', condition: { kind: 'slide-count', value: 1 }, then: [video], else: [ole] },
  ])
  assert.equal(checked.status, 1)
  assert.deepEqual(
    checked.errors.map(({ code, message }) => [code, message]),
    [
      [
        'patch-asset-not-manifested',
        'patch asset path "poster.png" at ops.2.then.0.posterFrame.path is not registered in assets_manifest.json',
      ],
      [
        'patch-asset-not-manifested',
        'patch asset path "icon.png" at ops.2.else.0.icon.path is not registered in assets_manifest.json',
      ],
    ],
  )
})
