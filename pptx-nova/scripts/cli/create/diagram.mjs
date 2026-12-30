#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { createAssetContext, readAssetManifest } from '../../lib/assets/asset-manifest.mjs'
import { diagramContent, diagramDeckkits } from '../../lib/create/diagram-input.mjs'
import { diagramBranch, diagramSchema } from '../../lib/create/diagram-schema.mjs'
import { fitCapability } from '../../lib/deckkits/capability-fit.mjs'
import { resolveFilesystemPath } from '../../lib/runtime/filesystem-paths.mjs'

const usage = `Usage: node scripts/cli/create/diagram.mjs list
       node scripts/cli/create/diagram.mjs schema <kind>
       node scripts/cli/create/diagram.mjs content <deckkit> <input.json>
       node scripts/cli/create/diagram.mjs fit <deckkit> <input.json> [--assets <manifest.json>]
DeckKits: ${diagramDeckkits.join(', ')}
Input: {"slides":[{"pageId":"...","label":"...","title":"...","body":"...","source":"...","diagram":{...}}]}
Use content for standard Create input. Fit reports names at the given positions, before rendering.`
function main([action, key, file, ...rest]) {
  if (action === '--help') return usage
  if (action === 'list' && !key)
    return diagramSchema.oneOf.map((b) => ({
      kind: b.properties.kind.const,
      use: b.description,
      required: b.required,
    }))
  if (action === 'schema' && key && !file) return diagramBranch(key)
  if (!['content', 'fit'].includes(action) || !file) throw Error(usage)
  if (rest.length && (action !== 'fit' || rest.length !== 2 || rest[0] !== '--assets' || !rest[1]))
    throw Error(usage)
  const input = JSON.parse(readFileSync(resolveFilesystemPath(file), 'utf8'))
  // A photo excerpt can be authored before its assets exist. Keep the existing
  // capacity checks for other excerpts, which have no external dependencies.
  if (
    action === 'content' &&
    Array.isArray(input?.slides) &&
    input.slides.some((s) => s?.diagram?.imageSlot)
  )
    return diagramContent(key, input)
  const path = rest.length ? resolveFilesystemPath(rest[1]) : undefined
  const assets = path ? createAssetContext(readAssetManifest(path), path) : undefined
  const { plan, report } = fitCapability(key, 'native-diagram', input, assets)
  if (action === 'content') return plan.content
  return { ...report, rendered: false, deliveryAuthorized: false }
}
try {
  const result = main(process.argv.slice(2))
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
