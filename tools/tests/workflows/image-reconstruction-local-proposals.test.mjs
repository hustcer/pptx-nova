import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  financialDisagreements,
  financialRescanRegions,
} from '../../../pptx-nova/scripts/lib/reconstruction/ocr-regions.mjs'
import { readOcr } from '../../../pptx-nova/scripts/lib/reconstruction/ocr.mjs'
import { proposePage } from '../../../pptx-nova/scripts/lib/reconstruction/proposals.mjs'
import { cliPath } from '../../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { prepareReconstruction } from '../../../pptx-nova/scripts/lib/reconstruction/prepare.mjs'

test('bound OCR reports preserve requested region order and use legacy single calls when needed', () => {
  const frame = { width: 200, height: 150, sha256: 'bound-image' }
  const capabilities = { maxInputPixels: 64_000_000, ocr: { status: 'success' } }
  const regions = [null, [10, 20, 30, 40]]
  const calls = []
  const report = (rect) => ({
    schemaVersion: 'image-ocr/v1',
    inputSha256: frame.sha256,
    status: 'success',
    rect: rect
      ? Object.fromEntries(['x', 'y', 'width', 'height'].map((key, i) => [key, rect[i]]))
      : null,
    observations: [{ index: 0, bounds: [0.1, 0.25, 0.4, 0.5], quad: Array(8).fill(0.25) }],
  })
  const xdoc = {
    json(args) {
      calls.push(args[1])
      if (args[1] === 'ocr') {
        const rect = args.includes('--rect') ? args.at(-1).split(',').map(Number) : null
        return report(rect)
      }
      return {
        schemaVersion: 'image-ocr-batch/v1',
        inputSha256: frame.sha256,
        regions: JSON.parse(args.at(-1)).map(report),
      }
    },
  }
  const batch = readOcr(xdoc, 'image.png', frame, null, regions, ['en-US'], capabilities, true)
  assert.deepEqual(calls.splice(0), ['ocr-batch'])
  const single = readOcr(xdoc, 'image.png', frame, null, regions, ['en-US'], capabilities, false)
  assert.deepEqual(calls, ['ocr', 'ocr'])
  assert.deepEqual(single, batch)
  const item = batch.regions[1].observations[0]
  assert.equal(item.id, 'ocr-1-0')
  assert.deepEqual(item.pixelBounds, [13, 30, 25, 50])
  const wrongOrder = {
    json: () => ({
      schemaVersion: 'image-ocr-batch/v1',
      inputSha256: frame.sha256,
      regions: [report(regions[1]), report(null)],
    }),
  }
  assert.throws(
    () => readOcr(wrongOrder, 'image.png', frame, null, regions, ['en-US'], capabilities, true),
    /bind the selected image and ROI/,
  )
})

test('financial rescans require repeated column alignment and report different observed literals', () => {
  const observations = [100, 250].flatMap((x, col) =>
    [60, 110, 160].map((y, row) => ({
      id: `ocr-0-${col * 3 + row}`,
      pixelBounds: [x, y, x + 65, y + 14],
      candidates: [{ text: '- $19.6M' }],
    })),
  )
  const frame = { width: 720, height: 400 }
  assert.deepEqual(financialRescanRegions(observations.slice(0, 5), frame), [])
  const selected = financialRescanRegions(observations, frame)
  assert.ok(selected.length >= 3 && selected.length <= 7)
  const region = {
    observations: [
      {
        ...observations[0],
        id: 'ocr-1-0',
        candidates: [{ text: '~ $19.6M' }],
      },
    ],
  }
  assert.deepEqual(financialDisagreements({ observations }, [region]), [
    { sourceId: 'ocr-0-0', alternatives: ['ocr-1-0'] },
  ])
  assert.equal(observations[0].candidates[0].text, '- $19.6M')
  const varied = [230, 420].flatMap((right) =>
    [25, 95, 45, 80].map((w, i) => ({
      pixelBounds: [right - w, 60 + i * 50, right, 74 + i * 50],
      candidates: [{ text: ['$5M', '$150,600M', '$150M', '$87,400M'][i] }],
    })),
  )
  assert.ok(financialRescanRegions(varied, { width: 800, height: 400 }).length >= 3)
})

const leftAlignedRows = [
  ['Revenue', '$52M'],
  ['Margin', '36%'],
  ['Bookings', '$35M'],
  ['Cash', '$80M'],
]
const rightAlignedRows = [
  ['Revenue', '$5M'],
  ['Margin', '$15,600M'],
  ['Bookings', '$35M'],
  ['Cash', '$125.5M'],
]

function businessPdf(rows, rightAligned = false, large = false) {
  const label = (x, y, size, text) => `BT /F1 ${size} Tf 1 0 0 1 ${x} ${y} Tm (${text}) Tj ET\n`
  const widths = { M: 833, ',': 278, '.': 278 }
  const valueStart = (text) =>
    rightAligned
      ? 320 - [...text].reduce((width, char) => width + (widths[char] ?? 556), 0) * 0.018
      : 188
  const content =
    label(38, 281, 23, 'Quarterly Review') +
    '0.08 0.32 0.66 rg\n38 252 390 4 re f\n0 0 0 rg\n' +
    rows
      .map(
        ([left, right], i) =>
          label(38, 216 - i * 28, 18, left) + label(valueStart(right), 216 - i * 28, 18, right),
      )
      .join('')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 480 320] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}endstream`,
  ]
  if (large) {
    objects[1] = '<< /Type /Pages /Count 2 /Kids [3 0 R 6 0 R] >>'
    objects.push(objects[2])
  }
  let pdf = '%PDF-1.4\n' + (large ? ' '.repeat(16 * 1024 * 1024) : '')
  const offsets = objects.map((body, i) => {
    const offset = pdf.length
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
    return offset
  })
  const xref = pdf.length
  return (
    pdf +
    `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  )
}

const xdoc = process.env.XDOC_TEST_BIN
test(
  'large PDF geometry uses one page per request and preserves selection on resume',
  { skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64' },
  (t) => {
    const root = mkdtempSync(join(tmpdir(), 'nova-pdf-pages-'))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const spec = join(root, 'request.json')
    const path = join(root, 'source.pdf')
    const data = businessPdf(leftAlignedRows, false, true)
    writeFileSync(path, data)
    writeFileSync(
      spec,
      JSON.stringify({
        schemaVersion: 'reconstruction-request/v1',
        dpi: 72,
        pdfTextStyle: true,
        sources: [{ path, pages: [2, 1] }],
      }),
    )
    for (const resume of [false, true]) {
      const report = prepareReconstruction({
        spec,
        executable: xdoc,
        runDir: join(root, 'run'),
        resume,
      })
      assert.deepEqual(
        report.pages.map((p) => p.sourcePage),
        [2, 1],
      )
      assert.equal(report.resourceUse.pdfBytes, data.length)
      for (const page of report.pages) {
        const evidence = JSON.parse(readFileSync(join(root, 'run', page.text.path)))
        assert.equal(evidence.pdf.page, page.sourcePage)
        assert.ok(evidence.pdf.observations.length)
      }
    }
    writeFileSync(path, Buffer.alloc(data.length))
    assert.throws(
      () => prepareReconstruction({ spec, executable: xdoc, runDir: join(root, 'bad') }),
      /16777216/,
    )
  },
)
test(
  'opt-in proposals rebuild a PDF title, rule and table through the native writer',
  {
    skip: !xdoc || process.platform !== 'darwin' || process.arch !== 'arm64',
  },
  (t) => {
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'nova-local-business-')))
    t.after(() => rmSync(root, { recursive: true, force: true }))
    const run = join(root, 'run')
    const spec = join(root, 'request.json')
    writeFileSync(join(root, 'source.pdf'), businessPdf(leftAlignedRows))
    writeFileSync(join(root, 'right-aligned.pdf'), businessPdf(rightAlignedRows, true))
    writeFileSync(
      spec,
      JSON.stringify({
        schemaVersion: 'reconstruction-request/v1',
        localProposals: true,
        pdfTextStyle: true,
        languages: ['en-US'],
        sources: [{ path: 'source.pdf' }, { path: 'right-aligned.pdf' }],
      }),
    )
    function invoke(action, args) {
      const result = spawnSync(
        process.execPath,
        [cliPath(`reconstruction/${action}.mjs`), '--xdoc-bin', xdoc, '--run-dir', run, ...args],
        { encoding: 'utf8', timeout: 60_000 },
      )
      assert.ifError(result.error)
      assert.equal(result.status, 0, result.stderr)
      return JSON.parse(result.stdout)
    }
    const json = (path) => JSON.parse(readFileSync(path))
    invoke('prepare', ['--spec', spec])
    const planPath = join(run, 'reconstruction-plan.draft.json')
    const plan = json(planPath)
    const objects = plan.pages.flatMap((page) => page.objects)
    assert.equal(new Set(objects.map(({ objectId }) => objectId)).size, objects.length)
    for (const [i, page] of plan.pages.entries()) {
      assert.deepEqual(page.limits, ['page-not-reviewed'])
      const [title, rule, table] = page.objects
      assert.equal(title.text, 'Quarterly Review')
      assert.ok(title.sourceIds.some((id) => id.startsWith('p1-c')))
      assert.equal(title.font.name, 'Helvetica')
      assert.equal(rule.kind, 'shape')
      assert.equal(table.kind, 'table')
      assert.deepEqual(table.data, i ? rightAlignedRows : leftAlignedRows)
      assert.equal(table.tableStyle.cells[1].style.alignment, i ? 'right' : 'left')
      assert.equal(table.critical, true)
      for (const {
        box: [x, y, w, h],
        repair: {
          rect: [l, top, rw, rh],
        },
      } of page.objects)
        assert(l >= x && top >= y && l + rw <= x + w && top + rh <= y + h)
    }
    const { report } = invoke('build', ['--plan', planPath])
    const built = json(report)
    assert.equal(built.stages.length, 2)
    for (const stage of built.stages) {
      assert.equal(stage.repairs.length, 3)
      assert.ok(stage.repairs.every(({ report }) => report.difference.changedOutside === 0))
    }
    const [sourcePage] = json(join(run, 'source-pages.json')).pages
    const sourceEvidence = json(join(run, sourcePage.text.path))
    const whole = sourceEvidence.ocr.regions.find(({ rect }) => rect === null)
    const amount = whole.observations.find(({ candidates }) => candidates[0].text === '$52M')
    const alternative = { ...amount, id: 'ocr-1-0' }
    amount.candidates = [{ text: '52M', confidence: 1 }]
    const rescan = {
      rect: [0, 0, 480, 320],
      purpose: 'financial-rescan',
      observations: [alternative],
    }
    sourceEvidence.ocr.regions.push(rescan)
    sourceEvidence.ocr.financialDisagreements = financialDisagreements(whole, [rescan])
    assert.deepEqual(sourceEvidence.ocr.financialDisagreements, [
      { sourceId: amount.id, alternatives: [alternative.id] },
    ])
    const bytes = JSON.stringify(sourceEvidence)
    const alternativeEvidence = {
      path: 'disputed-evidence.json',
      sha256: createHash('sha256').update(bytes).digest('hex'),
    }
    writeFileSync(join(run, alternativeEvidence.path), bytes)
    const disputed = proposePage(run, { ...sourcePage, text: alternativeEvidence })
    assert.ok(disputed.some((object) => object.text === 'Quarterly Review'))
    assert.ok(disputed.every((object) => !object.sourceIds?.includes(amount.id)))
    rescan.rect = [95, 160, 565, 320]
    sourceEvidence.pdf = null
    const rasterBytes = JSON.stringify(sourceEvidence)
    const rasterEvidence = {
      path: 'raster-grid-evidence.json',
      sha256: createHash('sha256').update(rasterBytes).digest('hex'),
    }
    writeFileSync(join(run, rasterEvidence.path), rasterBytes)
    const raster = proposePage(run, { ...sourcePage, text: rasterEvidence })
    assert.deepEqual(
      raster.map(({ kind }) => kind),
      ['text', 'shape'],
    )
    assert.equal(raster[0].text, 'Quarterly Review')
    if (built.comparisons.length) {
      assert.equal(built.comparisons[0].differences[0].inkStatus, 'measured')
      const modified = join(run, 'changed-font.json')
      plan.pages[0].objects[0].font.size = '25pt'
      writeFileSync(modified, JSON.stringify(plan))
      const changed = json(invoke('build', ['--plan', modified]).report)
      assert.equal(changed.comparisons[0].differences[0].inkStatus, 'candidate-region-unmeasurable')
    }
  },
)
