import { fileURLToPath } from 'node:url'
import { loadContent } from '../../shared/core-primitives.kit.mjs'
import { createDeck } from '../mint-outlook.kit.mjs'

const contentPath = process.argv[2] || fileURLToPath(new URL('./content.json', import.meta.url))
const content = await loadContent(contentPath)
const { patch } = createDeck(content)
console.log(JSON.stringify(patch, null, 2))
