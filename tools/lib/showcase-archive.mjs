import { deflateRawSync } from 'node:zlib'
import { readZipEntry, verifyZipArchive } from '../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'

const hiddenUnicode = /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/u

// Some release scanners decode entire ZIP files as UTF-8, including compressed bytes.
// Recompress only affected showcases, with stable headers and unchanged part contents.
export function normalizeShowcaseArchive(input) {
  if (!hiddenUnicode.test(input.toString('utf8'))) return input
  const entries = [...verifyZipArchive(input, { requireCrc: true }).values()]
  if (entries.length > 0xffff) throw new Error('Showcase ZIP has too many entries')
  for (let level = 1; level <= 9; level += 1) {
    const locals = []
    const centrals = []
    let offset = 0
    for (const entry of entries) {
      const name = Buffer.from(entry.name, 'utf8')
      const data = readZipEntry(entry)
      const compressed = deflateRawSync(data, { level })
      const local = Buffer.alloc(30 + name.length)
      local.writeUInt32LE(0x04034b50, 0)
      local.writeUInt16LE(20, 4)
      local.writeUInt16LE(0x800, 6)
      local.writeUInt16LE(8, 8)
      local.writeUInt16LE(0x21, 12) // 1980-01-01
      local.writeUInt32LE(entry.crc32, 14)
      local.writeUInt32LE(compressed.length, 18)
      local.writeUInt32LE(data.length, 22)
      local.writeUInt16LE(name.length, 26)
      name.copy(local, 30)
      const central = Buffer.alloc(46 + name.length)
      central.writeUInt32LE(0x02014b50, 0)
      central.writeUInt16LE(20, 4)
      central.writeUInt16LE(20, 6)
      central.writeUInt16LE(0x800, 8)
      central.writeUInt16LE(8, 10)
      central.writeUInt16LE(0x21, 14)
      central.writeUInt32LE(entry.crc32, 16)
      central.writeUInt32LE(compressed.length, 20)
      central.writeUInt32LE(data.length, 24)
      central.writeUInt16LE(name.length, 28)
      central.writeUInt32LE(offset, 42)
      name.copy(central, 46)
      locals.push(local, compressed)
      centrals.push(central)
      offset += local.length + compressed.length
    }
    const directory = Buffer.concat(centrals)
    const end = Buffer.alloc(22)
    end.writeUInt32LE(0x06054b50, 0)
    end.writeUInt16LE(entries.length, 8)
    end.writeUInt16LE(entries.length, 10)
    end.writeUInt32LE(directory.length, 12)
    end.writeUInt32LE(offset, 16)
    const output = Buffer.concat([...locals, directory, end])
    if (!hiddenUnicode.test(output.toString('utf8'))) {
      verifyZipArchive(output, { requireCrc: true })
      return output
    }
  }
  throw new Error('Unable to produce a showcase ZIP without hidden Unicode byte sequences')
}
