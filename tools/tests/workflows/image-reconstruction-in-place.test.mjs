import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { resolveInPlaceTarget } from '../../../pptx-nova/scripts/lib/reconstruction/in-place-target.mjs'
import { cliPath } from '../../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'

const xdoc = process.env.XDOC_TEST_BIN
const sourceRaster = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAKUlEQVQY02P8//8/AyHARFAFAwMDC4R6LemEJiH6fB9pJlFPESPVfAcAtNYJC8VpTBUAAAAASUVORK5CYII=',
  'base64',
)
const repairedPixel = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVQI12N48OABAAVEAqH/QvZdAAAAAElFTkSuQmCC',
  'base64',
)
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const save = (path, data) => writeFileSync(path, JSON.stringify(data))
const sha = (bytes) => createHash('sha256').update(bytes).digest('hex')

test(
  'M3 preserves the crop, shared media, paint order and unrelated timing through delivery',
  {
    skip:
      !xdoc ||
      process.platform !== 'darwin' ||
      process.arch !== 'arm64' ||
      process.env.XDOC_TEST_AUTHORIZED_RENDER !== '1',
  },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-in-place-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const run = join(root, 'run')
    const asset = join(root, 'source.png')
    const source = join(root, 'source.pptx')
    const patch = join(root, 'source.json')
    const picture = (name, slide, x) => ({
      op: 'add-image',
      slide,
      name,
      x,
      y: '2in',
      w: '3in',
      h: '2in',
      assetSource: { path: 'source.png', mimeType: 'image/png' },
    })
    const invoke = (file, args) => {
      const result = spawnSync(file, args, { encoding: 'utf8', timeout: 60000 })
      assert.ifError(result.error)
      return result
    }
    const execute = (file, args) => {
      const result = invoke(file, args)
      assert.equal(result.status, 0, result.stderr || result.stdout)
      return JSON.parse(result.stdout)
    }
    const entry = cliPath('reconstruction/in-place.mjs')
    const m3Args = (action, ...args) => [
      entry,
      action,
      '--run-dir',
      run,
      '--xdoc-bin',
      xdoc,
      ...args,
    ]
    const invokeM3 = (...args) => execute(process.execPath, m3Args(...args))
    writeFileSync(asset, sourceRaster)
    save(patch, {
      schemaVersion: 'pptx-patch/v1',
      ops: [
        { op: 'add-slide' },
        { op: 'add-slide' },
        picture('Target', 0, '2in'),
        picture('Other', 0, '7in'),
        picture('Shared', 1, '1in'),
        {
          op: 'set-image',
          slide: 0,
          shape: { name: 'Target' },
          crop: { left: 0.25, right: 0.25, top: 0.25, bottom: 0.25 },
        },
        {
          op: 'set-slide-animations',
          slide: 0,
          animations: [{ shape: { name: 'Other' }, effect: 'appear' }],
        },
      ],
    })
    execute(xdoc, [
      'pptx',
      'apply',
      '--patch',
      patch,
      '--asset-root',
      root,
      '--no-sidecar',
      '--output',
      source,
      '--json',
    ])
    const original = readFileSync(source)
    const rejected = invoke(process.execPath, [
      entry,
      'prepare',
      '--run-dir',
      join(root, 'invalid'),
      '--xdoc-bin',
      xdoc,
      '--source',
      source,
      '--slide',
      '1',
      '--shape-id',
      '3',
    ])
    assert.match(rejected.stderr, /referenced by animation/)
    const prepared = invokeM3('prepare', '--source', source, '--slide', '1', '--shape-id', '2')
    const plan = json(prepared.draft)
    const pictureOnly = structuredClone(plan)
    Object.assign(pictureOnly.pages[0], {
      surface: 'native',
      background: 'FFFFFF',
      limits: [],
      objects: [{ objectId: 'flat', kind: 'image', box: [0, 0, 6, 4], basis: 'Whole source crop' }],
    })
    const pictureOnlyPath = join(run, 'reconstruction', 'picture-only.json')
    save(pictureOnlyPath, pictureOnly)
    const invalidBuild = invoke(process.execPath, m3Args('build', '--plan', pictureOnlyPath))
    assert.notEqual(invalidBuild.status, 0)
    assert.match(invalidBuild.stderr, /requires at least one native non-picture object/)
    const assetPath = join(run, 'reconstruction', 'repair.png')
    writeFileSync(assetPath, repairedPixel)
    Object.assign(plan.pages[0], {
      surface: 'source-raster',
      limits: ['The remaining small illustration is part of the raster backdrop.'],
      office: ['open', 'edit-and-reopen'],
      objects: [
        {
          objectId: 'cell',
          kind: 'text',
          box: [2, 1, 1, 1],
          text: 'A',
          font: { name: 'Arial', size: '18pt', color: '000000' },
          insets: [0, 0, 0, 0],
          wordWrap: false,
          basis: 'Known one-character target',
          repair: {
            method: 'compose',
            rect: [2, 1, 1, 1],
            crop: { path: 'repair.png', sha256: sha(repairedPixel) },
            basis: 'Known opaque plate pixel',
          },
        },
      ],
    })
    const planPath = join(run, 'reconstruction', 'plan.json')
    save(planPath, plan)
    const built = invokeM3('build', '--plan', planPath)
    const report = json(built.report)
    assert.equal(report.comparison.difference.changedOutside, 0)
    const next = readPptxPackage(built.candidate)
    const originalDeck = readPptxPackage(original)
    const beforePicture = resolveInPlaceTarget(originalDeck, 1, 2)
    const afterPicture = resolveInPlaceTarget(next, 1, 2)
    assert.deepEqual(beforePicture.media.crop, [25000, 25000, 25000, 25000])
    assert.deepEqual(afterPicture.media.crop, beforePicture.media.crop)
    assert.deepEqual(
      afterPicture.shapes.map(
        (node) =>
          node.children[0].children[0].attrs.find((attribute) => attribute.local === 'name').value,
      ),
      ['Target', 'reconstruction:cell', 'Other'],
    )
    assert(
      next
        .partBytes(beforePicture.media.part)
        .equals(originalDeck.partBytes(beforePicture.media.part)),
    )
    const remote = originalDeck.slides()[1].part
    assert(next.partBytes(remote).equals(originalDeck.partBytes(remote)))
    const accepted = {
      ...json(built.review),
      status: 'accepted',
      basis: 'Reviewed the expected fixture',
    }
    accepted.candidateChecksResolution = accepted.candidateChecksResolution.map(({ id }) => ({
      id,
      status: 'verified',
      basis: 'Compared the exact cropped fixture and in-place candidate',
    }))
    const review = join(run, 'review.json')
    save(review, accepted)
    const published = join(root, 'published.pptx')
    const finalArgs = [
      'finalize',
      '--plan',
      planPath,
      '--build',
      built.report,
      '--review',
      review,
      '--output',
      published,
    ]
    const assertBlocked = (message) => {
      const result = invoke(process.execPath, m3Args(...finalArgs))
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, message)
      assert(!existsSync(published))
    }
    assertBlocked(/Required Office evidence is missing/)
    const office = {
      schemaVersion: 'reconstruction-office-review/v1',
      candidateSha256: report.candidate.sha256,
      status: 'passed',
      platform: 'darwin',
      version: 'fixture',
      repairObserved: false,
      pages: [
        {
          pageId: plan.pages[0].pageId,
          sourceSlide: 2,
          opened: true,
          editedAndReopened: true,
          basis: 'Synthetic Office evidence for validation',
        },
      ],
    }
    const officePath = join(run, 'office-fixture.json')
    const edited = join(run, 'office-fixture.pptx')
    const editPatch = join(run, 'office-fixture-patch.json')
    save(editPatch, {
      schemaVersion: 'pptx-patch/v1',
      ops: [
        {
          op: 'set-text-frame',
          slide: 0,
          shape: { name: 'reconstruction:cell' },
          text: 'B',
        },
      ],
    })
    execute(xdoc, [
      'pptx',
      'apply',
      '--input',
      built.candidate,
      '--patch',
      editPatch,
      '--no-sidecar',
      '--output',
      edited,
      '--json',
    ])
    const saveOffice = () => {
      office.editedSha256 = sha(readFileSync(edited))
      save(officePath, office)
      accepted.officeEvidence = [
        {
          report: {
            path: 'office-fixture.json',
            sha256: sha(readFileSync(officePath)),
          },
          editedCopy: { path: 'office-fixture.pptx', sha256: office.editedSha256 },
        },
      ]
      save(review, accepted)
    }
    saveOffice()
    assertBlocked(/Office review does not cover the selected original-deck slide/)
    office.pages[0].sourceSlide = 1
    office.repairObserved = true
    saveOffice()
    assertBlocked(/PowerPoint repair was observed/)
    office.repairObserved = false
    const goodEdited = readFileSync(edited)
    writeFileSync(edited, 'This is not a PowerPoint file')
    saveOffice()
    assertBlocked(/The saved Office edit must be a readable PPTX/)
    writeFileSync(edited, goodEdited)
    saveOffice()
    const dryRun = join(
      run,
      report.artifacts.find(({ path }) => path.endsWith('/dry-run.json')).path,
    )
    const originalDryRun = readFileSync(dryRun)
    writeFileSync(dryRun, '{}')
    assertBlocked(/Asset hash changed: .*dry-run.json/)
    writeFileSync(dryRun, originalDryRun)
    const delivered = invokeM3(...finalArgs)
    assert.equal(delivered.status, 'partial')
    assert.equal(delivered.published, true)
    assert.equal(json(delivered.evidence).status, 'partial')
    assert.equal(delivered.sha256, sha(readFileSync(published)))
    assert(readFileSync(source).equals(original))
    const existing = invoke(process.execPath, m3Args(...finalArgs))
    assert.notEqual(existing.status, 0)
    assert.equal(sha(readFileSync(published)), delivered.sha256)
  },
)
