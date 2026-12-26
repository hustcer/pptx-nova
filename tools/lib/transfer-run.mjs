import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { read, save, evidence, need, same } from './study-evidence.mjs'
import { studyRunner } from './study-runner.mjs'
import { runtime, applyScoped, verifyTextEdits } from './study-edits.mjs'
import { method, buildInput, transferPlan, tallyTransfer } from './transfer-study.mjs'
const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/transfer-' + name + '.json', import.meta.url))
export const briefs = fixture('briefs')
const policy = '9bdb882e32a86e70a869ab550b36bd645f66343c664b22b662e440afb8a58811'
export function prepareTransfer(root) {
  runtime()
  mkdirSync(root)
  for (const b of briefs) {
    const dir = join(root, b.id)
    mkdirSync(dir)
    const runner = studyRunner(dir)
    for (const arm of ['A', 'C']) {
      const { source, plan } = buildInput(b, arm)
      runner.create(arm, source, plan)
      evidence(join(dir, arm))
    }
  }
}
export function runTransfer(root, out) {
  const identity = runtime(),
    diagnoses = fixture('diagnoses')
  same(
    fileSha256(new URL('./transfer-study.mjs', import.meta.url)),
    policy,
    'Changed transfer method',
  )
  same(diagnoses.length, briefs.length, 'Incomplete diagnosis')
  mkdirSync(out)
  const observations = fixture('observations')
  same(observations.identity, identity, 'Changed runtime')
  same(observations.briefs, hash(briefs), 'Changed briefs')
  same(observations.diagnoses, hash(diagnoses), 'Changed diagnoses')
  const records = {}
  for (const [i, b] of briefs.entries()) {
    const dir = join(root, b.id)
    const A = evidence(join(dir, 'A')),
      C = evidence(join(dir, 'C'))
    const diagnosis = diagnoses[i]
    same(diagnosis.number, i + 1, 'Reordered diagnosis')
    same(diagnosis.pages, A.pages, 'Diagnosis image drift')
    const row = { A: { deck: A.pptx, pages: A.pages }, C: { deck: C.pptx, pages: C.pages } }
    for (const arm of ['A', 'C'])
      same(row[arm], observations.records[b.id][arm], 'Changed source candidate')
    const target = join(out, b.id)
    const anchor = join(dir, 'A', 'candidate.pptx')
    const original = read(join(dir, 'A', 'design-inspect.json'))
    const plan = transferPlan(original, diagnosis)
    if (!plan.targets.length) {
      row.status = 'keep'
      row.T = row.A
    } else {
      mkdirSync(target)
      const parent = row.A
      const run = applyScoped(target, anchor, parent.deck, plan.pages, (o) => {
        same(o.slides, original.slides, 'Changed native input')
        return plan
      })
      row.T = verifyTextEdits({ dir: target, source: anchor, parent, pages: plan.pages, plan, run })
      row.status = 'edited'
    }
    same(row, observations.records[b.id], 'Changed transfer outcome')
    records[b.id] = row
    console.log(b.id, row.status)
  }
  save(join(out, 'results.json'), {
    identity,
    policy,
    briefs: hash(briefs),
    diagnoses: hash(diagnoses),
    records,
  })
}

const allocation = '9e37727ee8b3447249920b0a71192d0615d6497f569eddae82e5641bb2f3636b'
// Recorded after collection, separately from the pre-review allocation.
const archive = 'b183fdfb9b28f3f54efae516ef058010d91a340cc79240518307d143eaaf46b2'

export function scoreTransfer(data = fixture('ballots')) {
  const obs = fixture('observations'),
    { labels, records } = data
  const packets = records.map(({ reader, rows }) => ({ reader, rows }))
  same(
    fileSha256(new URL('./transfer-study.mjs', import.meta.url)),
    policy,
    'Changed transfer method',
  )
  same(obs.policy, policy, 'Changed policy digest')
  same(
    hash({ method, obs, labels, packets }),
    allocation,
    'Changed review allocation or candidates',
  )
  same(obs.briefs, hash(briefs), 'Changed briefs')
  const diagnoses = fixture('diagnoses')
  same(obs.diagnoses, hash(diagnoses), 'Changed diagnoses')
  const votes = []
  const missing = []
  for (const { reader, rows, answers, digest } of records) {
    if (answers === null && digest === null) {
      missing.push(reader)
      continue
    }
    need(Array.isArray(answers) && answers.length === rows.length, 'Incomplete answers')
    same(hash({ reader, rows, answers }), digest, 'Changed answers')
    rows.forEach(([id, sides], i) => {
      const row = answers[i]
      need(
        Array.isArray(row) &&
          row.length === 5 &&
          row[0] === i + 1 &&
          row.slice(1, 3).every((v) => ['L', 'R', 'T'].includes(v)) &&
          [1, 2, 3].includes(row[3]) &&
          typeof row[4] === 'string' &&
          row[4].trim(),
        'Invalid judgment',
      )
      const decode = (v) => (v === 'T' ? 'tie' : sides[v === 'L' ? 0 : 1])
      votes.push({
        reader,
        id,
        sides,
        beauty: decode(row[1]),
        use: decode(row[2]),
        page: row[3],
        reason: row[4],
      })
    })
  }
  const interim = {}
  const results = {}
  for (const [i, { id }] of briefs.entries()) {
    const topic = votes.filter((v) => v.id === id)
    if (missing.length) {
      const counts = (arm, key) => {
        const sample = topic.filter((v) => v.sides.includes(arm))
        return Object.fromEntries(
          [arm, 'T', 'tie'].map((a) => [a, sample.filter((v) => v[key] === a).length]),
        )
      }
      interim[id] = {
        expected: labels[id],
        proposed: diagnoses[i].changes.length > 0,
        status: obs.records[id].status,
      }
      for (const arm of ['A', 'C'])
        interim[id][arm] = { beauty: counts(arm, 'beauty'), use: counts(arm, 'use') }
      continue
    }
    const rows = packets.map(({ reader }) => {
      const row = { reader }
      for (const arm of ['A', 'C']) {
        const sample = topic.filter((v) => v.sides.includes(arm))
        need(
          sample.length === 6 && sample.filter((v) => v.sides[0] === arm).length === 3,
          'Position imbalance',
        )
        const own = sample.filter((v) => v.reader === reader)
        need(own.length === 1, 'Duplicate comparison')
        row[arm] = own[0]
      }
      return row
    })
    const expected = labels[id],
      proposed = diagnoses[i].changes.length > 0,
      status = obs.records[id].status
    const { passed, ...counts } = tallyTransfer(rows)
    results[id] = {
      expected,
      proposed,
      status,
      ...counts,
      passed: expected === 'repair' ? status === 'edited' && passed : null,
    }
  }
  if (missing.length) return { allocation, missing, interim, results: null, votes }
  same(hash(data), archive, 'Changed final ballot archive')
  const repairs = Object.values(results).filter((r) => r.expected === 'repair')
  const controls = Object.values(results).filter((r) => r.expected === 'keep')
  const identical = votes.filter((v) => {
    const row = obs.records[v.id]
    return v.sides.includes('A') && row.A.deck === row.T.deck
  })
  const summary = {
    repairCount: repairs.length,
    detected: repairs.filter((r) => r.proposed).length,
    edited: repairs.filter((r) => r.status === 'edited').length,
    passed: repairs.filter((r) => r.passed).length,
    controlCount: controls.length,
    unnecessaryProposals: controls.filter((r) => r.proposed).length,
    controlEdits: controls.filter((r) => r.status === 'edited').length,
    identicalPairs: identical.length,
    identicalDisagreements: identical
      .filter((v) => v.beauty !== 'tie' || v.use !== 'tie')
      .map(({ reader, id, sides, beauty, use }) => ({ reader, id, sides, beauty, use })),
  }
  return { allocation, archive, summary, results, votes }
}
