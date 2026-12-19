#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { composeReview } from '../../lib/create/review-evidence.mjs'
import { verifyReview } from '../../lib/create/evidence-readback.mjs'
const usage =
  'Usage: node scripts/cli/create/evidence.mjs source.md lock.json base.json fresh-directory\n       node scripts/cli/create/evidence.mjs verify source.md base.json directory candidate.pptx'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
try {
  const args = process.argv.slice(2)
  if (args[0] === 'verify' && args.length === 5) {
    const [, source, base, dir, file] = args
    console.log(
      JSON.stringify(
        verifyReview(
          file,
          readFileSync(source, 'utf8'),
          read(base),
          read(join(dir, 'deck_lock.json')),
          read(join(dir, 'patch.json')),
        ),
      ),
    )
    process.exit(0)
  }
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage)
    process.exit(0)
  }
  if (args.length !== 4 || args.some((a) => !a.trim() || a.startsWith('-'))) throw Error(usage)
  const [source, lock, base, dir] = args
  const result = composeReview(read(lock), read(base), readFileSync(source, 'utf8'))
  mkdirSync(dir)
  for (const [name, data] of [
    ['deck_lock', result.lock],
    ['patch', result.patch],
  ])
    writeFileSync(join(dir, name + '.json'), JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify(result.lock.reviewBinding))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
