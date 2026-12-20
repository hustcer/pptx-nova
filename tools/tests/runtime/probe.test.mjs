import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import {
  connectorArrows,
  connectorOps,
} from '../../../pptx-nova/scripts/lib/runtime/connector-arrows.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runNode, skillPath } from '../helpers/common.mjs'
import { writeFakeXdoc } from '../helpers/fake-xdoc.mjs'

test('connector arrow disclosures follow each line schema and fail closed on missing or circular refs', () => {
  const snapshot = JSON.parse(
    readFileSync(new URL('../../../docs/xdoc-schema.json', import.meta.url)),
  )
  const actual = connectorArrows(snapshot)
  assert.deepEqual(Object.keys(actual), connectorOps)
  const root = snapshot.commands.pptx.patchSchema.jsonSchema
  const operations = connectorOps.map((op) => {
    const variant = root.properties.ops.items.oneOf.find((s) => s.properties.op.const === op)
    assert.ok(actual[op].headEnd.types.includes('none'))
    for (const type of ['stealth', 'triangle']) assert.ok(actual[op].tailEnd.types.includes(type))
    return { op, jsonSchema: { ...variant, $defs: root.$defs } }
  })
  assert.deepEqual(connectorArrows({ operations }), actual)
  delete operations[0].jsonSchema.properties.line
  operations[1].jsonSchema.properties.line = { $ref: '#/$defs/circular' }
  root.$defs.circular = { $ref: '#/$defs/circular' }
  assert.deepEqual(Object.keys(connectorArrows({ operations })), ['set-shape'])
})

test('capability probe advertises field-scoped schema lookup when disclosed', () => {
  const root = mkdtempSync(join(tmpdir(), 'pptx-nova-probe-fields-'))
  const fakeXdoc = writeFakeXdoc(
    root,
    `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args[0] === 'schema') {
  process.stdout.write(JSON.stringify({
    version: '9.9.9 (fake)',
    schemaVersion: 'cli-agent/v1',
    capabilities: { schemaVersion: 'capabilities/v1' },
    commands: {
      pptx: {
        subcommands: { apply: {} },
        schemaDisclosure: {
          modes: [
            { flag: '--mode ops --ops a,b,c' },
            { flag: '--fields a,b,c' },
            { flag: '--defs summary|full' },
            { flag: '--minimal' }
          ],
          agentHint: 'Use --mode ops with --fields for focused discovery.'
        },
        patchSchema: {
          supportedOps: ['set-shape', 'set-shape'],
          operations: [{ op: 'set-shape' }]
        },
        catalogs: {}
      }
    }
  }))
  process.exit(0)
}
if (args.at(-1) === '--help') {
  process.stdout.write('--json --report --output preview')
  process.exit(0)
}
process.exit(2)
`,
  )
  const result = runNode([
    skillPath('scripts/cli/runtime/probe.mjs'),
    '--xdoc-bin',
    fakeXdoc,
    '--json',
  ])
  const report = JSON.parse(result.stdout)

  assert.equal(report.capabilities.schemaSlicing.available, true)
  assert.equal(report.capabilities.schemaSlicing.fieldsAvailable, true)
  assert.equal(report.capabilities.schemaSlicing.defsAvailable, true)
  assert.deepEqual(report.capabilities.schemaSlicing.defsModes, ['summary', 'full'])
  assert.ok(report.capabilities.schemaSlicing.modes.includes('--fields a,b,c'))
  assert.match(
    report.disclosure.targetedLookup.operationSchema,
    /--fields <needed-fields> --defs summary/,
  )
  assert.match(report.disclosure.targetedLookup.operationSchema, /--defs full before constructing/)
  assert.match(report.disclosure.targetedLookup.operationSchema, /complete operation validation/)
  assert.deepEqual(report.capabilities.patchOperations, ['set-shape'])
})

test('capability probe keeps the unprojected lookup for older xdoc schemas', () => {
  const root = mkdtempSync(join(tmpdir(), 'pptx-nova-probe-legacy-schema-'))
  const fakeXdoc = writeFakeXdoc(
    root,
    `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args[0] === 'schema') {
  process.stdout.write(JSON.stringify({
    version: '8.8.8 (fake)',
    schemaVersion: 'cli-agent/v1',
    commands: {
      pptx: {
        subcommands: {},
        schemaDisclosure: {
          modes: [{ flag: '--mode ops --ops a,b,c' }, { flag: '--minimal' }]
        },
        patchSchema: {},
        catalogs: {}
      }
    }
  }))
  process.exit(0)
}
if (args.at(-1) === '--help') process.exit(0)
process.exit(2)
`,
  )
  const result = runNode([
    skillPath('scripts/cli/runtime/probe.mjs'),
    '--xdoc-bin',
    fakeXdoc,
    '--json',
  ])
  const report = JSON.parse(result.stdout)

  assert.equal(report.capabilities.schemaSlicing.fieldsAvailable, false)
  assert.ok(Object.values(report.capabilities.nativeReadback).every((v) => v === false))
  assert.equal(report.capabilities.schemaSlicing.defsAvailable, false)
  assert.deepEqual(report.capabilities.schemaSlicing.defsModes, [])
  assert.equal(
    report.disclosure.targetedLookup.operationSchema,
    'xdoc schema --mode ops --ops <name> --minimal',
  )
})

test('probe resolves rendered contrast modes from the action behind a compact capability slice', () => {
  const root = mkdtempSync(join(tmpdir(), 'pptx-nova-probe-contrast-'))
  const fake = writeFakeXdoc(
    root,
    `#!/usr/bin/env node
const args = process.argv.slice(2)
if (args[0] !== 'schema') process.exit(2)
const audit = args.includes('pptx.visual-audit') && args.includes('--minimal')
  ? {options:[{name:'rendered-contrast',enum:['off','standard','strict']}],renderedContrast:{maximumPdfBytes:314572800}}
  : {visualModes:{values:['regression','create'],default:'regression'},usage:'visual-audit [--rendered-contrast off|standard|strict]'}
process.stdout.write(JSON.stringify({version:'test',commands:{pptx:{subcommands:{'visual-audit':audit}}}}))
`,
  )
  const result = runNode([skillPath('scripts/cli/runtime/probe.mjs'), '--xdoc-bin', fake, '--json'])
  const audit = JSON.parse(result.stdout).capabilities.visualAudit
  assert.deepEqual(audit.modes, ['regression', 'create'])
  assert.deepEqual(audit.detailModes, [])
  assert.deepEqual(audit.renderedContrast, ['standard', 'strict'])
  assert.deepEqual(audit.renderedContrastLimits, { maximumPdfBytes: 314572800 })
  assert.equal(audit.textMeasurement, false)
  assert.equal(audit.renderedFont, false)
  assert.equal(audit.fontWeight, false)
  assert.equal(audit.tableCell, false)
})

test(
  'installed inspect report discloses connector bindings, groups, axes and labels',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const result = runNode([
      skillPath('scripts/cli/runtime/probe.mjs'),
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--json',
    ])
    const capabilities = JSON.parse(result.stdout).capabilities
    assert.equal(capabilities.visualAudit.textMeasurement, true)
    assert.equal(capabilities.visualAudit.renderedFont, true)
    assert.equal(capabilities.visualAudit.fontWeight, true)
    assert.equal(capabilities.visualAudit.tableCell, true)
    assert.deepEqual(capabilities.nativeReadback, {
      connectors: true,
      groupConnectors: true,
      chartAxes: true,
      chartDisplayUnits: true,
      chartLabels: true,
    })
  },
)
