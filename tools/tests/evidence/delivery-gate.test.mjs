import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileSha256 } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  checkDelivery,
  checkedDeliveryBytes,
} from '../../../pptx-nova/scripts/lib/review/delivery-gate.mjs'
import { deliveryDeck } from '../helpers/pptx-package.mjs'
import { runNodeStatus, skillPath } from '../helpers/common.mjs'

function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nova-integrity-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const candidate = join(dir, 'candidate.pptx')
  writeFileSync(candidate, deliveryDeck())
  const expectedSha256 = fileSha256(candidate)
  const xdocBin = join(dir, 'validator.mjs')
  const options = { candidate, expectedSha256, expectedSlides: 1, workflow: 'custom', xdocBin }
  const valid = {
    schemaVersion: 'pptx-validation/v1',
    profile: 'delivery',
    inputSha256: expectedSha256,
    status: 'passed',
    issues: [],
    slideCount: 1,
  }
  function runtime(report, exit = 0) {
    const schema = {
      schemaVersion: 'cli-agent/v1',
      version: 'fixture',
      commands: { pptx: { subcommands: { inspect: {}, apply: {}, validate: {} } } },
    }
    writeFileSync(
      xdocBin,
      `#!/usr/bin/env node
if (process.argv[2] === 'schema') console.log(JSON.stringify(${JSON.stringify(schema)}))
else {
  console.log(JSON.stringify(${JSON.stringify(report)}))
  process.exitCode = ${exit}
}
`,
      { mode: 0o700 },
    )
  }
  runtime(valid)
  return { dir, options, runtime, valid }
}

test('native validation blocks failed, stale, incomplete and contradictory reports without fallback', (t) => {
  const { options, runtime, valid } = fixture(t)
  for (const change of [
    { status: 'unknown' },
    { issues: null },
    { issues: [{ severity: 'warning', code: 'issue-limit', message: 'Findings truncated' }] },
    { slideCount: 2 },
    { inputSha256: '0'.repeat(64) },
    { issues: [{ severity: 'error', code: 'broken', message: 'Broken relationship' }] },
  ]) {
    runtime({ ...valid, ...change })
    assert.throws(() => checkDelivery(options))
  }
  runtime(valid, 3)
  assert.throws(() => checkDelivery(options), /failed/)
  runtime(valid)
  const receipt = checkDelivery(options)
  assert.equal(receipt.validator, 'pptx-validation/v1')
  writeFileSync(options.candidate, deliveryDeck(2))
  assert.throws(() => checkedDeliveryBytes(options.candidate, receipt), /changed/)
})

test('custom publication refuses invalid flower coordinates before writing the output or a receipt', (t) => {
  const { dir, options } = fixture(t)
  const output = join(dir, 'out.pptx'),
    report = join(dir, 'report.json'),
    lock = join(dir, 'lock.json')
  writeFileSync(lock, JSON.stringify({ schemaVersion: 'pptx-nova-deck-lock/v1', slides: [{}] }))
  writeFileSync(
    options.candidate,
    deliveryDeck(
      1,
      '<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:cSld><p:spTree><p:sp><p:spPr><a:xfrm><a:off x="1" y="NaN"/><a:ext cx="5" cy="NaN"/></a:xfrm></p:spPr></p:sp></p:spTree></p:cSld></p:sld>',
    ),
  )
  const result = runNodeStatus(
    [
      skillPath('scripts/cli/review/deliver.mjs'),
      '--workflow',
      'custom',
      '--candidate',
      options.candidate,
      '--output',
      output,
      '--report',
      report,
      '--lock',
      lock,
      '--manifest',
      lock,
      '--review',
      lock,
    ],
    1,
  )
  assert.match(result.stderr, /a:off@y=NaN/)
  assert.equal(existsSync(output), false)
  assert.equal(existsSync(report), false)
})

test('a skipped Office probe never blocks clean bytes or clears an error', (t) => {
  const { dir, options, runtime, valid } = fixture(t)
  const old = process.env.PPTX_NOVA_CLEAN_OPEN_DIR
  process.env.PPTX_NOVA_CLEAN_OPEN_DIR = dir
  t.after(() => {
    if (old === undefined) delete process.env.PPTX_NOVA_CLEAN_OPEN_DIR
    else process.env.PPTX_NOVA_CLEAN_OPEN_DIR = old
  })
  const path = join(dir, options.expectedSha256 + '.json')
  const input = {
    name: 'candidate.pptx',
    sha256: options.expectedSha256,
    byteLength: deliveryDeck().length,
  }
  const proof = {
    schemaVersion: 'pptx-nova-clean-open/v1',
    status: 'skipped',
    input,
    gate: { passed: false, reason: 'powerpoint-unavailable' },
  }
  writeFileSync(path, JSON.stringify(proof))
  assert.equal(checkDelivery(options).cleanOpenProof, undefined)
  const issue = {
    severity: 'error',
    code: 'child-order',
    ruleId: 'sdk/child-order/p:presentation',
    part: 'ppt/presentation.xml',
    message: '<p:presentation> child <p:notesMasterIdLst> must come before <p:sldIdLst>',
  }
  runtime({ ...valid, status: 'failed', issues: [issue] }, 3)
  assert.throws(() => checkDelivery(options))
  const pass = {
    ...proof,
    status: 'pass',
    error: null,
    gate: { passed: true, reason: 'opened-without-repair-dialog' },
    environment: {
      platform: 'darwin',
      appName: 'Microsoft PowerPoint',
      powerPointAvailable: true,
      osascriptAvailable: true,
      uiScriptingAuthorized: true,
      openDelayMs: 8000,
    },
    observations: {
      openedDocument: true,
      openError: null,
      repairSignals: [],
      presentationName: input.name,
      windows: [{ modalLike: false }],
      nonRepairDialogs: [],
    },
    cleanup: {
      tmpRemoved: true,
      lockReleased: true,
      closeStaged: { ok: true },
      repairDialogDismissed: null,
      stagedPath: join(dir, 'stage', input.name),
      stagedSha256: input.sha256,
    },
  }
  writeFileSync(path, JSON.stringify(pass))
  assert.equal(checkDelivery(options).warnings[0].basis, 'live-clean-open')
  runtime(
    {
      ...valid,
      status: 'failed',
      issues: [issue, { ...issue, code: 'invalid-drawing-attribute' }],
    },
    3,
  )
  assert.throws(() => checkDelivery(options))
  runtime(valid)
  for (const change of [
    { status: 'fail' },
    { repairObserved: true },
    { input: { ...input, sha256: '0'.repeat(64) } },
    { observations: { ...pass.observations, repairSignals: ['Repair'] } },
    { cleanup: null },
  ]) {
    writeFileSync(path, JSON.stringify({ ...pass, ...change }))
    assert.throws(() => checkDelivery(options))
  }
})

test('guarded remediation requires exact document identity and excludes raw edits', async () => {
  const { guardedOps, coveredIssues } =
    await import('../../../pptx-nova/scripts/lib/review/prepare-candidate.mjs')
  const sha = 'a'.repeat(64)
  const op = {
    op: 'patch-ooxml',
    action: 'repair-child-order',
    xpath: '/',
    target: 'ppt/slides/slide1.xml',
    expectedPartSha256: sha,
  }
  const remediation = {
    kind: 'apply-to-document',
    target: { kind: 'document', inputSha256: sha },
    autoRetry: true,
    requiresRawXml: false,
    patch: { schemaVersion: 'pptx-patch/v1', ops: [op] },
  }
  assert.deepEqual(guardedOps([{ remediation }, { remediation }], sha), [op])
  assert.deepEqual(guardedOps([{ remediation }], 'b'.repeat(64)), [])
  assert.deepEqual(guardedOps([{ remediation: { ...remediation, requiresRawXml: true } }], sha), [])
  remediation.patch.ops.push({ ...op, action: 'replace' })
  assert.deepEqual(guardedOps([{ remediation }], sha), [])
  const finding = { code: 'child-order', ruleId: 'sdk/test', part: op.target, message: 'order' }
  assert.equal(coveredIssues([finding, finding], [finding]), false)
  assert.equal(coveredIssues([finding], [{ ...finding, part: 'other' }]), false)
})
