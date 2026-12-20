import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import {
  nativeCategoryWorkbookMatches,
  readNativeCharts,
} from '../../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { readZipEntries, readZipEntry } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { cliPath } from '../../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { reviewedVisualLimitations } from '../../../pptx-nova/scripts/lib/reconstruction/finalize.mjs'
import { storedZip } from '../helpers/pptx-package.mjs'

const xdoc = process.env.XDOC_TEST_BIN
const image = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAKUlEQVQY02P8//8/AyHARFAFAwMDC4R6LemEJiH6fB9pJlFPESPVfAcAtNYJC8VpTBUAAAAASUVORK5CYII=',
  'base64',
)
const protect = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAwAAAAICAIAAABChommAAAAEElEQVQY02P4//8/wyggCABv4wL+Y3gnnwAAAABJRU5ErkJggg==',
  'base64',
)
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex')
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const save = (path, value) => writeFileSync(path, JSON.stringify(value))

test(
  'reviewed chart data must match the native cache and linked workbook',
  { skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-reconstruction-chart-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const run = join(root, 'run')
    const config = join(root, 'config')
    mkdirSync(config)
    const invoke = (action, args) =>
      spawnSync(
        process.execPath,
        [cliPath(`reconstruction/${action}.mjs`), '--xdoc-bin', xdoc, '--run-dir', run, ...args],
        {
          env: { ...process.env, XDOC_CONFIG_PATH: config },
          encoding: 'utf8',
          timeout: 60_000,
        },
      )
    const spec = join(root, 'spec.json')
    writeFileSync(join(root, 'source.png'), image)
    save(spec, {
      schemaVersion: 'reconstruction-request/v1',
      dpi: 72,
      canvas: { widthPt: 240, heightPt: 160 },
      sources: [{ path: 'source.png', ocrRegions: [] }],
    })
    const prepared = invoke('prepare', ['--spec', spec])
    assert.equal(prepared.status, 0, prepared.stderr)
    const data = { categories: ['Q1'], series: [{ name: 'Revenue', values: [120] }] }
    const proof = {
      schemaVersion: 'reconstruction-chart-data/v1',
      basis: 'Independent fixture data',
      source: 'Fixture revenue workbook, Q1 row',
      data: { categories: ['Q1'], series: [{ name: 'Revenue', values: ['120'] }] },
    }
    const proofPath = join(run, 'chart.json')
    save(proofPath, proof)
    const plan = json(join(run, 'reconstruction-plan.draft.json'))
    const chart = {
      kind: 'column',
      title: 'Revenue in USD',
      legend: 'bottom',
      data: structuredClone(data),
      evidence: { path: 'chart.json', sha256: digest(readFileSync(proofPath)) },
    }
    Object.assign(plan.pages[0], {
      surface: 'native',
      background: 'FFFFFF',
      limits: [],
      objects: [
        {
          objectId: 'revenue',
          kind: 'chart',
          box: [1, 1, 10, 6],
          basis: 'Reviewed chart geometry',
          chart,
        },
      ],
    })
    const planPath = join(run, 'plan.json')
    const args = ['--plan', planPath]
    chart.data.series[0].values[0] = 121
    save(planPath, plan)
    assert.match(invoke('build', args).stderr, /Chart data differs from its approved evidence/)
    chart.data = data
    save(planPath, plan)
    const built = invoke('build', args)
    assert.equal(built.status, 0, built.stderr)
    const { report } = JSON.parse(built.stdout)
    const candidate = join(run, json(report).candidate.path)
    const [actual] = readNativeCharts(candidate, {
      verifyWorkbook: () => true,
    })
    assert.deepEqual(actual.series[0].values, [120])
    assert.equal(actual.title, 'Revenue in USD')
    assert.equal(actual.legend, 'b')
    assert(nativeCategoryWorkbookMatches(data, actual))
    const resumed = invoke('build', [...args, '--resume', report])
    assert.equal(resumed.status, 0, resumed.stderr)
    const wrongCell = structuredClone(actual)
    wrongCell.workbook.cells.set('B2', 121)
    assert.equal(nativeCategoryWorkbookMatches(data, wrongCell), false)
    actual.series[0].formulas[2] = 'Sheet1!$B$3'
    assert.equal(nativeCategoryWorkbookMatches(data, actual), false)

    const parts = (input) =>
      [...readZipEntries(input)].map(([name, entry]) => [name, readZipEntry(entry)])
    const changeWorkbook = (change) =>
      storedZip(
        parts(candidate).map(([part, bytes]) => [
          part,
          part.endsWith('.xlsx') ? change(parts(bytes)) : bytes,
        ]),
      )
    const brokenWorkbook = changeWorkbook((entries) =>
      storedZip(
        entries.filter(([part]) => part !== '_rels/.rels'),
        { checksums: true },
      ),
    )
    assert.throws(
      () => readNativeCharts(brokenWorkbook, { verifyWorkbook: () => true }),
      /Missing chart workbook package entry point/,
    )
    const missingCrc = changeWorkbook((entries) => storedZip(entries))
    assert.throws(
      () => readNativeCharts(missingCrc, { verifyWorkbook: () => true }),
      /CRC-32 mismatch/,
    )
    const wrongCellParent = changeWorkbook((entries) =>
      storedZip(
        entries.map(([part, bytes]) => [
          part,
          /\/worksheets\/sheet1\.xml$/.test(part)
            ? bytes.toString('utf8').replaceAll('sheetData', 'unusedData')
            : bytes,
        ]),
        { checksums: true },
      ),
    )
    assert.throws(
      () => readNativeCharts(wrongCellParent, { verifyWorkbook: () => true }),
      /Missing chart worksheet data/,
    )
  },
)

test(
  'local reconstruction binds separate contact frames, degrades visibly, guards resume and never overwrites',
  {
    skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64',
  },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-reconstruction-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const emptyConfig = join(root, 'config')
    mkdirSync(emptyConfig)
    const run = join(root, 'run')
    const input = join(root, 'source.png')
    const env = { ...process.env, XDOC_CONFIG_PATH: emptyConfig }
    function invoke(action, args) {
      const result = spawnSync(
        process.execPath,
        [cliPath(`reconstruction/${action}.mjs`), '--xdoc-bin', xdoc, '--run-dir', run, ...args],
        { env, encoding: 'utf8', timeout: 60_000 },
      )
      assert.ifError(result.error)
      return result
    }
    function success(action, args) {
      const result = invoke(action, args)
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout)
    }

    writeFileSync(input, image)
    const spec = join(root, 'spec.json')
    save(spec, {
      schemaVersion: 'reconstruction-request/v1',
      dpi: 72,
      canvas: { widthPt: 240, heightPt: 160 },
      sources: [
        {
          path: 'source.png',
          frames: [
            [0, 0, 12, 8],
            [0, 0, 12, 8],
          ],
          ocrRegions: [],
        },
      ],
    })
    success('prepare', ['--spec', spec])
    const manifest = json(join(run, 'source-pages.json'))
    assert.notEqual(manifest.pages[0].pageId, manifest.pages[1].pageId)
    assert.equal(manifest.pages[0].frame.sha256, manifest.pages[1].frame.sha256)
    assert.equal(success('prepare', ['--spec', spec, '--resume']).pageCount, 2)

    const plan = join(run, 'plan.json')
    const planValue = json(join(run, 'reconstruction-plan.draft.json'))
    planValue.pages[0] = {
      ...planValue.pages[0],
      surface: 'native',
      background: {
        type: 'gradient',
        angle: 90,
        stops: [
          { position: 0, color: 'FFFFFF' },
          { position: 1, color: 'D4E5F4' },
        ],
      },
      limits: [],
      objects: [
        {
          objectId: 'card',
          kind: 'shape',
          preset: 'rect',
          box: [2, 4, 6, 2],
          basis: 'Reviewed solid card against the source frame',
          fill: { type: 'solid', color: 'EA1841' },
        },
        {
          objectId: 'label',
          kind: 'text',
          box: [2, 1, 8, 2],
          insets: [0.2, 0.3, 0.4, 0.5],
          wordWrap: false,
          basis: 'Verification of two native runs with independent styling',
          font: { name: 'Arial', size: '12pt' },
          paragraphs: [
            {
              runs: [
                { text: 'Red', font: { bold: true } },
                { text: ' card', font: { color: 'A30E29' } },
              ],
            },
          ],
        },
        {
          objectId: 'arrow',
          kind: 'connector',
          box: [1, 6, 10, 2],
          begin: [11, 7.5],
          end: [1, 6.5],
          basis: 'A native straight segment with independently verified direction.',
          line: { color: '27496D', width: '1pt' },
        },
      ],
    }
    planValue.pages[1].limits = ['Source raster retained']
    writeFileSync(join(run, 'protected.png'), protect)
    planValue.pages[1].objects = [
      {
        objectId: 'picture',
        kind: 'image',
        box: [1, 1, 8, 6],
        basis: 'The source card is preserved in a standalone exact crop',
        repair: {
          method: 'repair',
          rect: [1, 1, 8, 6],
          basis: 'Uniform perimeter around source card',
          protect: { path: 'protected.png', sha256: digest(protect) },
        },
      },
    ]
    const invalidPlan = structuredClone(planValue)
    const truncated = image.subarray(0, 33)
    writeFileSync(join(run, 'invalid-picture.png'), truncated)
    invalidPlan.pages[0].objects.push({
      objectId: 'invalid-picture',
      kind: 'image',
      box: [0, 0, 12, 8],
      basis: 'Control for a PNG with plausible dimensions and missing image bytes',
      asset: { path: 'invalid-picture.png', sha256: digest(truncated) },
    })
    save(plan, invalidPlan)
    assert.match(invoke('build', ['--plan', plan]).stderr, /expected one PNG or JPEG/)
    const lowContrast = structuredClone(planValue)
    lowContrast.pages[0].objects[1].paragraphs[0].runs[1].font.color = 'EA1841'
    save(plan, lowContrast)
    const low = json(success('build', ['--plan', plan]).report)
    assert.equal(low.visual.status, 'require-human-confirmation')
    assert.equal(low.visual.renderedContrast.outcome, 'inconclusive')
    save(plan, planValue)
    const build = success('build', ['--plan', plan]).report
    const built = json(build)
    const savedInsets = json(join(dirname(build), 'inspect.json')).slides[0].shapes[1].textFrame
    assert.deepEqual(
      ['Left', 'Top', 'Right', 'Bottom'].map((edge) => savedInsets[`effectiveMargin${edge}Emu`]),
      ['50800', '76200', '101600', '127000'],
    )
    const visualManifest = json(join(run, built.visual.manifest.path))
    assert.deepEqual(visualManifest.decision.watermarkedSubjects, ['candidate'])
    assert.equal(built.visual.status, visualManifest.decision.action)
    assert.equal(built.watermarkPages.length, 2)
    assert.equal(built.readback[0].objects[0].objectId, 'card')
    assert.equal(built.readback[0].objects[2].shapeType, 'connector')
    assert.equal(built.stages[1].repairs[0].report.sources.protection, digest(protect))
    assert.equal(built.stages[1].repairs[0].report.difference.changedOutside, 0)
    assert.equal(built.stages[1].protectionChecks[0].difference.changedInside, 0)
    assert.equal(success('build', ['--plan', plan, '--resume', build]).report, build)

    const savedVision = built.reports.find((report) => report.path.endsWith('/vision.json'))
    const visionPath = join(run, savedVision.path)
    const originalVision = readFileSync(visionPath)
    const legacyVision = JSON.parse(originalVision)
    legacyVision.summary.bySeverity.medium = 1
    legacyVision.summary.issueCount++
    legacyVision.issues.push({ severity: 'medium', kind: 'low-contrast-text', slideIndex: 0 })
    const originalBuild = readFileSync(build)
    save(visionPath, legacyVision)
    savedVision.sha256 = digest(readFileSync(visionPath))
    save(build, { ...built, visual: { status: 'authorization-unavailable' } })
    assert.match(
      invoke('build', ['--plan', plan, '--resume', build]).stderr,
      /layout findings require a rendered audit/,
    )
    writeFileSync(visionPath, originalVision)
    writeFileSync(build, originalBuild)

    const candidate = join(run, built.candidate.path)
    const bytes = readFileSync(candidate)
    writeFileSync(candidate, 'replaced candidate')
    assert.match(invoke('build', ['--plan', plan, '--resume', build]).stderr, /asset hash changed/i)
    writeFileSync(candidate, bytes)

    const review = join(dirname(build), 'review.json')
    const reviewValue = json(join(dirname(build), 'reconstruction-review.draft.json'))
    for (const finding of reviewValue.candidateChecksResolution) {
      finding.status = 'accepted-limitation'
      finding.basis = 'The fixture retains unresolved contrast on the small source card.'
    }
    for (const page of reviewValue.pages) {
      page.status = 'limited'
      page.notes = 'Native condition read back; unwatermarked rendering unavailable.'
      for (const object of page.objects) {
        object.status = 'pass'
        object.notes = 'Read back the independently editable PowerPoint object.'
      }
    }
    save(review, reviewValue)
    const output = join(root, 'result.pptx')
    const finish = ['--plan', plan, '--build', build, '--review', review, '--output', output]
    assert.match(invoke('finalize', finish).stderr, /explicitly accept each limitation/)
    assert.equal(existsSync(output), false)
    const [pageOne, pageTwo] = reviewValue.pages.map((page) => page.pageId)
    reviewValue.acceptedLimitations = [
      ...reviewValue.candidateChecksResolution.map(({ id }) => `visual:${id}`),
      'write:demo-watermark',
      `${pageOne}:limited-review`,
      `${pageTwo}:limited-review`,
      `${pageTwo}:Source raster retained`,
    ]
    const officeReport = join(run, 'office-negative.json')
    save(officeReport, {
      schemaVersion: 'reconstruction-office-review/v1',
      candidateSha256: built.candidate.sha256,
      platform: 'darwin',
      version: 'test',
      repairObserved: true,
      status: 'failed',
    })
    reviewValue.officeEvidence = [
      { report: { path: 'office-negative.json', sha256: digest(readFileSync(officeReport)) } },
    ]
    save(review, reviewValue)
    assert.match(invoke('finalize', finish).stderr, /repair was observed/i)
    assert.equal(existsSync(output), false)
    const fixture = join(run, 'offline-ui.json')
    save(fixture, { openedDocument: true, windows: [] })
    const offline = spawnSync(
      process.execPath,
      [cliPath('runtime/clean-open.mjs'), '--classify-ui', fixture, '--pptx', candidate, '--json'],
      { encoding: 'utf8', timeout: 60_000 },
    )
    assert.equal(offline.status, 0, offline.stderr)
    assert.equal(JSON.parse(offline.stdout).status, 'pass')
    const offlineReport = join(run, 'offline-office.json')
    writeFileSync(offlineReport, offline.stdout)
    reviewValue.officeEvidence = [
      { report: { path: 'offline-office.json', sha256: digest(readFileSync(offlineReport)) } },
    ]
    save(review, reviewValue)
    assert.match(invoke('finalize', finish).stderr, /Office clean-open evidence did not pass/)
    assert.equal(existsSync(output), false)
    reviewValue.officeEvidence = []
    save(review, reviewValue)
    assert.equal(success('finalize', finish).status, 'partial')
    assert.equal(digest(readFileSync(output)), built.candidate.sha256)
    assert.match(invoke('finalize', finish).stderr, /fresh PPTX path/)
    assert.equal(digest(readFileSync(output)), built.candidate.sha256)

    writeFileSync(input, Buffer.concat([image, Buffer.from([1])]))
    assert.match(
      invoke('prepare', ['--spec', spec, '--resume']).stderr,
      /original source bytes changed/i,
    )
  },
)

test(
  'preparation preserves a local frame without the requested OCR language and refuses a remote source',
  { skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-local-source-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    writeFileSync(join(root, 'source.png'), image)
    const spec = join(root, 'spec.json')
    const run = join(root, 'run')
    const prepare = () =>
      spawnSync(
        process.execPath,
        [
          cliPath('reconstruction/prepare.mjs'),
          '--xdoc-bin',
          xdoc,
          '--run-dir',
          run,
          '--spec',
          spec,
        ],
        { encoding: 'utf8', timeout: 60_000 },
      )
    save(spec, {
      schemaVersion: 'reconstruction-request/v1',
      sources: [{ path: 'https://example.invalid/slide.png' }],
    })
    const rejected = prepare()
    assert.notEqual(rejected.status, 0)
    assert.match(rejected.stderr, /requires a local source path/)
    assert.equal(existsSync(run), false)

    save(spec, {
      schemaVersion: 'reconstruction-request/v1',
      languages: ['zz-ZZ'],
      sources: [{ path: 'source.png' }],
    })
    const prepared = prepare()
    assert.equal(prepared.status, 0, prepared.stderr)
    const manifest = json(join(run, 'source-pages.json'))
    const page = manifest.pages[0]
    assert.equal(digest(readFileSync(join(run, page.frame.path))), page.frame.sha256)
    const evidence = json(join(run, page.text.path))
    assert.equal(evidence.ocr.status, 'ocr-unavailable')
    assert.equal(evidence.ocr.regions[0].status, 'recognition-languages-unavailable')
    assert.deepEqual(evidence.ocr.regions[0].observations, [])
  },
)

test('candidate findings require exact review identifiers and retain only accepted limitations', () => {
  const scope = [{ id: 'finding:1' }, { id: 'check:layout' }]
  const first = { id: 'finding:1', status: 'verified', basis: 'Matches the source footnote area.' }
  const second = {
    id: 'check:layout',
    status: 'verified',
    basis: 'The bound Office raster confirms the preserved rectangle.',
  }
  assert.throws(() => reviewedVisualLimitations(scope, [first]), /every pending finding/i)
  assert.throws(() => reviewedVisualLimitations(scope, [first, first]), /remains unresolved/i)
  assert.deepEqual(reviewedVisualLimitations(scope, [first, second]), [])
  assert.deepEqual(
    reviewedVisualLimitations(scope, [first, { ...second, status: 'accepted-limitation' }]),
    ['visual:check:layout'],
  )
})
