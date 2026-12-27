#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { diagramBranch, diagramSchema } from '../../lib/create/diagram-schema.mjs'
import { fitCapability } from '../../lib/deckkits/capability-fit.mjs'
import { resolveFilesystemPath } from '../../lib/runtime/filesystem-paths.mjs'

const usage = `Usage: node scripts/cli/create/diagram.mjs list
       node scripts/cli/create/diagram.mjs schema <kind>
       node scripts/cli/create/diagram.mjs content <cartesian|editorial-photo|midnight-pulse> <input.json>
       node scripts/cli/create/diagram.mjs fit <cartesian|editorial-photo|midnight-pulse> <input.json>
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
  if (!['content', 'fit'].includes(action) || !file || rest.length) throw Error(usage)
  const input = JSON.parse(readFileSync(resolveFilesystemPath(file), 'utf8'))
  const { plan, report } = fitCapability(key, 'native-diagram', input)
  return action === 'content'
    ? plan.content
    : { ...report, rendered: false, deliveryAuthorized: false }
}
try {
  const result = main(process.argv.slice(2))
  console.log(typeof result === 'string' ? result : JSON.stringify(result, null, 2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
