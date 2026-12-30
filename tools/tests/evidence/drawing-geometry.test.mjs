import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { runNodeStatus, skillPath } from '../helpers/common.mjs'
import { slidePackage } from '../helpers/pptx-package.mjs'

function candidate(children, x = '-42', height = '0', part = 'ppt/slides/slide9.xml') {
  const file = join(mkdtempSync(join(tmpdir(), 'nova-group-')), 'candidate.pptx')
  const xml = `<s:sld xmlns:s="http://schemas.openxmlformats.org/presentationml/2006/main"
    xmlns:d="http://schemas.openxmlformats.org/drawingml/2006/main">
    <s:cSld><s:spTree><s:grpSp><s:nvGrpSpPr><s:cNvPr id="7" name="Flower"/></s:nvGrpSpPr>
    <s:grpSpPr><d:xfrm><d:off x='${x}' y="0"/><d:ext cx="120" cy="${height}"/>
    <d:chOff x="0" y="0"/><d:chExt cx="120" cy="0"/></d:xfrm></s:grpSpPr>
    ${children}</s:grpSp></s:spTree></s:cSld></s:sld>`
  writeFileSync(file, slidePackage(part, xml))
  return file
}

function check(file, status) {
  const result = runNodeStatus(
    [
      skillPath('scripts/cli/review/structure-check.mjs'),
      '--pptx',
      file,
      '--output',
      file + '.json',
      '--json',
    ],
    status,
  )
  return JSON.parse(result.stdout)
}

test('delivery blocks empty drawing groups and invalid transforms independently', () => {
  for (const file of [
    candidate(''),
    candidate('<s:sp/>', 'Infinity'),
    candidate('<s:sp/>', '0', '-Infinity'),
    candidate('<s:sp/>', 'NaN'),
  ]) {
    const report = check(file, 1)
    assert.equal(report.errors[0].code, 'invalid-drawing-geometry')
    assert.match(report.errors[0].message, /slide9\.xml/)
  }
})

test('offline geometry checks use the native EMU limits and allow explicit units', () => {
  for (const x of ['-27273042329600', '27273042316900', '1.5cm'])
    assert.deepEqual(check(candidate('<s:sp/>', x, '2147483647'), 0).errors, [])
  for (const x of ['-27273042329601', '27273042316901'])
    assert.match(check(candidate('<s:sp/>', x), 1).errors[0].message, /off@x=/)
  assert.match(check(candidate('<s:sp/>', '0', '2147483648'), 1).errors[0].message, /ext@cy=/)
})

test('drawing rotations accept only signed 32-bit angles', () => {
  const drawing = (rot) => candidate(`<s:sp><s:spPr><d:xfrm rot="${rot}"/></s:spPr></s:sp>`)
  for (const rot of ['NaN', 'Infinity', '', '2.5', '2147483648', '-2147483649'])
    assert.match(check(drawing(rot), 1).errors[0].message, /xfrm@rot=/)
  for (const rot of ['-2147483648', '+2147483647', '0'])
    assert.deepEqual(check(drawing(rot), 0).errors, [])
})

test('drawing checks follow slide content types outside the default directory', () => {
  const file = candidate('<s:sp/>', 'NaN', '0', 'custom/page.xml')
  assert.match(check(file, 1).errors[0].message, /custom\/page\.xml.*NaN/)
})

test('clean-open rejects broken group bounds even without a local Office installation', () => {
  const file = candidate('<s:sp/>', 'Infinity', '-Infinity')
  const result = runNodeStatus(
    [skillPath('scripts/cli/runtime/clean-open.mjs'), '--pptx', file, '--json'],
    1,
  )
  const report = JSON.parse(result.stdout)
  assert.equal(report.gate.reason, 'invalid-drawing-geometry')
  assert.match(report.error.message, /slide9\.xml.*Infinity/)
})

test('negative offsets, flat line groups and literal Infinity text are safe', () => {
  const file = candidate(
    '<s:cxnSp/><s:sp><s:txBody><d:p><d:r><d:t>Infinity</d:t></d:r></d:p></s:txBody></s:sp>',
  )
  assert.deepEqual(check(file, 0).errors, [])
})
