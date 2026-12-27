import assert from 'node:assert/strict'
import { existsSync, writeFileSync } from 'node:fs'
import { openRouteStudy } from './lib/route-rehearsal.mjs'
import { playRoute } from './lib/route-powerpoint.mjs'

const [dir, output] = process.argv.slice(2)
if (process.platform !== 'darwin' || !dir || !output)
  throw Error('Usage on macOS: node tools/route-playback.mjs <study-dir> <new-report.json>')
assert.ok(!existsSync(output), 'Use a fresh report path')
const { input, study, load } = openRouteStudy(dir)
const { pages, motion } = load('route-continuity')
assert.equal(pages.length, 3)
const report = playRoute(input, study.candidateHash, motion)
writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log('PowerPoint playback passed:', dir, report.version, report.order)
