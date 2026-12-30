#!/usr/bin/env node
import { copyFileSync, mkdirSync, constants } from 'node:fs'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { prepareCandidate } from '../../lib/review/prepare-candidate.mjs'
import { checkDelivery } from '../../lib/review/delivery-gate.mjs'
import { fileSha256 } from '../../lib/review/canonical-visual-evidence.mjs'

const usage = 'node prepare.mjs --candidate INPUT.pptx --run-dir NEW_DIR [--xdoc-bin PATH]'
try {
  const { values } = parseArgs({
    options: {
      candidate: { type: 'string' },
      'run-dir': { type: 'string' },
      'xdoc-bin': { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) console.log(usage)
  else {
    if (!values.candidate || !values['run-dir']) throw Error(usage)
    const dir = resolve(values['run-dir'])
    const candidate = join(dir, 'candidate.pptx')
    const expectedSha256 = fileSha256(values.candidate)
    mkdirSync(dir)
    copyFileSync(values.candidate, candidate, constants.COPYFILE_EXCL)
    if (fileSha256(candidate) !== expectedSha256) throw Error('Input changed during staging')
    const options = { candidate, xdocBin: values['xdoc-bin'], workflow: 'custom' }
    const validation = prepareCandidate(options) ?? checkDelivery({ ...options, expectedSha256 })
    console.log(JSON.stringify({ candidate, validation, status: 'needs-review' }))
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
