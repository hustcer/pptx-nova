// Optional macOS rehearsal of a generated three-slide study. Stage only a
// verified candidate, and advance naturally through one continuous slideshow.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { verifyPlayback } from './lib/route-rehearsal.mjs'
import {
  copyFileSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const script = `
on run argv
  set deckPath to item 1 of argv
  with timeout of 30 seconds
    tell application "Microsoft PowerPoint"
      activate
      open POSIX file deckPath
      delay 1
      set deck to missing value
      repeat with i from 1 to count of presentations
        if (full name of presentation i as string) is deckPath then set deck to presentation i
      end repeat
      if deck is missing value then error "Staged presentation not found"
      try
        if (count of slides of deck) is not 3 then error "Expected three slides"
        set config to slide show settings of deck
        set resultText to version & tab & (show with animation of config as string)
        repeat with i from 1 to 3
          set pg to slide i of deck
          set tr to slide show transition of pg
          set seq to main sequence of timeline of pg
          set resultText to resultText & linefeed & (entry effect of tr as string) & tab & (transition duration of tr as string) & tab & (advance on time of tr as string)
          repeat with j from 1 to count of effects of seq
            set itemEffect to effect j of seq
            set resultText to resultText & tab & (name of shape of itemEffect as string) & tab & (animation effect type of itemEffect as string) & tab & (duration of timing of itemEffect as string)
          end repeat
        end repeat
        set showWindow to run slide show config
        set showView to slideshow view of showWindow
        repeat with i from 1 to 3
          if i > 1 then go to next slide showView
          delay 2
          set resultText to resultText & linefeed & (slide index of slide of showView as string)
        end repeat
        exit slide show showView
        close deck saving no
        return resultText
      on error msg number n
        try
          exit slide show showView
        end try
        close deck saving no
        error msg number n
      end try
    end tell
  end timeout
end run`

const [dir, output] = process.argv.slice(2)
if (process.platform !== 'darwin' || !dir || !output)
  throw Error('Usage on macOS: node tools/route-playback.mjs <study-dir> <new-report.json>')
const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json')))
assert.ok(!existsSync(output), 'Use a fresh report path')
const { files } = read('create-binding')
for (const name of ['candidate.pptx', 'route-continuity.json']) {
  const path = resolve(dir, name)
  assert.equal(fileSha256(path), files.find((f) => f.path === path)?.sha256)
}
const input = resolve(dir, 'candidate.pptx')
const sha256 = fileSha256(input)
assert.equal(read('study').candidateHash, sha256)
const { pages, motion } = read('route-continuity')
assert.equal(pages.length, 3)
const staging = mkdtempSync(
  join(homedir(), 'Library/Containers/com.microsoft.Powerpoint/Data/tmp/route-show-'),
)
const staged = join(staging, 'rehearsal.pptx')
let lines
try {
  copyFileSync(input, staged)
  assert.equal(fileSha256(staged), sha256)
  lines = execFileSync('/usr/bin/osascript', ['-', staged], {
    input: script,
    encoding: 'utf8',
    timeout: 90000,
  })
    .trim()
    .split(/\r?\n/)
} finally {
  if (existsSync(staged)) unlinkSync(staged)
  rmdirSync(staging)
}
const [version, enabled] = lines[0].split('\t')
const ms = (value) => Math.round(Number(value.replace(',', '.')) * 1000)
const observations = lines.slice(1, 4).map((line) => {
  const [transition, duration, automatic, ...effects] = line.split('\t')
  const reveals = []
  for (let i = 0; i < effects.length; i += 3)
    reveals.push({ name: effects[i], effect: effects[i + 1], durationMs: ms(effects[i + 2]) })
  return { transition, durationMs: ms(duration), automatic, reveals }
})
const order = lines.slice(4).map(Number)
const report = { sha256, version, enabled, observations, order }
assert.equal(fileSha256(input), sha256)
verifyPlayback(report, motion)
writeFileSync(output, JSON.stringify({ status: 'pass', ...report }, null, 2) + '\n', { flag: 'wx' })
console.log('PowerPoint playback passed:', dir, version, order)
