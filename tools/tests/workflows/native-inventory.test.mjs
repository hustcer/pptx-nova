import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  readZipEntries,
  readZipEntry,
  readPptxPackage,
} from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { nativeInventory } from '../../../pptx-nova/scripts/lib/review/native-inventory.mjs'
import { deliveryDeck, storedZip } from '../helpers/pptx-package.mjs'
import { runNodeStatus, skillPath, writeJson, fileIdentity } from '../helpers/common.mjs'

const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const ns = `xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${r}"`
const fill = '<a:blipFill><a:blip r:embed="img"/></a:blipFill>'
const background = '<p:bg><p:bgPr>' + fill + '</p:bgPr></p:bg>'
const nv = (id) => `<p:cNvPr id="${id}" name="Title"/>`
const pic = `<p:pic><p:nvPicPr>${nv(5)}</p:nvPicPr><p:blipFill><a:blip r:embed="img"/></p:blipFill></p:pic>`
function fixture(objects = '', bg = '', master = '', layout = '') {
  const xml = (tag, body, shapes = '') =>
    `<p:${tag} ${ns}><p:cSld>${body}<p:spTree>${shapes}</p:spTree></p:cSld></p:${tag}>`
  const files = new Map(
    [...readZipEntries(deliveryDeck(1, xml('sld', bg, objects)))].map(([name, entry]) => [
      name,
      readZipEntry(entry),
    ]),
  )
  files.set('ppt/slideMasters/master.xml', xml('sldMaster', master))
  files.set('ppt/slideLayouts/layout.xml', xml('sldLayout', layout))
  files.set(
    '[Content_Types].xml',
    files
      .get('[Content_Types].xml')
      .toString()
      .replace(
        '</Types>',
        '<Override PartName="/ppt/slideLayouts/layout.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/></Types>',
      ),
  )
  files.set(
    '_rels/.rels',
    files
      .get('_rels/.rels')
      .toString()
      .replace(
        '</Relationships>',
        '<Relationship Id="thumb" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/thumbnail" Target="docProps/thumbnail.png"/></Relationships>',
      ),
  )
  files.set('docProps/thumbnail.png', 'thumb')
  files.set('ppt/media/test.png', 'pixels')
  files.set('ppt/media/spare.png', 'spare')
  for (const part of [
    'slides/_rels/slide1',
    'slideMasters/_rels/master',
    'slideLayouts/_rels/layout',
  ]) {
    files.set(
      'ppt/' + part + '.xml.rels',
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
 <Relationship Id="img" Type="${r}/image" Target="../media/test.png"/>
 <Relationship Id="link" Type="${r}/image" Target="https://example.org/test.png" TargetMode="External"/>
 <Relationship Id="url" Type="${r}/hyperlink" Target="https://example.org" TargetMode="External"/>
 </Relationships>`,
    )
  }
  return storedZip([...files], { checksums: true })
}

for (const [name, args, role, part] of [
  ['cover', ['', background], 'background', 'slides'],
  ['master', ['', '', background], 'background', 'slideMasters'],
  ['layout', ['', '', '', background], 'background', 'slideLayouts'],
  ['group', [`<p:grpSp><p:nvGrpSpPr>${nv(3)}</p:nvGrpSpPr>${pic}</p:grpSp>`], 'picture', 'slides'],
  [
    'fill',
    [`<p:sp><p:nvSpPr>${nv(7)}</p:nvSpPr><p:spPr><a:prstGeom/>${fill}</p:spPr></p:sp>`],
    'fill-or-media',
    'slides',
  ],
  [
    'preview',
    [`<p:graphicFrame><p:oleObj>${pic}</p:oleObj></p:graphicFrame>`],
    'preview',
    'slides',
  ],
  ['external', [pic.replace('r:embed="img"', 'r:link="link"')], 'picture', 'slides'],
]) {
  test('locate ' + name + ' media only blocking on request', () => {
    const bytes = fixture(...args)
    assert.equal(nativeInventory(bytes).status, 'ok')
    const result = nativeInventory(bytes, { nativeOnly: true })
    assert.equal(result.status, 'blocked')
    const hit = result.findings.find(
      (f) => f.reason === (name === 'external' ? 'external-media' : 'embedded-media'),
    )
    assert.equal(hit.role, role)
    assert.equal(hit.part.split('/')[1], part)
    if (name === 'group') assert.deepEqual([hit.parents, hit.id], [['3'], '5'])
    if (name === 'fill')
      assert.equal(
        result.parts.find((p) => p.slide === 1).objects[0].editScope,
        'native-with-picture-fill',
      )
    assert.equal(
      result.media.find((m) => m.part.endsWith('test.png')).usage,
      name === 'external' ? 'unused' : 'referenced',
    )
  })
}

test('ignore package thumbnail, unused edges, ordinary links and adjacent review PNG', () => {
  const dir = mkdtempSync(join(tmpdir(), 'inventory-'))
  const file = join(dir, 'deck.pptx'),
    out = join(dir, 'report.json')
  writeFileSync(
    file,
    fixture(
      '<p:cxnSp><p:nvCxnSpPr><p:cNvPr id="4" name="link"><a:hlinkClick r:id="url"/></p:cNvPr></p:nvCxnSpPr></p:cxnSp>',
    ),
  )
  writeFileSync(join(dir, 'review.png'), 'review')
  const args = [
    skillPath('scripts/cli/review/native-inventory.mjs'),
    '--candidate',
    file,
    '--native-only',
    '--out',
    out,
  ]
  runNodeStatus(args, 0)
  const result = JSON.parse(readFileSync(out))
  assert.equal(result.sha256, fileIdentity(file).sha256)
  assert.equal(result.counts.connector, 1)
  assert.deepEqual(Object.fromEntries(result.media.map((m) => [m.part, m.usage])), {
    'docProps/thumbnail.png': 'thumbnail',
    'ppt/media/test.png': 'unused',
    'ppt/media/spare.png': 'unused',
  })
  assert.equal(result.unusedRelationships.length, 6)
  runNodeStatus(args, 2)
  runNodeStatus([...args.slice(0, -1), file], 2)
  assert.equal(result.sha256, fileIdentity(file).sha256)
})

test('require the exact native title on its own slide and object', () => {
  const expectedText = [{ slide: 1, id: '2', text: 'Lake & sky' }]
  const title = `<p:sp><p:nvSpPr>${nv(2)}<p:cNvSpPr txBox="1"/></p:nvSpPr><p:txBody><a:p><a:r><a:t>Lake &amp; </a:t></a:r><a:r><a:t>sky</a:t></a:r></a:p></p:txBody></p:sp>`
  assert.equal(nativeInventory(fixture(title), { expectedText }).status, 'ok')
  const outline = `<p:sp><p:nvSpPr>${nv(2)}</p:nvSpPr><p:spPr><a:custGeom/></p:spPr></p:sp>`
  for (const body of [
    outline + title.replace('id="2"', 'id="3"'),
    title + title,
    title.replace('id="2"', 'hidden="1" id="2"'),
    title.replace('txBox="1"/>', 'txBox="1"><a:spLocks noTextEdit="1"/></p:cNvSpPr>'),
    title.replace('<a:p>', '<a:p><a:fld><a:t>2027</a:t></a:fld>'),
    title.replace('sky', 'sea'),
  ]) {
    assert.equal(
      nativeInventory(fixture(body), { expectedText }).findings.at(-1).reason,
      'editable-text-mismatch',
    )
  }
  assert.throws(() => nativeInventory(fixture(), { expectedText: [] }))
})

test('flag blank slide placeholders, unknown objects, broken references and planned image fills', () => {
  const patch = Buffer.from(
    JSON.stringify({
      schemaVersion: 'pptx-patch/v1',
      ops: [{ op: 'set-shape', fill: { type: 'picture' } }],
    }),
  )
  const body = `<p:sp><p:nvSpPr>${nv(2)}<p:nvPr><p:ph type="title"/></p:nvPr></p:nvSpPr></p:sp><p:contentPart/>`
  const result = nativeInventory(fixture(body, background.replace('"img"', '"missing"')), {
    nativeOnly: true,
    patch,
  })
  assert.deepEqual(
    result.findings.map((f) => f.reason),
    ['planned-media', 'missing-media-relationship', 'empty-placeholder', 'unknown'],
  )
  assert.equal(result.violations, 4)
})

test('ordinary business deck preserves charts and tables with pictures allowed', () => {
  const report = nativeInventory(
    readFileSync(skillPath('assets/examples/deckkits/amber-ledger/deck.pptx')),
  )
  assert.equal(report.status, 'ok')
  for (const key of ['chart', 'table', 'picture']) assert.ok(report.counts[key] > 0)
})

const bin = process.env.XDOC_TEST_BIN
test(
  'xdoc native and mixed artwork survives replacing the backdrop and moving the subject',
  { skip: !bin },
  (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'inventory-live-'))
    t.diagnostic(dir)
    const path = (name) => join(dir, name)
    const run = (...args) => JSON.parse(execFileSync(bin, ['pptx', ...args, '--json']))
    const svg = (color) => ({
      mimeType: 'image/svg+xml',
      bytesBase64: Buffer.from(
        `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#${color}"/></svg>`,
      ).toString('base64'),
    })
    const frame = { slide: 0, name: 'Water', x: '1in', y: '1in', w: '4in', h: '2in' }
    const create = (back) => [
      { op: 'add-slide', layout: 'blank' },
      back,
      {
        op: 'add-text-box',
        slide: 0,
        name: 'Boat',
        text: 'Ferry',
        x: '2in',
        y: '2in',
        w: '1in',
        h: '0.5in',
      },
    ]
    function build(name, ops, base) {
      const patch = path(name + '.json'),
        file = path(name + '.pptx'),
        out = path(name + '.report.json')
      writeJson(patch, { schemaVersion: 'pptx-patch/v1', ops })
      for (const flags of [['--dry-run'], []])
        assert.equal(
          run('apply', '-p', patch, '-o', file, ...(base ? ['-i', base] : []), ...flags).status,
          'success',
        )
      const shape = run('inspect', file).slides[0].shapes.find((s) => s.name === 'Boat')
      const expected = path(name + '.text.json')
      writeJson(expected, [
        { slide: 1, id: String(shape.id), text: name === 'moved' ? 'Boat' : 'Ferry' },
      ])
      runNodeStatus(
        [
          skillPath('scripts/cli/review/native-inventory.mjs'),
          '--candidate',
          file,
          '--patch',
          patch,
          '--out',
          out,
          '--expect-text',
          expected,
          '--native-only',
        ],
        name === 'native' ? 0 : 1,
      )
      const result = JSON.parse(readFileSync(out))
      assert.ok(!result.findings.some((f) => f.reason === 'editable-text-mismatch'))
      assert.equal(result.counts.picture, name === 'native' ? 0 : 1)
      return { file, result, shape }
    }
    build(
      'native',
      create({
        ...frame,
        op: 'add-shape',
        kind: 'rectangle',
        fill: { type: 'solid', color: 'BBDDFF' },
      }),
    )
    const mixed = build('mixed', create({ ...frame, op: 'add-image', ...svg('BBDDFF') }))
    const moved = build(
      'moved',
      [
        { op: 'set-image', slide: 0, shape: { name: 'Water' }, ...svg('DDEEFF') },
        { op: 'set-shape', slide: 0, shape: { name: 'Boat' }, x: '3in' },
        { op: 'set-text-frame', slide: 0, shape: { name: 'Boat' }, text: 'Boat' },
      ],
      mixed.file,
    )
    assert.equal(moved.shape.bbox.xEmu - mixed.shape.bbox.xEmu, 914400)
    for (const [deck, color] of [
      [mixed, 'BBDDFF'],
      [moved, 'DDEEFF'],
    ]) {
      const image = deck.result.media.find((m) => m.usage === 'referenced')
      assert.ok(readPptxPackage(deck.file).partBytes(image.part).includes(color))
    }
  },
)
