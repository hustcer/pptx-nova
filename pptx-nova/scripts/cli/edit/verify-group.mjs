#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkGroupSpec, verifyGroupEdit } from '../../lib/edit/group-readback.mjs'
import { digest, openXdoc, writeJson } from '../../lib/reconstruction/io.mjs'
import { resolveFilesystemPath } from '../../lib/runtime/filesystem-paths.mjs'
import { requireCurrent } from '../../lib/edit/query-snapshot.mjs'

const usage =
  'Usage: node scripts/cli/edit/verify-group.mjs --source original.pptx [--grouped grouped.pptx] --moved moved.pptx --spec intent.json --dir fresh-dir [--xdoc-bin path]'
function main() {
  const keys = ['source', 'grouped', 'moved', 'spec', 'dir', 'xdoc-bin']
  const { values: v, tokens } = parseArgs({
    tokens: true,
    options: {
      ...Object.fromEntries(keys.map((k) => [k, { type: 'string' }])),
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (v.help) return console.log(usage)
  if (
    new Set(tokens.map((t) => t.name)).size !== tokens.length ||
    Object.values(v).some((value) => !value.trim()) ||
    !v.source ||
    !v.moved ||
    !v.spec ||
    !v.dir
  )
    throw Error(usage)
  const spec = JSON.parse(readFileSync(resolveFilesystemPath(v.spec)))
  checkGroupSpec(spec)
  const root = resolveFilesystemPath(v.dir)
  const xdoc = openXdoc(v['xdoc-bin'] ?? 'xdoc')
  const files = ['source', ...(v.grouped ? ['grouped'] : []), 'moved']
  const states = {}
  const evidence = {}
  mkdirSync(root, { mode: 0o700 })
  for (const key of files) {
    const file = resolveFilesystemPath(v[key])
    const sha256 = digest(readFileSync(file))
    if (key === 'source' && sha256 !== spec.sourceSha256)
      throw Error('Stale source binding. Inspect the current version.')
    const report = JSON.parse(
      xdoc.run(['pptx', 'inspect', file, '--json'], { maxBuffer: 256 * 1024 * 1024 }),
    )
    if (report.input !== file) throw Error('Unexpected inspect input')
    const inspectPath = join(root, key + '.inspect.json')
    writeJson(inspectPath, report)
    states[key] = { file, sha256, report }
    evidence[key] = { file, sha256, inspectPath, inspectSha256: digest(readFileSync(inspectPath)) }
  }
  const result = verifyGroupEdit(spec, states.source, states.grouped, states.moved)
  for (const key of files) {
    const report = xdoc.json([
      'pptx',
      'preview',
      states[key].file,
      '--slides',
      String(result.slide + 1),
      '--dpi',
      '144',
      '--output-dir',
      join(root, key),
      '--json',
    ])
    const page = report.pages?.[0]
    if (
      report.status !== 'success' ||
      report.pages?.length !== 1 ||
      page.slide !== result.slide + 1
    )
      throw Error('Missing target preview')
    const fieldDate = report.renderContext?.fieldDate
    if (!fieldDate || (key !== 'source' && fieldDate !== evidence.source.fieldDate))
      throw Error('Inconsistent preview field date')
    evidence[key].fieldDate = fieldDate
    evidence[key].png = page.path
    evidence[key].pngSha256 = digest(readFileSync(page.path))
  }
  if (evidence.grouped && evidence.source.pngSha256 !== evidence.grouped.pngSha256)
    throw Error('Grouping changed the preview before movement')
  if (evidence.source.pngSha256 === evidence.moved.pngSha256)
    throw Error('No visible movement in preview')
  for (const key of files) requireCurrent(states[key].file, states[key].sha256)
  const output = join(root, 'group-verification.json')
  writeJson(output, {
    schemaVersion: 'pptx-nova-group-verification/v1',
    runtime: xdoc.identity,
    evidence,
    ...result,
  })
  console.log(
    JSON.stringify({
      output,
      instance: result.instance,
      group: result.group,
      members: result.members.length,
    }),
  )
}
try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
