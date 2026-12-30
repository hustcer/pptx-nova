import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { writeFileSync, existsSync, statSync } from 'node:fs'
import { storedZip } from '../helpers/pptx-package.mjs'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson, skillPath, runNode, runNodeStatus } from '../helpers/common.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { replacePicture } from '../../../pptx-nova/scripts/lib/images/replace.mjs'
import {
  verifyPictureDiff,
  verifyPictureEvidence,
} from '../../../pptx-nova/scripts/lib/edit/picture-evidence.mjs'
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
    assert.equal(inspect.pictures[0].mediaReferenceCount, 3)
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
    const protection = f.file('protection.json')
    const measure = (contentHash, rect) =>
      writeJson(protection, { contentHash, protectedRegions: [rect] })
    measure('0'.repeat(64), [0.3, 0.3, 0.1, 0.1])
    assert.throws(() => replacePicture({ ...args, protection }), /Stale replacement/)
    measure(preview.approval.afterHash, [0, 0.3, 0.2, 0.1])
    assert.throws(() => replacePicture({ ...args, protection }), /clips the replacement/)
    measure(preview.approval.afterHash, [0.3, 0.3, 0.1, 0.1])
    const checked = replacePicture({ ...args, protection })
    assert.equal(checked.protection[0].retention, 1)
    assert.notEqual(checked.change, preview.change)
    const shared = replacePicture({ ...args, 'prune-unused-media': true })
    assert.deepEqual(shared.mediaPruning, { removed: [], savedBytes: 0 })
    assert.notEqual(shared.change, preview.change)
    assert.equal(preview.shared.length, 2)
    assert.equal(preview.ppi, 240)
    const run = { ...args, change: preview.change, 'run-dir': f.file('replace') }
    assert.throws(() => replacePicture({ ...run, 'prune-unused-media': true }), /Stale/)
    assert.throws(() => replacePicture({ ...run, observations: 'Changed' }), /Stale/)
    assert.throws(() => replacePicture({ ...args, 'shape-id': '4' }), /Expected one/)
    const result = replacePicture(run)
    assert.equal(result.status, 'needs-visual-review')
    const audit = json(result.manifest)
    if (audit.checks.some((check) => check.id === 'rendered-contrast')) {
      assert.equal(result.renderedContrast.mode, 'standard')
      assert.equal(result.renderedContrast.outcome, 'pass')
      assert.equal(
        audit.provenance.find((p) => p.stage === 'rendered-contrast').parameters.dpi,
        192,
      )
    }
    assert.equal(result.readback.status, 'pass')
    assert.equal(result.readback.beforeReferences, 3)
    assert.equal(result.readback.remainingReferences, 2)
    assert.equal(result.readback.afterReferences, 1)
    const inconsistent = json(f.file('replace/pptx-diff.json'))
    const missing = structuredClone(inconsistent)
    missing.slides[1].shapeChanges = []
    assert.throws(
      () =>
        verifyPictureDiff(
          missing,
          result.readback,
          result.sourceHash,
          fileSha256(result.candidate),
        ),
      /shared picture/,
    )
    inconsistent.slides[1].shapeChanges[0].target.image.mediaReferenceCount = 3
    assert.throws(
      () =>
        verifyPictureDiff(
          inconsistent,
          result.readback,
          result.sourceHash,
          fileSha256(result.candidate),
        ),
      /shared picture/,
    )
    assert.equal(result.mediaPruning, null)
    assert.equal(result.media.after.packageBytes > 0, true)
    assert.equal(fileSha256(source), inspect.sourceHash)
    const after = replacePicture({ source: result.candidate })
    assert.deepEqual(
      after.pictures.slice(1),
      inspect.pictures.slice(1).map((p) => ({ ...p, mediaReferenceCount: 2 })),
    )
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
      ['dry-run', (v) => (v.mediaPruning = { removed: [], savedBytes: 0 })],
      ['pptx-diff', (v) => delete v.slides[0].shapeChanges[0].baseline.image.mediaSha256],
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
    runNode([...finalize, '--xdoc-bin', 'xdoc', '--report', f.file('delivery.json')], {
      env: { ...process.env, XDOC_BIN: f.file('missing-xdoc') },
    })
    assert.equal(fileSha256(output), fileSha256(result.candidate))
  },
)

function uniqueSwap(f) {
  const shared = sourceDeck(f)
  writeFileSync(f.file('red.png'), png(1200, 900, 0xfa3000))
  const source = patch(
    f,
    'unique',
    [
      {
        op: 'set-image',
        slide: 0,
        shape: { id: 2 },
        assetSource: { path: 'red.png', mimeType: 'image/png' },
      },
    ],
    shared,
  )
  const file = f.file('green.png')
  writeFileSync(file, png(1200, 900, 0x009955))
  return {
    source,
    file,
    config: f.args.config,
    slide: '1',
    'shape-id': '2',
    reviewer: 'human',
    observations: 'Synthetic green image',
    'source-kind': 'user',
    'license-risk': 'none',
    'rights-basis': 'Test only',
  }
}

test(
  'single-picture pruning binds the plan and enforces exact media and ZIP budgets at replay',
  { skip: !rasterAvailable },
  (t) => {
    const f = fixture(t)
    const args = uniqueSwap(f)
    const original = readPptxPackage(args.source)
    const plain = replacePicture(args)
    const old = plain.target.media
    const bytes = original.partBytes(old).length
    const keep = replacePicture({ ...args, change: plain.change, 'run-dir': f.file('keep') })
    assert.ok(readPptxPackage(keep.candidate).partNames().includes(old))
    assert.equal(keep.mediaPruning, null)
    const cli = [
      skillPath('scripts/cli/images/replace.mjs'),
      ...Object.entries(args).flatMap(([key, value]) => ['--' + key, value]),
      '--prune-unused-media',
      '--json',
    ]
    const preview = JSON.parse(runNode(cli).stdout)
    assert.equal(preview.target.mediaReferenceCount, 1)
    assert.equal(preview.shared.length, 0)
    assert.deepEqual(preview.mediaPruning, { removed: [{ part: old, bytes }], savedBytes: bytes })
    assert.equal(plain.media.estimatedTotalBytes - preview.media.estimatedTotalBytes, bytes)
    assert.notEqual(plain.change, preview.change)
    f.config.mediaBudget = { maxTotalMediaBytes: preview.media.estimatedTotalBytes }
    f.save()
    const run = ['--run-dir', f.file('prune')]
    const stale = runNodeStatus([...cli, '--change', preview.change, ...run], 1)
    assert.match(stale.stdout, /Stale replacement preview/)
    assert.ok(!existsSync(f.file('prune')))
    const authorized = JSON.parse(runNode(cli).stdout)
    const result = JSON.parse(runNode([...cli, ...run, '--change', authorized.change]).stdout)
    const candidate = readPptxPackage(result.candidate)
    assert.equal(result.readback.remainingReferences, 0)
    assert.equal(result.readback.removed, old)
    assert.equal(result.media.after.totalBytes, f.config.mediaBudget.maxTotalMediaBytes)
    assert.equal(keep.media.after.totalBytes - result.media.after.totalBytes, bytes)
    assert.equal(
      result.media.packageDeltaBytes,
      statSync(result.candidate).size - statSync(args.source).size,
    )
    assert.ok(result.media.after.packageBytes < keep.media.after.packageBytes)
    assert.ok(!candidate.partNames().includes(old))
    assert.equal(fileSha256(args.source), preview.sourceHash)
    const contract = json(result.contract)
    const evidence = Object.fromEntries(
      [
        ['dry-run', 'dry-run'],
        ['apply', 'apply'],
        ['assets-manifest', 'assets_manifest'],
        ['semantic-diff', 'pptx-diff'],
      ].map(([kind, name]) => [kind, json(f.file('prune/' + name + '.json'))]),
    )
    const verify = (doc, reports) =>
      verifyPictureEvidence(doc, reports, {
        source: original,
        output: candidate,
        facts: result.readback,
        candidate: result.candidate,
        candidateHash: fileSha256(result.candidate),
      })
    assert.deepEqual(verify(contract, evidence), result.media)
    for (const key of ['maxImageBytes', 'maxTotalMediaBytes', 'maxPackageBytes']) {
      const strict = structuredClone(contract)
      strict.targets[0].expected.mediaBudget = { [key]: 1 }
      assert.throws(() => verify(strict, evidence), /Media budget exceeded/)
    }
    for (const kind of ['apply', 'dry-run']) {
      const bad = structuredClone(evidence)
      bad[kind].mediaPruning.savedBytes++
      assert.throws(() => verify(contract, bad), /pruning evidence/)
    }
    for (const mutate of [
      (c) => c.baseline.image.mediaReferenceCount++,
      (c) => delete c.target.image.mediaSha256,
      (c) => (c.target.image.mediaPartName = old),
      (c) => (c.changes[0].before = 'fake'),
      (c) => c.changedFields.push('image.crop'),
      (c) => (c.reliability = 'uncertain'),
    ]) {
      const bad = structuredClone(evidence)
      mutate(bad['semantic-diff'].slides[0].shapeChanges[0])
      assert.throws(() => verify(contract, bad), /Native picture|reliable image/)
    }
    const unapproved = structuredClone(contract)
    unapproved.targets[0].expected.mediaPruning = null
    assert.throws(
      () => verifyPictureReplacement(original, candidate, unapproved),
      /disappeared|content type/,
    )
    const review = f.file('approved.json')
    writeJson(review, {
      schemaVersion: 'pptx-nova-visual-review/v1',
      mode: 'edit',
      status: 'pass',
      reviewer: 'Synthetic test only',
      binding: result.binding,
      summary: { slidesReviewed: 1 },
      checks: REVIEW_CHECKS.map((name) => ({ name, status: 'pass' })),
    })
    runNode([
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
      f.file('out.pptx'),
      '--report',
      f.file('delivery.json'),
      '--json',
    ])
    assert.equal(fileSha256(f.file('out.pptx')), fileSha256(result.candidate))
    f.config.mediaBudget = { maxPackageBytes: result.media.after.packageBytes - 1 }
    f.save()
    const limited = JSON.parse(runNode(cli).stdout)
    const rejected = runNodeStatus(
      [...cli, '--change', limited.change, '--run-dir', f.file('over')],
      1,
    )
    assert.match(rejected.stdout, /Media budget exceeded: maxPackageBytes/)
    assert.equal(json(f.file('over/media-budget.json')).after.violations[0].code, 'maxPackageBytes')
    assert.ok(!existsSync(f.file('over/replacement.json')))
    assert.ok(!existsSync(f.file('over/visual-evidence')))
  },
)

test(
  'package-level users protect pictures and unrelated orphans block scoped cleanup',
  { skip: !rasterAvailable },
  (t) => {
    const f = fixture(t)
    const args = { ...uniqueSwap(f), 'prune-unused-media': true }
    const pkg = readPptxPackage(args.source)
    const entries = new Map(pkg.partNames().map((n) => [n, pkg.partBytes(n)]))
    const source = f.file('custom.pptx')
    const part = replacePicture({ source: args.source }).pictures[0].media
    entries.set(
      '_rels/.rels',
      entries
        .get('_rels/.rels')
        .toString()
        .replace(
          '</Relationships>',
          '<Relationship Id="rootImage" Type="urn:test" Target="/' + part + '"/></Relationships>',
        ),
    )
    writeFileSync(source, storedZip([...entries], { checksums: true }))
    const preview = replacePicture({ ...args, source })
    assert.equal(preview.target.mediaReferenceCount, 2)
    assert.equal(preview.shared.length, 0)
    assert.equal(preview.mediaPruning.savedBytes, 0)
    entries.set('ppt/media/orphan.png', png(200, 150, 0xff00ff))
    const orphan = f.file('orphan.pptx')
    writeFileSync(orphan, storedZip([...entries], { checksums: true }))
    assert.throws(
      () => replacePicture({ ...args, source: orphan }),
      /exceeds the approved picture scope/,
    )
  },
)
