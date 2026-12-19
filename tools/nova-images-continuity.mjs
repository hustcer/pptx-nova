// Offline, single-system image study. Keep the generation ledger private.
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, copyFileSync, accessSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from '../pptx-nova/scripts/lib/images/prompt.mjs'
import { ensure, digest, hash, json } from '../pptx-nova/scripts/lib/images/common.mjs'

const cases = json(new URL('./fixtures/nova-images/continuity.json', import.meta.url))
export function protocol() {
  const prompts = cases.map(({ kind, preserve, scene, first, second, change }) =>
    [first, second, change.join('. ')].map((shot, i) =>
      compile(
        { style: { preset: 'editorial-photography' } },
        { prompt: scene + '. ' + shot, useSubjectText: true, useRevisionText: i === 2 },
        '3:2',
        [{ subjects: [{ invariants: preserve }], revisionChecks: { kind, change, preserve } }],
      ),
    ),
  )
  return {
    cases,
    prompts,
    protocol:
      '07da33f host imagegen. Independent text-only pictures. Three blind AI ballots. Majority of whole-case all traits visible across opening and second. First edit requires all changes and preserved traits relative to second, same majority rule. One targeted regeneration per failed edit. Report extra calls per case and per failed edit, elapsed seconds and unknown USD. Keep all failures.',
  }
}
const write = (path, data) => writeFileSync(path, JSON.stringify(data, null, 2), { flag: 'wx' })
const picture = (root, id) => join(root, id + '.png')
const sha = (path) => digest(readFileSync(path))
export function tally(rows, ballots) {
  ensure(
    ballots.length === 3 &&
      new Set(ballots.map((b) => b.reviewer?.trim().toLowerCase())).size === 3,
    'Three distinct reviewers required',
  )
  const binding = hash(rows)
  for (const b of ballots)
    ensure(
      b.binding === binding &&
        b.reviewer?.trim() &&
        Array.isArray(b.votes) &&
        b.votes.length === rows.length,
      'Invalid ballot',
    )
  return rows.map(({ id, preserve, change, images }) => {
    const votes = ballots.map((b) => {
      const v = b.votes.find((x) => x.id === id)
      ensure(v?.observation?.trim(), 'Missing observation')
      function passed(arr, n) {
        ensure(
          Array.isArray(arr) && arr.length === n && arr.every((x) => typeof x === 'boolean'),
          'Incomplete checks',
        )
        return arr.every(Boolean)
      }
      return {
        continuity: passed(v.continuity, images.length === 3 ? preserve.length : 0),
        edit: passed(v.edit, preserve.length + change.length),
      }
    })
    const count = (k) => votes.filter((v) => v[k]).length
    return { id, continuity: images.length === 3 ? count('continuity') : null, edit: count('edit') }
  })
}
function packet(root, phase, indices) {
  const out = join(root, phase)
  const stages = phase === 'first' ? [0, 1, 2] : [1, 3]
  for (const i of indices) for (const j of stages) accessSync(picture(root, i + '-' + j))
  mkdirSync(out)
  const map = {}
  const rows = indices
    .map((i) => {
      const id = randomUUID()
      map[id] = i
      const { preserve, change } = cases[i]
      const images = stages.map((j) => {
        const name = randomUUID()
        copyFileSync(picture(root, i + '-' + j), picture(out, name))
        return { name: name + '.png', sha: sha(picture(out, name)) }
      })
      return { id, preserve, change, images }
    })
    .sort((a, b) => a.id.localeCompare(b.id))
  write(join(root, phase + '-key.json'), { map, binding: hash(rows) })
  write(join(out, 'rows.json'), rows)
  write(join(out, 'ballot.json'), {
    binding: hash(rows),
    reviewer: '',
    votes: rows.map((r) => ({
      id: r.id,
      continuity: Array(r.images.length === 3 ? r.preserve.length : 0).fill(null),
      edit: Array(r.preserve.length + r.change.length).fill(null),
      observation: '',
    })),
  })
}

function readPhase(root, phase, indices) {
  const out = join(root, phase)
  const { map, binding } = json(join(root, phase + '-key.json'))
  const rows = json(join(out, 'rows.json'))
  ensure(
    hash(rows) === binding && hash(rows.map((r) => map[r.id]).sort()) === hash([...indices].sort()),
    'Changed packet',
  )
  for (const row of rows) {
    const i = map[row.id]
    ensure(
      hash([row.preserve, row.change]) === hash([cases[i].preserve, cases[i].change]) &&
        row.images.length === (phase === 'first' ? 3 : 2),
      'Changed checks',
    )
    for (const [k, file] of row.images.entries()) {
      ensure(/^[0-9a-f-]{36}\.png$/.test(file.name), 'Invalid anonymous image')
      const n = phase === 'first' ? k : k === 0 ? 1 : 3
      ensure(
        sha(join(out, file.name)) === file.sha && sha(picture(root, i + '-' + n)) === file.sha,
        'Changed image',
      )
    }
  }
  const ballots = ['a', 'b', 'c'].map((n) => json(join(root, phase + '-' + n + '.json')))
  return tally(rows, ballots)
    .map((v) => ({ ...v, index: map[v.id] }))
    .sort((a, b) => a.index - b.index)
}
export function summarize(first, repairs, ledger) {
  const failed = first.filter((r) => r.edit < 2)
  ensure(
    hash(repairs.map((r) => r.index)) === hash(failed.map((r) => r.index)),
    'Missing or extra repairs',
  )
  const attempts = first.flatMap(({ index: i, edit }) =>
    (edit < 2 ? [0, 1, 2, 3] : [0, 1, 2]).map((j) => {
      const n = i + '-' + j
      const events = ledger.filter((e) => e.n === n)
      const [start, end] = events
      const seconds = (Date.parse(end?.end) - Date.parse(start?.start)) / 1000
      ensure(events.length === 2 && seconds >= 0 && start.prompt?.trim(), 'Invalid request ledger')
      return { n, seconds }
    }),
  )
  ensure(ledger.length === attempts.length * 2, 'Unexpected request')
  const extra = attempts.filter((a) => a.n.endsWith('-3'))
  const seconds = extra.reduce((s, a) => s + a.seconds, 0)
  return {
    first,
    repairs,
    cases: first.length,
    consistent: first.filter((r) => r.continuity >= 2).length,
    firstHits: first.length - failed.length,
    additionalHits: repairs.filter((r) => r.edit >= 2).length,
    requests: attempts.length,
    extraCalls: extra.length,
    extraCallsPerCase: extra.length / first.length,
    extraCallsPerMiss: failed.length ? extra.length / failed.length : null,
    extraSecondsPerCase: seconds / first.length,
    extraSecondsPerMiss: failed.length ? seconds / failed.length : null,
    usd: null,
    attempts,
  }
}
function main(cmd, root) {
  const frozen = join(root, 'freeze.json')
  if (cmd === 'freeze') return write(frozen, protocol())
  ensure(hash(json(frozen)) === hash(protocol()), 'Changed protocol')
  const indices = cases.map((_, i) => i)
  if (cmd === 'pack') return packet(root, 'first', indices)
  const first = readPhase(root, 'first', indices)
  const seal = hash(['a', 'b', 'c'].map((n) => sha(join(root, 'first-' + n + '.json'))))
  const misses = first.filter((r) => r.edit < 2).map((r) => r.index)
  if (cmd === 'seal') {
    console.log(JSON.stringify(misses))
    write(join(root, 'seal.json'), { seal })
    return
  }
  ensure(json(join(root, 'seal.json')).seal === seal, 'First ballots changed after review')
  if (cmd === 'repair' && misses.length) return packet(root, 'retry', misses)
  ensure(cmd === 'score', 'Expected freeze, pack, seal, repair or score and run directory')
  const repairs = misses.length ? readPhase(root, 'retry', misses) : []
  const ledger = readFileSync(join(root, 'ledger.jsonl'), 'utf8')
    .trim()
    .split('\n')
    .map((s) => JSON.parse(s))
  for (const [i, prompts] of protocol().prompts.entries())
    for (const [j, prompt] of prompts.entries())
      ensure(ledger.find((e) => e.n === i + '-' + j)?.prompt === prompt, 'Changed prompt')
  write(join(root, 'report.json'), summarize(first, repairs, ledger))
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  main(...process.argv.slice(2))
