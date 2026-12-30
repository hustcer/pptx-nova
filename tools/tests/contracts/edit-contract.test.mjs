import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { test } from 'node:test'
import { slidePackage } from '../helpers/pptx-package.mjs'
import { canonicalSha256V1 } from '../../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'

const repoRoot = resolve('.')
const skillRoot = join(repoRoot, 'pptx-nova')
const contractScript = join(skillRoot, 'scripts/cli/edit/contract.mjs')
const gateScript = join(skillRoot, 'scripts/cli/edit/contract-gate.mjs')
const manifestScript = join(skillRoot, 'scripts/cli/edit/evidence-manifest.mjs')
const sessionRulesScript = join(skillRoot, 'scripts/cli/edit/session-rules.mjs')
const sessionResolveScript = join(skillRoot, 'scripts/cli/edit/session-rules-resolve.mjs')

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}

function sha256(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex')
}

function crc32(buffer) {
  let crc = 0xffffffff
  for (const byte of buffer) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function writeStoredZip(path, entries) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of Object.entries(entries)) {
    const fileName = Buffer.from(name)
    const data = Buffer.from(text)
    const checksum = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(0, 8)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(fileName.length, 26)
    locals.push(local, fileName, data)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(0, 10)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(fileName.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, fileName)
    offset += local.length + fileName.length + data.length
  }
  const centralDirectory = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(Object.keys(entries).length, 8)
  eocd.writeUInt16LE(Object.keys(entries).length, 10)
  eocd.writeUInt32LE(centralDirectory.length, 12)
  eocd.writeUInt32LE(offset, 16)
  writeFileSync(path, Buffer.concat([...locals, centralDirectory, eocd]))
}

function runNode(args, expectedStatus = 0) {
  const result = spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8' })
  assert.equal(result.status, expectedStatus, result.stderr || result.stdout)
  return result
}

function contractDraft() {
  return {
    schemaVersion: 'pptx-nova-edit-contract/v1',
    request: 'Rename the Cartesian cover title',
    scope: 'single-object',
    operationKind: 'text-edit',
    targets: [
      {
        id: 'cover-title',
        slide: 0,
        opIndexes: [0],
        selector: { shape: { id: 5 } },
        expected: {
          beforeText: 'Cartesian',
          afterText: 'Cartesian · P0 Contract Test',
          changeCategories: ['text'],
        },
      },
    ],
    coverage: { required: true, expectedTargetCount: 1 },
    allowedChanges: ['text'],
    preserve: ['slide-count', 'non-target-shapes', 'target-text-style'],
    requiredEvidence: [
      'dry-run',
      'semantic-diff',
      'style-diff',
      'png-preview',
      'vision-check',
      'vision-diff',
    ],
  }
}

function dryRunFixture({ covered = true, source = '', candidate = '' } = {}) {
  return {
    schemaVersion: 'pptx-dry-run/v1',
    status: 'success',
    input: source,
    wouldWrite: candidate,
    changedParts: ['ppt/slides/slide1.xml'],
    semanticIssues: [],
    opResults: covered
      ? [
          {
            opIndex: 0,
            op: 'set-text-frame',
            status: 'success',
            semanticChanges: [
              {
                category: 'text',
                action: 'updated',
                target: { kind: 'shape', slide: 0, id: 5, name: 'S0_Title' },
                after: 'Cartesian · P0 Contract Test',
              },
            ],
            resolvedSelectors: [
              {
                field: 'shape',
                input: { id: 5 },
                resolved: {
                  kind: 'shape',
                  slide: 0,
                  id: 5,
                  shapeType: 'textBox',
                  name: 'S0_Title',
                },
              },
            ],
          },
        ]
      : [],
  }
}

function changedShape({ id = 5, name = 'S0_Title', before = 'Cartesian', after } = {}) {
  return {
    conclusion: 'changed',
    reliability: 'reliable',
    category: 'text',
    categories: ['text'],
    source: { id, name, shapeType: 'textBox', textPreview: before },
    candidate: { id, name, shapeType: 'textBox', textPreview: after },
    changedFields: ['textPreview'],
    changes: [
      {
        category: 'text',
        field: 'textPreview',
        conclusion: 'changed',
        reliability: 'reliable',
        before,
        after,
      },
    ],
  }
}

function diffFixture({ outOfScope = false, source = '', candidate = '' } = {}) {
  const shapeChanges = [changedShape({ after: 'Cartesian · P0 Contract Test' })]
  if (outOfScope) {
    shapeChanges.push(
      changedShape({
        id: 6,
        name: 'S0_Description',
        before: 'Original description',
        after: 'Unexpected description change',
      }),
    )
  }
  return {
    schemaVersion: 'pptx-diff/v1',
    status: 'success',
    source,
    candidate,
    summary: {
      sourceSlideCount: 10,
      candidateSlideCount: 10,
      slideAdded: 0,
      slideRemoved: 0,
      reliableChanges: outOfScope ? 2 : 1,
      uncertainChanges: 0,
      unsupportedRegions: 0,
    },
    agentGate: { reliableOnly: true, requiresVisualReview: true },
    slides: [
      {
        index: 0,
        slide: 1,
        conclusion: 'changed',
        summaryChanges: [],
        shapeChanges,
        unsupported: [],
      },
    ],
  }
}

function useRuntimeDiffFields(fixture) {
  const diff = JSON.parse(readFileSync(fixture.diff, 'utf8'))
  diff.baselinePath = diff.source
  diff.targetPath = diff.candidate
  delete diff.source
  delete diff.candidate
  diff.summary.baselineSlideCount = diff.summary.sourceSlideCount
  diff.summary.targetSlideCount = diff.summary.candidateSlideCount
  delete diff.summary.sourceSlideCount
  delete diff.summary.candidateSlideCount
  for (const slide of diff.slides) {
    for (const shape of slide.shapeChanges) {
      shape.baseline = shape.source
      shape.target = shape.candidate
      delete shape.source
      delete shape.candidate
    }
  }
  writeJson(fixture.diff, diff)
  return diff
}

function previewFixture(candidate) {
  return {
    schemaVersion: 'pptx-preview/v1',
    status: 'success',
    input: { path: candidate, name: 'candidate.pptx' },
    slidesRequested: '1',
    slidesSelected: [1],
    pages: [{ index: 1, slide: 1, file: { status: 'ok', byteLength: 100 } }],
    contactSheet: { status: 'ok', byteLength: 100 },
  }
}

function visionFixture(candidate) {
  return {
    schemaVersion: 'pptx-vision/v1',
    status: 'success',
    input: candidate,
    scope: { requested: '1', slides: [1] },
    summary: { issueCount: 0, bySeverity: { high: 0, medium: 0, low: 0 } },
    deckResidualRisk: { issueCount: 0, bySeverity: { high: 0, medium: 0, low: 0 } },
  }
}

function visionDiffFixture({ passed = true, source = '', candidate = '' } = {}) {
  return {
    schemaVersion: 'pptx-vision-diff/v1',
    status: 'success',
    source,
    candidate,
    scope: { requested: '1', slides: [1] },
    summary: {
      newIssueCount: passed ? 0 : 1,
      worsenedIssueCount: 0,
      byClass: {
        new: { high: 0, medium: passed ? 0 : 1, low: 0 },
        worsened: { high: 0, medium: 0, low: 0 },
      },
    },
    agentGate: {
      passed,
      blockerCount: passed ? 0 : 1,
      newHighIssues: 0,
      newMediumIssues: passed ? 0 : 1,
      worsenedHighIssues: 0,
      worsenedMediumIssues: 0,
    },
  }
}

function styleDiffFixture({ passed = true, source = '', candidate = '' } = {}) {
  return {
    schemaVersion: 'pptx-i18n-style-diff/v1',
    status: passed ? 'pass' : 'fail',
    source,
    candidate,
    summary: {
      partsCompared: 1,
      unchangedParts: passed ? 1 : 0,
      changedParts: passed ? 0 : 1,
    },
    blockers: passed
      ? []
      : [
          {
            code: 'style-signature-changed',
            part: 'ppt/slides/slide1.xml',
            message: 'text replacement changed non-text OOXML style structure',
          },
        ],
    styleBlockers: passed
      ? []
      : [
          {
            code: 'style-signature-changed',
            part: 'ppt/slides/slide1.xml',
          },
        ],
    agentGate: { passed, blockerCount: passed ? 0 : 1, styleBlockerCount: passed ? 0 : 1 },
  }
}

function finalInspectFixture(candidate) {
  return {
    schemaVersion: 'pptx-inspect/v1',
    status: 'success',
    input: candidate,
    slides: [
      {
        index: 0,
        shapes: [{ id: 5, name: 'S0_Title', shapeType: 'textBox', textPreview: 'Cartesian' }],
      },
    ],
  }
}

function writeFixture({
  outOfScope = false,
  covered = true,
  stylePassed = true,
  visionDiffPassed = true,
} = {}) {
  const root = mkdtempSync(join(tmpdir(), 'pptx-nova-edit-contract-'))
  const runDir = join(root, 'run')
  mkdirSync(runDir, { recursive: true })
  const source = join(root, 'source.pptx')
  const candidate = join(runDir, 'candidate.pptx')
  const draft = join(runDir, 'edit-contract-draft.json')
  const contract = join(runDir, 'edit-contract.json')
  const dryRun = join(runDir, 'dry-run.json')
  const copySizeGate = join(runDir, 'copy-size-gate.json')
  const diff = join(runDir, 'pptx-diff.json')
  const preview = join(runDir, 'preview.json')
  const vision = join(runDir, 'vision.json')
  const visionDiff = join(runDir, 'vision-diff.json')
  const styleDiff = join(runDir, 'style-diff.json')
  const finalInspect = join(runDir, 'final-inspect.json')
  const structureCheck = join(runDir, 'structure-check.json')
  const evidenceManifest = join(runDir, 'evidence-manifest.json')
  const gate = join(runDir, 'edit-contract-gate.json')
  writeFileSync(source, 'stable pptx fixture bytes')
  writeFileSync(candidate, 'candidate pptx fixture bytes')
  writeJson(draft, contractDraft())
  writeJson(dryRun, dryRunFixture({ covered, source, candidate }))
  writeJson(diff, diffFixture({ outOfScope, source, candidate }))
  writeJson(preview, previewFixture(candidate))
  writeJson(vision, visionFixture(candidate))
  writeJson(visionDiff, visionDiffFixture({ passed: visionDiffPassed, source, candidate }))
  writeJson(styleDiff, styleDiffFixture({ passed: stylePassed, source, candidate }))
  writeJson(finalInspect, finalInspectFixture(candidate))
  writeJson(structureCheck, {
    schemaVersion: 'pptx-nova-structure-check/v1',
    status: 'pass',
    artifacts: { pptx: candidate },
    input: {
      path: candidate,
      sha256: sha256(candidate),
      byteLength: readFileSync(candidate).length,
    },
  })
  return {
    root,
    runDir,
    source,
    candidate,
    draft,
    contract,
    dryRun,
    copySizeGate,
    diff,
    preview,
    vision,
    visionDiff,
    styleDiff,
    finalInspect,
    structureCheck,
    evidenceManifest,
    gate,
  }
}

function generateContract(fixture, { sessionResolution = '' } = {}) {
  const args = [
    contractScript,
    '--draft',
    fixture.draft,
    '--source',
    fixture.source,
    '--output',
    fixture.contract,
    '--json',
  ]
  if (sessionResolution)
    args.splice(args.length - 1, 0, '--session-rules-resolution', sessionResolution)
  const result = runNode(args)
  return JSON.parse(result.stdout)
}

function writeManifest(fixture) {
  const contract = JSON.parse(readFileSync(fixture.contract, 'utf8'))
  const paths = {
    'semantic-diff': fixture.diff,
    'copy-size-gate': fixture.copySizeGate,
    'style-diff': fixture.styleDiff,
    'png-preview': fixture.preview,
    'vision-check': fixture.vision,
    'vision-diff': fixture.visionDiff,
    'final-inspect': fixture.finalInspect,
    'structure-check': fixture.structureCheck,
  }
  const args = [manifestScript, '--candidate', fixture.candidate]
  for (const kind of contract.requiredEvidence.filter((item) => item !== 'dry-run')) {
    args.push('--evidence', `${kind}=${paths[kind]}`)
  }
  args.push('--output', fixture.evidenceManifest, '--overwrite', '--json')
  runNode(args)
}

function runGate(fixture, expectedStatus = 0, { refreshManifest = true } = {}) {
  if (refreshManifest) writeManifest(fixture)
  const result = runNode(
    [
      gateScript,
      '--contract',
      fixture.contract,
      '--candidate',
      fixture.candidate,
      '--dry-run',
      fixture.dryRun,
      '--copy-size-gate',
      fixture.copySizeGate,
      '--diff',
      fixture.diff,
      '--preview',
      fixture.preview,
      '--vision',
      fixture.vision,
      '--vision-diff',
      fixture.visionDiff,
      '--final-inspect',
      fixture.finalInspect,
      '--evidence-manifest',
      fixture.evidenceManifest,
      '--style-diff',
      fixture.styleDiff,
      '--output',
      fixture.gate,
      '--overwrite',
      '--strict',
      '--json',
    ],
    expectedStatus,
  )
  return JSON.parse(result.stdout)
}

test('full diff protects native fields inside an allowed target and requires exact intent', (t) => {
  const f = writeFixture()
  t.after(() => rmSync(f.root, { recursive: true, force: true }))
  const draft = contractDraft()
  const expected = draft.targets[0].expected
  expected.changeCategories = draft.allowedChanges = ['text', 'chart', 'shape']
  writeJson(f.draft, draft)
  generateContract(f)
  const diff = diffFixture({ source: f.source, candidate: f.candidate })
  diff.detail = 'full'
  diff.inputBinding = {
    algorithm: 'sha256',
    baseline: sha256(f.source),
    target: sha256(f.candidate),
  }
  const shape = diff.slides[0].shapeChanges[0]
  const chart = (value, majorUnit, numberFormat, displayUnits) =>
    JSON.stringify({
      kind: 'column',
      axes: [{ kind: 'value', majorUnit, numberFormat, displayUnits }],
      series: [{ values: [value] }],
    })
  const change = {
    field: 'chart',
    category: 'chart',
    reliability: 'reliable',
    before: chart(40, 10, '0%'),
    after: chart(42, 10, '0%'),
  }
  shape.changedFields.push('chart')
  shape.changes.push(change)
  writeJson(f.diff, diff)
  assert.equal(runGate(f).agentGate.passed, true)
  change.after = chart(42, 20, '0"%"')
  writeJson(f.diff, diff)
  const check = (report) => report.checks.find((c) => c.name === 'native-semantic-preservation')
  assert.deepEqual(
    check(runGate(f, 2)).observed.map((x) => x.field),
    ['chart.axes[0].majorUnit', 'chart.axes[0].numberFormat'],
  )
  expected.nativeChanges = [{ field: 'chart.axes[0].majorUnit', before: 10, after: 20 }]
  writeJson(f.draft, draft)
  const rebuild = () =>
    runNode([
      contractScript,
      '--draft',
      f.draft,
      '--source',
      f.source,
      '--output',
      f.contract,
      '--overwrite',
      '--json',
    ])
  rebuild()
  assert.equal(check(runGate(f, 2)).status, 'fail')
  change.after = chart(42, 20, '0%')
  writeJson(f.diff, diff)
  assert.equal(check(runGate(f)).status, 'pass')
  diff.inputBinding.target = diff.inputBinding.baseline
  writeJson(f.diff, diff)
  assert.ok(runGate(f, 2).blockers.some((x) => x.code === 'semantic-diff-input-mismatch'))
  diff.inputBinding.target = sha256(f.candidate)
  change.after = change.before
  writeJson(f.diff, diff)
  assert.equal(check(runGate(f, 2)).status, 'fail')
  change.before = chart(40, 10, '0%', { unit: 'ten-thousands', showLabel: true })
  change.after = chart(40, 10, '0%', { unit: 250, showLabel: false })
  writeJson(f.diff, diff)
  const prefix = 'chart.valueAxes[0].displayUnits.'
  expected.nativeChanges = [{ field: prefix + 'unit', before: 'tenThousands', after: 250 }]
  writeJson(f.draft, draft)
  rebuild()
  assert.equal(check(runGate(f, 2)).observed.length, 2)
  expected.nativeChanges.push({ field: prefix + 'showLabel', before: true, after: false })
  writeJson(f.draft, draft)
  rebuild()
  assert.equal(check(runGate(f)).status, 'pass')
})

function sessionRuleSlideXml({
  color = '0076A8',
  elementKind = 'slide-title',
  shapeName = 'S8_Title',
  shapeId = 2,
} = {}) {
  const shapeFill =
    elementKind === 'summary-box'
      ? `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>`
      : '<a:noFill/>'
  const runFill =
    elementKind === 'slide-title' ? `<a:solidFill><a:srgbClr val="${color}"/></a:solidFill>` : ''
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
  <p:cSld><p:spTree><p:sp><p:nvSpPr><p:cNvPr id="${shapeId}" name="${shapeName}"/></p:nvSpPr>
  <p:spPr>${shapeFill}</p:spPr><p:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r>
  <a:rPr lang="en-US" sz="1800">${runFill}<a:latin typeface="Arial"/></a:rPr>
  <a:t>P1 Session Rules</a:t></a:r></a:p></p:txBody></p:sp></p:spTree></p:cSld>
</p:sld>`
}

function writeSessionRuleFixture({
  color = '0076A8',
  elementKind = 'slide-title',
  expectedColor = elementKind === 'summary-box' ? 'F2F2F2' : '0076A8',
  decoyColor = '',
  sameNameDecoyColor = '',
} = {}) {
  const fixture = writeFixture()
  const shapeName = elementKind === 'summary-box' ? 'S8_SummaryBox' : 'S8_Title'
  const ruleId =
    elementKind === 'summary-box' ? 'rule-future-summary-fill' : 'rule-future-title-blue'
  fixture.sessionRulesDraft = join(fixture.runDir, 'session-rules-draft.json')
  fixture.sessionRules = join(fixture.runDir, 'session-rules.json')
  fixture.sessionOperation = join(fixture.runDir, 'session-operation.json')
  fixture.sessionResolution = join(fixture.runDir, 'session-rules-resolution.json')

  const zipEntries = {}
  if (decoyColor) {
    zipEntries['ppt/slides/slide1.xml'] = sessionRuleSlideXml({
      color: decoyColor,
      elementKind,
      shapeName,
    })
  }
  zipEntries['ppt/slides/slide9.xml'] = sessionRuleSlideXml({ color, elementKind, shapeName })
  if (sameNameDecoyColor) {
    const decoy = sessionRuleSlideXml({
      color: sameNameDecoyColor,
      elementKind,
      shapeName,
      shapeId: 7,
    }).match(/<p:sp>[\s\S]*?<\/p:sp>/)[0]
    zipEntries['ppt/slides/slide9.xml'] = zipEntries['ppt/slides/slide9.xml'].replace(
      '<p:spTree>',
      `<p:spTree>${decoy}`,
    )
  }
  writeStoredZip(fixture.candidate, zipEntries)
  writeJson(fixture.sessionRulesDraft, {
    schemaVersion: 'pptx-nova-session-rules/v1',
    deckIdentity: { deckId: 'deck-session-rule-gate' },
    rules: [
      {
        id: ruleId,
        kind: 'future-element-style',
        status: 'active',
        lifetime: 'current-deck',
        trigger: { event: 'slide-added' },
        target: { slideScope: 'future', elementKind },
        action:
          elementKind === 'summary-box'
            ? { fillColor: expectedColor }
            : { fontColor: expectedColor },
        source: {
          kind: 'user-feedback',
          turn: 3,
          quote:
            elementKind === 'summary-box'
              ? '后续新增 summary box 使用浅灰背景'
              : '后续新增页标题继续使用蓝色',
        },
        supersedes: [],
      },
    ],
  })
  writeJson(fixture.sessionOperation, {
    schemaVersion: 'pptx-nova-session-operation/v1',
    event: 'slide-added',
    slideCountDelta: 1,
    targets: [
      {
        id: elementKind === 'summary-box' ? 'new-summary-box' : 'new-slide-title',
        kind: 'produced-object',
        slide: 8,
        elementKind,
        shapeName,
        opIndexes: [1, 2],
        changeCategories: ['shape', 'text'],
      },
    ],
    explicitOverrides: [],
  })
  runNode([
    sessionRulesScript,
    '--draft',
    fixture.sessionRulesDraft,
    '--source',
    fixture.source,
    '--output',
    fixture.sessionRules,
    '--json',
  ])
  runNode([
    sessionResolveScript,
    '--rules',
    fixture.sessionRules,
    '--operation',
    fixture.sessionOperation,
    '--source',
    fixture.source,
    '--output',
    fixture.sessionResolution,
    '--strict',
    '--json',
  ])

  const draft = contractDraft()
  draft.request = 'Add a slide and carry the session title color rule forward'
  draft.scope = 'structural'
  draft.operationKind = 'add-slide'
  draft.targets = [
    {
      id: 'new-slide-9',
      kind: 'slide',
      slide: 8,
      opIndexes: [0],
      expected: { changeCategories: ['structure'] },
    },
  ]
  draft.coverage.expectedTargetCount = 1
  draft.allowedChanges = ['structure']
  draft.preserve = []
  draft.requiredEvidence = ['dry-run', 'semantic-diff', 'png-preview', 'vision-diff']
  draft.expectedStructure = { slideCountDelta: 1, changedSlides: [8], objectTypes: [] }
  writeJson(fixture.draft, draft)

  writeJson(fixture.dryRun, {
    schemaVersion: 'pptx-dry-run/v1',
    status: 'success',
    input: fixture.source,
    wouldWrite: fixture.candidate,
    semanticIssues: [],
    opResults: [
      {
        opIndex: 0,
        op: 'add-slide',
        status: 'success',
        semanticChanges: [],
        resolvedSelectors: [],
      },
      {
        opIndex: 1,
        op: 'add-text-box',
        status: 'success',
        semanticChanges: [
          {
            category: 'shape',
            action: 'added',
            target: { kind: 'shape', slide: 8, id: 2, name: shapeName },
          },
          {
            category: 'text',
            action: 'updated',
            target: { kind: 'shape', slide: 8, id: 2, name: shapeName },
            after: 'P1 Session Rules',
          },
        ],
        resolvedSelectors: [],
      },
      {
        opIndex: 2,
        op: 'set-run',
        status: 'success',
        semanticChanges: [
          {
            category: 'text',
            action: 'updated',
            target: { kind: 'shape', slide: 8, id: 2, name: shapeName },
          },
        ],
        resolvedSelectors: [
          {
            field: 'shape',
            input: { name: shapeName },
            resolved: { kind: 'shape', slide: 8, id: 2, shapeType: 'textBox', name: shapeName },
          },
        ],
      },
    ],
  })
  writeJson(fixture.diff, {
    schemaVersion: 'pptx-diff/v1',
    status: 'success',
    source: fixture.source,
    candidate: fixture.candidate,
    summary: {
      sourceSlideCount: 8,
      candidateSlideCount: 9,
      slideAdded: 1,
      slideRemoved: 0,
      reliableChanges: 0,
      uncertainChanges: 0,
      unsupportedRegions: 0,
    },
    slides: [{ index: 8, slide: 9, conclusion: 'added', shapeChanges: [], unsupported: [] }],
  })
  const preview = previewFixture(fixture.candidate)
  preview.slidesRequested = '9'
  preview.slidesSelected = [9]
  preview.pages = [{ index: 9, slide: 9, file: { status: 'ok', byteLength: 100 } }]
  writeJson(fixture.preview, preview)
  const visionDiff = visionDiffFixture({
    passed: true,
    source: fixture.source,
    candidate: fixture.candidate,
  })
  visionDiff.scope = { requested: '9', slides: [9] }
  writeJson(fixture.visionDiff, visionDiff)
  writeJson(fixture.finalInspect, {
    schemaVersion: 'pptx-inspect/v1',
    status: 'success',
    input: fixture.candidate,
    slides: [
      {
        index: 8,
        shapes: [
          ...(sameNameDecoyColor ? [{ id: 7, name: shapeName, shapeType: 'textBox' }] : []),
          {
            id: 2,
            name: shapeName,
            shapeType: 'textBox',
            textPreview: 'P1 Session Rules',
          },
        ],
      },
    ],
  })
  return fixture
}

function writeFontFixture({ review = true } = {}) {
  const fixture = writeFixture()
  const analysis = {
    kind: 'set-font',
    selectionStatus: 'review-required',
    coverage: 'supported-xml-only',
    target: 'chinese',
    typeface: 'Noto Sans SC',
    visitedSlots: 4,
    changedSlots: 2,
    inferredSelections: 1,
    ambiguousSelections: 1,
    findings: [
      {
        part: 'ppt/slides/slide1.xml',
        path: '/0/1',
        status: 'skipped',
        reason: 'ambiguous-mixed-east-asian-text',
      },
    ],
    fontAvailability: 'not-evaluated',
    visualFit: 'not-evaluated',
  }
  writeJson(fixture.draft, {
    schemaVersion: 'pptx-nova-edit-contract/v1',
    request: 'Normalize Chinese fonts, preserving Japanese and Korean',
    scope: 'all-slides-style',
    operationKind: 'font-normalization',
    targets: [
      {
        id: 'document-fonts',
        kind: 'document-fonts',
        slideCount: 1,
        opIndexes: [0],
        expected: {
          fontTarget: 'chinese',
          typeface: 'Noto Sans SC',
          changeCategories: ['style'],
          ...(review ? { reviewedAnalysisSha256: canonicalSha256V1(analysis) } : {}),
        },
      },
    ],
    allowedChanges: ['style'],
    preserve: ['slide-count'],
    requiredEvidence: ['dry-run'],
  })
  writeJson(fixture.dryRun, {
    ...dryRunFixture({ source: fixture.source, candidate: fixture.candidate }),
    opResults: [
      {
        opIndex: 0,
        op: 'set-font',
        status: 'success',
        resolvedSelectors: [],
        semanticChanges: [{ category: 'style', action: 'updated' }],
        analysis,
      },
    ],
  })
  const diff = diffFixture({ source: fixture.source, candidate: fixture.candidate })
  diff.summary.sourceSlideCount = diff.summary.candidateSlideCount = 1
  const shape = diff.slides[0].shapeChanges[0]
  shape.category = 'style'
  shape.categories = ['style']
  shape.source.textPreview = shape.candidate.textPreview = '中文 English'
  shape.changes = [
    {
      category: 'style',
      field: 'font',
      reliability: 'reliable',
      conclusion: 'changed',
      before: 'SimSun',
      after: 'Noto Sans SC',
    },
  ]
  writeJson(fixture.diff, diff)
  return fixture
}

test('document font contracts accept native analysis without inventing object selectors', () => {
  const fixture = writeFontFixture()
  const contract = generateContract(fixture)
  assert.equal(contract.targets[0].resolvedIdentity, undefined)
  assert.ok(contract.requiredEvidence.includes('structure-check'))
  const gate = runGate(fixture)
  assert.equal(gate.agentGate.passed, true)
  assert.equal(gate.targetCoverage[0].selectorMatchCount, null)
  assert.equal(gate.targetCoverage[0].ambiguousSelections, 1)
})

test('document font contracts block unreviewed, stale and mismatched selection evidence', () => {
  for (const change of [
    'unreviewed',
    'stale-review',
    'wrong-target',
    'missing-analysis',
    'different-op',
    'duplicate-op',
  ]) {
    const fixture = writeFontFixture({ review: change !== 'unreviewed' })
    generateContract(fixture)
    const dry = JSON.parse(readFileSync(fixture.dryRun))
    if (change === 'stale-review') dry.opResults[0].analysis.findings[0].path = '/0/2'
    if (change === 'wrong-target') dry.opResults[0].analysis.target = 'east-asian'
    if (change === 'missing-analysis') delete dry.opResults[0].analysis
    if (change === 'different-op') dry.opResults[0].op = 'set-theme'
    if (change === 'duplicate-op') dry.opResults.push(structuredClone(dry.opResults[0]))
    writeJson(fixture.dryRun, dry)
    const gate = runGate(fixture, 2)
    assert.equal(gate.agentGate.passed, false, change)
    assert.ok(
      gate.blockers.some((item) =>
        ['font-analysis-invalid', 'font-selection-review-required'].includes(item.code),
      ),
      change,
    )
  }
})

test('font contracts consume full-deck vision-diff counts without inventing scope selectors', () => {
  const fixture = writeFontFixture()
  generateContract(fixture)
  const vision = JSON.parse(readFileSync(fixture.visionDiff))
  delete vision.scope
  vision.agentGate.scopeMode = 'full-deck'
  vision.slideCount = { source: 1, candidate: 1 }
  writeJson(fixture.visionDiff, vision)
  assert.equal(runGate(fixture).agentGate.passed, true)
  delete vision.slideCount.candidate
  writeJson(fixture.visionDiff, vision)
  assert.equal(runGate(fixture, 2).agentGate.passed, false)
})

test('document font scope rejects content edits and incomplete slide evidence', () => {
  for (const change of [
    'text',
    'geometry',
    'hidden-slide',
    'missing-inspect-slide',
    'preview-scope',
  ]) {
    const fixture = writeFontFixture()
    generateContract(fixture)
    const diff = JSON.parse(readFileSync(fixture.diff))
    if (change === 'text' || change === 'geometry') {
      diff.slides[0].shapeChanges[0].changes[0].category = change
    }
    if (change === 'hidden-slide')
      diff.summary.sourceSlideCount = diff.summary.candidateSlideCount = 2
    writeJson(fixture.diff, diff)
    if (change === 'missing-inspect-slide')
      writeJson(fixture.finalInspect, {
        schemaVersion: 'pptx-inspect/v1',
        status: 'success',
        input: fixture.candidate,
        slides: [],
      })
    if (change === 'preview-scope')
      writeJson(fixture.preview, { ...previewFixture(fixture.candidate), slidesSelected: [] })
    assert.equal(runGate(fixture, 2).agentGate.passed, false, change)
  }
})

test('document font targets cannot weaken ordinary edit contracts or drop required evidence', () => {
  for (const change of [
    'scope',
    'operation',
    'selector',
    'op-count',
    'style-only',
    'preserve-count',
    'control-family',
    'delete-family',
    'padded-family',
    'oversized-family',
  ]) {
    const fixture = writeFontFixture()
    const draft = JSON.parse(readFileSync(fixture.draft))
    if (change === 'scope') draft.scope = 'single-object'
    if (change === 'operation') draft.operationKind = 'text-edit'
    if (change === 'selector') draft.targets[0].selector = { id: 5 }
    if (change === 'op-count') draft.targets[0].opIndexes = [0, 1]
    if (change === 'style-only') draft.allowedChanges.push('text')
    if (change === 'preserve-count') draft.preserve = []
    if (change === 'control-family') draft.targets[0].expected.typeface = 'Noto\nSans SC'
    if (change === 'delete-family')
      draft.targets[0].expected.typeface = `Noto${String.fromCodePoint(127)}Sans`
    if (change === 'padded-family') draft.targets[0].expected.typeface = ' Noto Sans SC '
    if (change === 'oversized-family') draft.targets[0].expected.typeface = '字'.repeat(257)
    writeJson(fixture.draft, draft)
    assert.match(
      runNode([contractScript, '--draft', fixture.draft, '--source', fixture.source], 1).stderr,
      /document-fonts requires/,
    )
  }
  const fixture = writeFontFixture()
  const contract = generateContract(fixture)
  contract.requiredEvidence = ['dry-run']
  writeJson(fixture.contract, contract)
  const result = runNode(
    [gateScript, '--contract', fixture.contract, '--candidate', fixture.candidate],
    1,
  )
  assert.match(result.stderr, /font-normalization requires semantic-diff evidence/)
})

test('edit contract generator binds the draft to the current source bytes', () => {
  const fixture = writeFixture()
  const contract = generateContract(fixture)

  assert.equal(contract.schemaVersion, 'pptx-nova-edit-contract/v1')
  assert.equal(contract.source.pptx, resolve(fixture.source))
  assert.match(contract.source.sha256, /^[a-f0-9]{64}$/)
  assert.equal(contract.targets[0].id, 'cover-title')
  assert.equal(contract.coverage.expectedTargetCount, 1)
  assert.equal(readFileSync(fixture.contract, 'utf8'), `${JSON.stringify(contract, null, 2)}\n`)
})

test('edit contract generator defaults to the kebab-case artifact name', () => {
  const fixture = writeFixture()
  const result = runNode([
    contractScript,
    '--draft',
    fixture.draft,
    '--source',
    fixture.source,
    '--json',
  ])

  assert.equal(JSON.parse(result.stdout).schemaVersion, 'pptx-nova-edit-contract/v1')
  assert.equal(readFileSync(fixture.contract, 'utf8').startsWith('{'), true)
})

test('edit contract generator rejects query selectors without an inspect-proven identity', () => {
  const fixture = writeFixture()
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.targets[0].selector = { shape: { query: { textRegex: '^Cartesian$' } } }
  writeJson(fixture.draft, draft)
  const result = spawnSync(
    process.execPath,
    [
      contractScript,
      '--draft',
      fixture.draft,
      '--source',
      fixture.source,
      '--output',
      fixture.contract,
    ],
    { cwd: repoRoot, encoding: 'utf8' },
  )

  assert.equal(result.status, 1)
  assert.match(result.stderr, /stable selector id\/name or resolvedIdentity/)
})

test('edit contract gate rejects a hand-written contract without a stable object identity', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const contract = JSON.parse(readFileSync(fixture.contract, 'utf8'))
  contract.targets[0].resolvedIdentity = { slide: 0, id: null, name: null }
  contract.targets[0].selector = { shape: { query: { textRegex: '^Cartesian$' } } }
  writeJson(fixture.contract, contract)
  const result = spawnSync(
    process.execPath,
    [gateScript, '--contract', fixture.contract, '--candidate', fixture.candidate, '--json'],
    { cwd: repoRoot, encoding: 'utf8' },
  )

  assert.equal(result.status, 1)
  assert.match(result.stderr, /stable resolvedIdentity/)
})

test('edit contract gate passes a covered local edit with scoped visual evidence', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const report = runGate(fixture)

  assert.equal(report.status, 'pass')
  assert.equal(report.agentGate.passed, true)
  assert.equal(report.agentGate.nextAction, 'publish')
  assert.equal(report.summary.targetCount, 1)
  assert.equal(report.summary.coveredTargetCount, 1)
  assert.equal(report.summary.outOfScopeReliableChangeCount, 0)
})

test('edit contract gate blocks a stale source before selector evidence is trusted', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  writeFileSync(fixture.source, 'source changed after inspect')
  writeManifest(fixture)
  const report = runGate(fixture, 2, { refreshManifest: false })

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'refresh-inspect')
  assert.ok(report.blockers.some((item) => item.code === 'source-hash-stale'))
})

test('edit contract gate blocks required targets missing from dry-run coverage', () => {
  const fixture = writeFixture({ covered: false })
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'complete-missing-coverage')
  assert.equal(report.summary.coveredTargetCount, 0)
  assert.ok(report.blockers.some((item) => item.code === 'target-coverage-incomplete'))
})

test('edit contract gate fails closed when dry-run semantic evidence is missing', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  delete dryRun.semanticIssues
  writeJson(fixture.dryRun, dryRun)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.ok(report.blockers.some((item) => item.code === 'dry-run-semantic-evidence-missing'))
})

test('edit contract gate rejects malformed selector evidence despite matching semantic targets', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  dryRun.opResults[0].resolvedSelectors[0].resolved.slide = '0'
  writeJson(fixture.dryRun, dryRun)
  const report = runGate(fixture, 2)
  assert.equal(report.status, 'fail')
  assert.equal(report.summary.coveredTargetCount, 0)
  assert.ok(report.blockers.some((item) => item.code === 'dry-run-selector-evidence-invalid'))
})

test('edit contract gate accepts a reorder anchor without giving it target coverage', (t) => {
  const fixture = writeFixture()
  t.after(() => rmSync(fixture.root, { recursive: true, force: true }))
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.operationKind = 'shape-reorder'
  draft.targets[0].expected = { changeCategories: ['shape'] }
  draft.allowedChanges = ['shape']
  writeJson(fixture.draft, draft)
  generateContract(fixture)

  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  const [result] = dryRun.opResults
  const moved = result.resolvedSelectors[0].resolved
  const anchor = { ...moved, id: 6, name: 'S0_Description' }
  result.op = 'reorder-shape'
  result.resolvedSelectors.push({ field: 'anchor', input: { id: 6 }, resolved: anchor })
  result.semanticChanges = [{ category: 'shape', action: 'updated', target: moved }]
  writeJson(fixture.dryRun, dryRun)

  const diff = JSON.parse(readFileSync(fixture.diff, 'utf8'))
  diff.slides[0].changedFields = ['shapeOrder']
  diff.slides[0].shapeChanges = []
  writeJson(fixture.diff, diff)
  assert.equal(runGate(fixture).agentGate.passed, true)

  result.status = 'skipped'
  result.semanticChanges = []
  writeJson(fixture.dryRun, dryRun)
  diff.summary.reliableChanges = 0
  diff.slides[0].conclusion = 'unchanged'
  diff.slides[0].changedFields = []
  writeJson(fixture.diff, diff)
  assert.equal(runGate(fixture).agentGate.passed, true)

  const contract = JSON.parse(readFileSync(fixture.contract, 'utf8'))
  contract.targets[0].selector = { shape: { id: 6 } }
  contract.targets[0].resolvedIdentity = { slide: 0, id: 6, name: anchor.name }
  writeJson(fixture.contract, contract)
  const report = runGate(fixture, 2)
  assert.ok(report.blockers.some((item) => item.code === 'target-coverage-incomplete'))
})

test('edit contract gate blocks semantic regressions introduced by the edit', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  dryRun.semanticIssues = [
    {
      code: 'dangling-rel',
      ruleId: 'sdk/relationship-exists/a:blip/embed',
      part: 'ppt/slides/slide1.xml',
      message: 'new image relationship is missing',
    },
  ]
  writeJson(fixture.dryRun, dryRun)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.ok(report.blockers.some((item) => item.code === 'dry-run-semantic-regression'))
})

test('edit contract gate blocks reliable changes to non-target shapes', () => {
  const fixture = writeFixture({ outOfScope: true })
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'review-out-of-scope-changes')
  assert.equal(report.summary.outOfScopeReliableChangeCount, 1)
  assert.ok(report.blockers.some((item) => item.code === 'reliable-change-outside-contract'))
})

test('edit contract gate blocks text edits that change the target OOXML style signature', () => {
  const fixture = writeFixture({ stylePassed: false })
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'retry-with-style-preserving-text-edit')
  assert.ok(report.blockers.some((item) => item.code === 'target-text-style-changed'))
})

test('edit contract gate blocks evidence generated for a different candidate', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const preview = JSON.parse(readFileSync(fixture.preview, 'utf8'))
  preview.input.path = join(fixture.runDir, 'different-candidate.pptx')
  writeJson(fixture.preview, preview)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'regenerate-current-candidate-evidence')
  assert.ok(report.blockers.some((item) => item.code === 'evidence-candidate-mismatch'))
})

test('edit contract gate binds real structure checks to their scanned candidate bytes', () => {
  for (const mutation of [
    'none',
    'other-pptx',
    'same-path-new-bytes',
    'missing-identity',
    'legacy-report',
  ]) {
    const fixture = writeFixture()
    const draft = contractDraft()
    draft.requiredEvidence.push('structure-check')
    writeJson(fixture.draft, draft)
    const checked = mutation === 'other-pptx' ? join(fixture.root, 'other.pptx') : fixture.candidate
    const slide = sessionRuleSlideXml()
    const writeSlide = (xml) => writeFileSync(checked, slidePackage('ppt/slides/slide1.xml', xml))
    writeSlide(slide)
    const result = runNode([
      join(skillRoot, 'scripts/cli/review/structure-check.mjs'),
      '--pptx',
      checked,
      '--expected-font',
      'Arial',
      '--expected-color',
      '0076A8',
      '--output',
      fixture.structureCheck,
      '--overwrite',
      '--json',
    ])
    assert.equal(JSON.parse(result.stdout).status, 'pass')
    if (mutation === 'same-path-new-bytes') {
      writeSlide(slide.replace('P1 Session Rules', 'P2 Session Rules'))
    }
    if (mutation === 'missing-identity' || mutation === 'legacy-report') {
      const report = JSON.parse(result.stdout)
      delete report.input
      if (mutation === 'missing-identity') delete report.artifacts.pptx
      writeJson(fixture.structureCheck, report)
    }
    // Rebinding the manifest and resetting mtime must not bless an old or unrelated scan.
    const past = new Date(Date.now() - 5000)
    utimesSync(fixture.candidate, past, past)
    generateContract(fixture)
    const report = runGate(fixture, mutation === 'none' ? 0 : 2)
    if (mutation === 'none') assert.equal(report.agentGate.passed, true)
    else
      assert.ok(
        report.blockers.some((item) =>
          ['evidence-candidate-mismatch', 'structure-check-input-mismatch'].includes(item.code),
        ),
        mutation,
      )
  }
})

test('edit contract gate blocks old evidence after the candidate is overwritten in place', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  writeManifest(fixture)
  writeFileSync(fixture.candidate, 'overwritten candidate bytes')
  const past = new Date(Date.now() - 5000)
  utimesSync(fixture.candidate, past, past)
  const report = runGate(fixture, 2, { refreshManifest: false })

  assert.equal(report.agentGate.nextAction, 'regenerate-current-candidate-evidence')
  assert.ok(report.blockers.some((item) => item.code === 'evidence-manifest-candidate-mismatch'))
})

test('edit contract gate blocks dry-run operations not owned by a target', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  dryRun.opResults.push({ opIndex: 1, op: 'set-text-frame', status: 'success' })
  writeJson(fixture.dryRun, dryRun)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.nextAction, 'review-out-of-scope-changes')
  assert.ok(report.blockers.some((item) => item.code === 'dry-run-op-outside-contract'))
})

test('edit contract gate accepts an inspect-proven already-compliant target', () => {
  const fixture = writeFixture()
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.targets[0].expected = {
    beforeText: 'Cartesian',
    afterText: 'Cartesian',
    alreadyCompliant: true,
    changeCategories: ['text'],
  }
  writeJson(fixture.draft, draft)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  dryRun.opResults[0].semanticChanges = []
  writeJson(fixture.dryRun, dryRun)
  const diff = JSON.parse(readFileSync(fixture.diff, 'utf8'))
  diff.summary.reliableChanges = 0
  diff.slides[0].shapeChanges = []
  diff.slides[0].conclusion = 'unchanged'
  writeJson(fixture.diff, diff)
  const inspect = finalInspectFixture(fixture.candidate)
  inspect.slides[0].shapes[0].textPreview = 'Cartesian'
  writeJson(fixture.finalInspect, inspect)
  generateContract(fixture)
  const report = runGate(fixture)

  assert.equal(report.agentGate.passed, true)
  assert.equal(report.targetCoverage[0].alreadyCompliant, true)
})

test('edit contracts consume current baseline/target identities and text values', () => {
  const fixture = writeFixture()
  useRuntimeDiffFields(fixture)
  generateContract(fixture)
  assert.equal(runGate(fixture).agentGate.passed, true)
})

for (const [field, code] of [
  ['baselinePath', 'evidence-source-mismatch'],
  ['targetPath', 'evidence-candidate-mismatch'],
]) {
  test(`current semantic diff bindings reject a mismatched ${field}`, () => {
    const fixture = writeFixture()
    const diff = useRuntimeDiffFields(fixture)
    diff[field] = join(fixture.root, 'unrelated.pptx')
    writeJson(fixture.diff, diff)
    generateContract(fixture)
    const report = runGate(fixture, 2)
    assert.ok(report.blockers.some((item) => item.code === code))
  })
}

test('current semantic diff checks structural object types rather than treating them as empty', () => {
  const fixture = writeFixture()
  useRuntimeDiffFields(fixture)
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.scope = 'structural'
  draft.expectedStructure = { slideCountDelta: 0, changedSlides: [0], objectTypes: ['picture'] }
  writeJson(fixture.draft, draft)
  generateContract(fixture)
  const report = runGate(fixture, 2)
  assert.ok(report.blockers.some((item) => item.code === 'structural-object-type-outside-contract'))
})

test('missing semantic diff slide counts cannot prove preserved slide count', () => {
  const fixture = writeFixture()
  const diff = useRuntimeDiffFields(fixture)
  delete diff.summary.baselineSlideCount
  delete diff.summary.targetSlideCount
  writeJson(fixture.diff, diff)
  generateContract(fixture)
  const report = runGate(fixture, 2)
  assert.ok(report.blockers.some((item) => item.code === 'semantic-diff-slide-counts-missing'))
})

test('summary diff cannot authorize an edit without per-object locality evidence', () => {
  const fixture = writeFixture()
  const diff = useRuntimeDiffFields(fixture)
  diff.detail = 'summary'
  for (const slide of diff.slides) {
    slide.shapeChangeSummary = { changed: 1 }
    delete slide.shapeChanges
  }
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  delete draft.targets[0].expected.beforeText
  delete draft.targets[0].expected.afterText
  writeJson(fixture.draft, draft)
  writeJson(fixture.diff, diff)
  generateContract(fixture)
  const report = runGate(fixture, 2)
  assert.ok(report.blockers.some((item) => item.code === 'semantic-diff-detail-insufficient'))
  assert.equal(report.agentGate.nextAction, 'collect-full-semantic-diff')
})

test('structural contracts verify expected slide scope and object types', () => {
  const fixture = writeFixture()
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.scope = 'structural'
  draft.expectedStructure = {
    slideCountDelta: 0,
    changedSlides: [0],
    objectTypes: ['textBox'],
  }
  writeJson(fixture.draft, draft)
  const contract = generateContract(fixture)
  const report = runGate(fixture)

  assert.deepEqual(contract.expectedStructure.changedSlides, [0])
  assert.equal(report.agentGate.passed, true)
})

test('structural contracts support a newly added slide without a pre-existing shape identity', () => {
  const fixture = writeFixture()
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.scope = 'structural'
  draft.targets[0] = {
    id: 'new-slide-11',
    kind: 'slide',
    slide: 10,
    opIndexes: [0],
    expected: { changeCategories: ['structure'] },
  }
  draft.allowedChanges = ['structure']
  draft.preserve = ['non-target-shapes']
  draft.requiredEvidence = ['dry-run', 'semantic-diff', 'png-preview', 'vision-diff']
  draft.expectedStructure = { slideCountDelta: 1, changedSlides: [10], objectTypes: [] }
  writeJson(fixture.draft, draft)
  const dryRun = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  dryRun.opResults[0].semanticChanges = []
  dryRun.opResults[0].resolvedSelectors = []
  writeJson(fixture.dryRun, dryRun)
  const diff = JSON.parse(readFileSync(fixture.diff, 'utf8'))
  diff.summary.candidateSlideCount = 11
  diff.summary.slideAdded = 1
  diff.summary.reliableChanges = 0
  diff.slides = [{ index: 10, slide: 11, conclusion: 'added', shapeChanges: [] }]
  writeJson(fixture.diff, diff)
  useRuntimeDiffFields(fixture)
  const preview = previewFixture(fixture.candidate)
  preview.slidesRequested = '11'
  preview.slidesSelected = [11]
  preview.pages = [{ index: 11, slide: 11, file: { status: 'ok', byteLength: 100 } }]
  writeJson(fixture.preview, preview)
  const visionDiff = visionDiffFixture({
    passed: true,
    source: fixture.source,
    candidate: fixture.candidate,
  })
  visionDiff.scope = { requested: '11', slides: [11] }
  writeJson(fixture.visionDiff, visionDiff)
  const contract = generateContract(fixture)
  const report = runGate(fixture)

  assert.equal(contract.targets[0].kind, 'slide')
  assert.equal(report.agentGate.passed, true)
})

function writeCopyFromContractFixture() {
  const fixture = writeFixture()
  fixture.donor = join(fixture.root, 'donor.pptx')
  writeFileSync(fixture.donor, 'donor pptx fixture bytes')
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.request = 'Append donor slide 3 to the target deck'
  draft.scope = 'structural'
  draft.operationKind = 'slide-copy'
  draft.targets = [
    {
      id: 'copied-slide-11',
      kind: 'slide',
      slide: 10,
      opIndexes: [0],
      expected: {
        changeCategories: ['structure'],
        copyFrom: { sourceSlide: 2, sourcePptx: fixture.donor },
      },
    },
  ]
  draft.coverage.expectedTargetCount = 1
  draft.allowedChanges = ['structure']
  draft.preserve = ['non-target-slides']
  draft.requiredEvidence = [
    'dry-run',
    'semantic-diff',
    'png-preview',
    'vision-check',
    'vision-diff',
  ]
  draft.expectedStructure = { slideCountDelta: 1, changedSlides: [10], objectTypes: [] }
  writeJson(fixture.draft, draft)
  writeJson(fixture.dryRun, {
    schemaVersion: 'pptx-slide-copy/v1',
    status: 'ready',
    input: fixture.source,
    source: { path: fixture.donor, slides: [2] },
    selection: { mode: 'slides', sourceSlides: [2], sourceSlides1Based: [3] },
    dryRun: true,
    wouldWrite: fixture.candidate,
    candidate: fixture.candidate,
    transaction: {
      rollbackBoundary: 'entire-copy-batch',
      sourceSlides: [2],
      targetSlideCountBefore: 10,
      targetSlideCountAfter: 11,
    },
    copied: [
      {
        sourceSlide: 2,
        targetSlide: 10,
        sourceSlidePartName: 'ppt/slides/slide3.xml',
        sourceSlideRelsPartName: 'ppt/slides/_rels/slide3.xml.rels',
        targetSlidePartName: 'ppt/slides/slide11.xml',
        targetSlideRelsPartName: 'ppt/slides/_rels/slide11.xml.rels',
        dependencies: [
          {
            sourcePartName: 'ppt/slideLayouts/slideLayout1.xml',
            targetPartName: 'ppt/slideLayouts/slideLayout1.xml',
          },
        ],
      },
    ],
    dependencyMappings: [
      {
        sourceSlide: 2,
        targetSlide: 10,
        sourcePartName: 'ppt/slideLayouts/slideLayout1.xml',
        targetPartName: 'ppt/slideLayouts/slideLayout1.xml',
      },
    ],
    changedParts: [
      'ppt/presentation.xml',
      'ppt/_rels/presentation.xml.rels',
      '[Content_Types].xml',
      'ppt/slides/slide11.xml',
      'ppt/slides/_rels/slide11.xml.rels',
    ],
    preflight: {
      ready: true,
      readOnly: true,
      strategy: { template: 'register-source', slideSize: 'require-match' },
      sourceFileSha256: sha256(fixture.donor),
      targetFileSha256: sha256(fixture.source),
      sourceFingerprint: 'd'.repeat(64),
      targetFingerprint: 'e'.repeat(64),
      targetSlideCountBefore: 10,
      targetSlideCountAfter: 11,
      summary: {
        partCount: 3,
        relationshipCount: 1,
        blockerCount: 0,
        riskCount: 0,
        actions: { add: 2, reuse: 1 },
        templateOutcomes: { 'reused-source': 1 },
      },
      templates: [
        {
          sourceSlides: [2],
          outcome: 'reused-source',
          layout: {
            sourcePartName: 'ppt/slideLayouts/slideLayout1.xml',
            targetPartName: 'ppt/slideLayouts/slideLayout1.xml',
            fingerprint: 'f'.repeat(64),
            registrationId: null,
            relationshipId: null,
          },
          master: {
            sourcePartName: 'ppt/slideMasters/slideMaster1.xml',
            targetPartName: 'ppt/slideMasters/slideMaster1.xml',
            fingerprint: '1'.repeat(64),
            registrationId: null,
            relationshipId: null,
          },
          theme: {
            sourcePartName: 'ppt/theme/theme1.xml',
            targetPartName: 'ppt/theme/theme1.xml',
            fingerprint: '2'.repeat(64),
          },
          rollbackBoundary: 'entire-copy-batch',
        },
      ],
      parts: [
        {
          sourceSlide: 2,
          sourcePartName: 'ppt/slides/slide3.xml',
          targetPartName: 'ppt/slides/slide11.xml',
          role: 'slide',
          action: 'add',
          depth: 0,
          sourceSha256: 'a'.repeat(64),
          targetSha256: null,
          conflictingTargetSha256: null,
        },
        {
          sourceSlide: 2,
          sourcePartName: 'ppt/slides/_rels/slide3.xml.rels',
          targetPartName: 'ppt/slides/_rels/slide11.xml.rels',
          role: 'relationship',
          action: 'add',
          depth: 1,
          sourceSha256: 'b'.repeat(64),
          targetSha256: null,
          conflictingTargetSha256: null,
        },
        {
          sourceSlide: 2,
          sourcePartName: 'ppt/slideLayouts/slideLayout1.xml',
          targetPartName: 'ppt/slideLayouts/slideLayout1.xml',
          role: 'layout',
          action: 'reuse',
          depth: 1,
          sourceSha256: 'c'.repeat(64),
          targetSha256: 'c'.repeat(64),
          conflictingTargetSha256: null,
        },
      ],
      relationships: [
        {
          sourceSlide: 2,
          sourceOwnerPartName: 'ppt/slides/slide3.xml',
          targetOwnerPartName: 'ppt/slides/slide11.xml',
          relationshipId: 'rId1',
          relationshipType:
            'http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout',
          targetMode: 'internal',
          sourceTarget: 'ppt/slideLayouts/slideLayout1.xml',
          targetPartName: 'ppt/slideLayouts/slideLayout1.xml',
          action: 'reuse',
          depth: 1,
        },
      ],
      blockers: [],
      risks: [],
      preserveOnlyRisks: [],
    },
  })
  writeJson(fixture.copySizeGate, {
    schemaVersion: 'pptx-nova-copy-size-gate/v1',
    status: 'pass',
    target: {
      path: fixture.source,
      fileSha256: sha256(fixture.source),
      slideSize: { wEmu: '12192000', hEmu: '6858000' },
    },
    donor: {
      path: fixture.donor,
      fileSha256: sha256(fixture.donor),
      slideSize: { wEmu: '12192000', hEmu: '6858000' },
    },
    slideSizeComparison: { matches: true },
    agentGate: { passed: true, nextAction: 'continue-slide-copy', failures: [] },
  })
  writeJson(fixture.diff, {
    schemaVersion: 'pptx-diff/v1',
    status: 'success',
    source: fixture.source,
    candidate: fixture.candidate,
    summary: {
      sourceSlideCount: 10,
      candidateSlideCount: 11,
      slideAdded: 1,
      slideRemoved: 0,
      reliableChanges: 0,
      uncertainChanges: 0,
      unsupportedRegions: 0,
    },
    slides: [{ index: 10, slide: 11, conclusion: 'added', shapeChanges: [], unsupported: [] }],
  })
  const preview = previewFixture(fixture.candidate)
  preview.slidesRequested = '11'
  preview.slidesSelected = [11]
  preview.pages = [{ index: 11, slide: 11, file: { status: 'ok', byteLength: 100 } }]
  writeJson(fixture.preview, preview)
  const vision = visionFixture(fixture.candidate)
  vision.scope = { requested: '11', slides: [11] }
  writeJson(fixture.vision, vision)
  const visionDiff = visionDiffFixture({
    passed: true,
    source: fixture.source,
    candidate: fixture.candidate,
  })
  visionDiff.scope = { requested: '11', slides: [11] }
  writeJson(fixture.visionDiff, visionDiff)
  return fixture
}

test('edit contract gate accepts file-bound and package-fingerprinted slide-copy/v2 evidence', () => {
  const fixture = writeCopyFromContractFixture()
  const contract = generateContract(fixture)
  const report = runGate(fixture)

  assert.equal(contract.requiredEvidence.includes('copy-size-gate'), true)
  assert.equal(report.agentGate.passed, true)
  assert.equal(report.summary.coveredTargetCount, 1)
  assert.equal(report.targetCoverage[0].copyFrom.sourceSlide, 2)
  assert.equal(report.targetCoverage[0].copyFrom.targetSlidePartName, 'ppt/slides/slide11.xml')
  assert.equal(JSON.parse(readFileSync(fixture.dryRun, 'utf8')).preflight.templates.length, 1)
  assert.equal(
    report.checks.some((item) => item.name === 'slide-copy-preflight' && item.status === 'pass'),
    true,
  )
  assert.equal('opResults' in JSON.parse(readFileSync(fixture.dryRun, 'utf8')), false)
})

test('edit contract gate blocks slide-copy when donor and target slide sizes differ', () => {
  const fixture = writeCopyFromContractFixture()
  const sizeGate = JSON.parse(readFileSync(fixture.copySizeGate, 'utf8'))
  sizeGate.status = 'fail'
  sizeGate.donor.slideSize = { wEmu: '13439775', hEmu: '7559675' }
  sizeGate.slideSizeComparison.matches = false
  sizeGate.agentGate = {
    passed: false,
    nextAction: 'choose-explicit-slide-size-strategy',
    failures: [{ code: 'slide-size-mismatch' }],
  }
  writeJson(fixture.copySizeGate, sizeGate)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(report.agentGate.nextAction, 'choose-explicit-slide-size-strategy')
  assert.equal(
    report.blockers.some((item) => item.code === 'copy-size-gate-failed'),
    true,
  )
})

test('edit contract gate rejects slide-copy evidence bound to the wrong donor slide', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.copied[0].sourceSlide = 1
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-source-slide-mismatch'),
    true,
  )
})

test('edit contract gate rejects a stale slide-copy donor file SHA-256', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.preflight.sourceFileSha256 = '0'.repeat(64)
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-source-file-sha256-mismatch'),
    true,
  )
})

test('edit contract gate rejects an invalid normalized package fingerprint', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.preflight.sourceFingerprint = 'not-a-sha256'
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-package-fingerprint-invalid'),
    true,
  )
})

test('edit contract gate rejects slide-copy evidence missing the planned slide part', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.preflight.parts = evidence.preflight.parts.filter((item) => item.role !== 'slide')
  evidence.preflight.summary.partCount = evidence.preflight.parts.length
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(report.targetCoverage[0].covered, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-structural-evidence-invalid'),
    true,
  )
})

test('edit contract gate rejects inconsistent slide-copy preflight summary counts', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.preflight.summary.relationshipCount += 1
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-preflight-summary-mismatch'),
    true,
  )
})

test('edit contract gate rejects a template outcome incompatible with register-source', () => {
  const fixture = writeCopyFromContractFixture()
  const evidence = JSON.parse(readFileSync(fixture.dryRun, 'utf8'))
  evidence.preflight.templates[0].outcome = 'rebound-target'
  writeJson(fixture.dryRun, evidence)
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(
    report.blockers.some((item) => item.code === 'slide-copy-template-plan-invalid'),
    true,
  )
})

test('edit contract generator merges and binds a deterministic session-rules overlay', () => {
  const fixture = writeSessionRuleFixture()
  const contract = generateContract(fixture, { sessionResolution: fixture.sessionResolution })

  assert.equal(contract.targets.length, 2)
  assert.equal(contract.coverage.expectedTargetCount, 2)
  assert.deepEqual(contract.allowedChanges, ['structure', 'shape', 'text'])
  assert.deepEqual(contract.requiredEvidence, [
    'dry-run',
    'semantic-diff',
    'png-preview',
    'vision-diff',
    'final-inspect',
  ])
  assert.equal(contract.sessionRules.applicableRuleIds[0], 'rule-future-title-blue')
  assert.match(contract.sessionRules.rulesSha256, /^[a-f0-9]{64}$/)
  assert.match(contract.sessionRules.resolutionSha256, /^[a-f0-9]{64}$/)
})

test('edit contract gate proves an applicable session style rule from candidate bytes', () => {
  const fixture = writeSessionRuleFixture()
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture)

  assert.equal(report.agentGate.passed, true)
  assert.equal(report.sessionRuleResults.length, 1)
  assert.equal(report.sessionRuleResults[0].status, 'satisfied')
  assert.equal(report.sessionRuleResults[0].postconditions[0].actual, '0076A8')
})

test('edit contract gate blocks a produced title that violates the session color rule', () => {
  const fixture = writeSessionRuleFixture({ color: 'D62728' })
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.passed, false)
  assert.equal(report.agentGate.nextAction, 'apply-session-rules')
  assert.equal(report.sessionRuleResults[0].status, 'blocked')
  assert.ok(report.blockers.some((item) => item.code === 'session-rule-postcondition-failed'))
})

test('edit contract gate does not accept a matching shape name from the wrong slide', () => {
  const fixture = writeSessionRuleFixture({ color: 'D62728', decoyColor: '0076A8' })
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.nextAction, 'apply-session-rules')
  assert.equal(report.sessionRuleResults[0].postconditions[0].actual, 'D62728')
})

for (const [color, decoyColor, passed] of [
  ['D62728', '0076A8', false],
  ['0076A8', 'D62728', true],
]) {
  test(`session style gate follows the resolved ID with a same-name decoy (passed=${passed})`, () => {
    const fixture = writeSessionRuleFixture({ color, sameNameDecoyColor: decoyColor })
    const contract = generateContract(fixture, { sessionResolution: fixture.sessionResolution })
    contract.targets.find((target) => target.sessionRuleIds?.length).resolvedIdentity.id = 2
    writeJson(fixture.contract, contract)
    const report = runGate(fixture, passed ? 0 : 2)
    assert.equal(report.agentGate.passed, passed)
    assert.equal(report.sessionRuleResults[0].postconditions[0].actual, color)
  })
}

test('session style gate blocks ambiguous names when no stable ID is bound', () => {
  const fixture = writeSessionRuleFixture({ sameNameDecoyColor: '0076A8' })
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture, 2)
  assert.equal(report.agentGate.passed, false)
  assert.equal(report.agentGate.nextAction, 'apply-session-rules')
})

test('edit contract gate proves a produced summary-box fill rule from candidate bytes', () => {
  const fixture = writeSessionRuleFixture({
    color: 'F2F2F2',
    elementKind: 'summary-box',
  })
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture)

  assert.equal(report.agentGate.passed, true)
  assert.equal(report.sessionRuleResults[0].id, 'rule-future-summary-fill')
  assert.deepEqual(report.sessionRuleResults[0].postconditions[0], {
    kind: 'fill-color',
    value: 'F2F2F2',
    expected: 'F2F2F2',
    actual: 'F2F2F2',
    passed: true,
  })
})

test('edit contract gate blocks a session-rules resolution modified after contract generation', () => {
  const fixture = writeSessionRuleFixture()
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const resolution = JSON.parse(readFileSync(fixture.sessionResolution, 'utf8'))
  resolution.contractOverlay.targets[0].expected.sessionRulePostconditions[0].value = 'D62728'
  writeJson(fixture.sessionResolution, resolution)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.nextAction, 'refresh-session-rules-resolution')
  assert.ok(report.blockers.some((item) => item.code === 'session-rules-binding-stale'))
})

test('edit contract gate blocks a contract that drops a resolved rule postcondition', () => {
  const fixture = writeSessionRuleFixture()
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const contract = JSON.parse(readFileSync(fixture.contract, 'utf8'))
  const ruleTarget = contract.targets.find((target) => target.sessionRuleIds?.length > 0)
  delete ruleTarget.expected.sessionRulePostconditions
  writeJson(fixture.contract, contract)
  const report = runGate(fixture, 2)

  assert.equal(report.agentGate.nextAction, 'refresh-session-rules-resolution')
  assert.ok(report.blockers.some((item) => item.code === 'session-rules-binding-stale'))
})

test('edit contract gate retains not-applicable session rules in the final audit report', () => {
  const fixture = writeSessionRuleFixture()
  const operation = JSON.parse(readFileSync(fixture.sessionOperation, 'utf8'))
  operation.event = 'element-added'
  operation.slideCountDelta = 0
  operation.targets = []
  writeJson(fixture.sessionOperation, operation)
  runNode([
    sessionResolveScript,
    '--rules',
    fixture.sessionRules,
    '--operation',
    fixture.sessionOperation,
    '--source',
    fixture.source,
    '--output',
    fixture.sessionResolution,
    '--overwrite',
    '--strict',
    '--json',
  ])
  const draft = JSON.parse(readFileSync(fixture.draft, 'utf8'))
  draft.targets.push({
    id: 'new-slide-title',
    kind: 'object',
    produced: true,
    slide: 8,
    opIndexes: [1, 2],
    selector: { shape: { name: 'S8_Title' } },
    resolvedIdentity: { slide: 8, name: 'S8_Title' },
    expected: { changeCategories: ['shape', 'text'] },
  })
  draft.coverage.expectedTargetCount = 2
  draft.allowedChanges.push('shape', 'text')
  draft.requiredEvidence.push('final-inspect')
  writeJson(fixture.draft, draft)
  generateContract(fixture, { sessionResolution: fixture.sessionResolution })
  const report = runGate(fixture)

  assert.equal(report.agentGate.passed, true)
  assert.deepEqual(report.sessionRuleResults, [
    {
      id: 'rule-future-title-blue',
      status: 'not-applicable',
      reason: 'event-not-matched',
      targets: [],
      postconditions: [],
    },
  ])
})

test('edit contract gate blocks a diff whose target source text no longer matches the contract', () => {
  const fixture = writeFixture()
  generateContract(fixture)
  const diff = JSON.parse(readFileSync(fixture.diff, 'utf8'))
  diff.slides[0].shapeChanges[0].source.textPreview = 'Different title before edit'
  diff.slides[0].shapeChanges[0].changes[0].before = 'Different title before edit'
  writeJson(fixture.diff, diff)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'refresh-inspect')
  assert.ok(report.blockers.some((item) => item.code === 'expected-before-not-observed'))
})

test('edit contract gate blocks new medium visual regressions on the changed scope', () => {
  const fixture = writeFixture({ visionDiffPassed: false })
  generateContract(fixture)
  const report = runGate(fixture, 2)

  assert.equal(report.status, 'fail')
  assert.equal(report.agentGate.nextAction, 'repair-new-visual-regressions')
  assert.ok(report.blockers.some((item) => item.code === 'vision-diff-new-regression'))
})
