#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { replacePicture } from '../../lib/images/replace.mjs'

try {
  const keys =
    'source slide shape-id run-dir file reviewer observations rights-basis source-kind license-risk change config protection'.split(
      ' ',
    )
  const { values } = parseArgs({
    options: {
      ...Object.fromEntries(keys.map((k) => [k, { type: 'string' }])),
      help: { type: 'boolean' },
      json: { type: 'boolean' },
      'prune-unused-media': { type: 'boolean' },
    },
  })
  if (values.help)
    console.log(
      'Use --source <deck.pptx> to inspect pictures. For a scoped swap use --slide, --shape-id, --file and review inputs. Use --protection <boxes.json> to check the replacement against the retained crop. Optional --config <images.json> applies mediaBudget. Add --prune-unused-media to preview removal of the old picture only. Repeat with --change and --run-dir to apply. See references/create/nova-images.md.',
    )
  else console.log(JSON.stringify(replacePicture(values), null, 2))
} catch (error) {
  console.log(JSON.stringify({ status: 'error', message: error.message }))
  process.exitCode = 1
}
