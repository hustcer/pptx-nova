// Repository-only M6.1 experiment. Host editing is opt-in and never takes an input deck.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cliPath } from '../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  cases,
  checkEdit,
  checkSource,
  layoutPatch,
  nextSlide,
  savedTitles,
} from './lib/layout-inheritance.mjs'
import { exercisePowerPoint } from './lib/layout-powerpoint.mjs'

const [directory, option, ...extra] = process.argv.slice(2)
if (
  !directory ||
  directory.startsWith('-') ||
  (option && option !== '--powerpoint') ||
  extra.length
)
  throw Error('Usage: node tools/layout-study.mjs <fresh-dir> [--powerpoint]')
const live = option === '--powerpoint'
if (live && process.platform !== 'darwin')
  throw Error('PowerPoint checks require macOS and the English ribbon.')
const root = resolve(directory)
mkdirSync(root)
const bin = process.env.XDOC_TEST_BIN || 'xdoc'
const env = { ...process.env, XDOC_FIELD_DATE: process.env.XDOC_FIELD_DATE || '2026-12-27' }
const run = (cmd, args) =>
  execFileSync(cmd, args, { encoding: 'utf8', env, maxBuffer: 32 * 1024 * 1024 })
const write = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const xdoc = (path, ...args) => {
  const data = JSON.parse(run(bin, ['pptx', ...args, '--json']))
  write(path + '.json', data)
  return data
}
const theme = '/Applications/Microsoft PowerPoint.app/Contents/Resources/Office Themes/Atlas.thmx'
const report = {
  version: run(bin, ['--version']).trim(),
  fieldDate: env.XDOC_FIELD_DATE,
  platform: process.platform,
  host: live ? 'PowerPoint' : 'not-run',
  cases: {},
}
if (live) report.themeSha256 = fileSha256(theme)

function inspect(base) {
  const deck = base + '.pptx'
  const doc = xdoc(base + '-inspect', 'inspect', deck)
  const preview = xdoc(
    base + '-preview',
    'preview',
    deck,
    '--output-dir',
    base + '-pages',
    '--dpi',
    '72',
  )
  assert.equal(preview.pages.length, doc.slides.length)
  const png = preview.pages.map((page) => fileSha256(page.path))
  return { doc, sha256: fileSha256(deck), png }
}

for (const id of cases) {
  const dir = join(root, id)
  mkdirSync(dir)
  const source = join(dir, 'source')
  const input = source + '.pptx'
  const patch = join(dir, 'patch.json')
  write(patch, layoutPatch(id))
  const args = ['apply', '--patch', patch, '--output', input]
  xdoc(join(dir, 'dry-run'), ...args, '--dry-run')
  xdoc(join(dir, 'apply'), ...args)
  const { doc, sha256, png } = inspect(source)
  checkSource(doc, id)
  if (id !== 'free') assert.deepEqual(png, report.cases.free.png)
  const result = { sha256, png }
  report.cases[id] = result
  if (!live) continue

  const clean = JSON.parse(
    run(process.execPath, [
      cliPath('runtime/clean-open.mjs'),
      '--pptx',
      input,
      '--open-delay-ms',
      '2500',
      '--output',
      join(dir, 'clean-open.json'),
      '--json',
    ]),
  )
  assert.equal(clean.status, 'pass', clean.gate?.reason)
  assert.equal(clean.input.sha256, sha256)
}

for (const id of live ? cases : []) {
  const dir = join(root, id)
  const input = join(dir, 'source.pptx')
  const result = report.cases[id]
  assert.equal(fileSha256(input), result.sha256)
  for (const action of ['insert', 'reset', 'theme']) {
    const base = join(dir, action)
    const output = base + '.pptx'
    const host = exercisePowerPoint(input, output, action, nextSlide, theme)
    write(base + '-host.json', host)
    const saved = inspect(base)
    const facts = checkEdit(saved.doc, id, action, host, savedTitles(output))
    if (action === 'insert') assert.equal(saved.png[0], result.png[0], 'Original slide changed')
    if (action === 'theme') {
      assert.equal(host.bullet, id === 'free' ? 'none' : 'Wingdings\t§')
      result.powerPointPdf = fileSha256(join(dir, 'powerpoint.pdf'))
    }
    result[action] = { sha256: saved.sha256, png: saved.png, host, ...facts }
    console.log(id, action, host.version, facts.styleMatches ? 'style matched' : 'style fallback')
  }
  assert.equal(fileSha256(input), result.sha256)
}
assert.equal(run(bin, ['--version']).trim(), report.version)
write(join(root, 'study.json'), report)
console.log('Layout study:', root, report.host)
