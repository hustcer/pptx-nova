#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { replacePicture } from '../../lib/images/replace.mjs'

try {
  const keys =
    'source slide shape-id run-dir file reviewer observations rights-basis source-kind license-risk change'.split(
      ' ',
    )
  const { values } = parseArgs({
    options: {
      ...Object.fromEntries(keys.map((k) => [k, { type: 'string' }])),
      help: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  })
  if (values.help)
    console.log(
      'Use --source <deck.pptx> to inspect pictures. See references/create/nova-images.md for scoped replacement.',
    )
  else console.log(JSON.stringify(replacePicture(values), null, 2))
} catch (error) {
  console.log(JSON.stringify({ status: 'error', message: error.message }))
  process.exitCode = 1
}
