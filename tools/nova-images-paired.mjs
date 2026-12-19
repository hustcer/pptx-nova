import { randomInt, randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from '../pptx-nova/scripts/lib/images/prompt.mjs'
import { json, hash, ensure, digest } from '../pptx-nova/scripts/lib/images/common.mjs'
const scenes = json(new URL('./fixtures/nova-images/paired.json', import.meta.url))
export function protocol() {
  return {
    source: '5f5f75e',
    host: 'ImageGen',
    rule: 'One anchor, one text and one single-reference generation per case. Identical target prompts. No redraws. Three isolated reviewers. For each candidate check same apparent person beyond attire, both spatial constraints, adjacency and changed action relative to anchor. Unclear or missing evidence fails. Majority per trait and separately per whole-case conjunction. Report matched wins/ties/losses across all nine.',
    cases: scenes.map(([scene, person, geometry, adjacency, initial, change]) => {
      const preserve = [person, geometry, adjacency]
      const prompts = [initial, change].map((action, j) =>
        compile(
          { style: { preset: 'editorial-photography' } },
          {
            prompt:
              scene +
              '. One ' +
              person +
              ' ' +
              action +
              '. Medium wide view. Show face clearly, keep the room corners and table objects visible.',
            useSubjectText: true,
            useRevisionText: j === 1,
          },
          '3:2',
          [
            {
              subjects: [{ invariants: preserve }],
              revisionChecks: { kind: 'action', change: [change], preserve },
            },
          ],
        ),
      )
      return { scene, preserve, initial, change, prompts }
    }),
  }
}

const arms = ['text', 'ref']
const traits = ['identity', 'geometry', 'adjacency', 'action']
const write = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
const sha = (p) => digest(readFileSync(p))
function shuffle(rows) {
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[rows[i], rows[j]] = [rows[j], rows[i]]
  }
  return rows
}

export function validateLedger(frozen, ledger) {
  ensure(ledger.length === frozen.cases.length * 6, 'Unexpected generation count')
  const images = {}
  for (const [i, c] of frozen.cases.entries()) {
    let available
    for (const mode of ['anchor', ...arms]) {
      const n = i + '-' + mode
      const events = ledger.filter((e) => e.n === n)
      const [request, response] = events
      ensure(
        events.length === 2 &&
          Date.parse(response?.end) >= Date.parse(request?.start) &&
          /^[0-9a-f]{64}$/.test(response?.sha),
        'Incomplete generation ' + n,
      )
      ensure(request.prompt === c.prompts[Number(mode !== 'anchor')], 'Different prompt ' + n)
      if (mode === 'anchor') available = Date.parse(response.end)
      if (mode === 'ref')
        ensure(Date.parse(request.start) >= available, 'Reference unavailable at submission')
      ensure(
        request.ref === (mode === 'ref' ? images[i + '-anchor'] : null),
        'Wrong input reference ' + n,
      )
      images[n] = response.sha
    }
  }
  return images
}
const readLedger = (root) =>
  readFileSync(join(root, 'ledger.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
function pack(root, frozen) {
  const ledger = readLedger(root)
  const images = validateLedger(frozen, ledger)
  for (const [n, id] of Object.entries(images))
    ensure(sha(join(root, n + '.png')) === id, 'Original changed')
  const out = join(root, 'blind')
  mkdirSync(out, { mode: 0o700 })
  const key = {}
  const orders = shuffle(frozen.cases.map((_, i) => i % 2))
  const rows = shuffle(
    frozen.cases.map(({ preserve, change }, i) => {
      const id = randomUUID()
      const modes = orders[i] ? ['ref', 'text'] : ['text', 'ref']
      key[id] = { index: i, modes }
      const files = ['anchor', ...modes].map((mode) => {
        const name = randomUUID() + '.png'
        copyFileSync(join(root, i + '-' + mode + '.png'), join(out, name))
        return { name, sha: sha(join(out, name)) }
      })
      return { id, preserve, change, files }
    }),
  )
  const binding = hash(rows)
  write(join(root, 'private.json'), { key, binding, ledgerHash: hash(ledger) })
  write(join(out, 'rows.json'), rows)
  const blank = { checks: [null, null, null, null], observation: '' }
  write(join(out, 'ballot.json'), {
    binding,
    reviewer: '',
    votes: rows.map(({ id }) => ({ id, left: blank, right: blank })),
  })
}

export function decisions(rows, ballots) {
  const binding = hash(rows)
  ensure(
    ballots.length === 3 &&
      new Set(ballots.map((b) => b.reviewer?.trim().toLowerCase())).size === 3,
    'Need three different reviewers',
  )
  for (const b of ballots)
    ensure(
      b.reviewer?.trim() && b.binding === binding && b.votes?.length === rows.length,
      'Stale or incomplete ballot',
    )
  return rows.map(({ id }) => {
    const votes = ballots.map((b) => b.votes.find((v) => v.id === id))
    function count(side) {
      const checks = votes.map((v) => {
        const r = v?.[side]
        ensure(
          r?.observation?.trim() &&
            Array.isArray(r.checks) &&
            r.checks.length === 4 &&
            r.checks.every((x) => typeof x === 'boolean'),
          'Incomplete observations',
        )
        return r.checks
      })
      return [
        ...traits.map((_, k) => checks.filter((c) => c[k]).length),
        checks.filter((c) => c.every(Boolean)).length,
      ]
    }
    return { id, counts: [count('left'), count('right')] }
  })
}

export function score({ frozen, ledger, rows, privateRecord, ballots }) {
  const { binding, key, ledgerHash } = privateRecord
  ensure(hash(rows) === binding && hash(ledger) === ledgerHash, 'Changed packet or ledger')
  const images = validateLedger(frozen, ledger)
  const seen = new Set()
  const pairs = decisions(rows, ballots)
    .map(({ id, counts }, i) => {
      const { index, modes } = key[id]
      const expected = frozen.cases[index]
      ensure(
        expected && !seen.has(index) && arms.every((a) => modes.includes(a)) && modes.length === 2,
        'Invalid pairing',
      )
      seen.add(index)
      const { files, preserve, change } = rows[i]
      ensure(
        hash([preserve, change]) === hash([expected.preserve, expected.change]),
        'Changed criteria',
      )
      ensure(
        hash(files.map((f) => f.sha)) ===
          hash(['anchor', ...modes].map((m) => images[index + '-' + m])),
        'Image mapping changed',
      )
      return { index, text: counts[modes.indexOf('text')], ref: counts[modes.indexOf('ref')] }
    })
    .sort((a, b) => a.index - b.index)
  ensure(seen.size === frozen.cases.length, 'Missing case')
  const left = rows.filter((row) => key[row.id].modes[0] === 'ref').length
  ensure(Math.abs(left * 2 - rows.length) <= 1, 'Unbalanced treatment order')
  const totals = [...traits, 'all'].map((trait, k) => {
    const refOnly = pairs.filter((p) => p.ref[k] >= 2 && p.text[k] < 2).length
    const textOnly = pairs.filter((p) => p.ref[k] < 2 && p.text[k] >= 2).length
    const both = pairs.filter((p) => p.ref[k] >= 2 && p.text[k] >= 2).length
    return {
      trait,
      text: both + textOnly,
      ref: both + refOnly,
      refOnly,
      textOnly,
      both,
      neither: pairs.length - both - refOnly - textOnly,
    }
  })
  return { pairs, totals }
}

function main(cmd, root) {
  const path = join(root, 'freeze.json')
  if (cmd === 'freeze') return write(path, protocol())
  const frozen = json(path)
  ensure(hash(frozen) === hash(protocol()), 'Protocol changed')
  if (cmd === 'pack') return pack(root, frozen)
  ensure(cmd === 'score', 'Expected freeze, pack or score with run directory')
  const rows = json(join(root, 'blind', 'rows.json'))
  const data = {
    frozen,
    ledger: readLedger(root),
    rows,
    privateRecord: json(join(root, 'private.json')),
    ballots: ['a', 'b', 'c'].map((k) => json(join(root, k + '.json'))),
  }
  const report = score(data)
  for (const row of rows)
    for (const file of row.files)
      ensure(
        /^[a-f0-9-]{36}\.png$/.test(file.name) && sha(join(root, 'blind', file.name)) === file.sha,
        'Review image changed',
      )
  for (const [n, id] of Object.entries(validateLedger(frozen, data.ledger)))
    ensure(sha(join(root, n + '.png')) === id, 'Original changed')
  write(join(root, 'result.json'), { ...data, report })
  console.log(JSON.stringify(report.totals))
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main(...process.argv.slice(2))
