#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { nativeInventory } from '../../lib/review/native-inventory.mjs'
import { writeJson } from '../../lib/reconstruction/io.mjs'
import { resolveFilesystemPath } from '../../lib/runtime/filesystem-paths.mjs'

const usage =
  'Usage: node scripts/cli/review/native-inventory.mjs --candidate deck.pptx --out new.json [--native-only] [--patch plan.json] [--expect-text text.json]'
function main() {
  const { values: v, tokens } = parseArgs({
    tokens: true,
    options: {
      candidate: { type: 'string' },
      out: { type: 'string' },
      patch: { type: 'string' },
      'expect-text': { type: 'string' },
      'native-only': { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (v.help) return console.log(usage)
  if (
    !v.candidate ||
    !v.out ||
    tokens.length !== new Set(tokens.map((t) => t.name)).size ||
    Object.values(v).some((x) => typeof x === 'string' && !x.trim())
  )
    throw Error(usage)
  const read = (path) => readFileSync(resolveFilesystemPath(path))
  const report = nativeInventory(read(v.candidate), {
    nativeOnly: v['native-only'],
    patch: v.patch && read(v.patch),
    expectedText: v['expect-text'] && JSON.parse(read(v['expect-text'])),
  })
  writeJson(resolveFilesystemPath(v.out), report)
  console.log(
    JSON.stringify({
      status: report.status,
      counts: report.counts,
      violations: report.violations,
      out: v.out,
    }),
  )
  if (report.status === 'blocked') process.exitCode = 1
}
try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 2
}
