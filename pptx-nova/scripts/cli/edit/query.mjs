#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { resolveFilesystemPath } from '../../lib/runtime/filesystem-paths.mjs'
import { queryObjects } from '../../lib/edit/object-query.mjs'
import { previewTarget, requireCurrent, snapshot } from '../../lib/edit/query-snapshot.mjs'

const usage = `Usage: node <skill-root>/scripts/cli/edit/query.mjs (--source deck.pptx --dir snapshot | --inspect report.json)
  [--slide 0 [--id 5 | --name Title | --group 7 | --text literal]]
  [--limit 12] [--offset 0] [--detail summary|risks|path|full] [--preview-dir fresh-dir] [--xdoc-bin path]

Return compact JSON. Slide indexes and offsets start at zero. Group IDs list member identities.
Source mode saves complete inspect and layout reports in a new directory and verifies them on reuse.
An existing inspect alone is read-only. Preview and edit bindings require source mode and an exact target.`

function main() {
  const keys = [
    'source',
    'dir',
    'inspect',
    'slide',
    'id',
    'name',
    'group',
    'text',
    'limit',
    'offset',
    'detail',
    'preview-dir',
    'xdoc-bin',
  ]
  const { values: v, tokens } = parseArgs({
    tokens: true,
    options: {
      ...Object.fromEntries(keys.map((k) => [k, { type: 'string' }])),
      help: { type: 'boolean', short: 'h' },
    },
  })
  if (new Set(tokens.map((t) => t.name)).size !== tokens.length) throw Error('Duplicate option')
  if (v.help) return console.log(usage)
  for (const [k, value] of Object.entries(v)) {
    if (!value.trim()) throw Error('Empty --' + k)
    if (['slide', 'id', 'group', 'limit', 'offset'].includes(k)) {
      if (!/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(Number(value)))
        throw Error('Invalid --' + k)
      v[k] = Number(value)
    }
  }
  const filters = ['id', 'name', 'group', 'text'].filter((k) => v[k] !== undefined)
  const exact = v.id !== undefined || v.name !== undefined
  if (
    (v.inspect ? v.source || v.dir || v['preview-dir'] || v['xdoc-bin'] : !v.source || !v.dir) ||
    filters.length > 1 ||
    (filters.length && v.slide === undefined) ||
    v.limit === 0 ||
    v.limit > 50 ||
    (exact && v.offset) ||
    !['summary', 'risks', 'path', 'full'].includes(v.detail ?? 'summary') ||
    (v.detail === 'risks' && filters.length) ||
    (!exact && (v['preview-dir'] || ['path', 'full'].includes(v.detail)))
  )
    throw Error(usage)
  for (const k of ['source', 'dir', 'inspect', 'preview-dir'])
    if (v[k]) v[k] = resolveFilesystemPath(v[k])
  const { report, layout, xdoc, evidence } = snapshot({ ...v, xdocBin: v['xdoc-bin'] ?? 'xdoc' })
  const result = queryObjects(report, layout, v)
  if (v['preview-dir']) result.preview = previewTarget(xdoc, v.source, result, v['preview-dir'])
  if (v.source) {
    requireCurrent(v.source, evidence.sha256)
    if (result.target) {
      const { sha256, inspectPath, inspectSha256 } = evidence
      result.query = {
        sha256,
        inspectPath,
        inspectSha256,
        slide: v.slide,
        id: result.target.resolvedIdentity.id,
      }
    }
  } else delete result.target
  console.log(JSON.stringify({ schemaVersion: 'pptx-nova-object-query/v1', evidence, ...result }))
}
try {
  main()
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
