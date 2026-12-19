#!/usr/bin/env node
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { composeReview } from '../../lib/create/review-evidence.mjs'
import { verifyReview } from '../../lib/create/evidence-readback.mjs'
import { checkNativeReadback } from '../../lib/create/native-readback.mjs'
import { execFileSync } from 'node:child_process'
const usage =
  'Usage: node scripts/cli/create/evidence.mjs source.md lock.json base.json fresh-directory\n       node scripts/cli/create/evidence.mjs verify source.md base.json directory candidate.pptx [--xdoc-bin PATH]'
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
try {
  const args = process.argv.slice(2)
  if (
    args[0] === 'verify' &&
    (args.length === 5 || (args.length === 7 && args[5] === '--xdoc-bin'))
  ) {
    const [, source, base, dir, file] = args
    const patch = read(join(dir, 'patch.json'))
    const result = verifyReview(
      file,
      readFileSync(source, 'utf8'),
      read(base),
      read(join(dir, 'deck_lock.json')),
      patch,
    )
    const inspect = JSON.parse(
      execFileSync(args[6] ?? 'xdoc', ['pptx', 'inspect', file, '--json'], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      }),
    )
    const facts = checkNativeReadback(patch, inspect, file)
    if (facts.issues.length)
      throw Error('Native readback mismatch: ' + JSON.stringify(facts.issues[0]))
    console.log(JSON.stringify(result))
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
