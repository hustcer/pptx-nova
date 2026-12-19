#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { planStory } from '../../lib/create/decision-story.mjs'

const usage = 'Usage: node scripts/cli/create/story.mjs brief.json <fresh-directory>'
try {
  const args = process.argv.slice(2)
  if (args.length === 1 && args[0] === '--help') {
    console.log(usage)
    process.exit(0)
  }
  if (args.length !== 2 || args.some((a) => !a.trim() || a.startsWith('-'))) throw Error(usage)
  const { lock, content } = planStory(JSON.parse(readFileSync(args[0], 'utf8')))
  const dir = resolve(args[1])
  lock.output = { runDir: dir, finalPptx: join(dir, 'output.pptx') }
  mkdirSync(dir)
  for (const [file, value] of Object.entries({ content, deck_lock: lock, outline: lock.slides })) {
    writeFileSync(join(dir, file + '.json'), JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
  }
  console.log(
    JSON.stringify({ directory: dir, slides: lock.slides.length, deckkit: lock.deckkit.id }),
  )
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
