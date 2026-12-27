// Local development exercise. Keep answers separate from the displayed PNG.
// A reader sees only one arm per question. The next reader can reverse arms.
import { randomInt } from 'node:crypto'
import { constants, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { cliPath } from '../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { dispatch } from './tests/fixtures/create-decisions.mjs'
import { evidence, read, save, need, same, pagePath } from './lib/study-evidence.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const usage = `node tools/create-reading.mjs
  prepare FRESH_DIR
  start DIR READER agent|human AB|BA
  next DIR READER
  answer DIR READER MINUTES
  score DIR READER`
const runner = cliPath('create/run.mjs')

function prepare(root) {
  need(process.env.XDOC_FIELD_DATE, 'Freeze XDOC_FIELD_DATE before preparing the study')
  mkdirSync(root)
  const questions = []
  for (const block of [0, 1]) {
    const values = Array.from({ length: 3 }, () =>
      Array.from({ length: 4 }, () => randomInt(5, 21)),
    )
    const images = {}
    let lookup
    for (const arm of ['A', 'B']) {
      const { content, lock, queries } = dispatch(arm, values)
      if (lookup) same(lookup, queries, 'Lookup tasks diverged')
      lookup = queries
      const dir = join(root, block + arm)
      mkdirSync(dir)
      save(join(dir, 'content.json'), content)
      save(join(dir, 'deck_lock.json'), lock)
      execFileSync(process.execPath, [
        runner,
        '--xdoc-bin',
        process.env.XDOC_TEST_BIN || 'xdoc',
        '--deckkit',
        'editorial-photo',
        '--content',
        join(dir, 'content.json'),
        '--lock',
        join(dir, 'deck_lock.json'),
        '--run-dir',
        dir,
        '--output',
        dir + '.pptx',
        '--progress',
        'off',
        '--json',
      ])
      images[arm] = evidence(dir).pages
    }
    same(images.A.slice(0, 3), images.B.slice(0, 3), 'Unchanged comparison pages diverged')
    for (const { page, gate, correct } of lookup)
      questions.push({
        block,
        page,
        gate,
        correct,
        images: { A: images.A[page - 1], B: images.B[page - 1] },
      })
  }
  save(join(root, 'key.json'), questions)
}

function main([action, folder, id, arg, order]) {
  if (action === '--help') return console.log(usage)
  need(folder, usage)
  const root = resolve(folder)
  if (action === 'prepare') return prepare(root)
  need(id && /^[a-z0-9-]+$/i.test(id), usage)
  const key = join(root, 'key.json'),
    questions = read(key)
  const dir = join(root, 'reader-' + id),
    info = join(dir, 'assignment.json')
  if (action === 'start') {
    need(['agent', 'human'].includes(arg) && ['AB', 'BA'].includes(order), usage)
    mkdirSync(dir)
    return save(info, { reader: arg, order, hash: fileSha256(key) })
  }
  const assignment = read(info)
  same(assignment.hash, fileSha256(key), 'Study changed')
  const scores = { A: [], B: [] }
  for (const [i, q] of questions.entries()) {
    const arm = assignment.order[i % 2]
    const item = join(dir, String(i + 1)),
      image = item + '.png',
      clock = item + '.start.json',
      response = item + '.answer.json'
    if (!existsSync(image)) {
      need(action === 'next', 'Show the next page before responding')
      const source = join(root, q.block + arm, pagePath(q.page))
      same(fileSha256(source), q.images[arm], 'Canonical image changed')
      copyFileSync(source, image, constants.COPYFILE_EXCL)
      save(clock, Date.now())
      console.log('How many minutes at gate ' + q.gate + '? ' + image)
      return
    }
    same(fileSha256(image), q.images[arm], 'Reader image changed')
    const start = read(clock)
    if (!existsSync(response)) {
      need(
        action === 'answer' && /^\d+$/.test(arg) && Number.isSafeInteger(Number(arg)),
        'Record one integer answer for the current page',
      )
      const ms = Date.now() - start
      need(Number.isSafeInteger(ms) && ms > 0, 'Invalid clock')
      return save(response, { value: Number(arg), ms })
    }
    const { value, ms } = read(response)
    need(
      Number.isSafeInteger(ms) && ms > 0 && Number.isSafeInteger(value),
      'Invalid answer or elapsed time',
    )
    scores[arm].push({
      question: i + 1,
      value,
      expected: q.correct,
      correct: value === q.correct,
      ms,
    })
  }
  need(action === 'score', 'All questions answered')
  const result = { reader: assignment.reader, order: assignment.order }
  for (const [arm, rows] of Object.entries(scores)) {
    const correct = rows
      .filter((r) => r.correct)
      .map((r) => r.ms)
      .sort((a, b) => a - b)
    result[arm] = {
      accuracy: correct.length / rows.length,
      correctMedianMs: correct.length
        ? (correct[Math.floor((correct.length - 1) / 2)] +
            correct[Math.floor(correct.length / 2)]) /
          2
        : null,
      rows,
    }
  }
  console.log(JSON.stringify(result, null, 2))
}
try {
  main(process.argv.slice(2))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
