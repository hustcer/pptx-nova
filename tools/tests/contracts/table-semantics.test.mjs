import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import {
  checkDesignReadback,
  designHash,
} from '../../../pptx-nova/assets/deckkits/shared/design-contract.mjs'
import { runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'

test('Create lock and semantic audit accept inferred table dimensions only from a rectangular grid', () => {
  const root = mkdtempSync(join(tmpdir(), 'pptx-nova-table-semantics-'))
  const lock = join(root, 'deck-lock.json')
  writeJson(lock, {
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
        title: 'Revenue increased',
        claimTitle: 'Revenue increased',
        proofObject: { kind: 'table' },
        rhythm: 'anchor',
        layoutIntent: 'table',
      },
    ],
  })

  const data = [
    ['Metric', 'Q4'],
    ['Revenue', '$24M'],
  ]
  const cases = [
    { fields: { data, style: { firstRow: true } }, valid: true },
    { fields: { rows: 2, columns: 2, data }, valid: true },
    { fields: { rows: 2, columns: 2 }, valid: true },
    { fields: { rows: 2, data }, valid: false },
    { fields: { columns: 2, data }, valid: false },
    { fields: { rows: 1, columns: 1, data, resize: true }, valid: false },
    { fields: { data: [] }, valid: false },
    { fields: { data: [[]] }, valid: false },
    { fields: { data: [['Metric', 'Q4'], ['Revenue']] }, valid: false },
    { fields: { data: [['Metric', 1]] }, valid: false },
  ]
  for (const [index, { fields, valid }] of cases.entries()) {
    const patch = join(root, `patch-${index}.json`)
    writeJson(patch, {
      schemaVersion: 'pptx-patch/v1',
      ops: [
        { op: 'add-slide', layout: 'blank' },
        { op: 'add-table', slide: 0, x: '1in', y: '1in', w: '5in', h: '3in', ...fields },
      ],
    })

    const expectedStatus = valid ? 0 : 1
    const checked = runNodeStatus(
      [skillPath('scripts/cli/create/check-lock.mjs'), '--lock', lock, '--patch', patch, '--json'],
      expectedStatus,
    )
    const audited = runNodeStatus(
      [
        skillPath('scripts/cli/review/semantic-audit.mjs'),
        '--patch',
        patch,
        '--output',
        join(root, `audit-${index}.json`),
        '--json',
      ],
      expectedStatus,
    )
    const dimensions = JSON.parse(audited.stdout).tables[0].checks.rowColumnShape
    const checkErrors = JSON.parse(checked.stdout).errors
    assert.equal(
      !checkErrors.some((error) => error.code.startsWith('table-')),
      valid,
      JSON.stringify(fields),
    )
    assert.equal(dimensions.status !== 'failed', valid, JSON.stringify(fields))
  }
})

test('design readback verifies the inferred table dimensions and each cell', () => {
  const data = [
    ['Metric', 'Q4'],
    ['Revenue', '$24M'],
  ]
  const patch = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      { op: 'add-slide' },
      { op: 'add-table', slide: 0, name: 'Metrics', x: '1in', y: '1in', w: '5in', h: '3in', data },
    ],
  }
  const plan = {
    patchHash: designHash(patch),
    objects: [{ slide: 0, name: 'Metrics', kind: 'add-table', frame: [1, 1, 5, 3] }],
  }
  const inspect = {
    slides: [
      {
        index: 0,
        shapes: [
          {
            name: 'Metrics',
            contentKind: 'table',
            bbox: { xEmu: 914400, yEmu: 914400, wEmu: 4572000, hEmu: 2743200 },
          },
        ],
      },
    ],
  }
  function readback(table) {
    return checkDesignReadback(plan, patch, inspect, {
      presentation: { slides: [{ elements: [{ kind: 'table', table }] }] },
    })
  }
  const table = { rows: 2, columns: 2, cells: data }
  assert.equal(readback(table).status, 'pass')
  for (const change of [{ rows: 3 }, { columns: 3 }, { cells: [['Metric', 'Q3'], data[1]] }]) {
    const result = readback({ ...table, ...change })
    assert.equal(result.status, 'fail')
    assert.match(result.issues[0].message, /native table dimensions or cell text changed/)
  }
})
