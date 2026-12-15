import assert from 'node:assert/strict'
import { test } from 'node:test'
import { normalizeShowcaseArchive } from '../../lib/showcase-archive.mjs'
import {
  readZipEntry,
  verifyZipArchive,
} from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { storedZip } from '../helpers/pptx-package.mjs'

test('showcase normalization preserves ZIP parts and removes accidental scanner triggers', () => {
  const clean = storedZip(
    [
      ['slide.xml', '<slide>Example</slide>'],
      ['data.bin', 'test'],
    ],
    {
      checksums: true,
    },
  )
  assert.strictEqual(normalizeShowcaseArchive(clean), clean)
  // Simulate an accidental scanner trigger in ZIP metadata.
  const source = Buffer.concat([clean, Buffer.from('\u200e')])
  source.writeUInt16LE(3, clean.length - 2)
  const result = normalizeShowcaseArchive(source)
  assert.deepEqual(result, normalizeShowcaseArchive(source))
  assert.doesNotMatch(
    result.toString('utf8'),
    /[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF\u{E0000}-\u{E007F}]/u,
  )
  const before = verifyZipArchive(source, { requireCrc: true })
  const after = verifyZipArchive(result, { requireCrc: true })
  assert.deepEqual([...after.keys()], [...before.keys()])
  for (const [name, entry] of before)
    assert.deepEqual(readZipEntry(after.get(name)), readZipEntry(entry))
})
