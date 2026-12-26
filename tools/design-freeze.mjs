import { method } from './lib/design-freeze.mjs'
import { need, save } from './lib/study-evidence.mjs'
const out = process.argv[2]
need(out, 'Usage: node tools/design-freeze.mjs <new-method.json>')
save(out, method())
