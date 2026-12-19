import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync } from 'node:fs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, skillPath, runNode, runNodeStatus } from '../helpers/common.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { replacePicture } from '../../../pptx-nova/scripts/lib/images/replace.mjs'
import {
  REVIEW_CHECKS,
  fileSha256,
} from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { verifyPictureReplacement } from '../../../pptx-nova/scripts/lib/reconstruction/in-place-preservation.mjs'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'

function patch(f, name, ops, input) {
  const path = f.file(name + '.json'),
    output = f.file(name + '.pptx')
  writeJson(path, { schemaVersion: 'pptx-patch/v1', ops })
  execFileSync('xdoc', [
    'pptx',
    'apply',
    ...(input ? ['--input', input] : []),
    '--patch',
    path,
    '--asset-root',
    f.root,
    '--no-sidecar',
    '--output',
    output,
    '--json',
  ])
  return output
}
function sourceDeck(f) {
  const assetSource = { path: 'blue.png', mimeType: 'image/png' }
  writeFileSync(f.file('blue.png'), png(1200, 900, 0x0044af))
  const photo = { op: 'add-image', slide: 0, x: '1in', y: '1in', w: '4in', h: '3in', assetSource }
  return patch(f, 'source', [
    { op: 'add-slide' },
    { op: 'add-slide' },
    { ...photo, name: 'target' },
    { ...photo, name: 'shared', x: '6in' },
    { ...photo, slide: 1, name: 'other' },
    {
      op: 'set-image',
      slide: 0,
      shape: { id: 2 },
      maskPreset: 'ellipse',
      crop: { left: 0.1, right: 0.1, top: 0.1, bottom: 0.1 },
    },
    { op: 'add-text-box', slide: 0, x: '1in', y: '5in', w: '4in', h: '1in', text: 'Preserve this' },
    {
      op: 'add-chart',
      slide: 0,
      x: '6in',
      y: '4.2in',
      w: '5in',
      h: '3in',
      kind: 'area',
      name: 'Chart',
      title: 'Chart',
      data: { categories: ['A', 'B'], series: [{ name: 'Series', values: [10, 20] }] },
    },
    { op: 'set-slide-notes', slide: 0, text: 'Keep notes' },
  ])
}
test(
  'set-image preserves shared bytes, crops, mask, native chart, notes and text through Edit finalization',
  { skip: !rasterAvailable },
  (t) => {
    const f = fixture(t),
      source = sourceDeck(f),
      file = f.file('replacement.png')
    const inspect = JSON.parse(
      runNode([skillPath('scripts/cli/images/replace.mjs'), '--source', source]).stdout,
    )
    assert.equal(inspect.pictures.length, 3)
    const args = {
      source,
      slide: '1',
      'shape-id': '2',
      file,
      reviewer: 'human',
      observations: 'Synthetic red image',
      'rights-basis': 'Test only',
      'source-kind': 'user',
      'license-risk': 'none',
    }
    writeFileSync(file, png(400, 300, 0xfa3000))
    assert.throws(() => replacePicture(args), /150 effective PPI/)
    writeFileSync(file, png(1200, 1200, 0xfa3000))
    assert.throws(() => replacePicture(args), /aspect ratio/)
    writeFileSync(file, png(1200, 900, 0xfa3000))
    assert.throws(() => replacePicture({ ...args, 'license-risk': 'unknown' }), /verified rights/)
    const preview = replacePicture(args)
    assert.equal(preview.shared.length, 2)
    assert.equal(preview.ppi, 240)
    const run = { ...args, change: preview.change, 'run-dir': f.file('replace') }
    assert.throws(() => replacePicture({ ...run, observations: 'Changed' }), /Stale/)
    assert.throws(() => replacePicture({ ...args, 'shape-id': '4' }), /Expected one/)
    const result = replacePicture(run)
    assert.equal(result.status, 'needs-visual-review')
    assert.equal(result.readback.status, 'pass')
    assert.equal(fileSha256(source), inspect.sourceHash)
    const after = replacePicture({ source: result.candidate })
    assert.deepEqual(after.pictures.slice(1), inspect.pictures.slice(1))
    const target = after.pictures[0]
    assert.equal(target.contentHash, preview.approval.afterHash)
    assert.deepEqual(target.crop, preview.target.crop)
    assert.equal(target.maskPreset, 'ellipse')
    const verify = (candidate) =>
      verifyPictureReplacement(
        readPptxPackage(source),
        readPptxPackage(candidate),
        json(result.contract),
      )
    for (const [id, op] of [
      {
        op: 'set-image',
        shape: { id: 3 },
        assetSource: { path: 'replacement.png', mimeType: 'image/png' },
      },
      { op: 'set-image', shape: { id: 2 }, maskPreset: 'rect' },
      { op: 'set-slide-notes', text: 'Altered' },
      { op: 'set-chart-text', shape: { name: 'Chart' }, title: 'Changed' },
      { op: 'set-text-frame', shape: { id: 4 }, text: 'Altered' },
    ].entries()) {
      const bad = patch(f, 'tamper-' + id, [{ slide: 0, ...op }], result.candidate)
      assert.throws(() => verify(bad), /preservation failed|Original package part changed/)
    }
    const review = f.file('review.json'),
      output = f.file('final.pptx')
    const finalize = [
      skillPath('scripts/cli/edit/finalize.mjs'),
      '--contract',
      result.contract,
      '--candidate',
      result.candidate,
      '--manifest',
      result.manifest,
      '--review',
      review,
      '--output',
      output,
      '--json',
    ]
    writeJson(review, {})
    runNodeStatus([...finalize, '--report', f.file('blocked.json')], 1)
    assert.equal(existsSync(output), false)
    writeJson(review, {
      schemaVersion: 'pptx-nova-visual-review/v1',
      mode: 'edit',
      status: 'pass',
      reviewer: 'Synthetic test only',
      binding: result.binding,
      summary: { slidesReviewed: 1 },
      checks: REVIEW_CHECKS.map((name) => ({ name, status: 'pass' })),
    })
    for (const [name, mutate] of [
      ['apply', (v) => delete v.semanticIssues],
      ['assets_manifest', (v) => (v.entries[0].status = 'forbidden')],
    ]) {
      const path = f.file('replace/' + name + '.json')
      const original = json(path),
        broken = structuredClone(original)
      mutate(broken)
      writeJson(path, broken)
      runNodeStatus([...finalize, '--report', f.file(name + '-blocked.json')], 1)
      assert.equal(existsSync(output), false)
      writeJson(path, original)
    }
    runNode([...finalize, '--report', f.file('delivery.json')])
    assert.equal(fileSha256(output), fileSha256(result.candidate))
  },
)
