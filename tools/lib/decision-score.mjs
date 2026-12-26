import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { same, need } from './study-evidence.mjs'
import { protocol } from './decision-study.mjs'
import { fixture, cases, checkProtocol } from './decision-run.mjs'

// Packet assignment and image digests fixed before reading. Responses archived separately.
const allocation = '0e7b66b6680248931e94b83bf93686441076a41e5ab37a9dc192db6a52c2d0f2'
const archive = '44b00ba224f1cc7bc41006fa1a7be946668c259dcd9aacc1860e11e0ebd38138'
const sorted = (a) => [...a].sort()
const normalize = (value) => value.trim().toLowerCase()
export function scoreReader(packet) {
  const { rows, first, final, opened } = packet
  same(sorted(rows.map((r) => r[0])), sorted(cases.map((b) => b.id)), 'Missing or repeated task')
  same(
    sorted(rows.map((r) => r[1])),
    sorted([...protocol.arms, ...protocol.arms]),
    'Uneven versions',
  )
  same([first.length, final.length], [cases.length, cases.length], 'Incomplete response')
  const requests = []
  const answers = rows.map(([id, arm], i) => {
    const b = cases.find((c) => c.id === id)
    const decode = (row) => {
      need(
        row.length === 3 && row[0] === i + 1 && row.slice(1).every((v) => typeof v === 'string'),
        'Invalid answer',
      )
      return row.slice(1).map(normalize)
    }
    const start = decode(first[i]),
      end = decode(final[i])
    const lookup = start.includes('')
    if (lookup) requests.push(i + 1)
    need(
      start.every((s, j) => !s || s === end[j]),
      'First answer changed',
    )
    const points = (a) => a.map((s, j) => Number(s === normalize(b.answers[j])))
    return {
      id,
      arm,
      lookup,
      first: points(start),
      final: points(end),
      wrong: start.filter((s, j) => s && s !== normalize(b.answers[j])).length,
    }
  })
  same(sorted(opened), sorted(requests), 'Lookup log does not match omissions')
  return answers
}
const total = (values) => values.reduce((a, b) => a + b, 0)
function summarize(rows) {
  return {
    reads: rows.length,
    open: total(rows.map((r) => r.first[0])),
    proof: total(rows.map((r) => r.first[1])),
    direct: total(rows.flatMap((r) => r.first)),
    both: rows.filter((r) => r.first.every(Boolean)).length,
    lookups: rows.filter((r) => r.lookup).length,
    wrong: total(rows.map((r) => r.wrong)),
    after: total(rows.flatMap((r) => r.final)),
  }
}
const byArm = (rows) =>
  Object.fromEntries(
    protocol.arms.map((arm) => [arm, summarize(rows.filter((r) => r.arm === arm))]),
  )
export function scoreDecisions(data = fixture('readers')) {
  const obs = fixture('observations'),
    proposals = fixture('proposals')
  same(obs.policy, checkProtocol(), 'Changed policy or cases')
  same(obs.proposals, hash(proposals), 'Changed proposals')
  same(data.length, 8, 'Need all readers')
  const packets = data.map(({ rows, images }) => ({ rows, images }))
  same(hash({ packets, obs }), allocation, 'Changed assignment or images')
  const answers = data.map(scoreReader)
  same(hash(data), archive, 'Changed replies')
  const all = answers.flat()
  const perCase = {}
  for (const [i, b] of cases.entries()) {
    const { ledger, candidates } = obs.records[b.id]
    for (const block of [answers.slice(0, 4), answers.slice(4)]) {
      same(
        sorted(
          block
            .flat()
            .filter((r) => r.id === b.id)
            .map((r) => r.arm),
        ),
        sorted(protocol.arms),
        'Unbalanced trial',
      )
    }
    const counts = byArm(all.filter((r) => r.id === b.id))
    const gains = ledger.steps.map(({ role, key, delta }, j) => {
      const before = j === 0 ? counts.original : counts.first,
        after = j === 0 ? counts.first : counts.full
      return {
        role,
        key,
        predicted: delta,
        direct: (after.direct - before.direct) / after.reads,
        onTarget: (after[key] - before[key]) / after.reads,
        fewerLookups: before.lookups - after.lookups,
      }
    })
    const edits = Object.fromEntries(
      protocol.arms.map((arm) => [arm, candidates[arm].ops?.length ?? 0]),
    )
    same(edits.full, proposals[i].full.changes.length, 'Incomplete revision')
    perCase[b.id] = { control: b.control, counts, gains, edits }
  }
  const totals = byArm(all)
  const edits = Object.fromEntries(
    protocol.arms.map((a) => [a, total(Object.values(perCase).map((r) => r.edits[a]))]),
  )
  const controls = Object.fromEntries(
    protocol.arms.map((a) => [
      a,
      Object.values(perCase).filter((r) => r.control && r.edits[a] > 0).length,
    ]),
  )
  const steps = Object.values(perCase).flatMap((r) => r.gains)
  const revised = byArm(all.filter((r) => !perCase[r.id].control))
  return {
    totals,
    revised,
    edits,
    controls,
    additional: {
      predicted: total(steps.map((g) => g.predicted)),
      observed: total(steps.map((g) => g.direct)),
    },
    perCase,
  }
}
