#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { loadContent } from '../../shared/core-primitives.kit.mjs'
import { validateDeckkitContent } from '../../shared/validate-deckkit.mjs'
import { createDeck } from '../cerulean-note.kit.mjs'

const contentPath = process.argv[2] || fileURLToPath(new URL('./content.json', import.meta.url))
const content = await loadContent(contentPath)
const report = validateDeckkitContent(content, { deckkit: 'cerulean-note', mode: 'delivery' })
if (!report.valid) {
  console.error(JSON.stringify(report.errors, null, 2))
  process.exit(1)
}
const { patch } = createDeck(content)
console.log(JSON.stringify(patch, null, 2))
