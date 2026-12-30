function crc32(bytes) {
  let crc = 0xffffffff
  for (const byte of bytes) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

export function storedZip(entries, { checksums = false } = {}) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, value] of entries) {
    const nameBytes = Buffer.from(name)
    const data = Buffer.from(value)
    const checksum = checksums ? crc32(data) : 0
    const local = Buffer.alloc(30 + nameBytes.length + data.length)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt32LE(checksum, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    nameBytes.copy(local, 30)
    data.copy(local, 30 + nameBytes.length)
    locals.push(local)

    const central = Buffer.alloc(46 + nameBytes.length)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt32LE(checksum, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBytes.length, 28)
    central.writeUInt32LE(offset, 42)
    nameBytes.copy(central, 46)
    centrals.push(central)
    offset += local.length
  }
  const centralBytes = Buffer.concat(centrals)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(centralBytes.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBytes, eocd])
}

export function contentTypes(entries = []) {
  return (
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    entries
      .map(([part, type]) => '<Override PartName="/' + part + '" ContentType="' + type + '"/>')
      .join('') +
    '</Types>'
  )
}

export function drawingFixture(shapes = '') {
  const slide = `<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main">
    <p:cSld><p:spTree>${shapes}</p:spTree></p:cSld></p:sld>`
  return slidePackage('ppt/slides/slide1.xml', slide)
}

export function slidePackage(part, slide) {
  const type = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml'
  return storedZip(
    [
      ['[Content_Types].xml', contentTypes([[part, type]])],
      [part, slide],
    ],
    { checksums: true },
  )
}

export const translationSource = storedZip([
  [
    '[Content_Types].xml',
    contentTypes([
      [
        'ppt/slideLayouts/slideLayout1.xml',
        'application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml',
      ],
    ]),
  ],
  ['ppt/slideLayouts/slideLayout1.xml', '<layout/>'],
])

// Small CRC-bearing OPC package for publication tests. Keep arbitrary invalid
// ZIP and unregistered-slide fixtures separate for the rejection cases.
export function deliveryDeck(count = 1, slideXml) {
  const p = 'http://schemas.openxmlformats.org/presentationml/2006/main'
  const r = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
  const mime = 'application/vnd.openxmlformats-officedocument.presentationml.'
  const rels = (body) =>
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    body +
    '</Relationships>'
  const ids = Array.from({ length: count }, (_, i) => i + 1)
  const part = (i) => 'ppt/slides/slide' + i + '.xml'
  const types = contentTypes([
    ['ppt/slideMasters/master.xml', mime + 'slideMaster+xml'],
    ['ppt/presentation.xml', mime + 'presentation.main+xml'],
    ...ids.map((i) => [part(i), mime + 'slide+xml']),
  ]).replace(
    '</Types>',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/></Types>',
  )
  return storedZip(
    [
      ['[Content_Types].xml', types],
      [
        '_rels/.rels',
        rels(`<Relationship Id="main" Type="${r}/officeDocument" Target="ppt/presentation.xml"/>`),
      ],
      [
        'ppt/presentation.xml',
        `<p:presentation xmlns:p="${p}" xmlns:r="${r}"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="master"/></p:sldMasterIdLst><p:sldIdLst>` +
          ids.map((i) => `<p:sldId id="${255 + i}" r:id="s${i}"/>`).join('') +
          '</p:sldIdLst><p:sldSz cx="9144000" cy="5143500"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>',
      ],
      [
        'ppt/_rels/presentation.xml.rels',
        rels(
          `<Relationship Id="master" Type="${r}/slideMaster" Target="slideMasters/master.xml"/>` +
            ids
              .map(
                (i) => `<Relationship Id="s${i}" Type="${r}/slide" Target="slides/slide${i}.xml"/>`,
              )
              .join(''),
        ),
      ],
      [
        'ppt/slideMasters/master.xml',
        `<p:sldMaster xmlns:p="${p}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/></p:sldMaster>`,
      ],
      ...ids.map((i) => [
        part(i),
        slideXml ??
          `<p:sld xmlns:p="${p}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/></p:spTree></p:cSld></p:sld>`,
      ]),
    ],
    { checksums: true },
  )
}
