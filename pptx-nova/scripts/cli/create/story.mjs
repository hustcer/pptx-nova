#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { planRequestStory } from '../../lib/create/request-story.mjs'
import { planStory } from '../../lib/create/decision-story.mjs'

const usage =
  'Usage: node scripts/cli/create/story.mjs [--requests [--technical] [--single]] brief.json <fresh-directory>'
try {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage)
    process.exit(0)
  }
  const requests = args[0] === '--requests'
  const options = new Set()
  if (requests) {
    args.shift()
    while (['--technical', '--single'].includes(args[0])) options.add(args.shift())
  }
  if (args.length !== 2 || args.some((a) => !a.trim() || a.startsWith('-'))) throw Error(usage)
  const raw = readFileSync(args[0], 'utf8')
  const input = JSON.parse(raw)
  const { lock, content, evidence, bindings } = requests
    ? planRequestStory(input, {
        technical: options.has('--technical'),
        paired: !options.has('--single'),
      })
    : planStory(input)
  const dir = resolve(args[1])
  lock.output = { runDir: dir, finalPptx: join(dir, 'output.pptx') }
  mkdirSync(dir)
  if (requests) writeFileSync(join(dir, 'request-source.json'), raw, { flag: 'wx' })
  for (const [file, value] of Object.entries({
    content,
    deck_lock: lock,
    outline: lock.slides,
    ...(requests ? { 'request-evidence': { evidence, bindings } } : {}),
  })) {
    writeFileSync(join(dir, file + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  }
  console.log(
    JSON.stringify({ directory: dir, slides: lock.slides.length, deckkit: lock.deckkit.id }),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
