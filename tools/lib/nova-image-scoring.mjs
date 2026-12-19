import { ensure, required, hash } from '../../pptx-nova/scripts/lib/images/common.mjs'

export const weights = {
  relevance: 20,
  consistency: 20,
  composition: 20,
  imageQuality: 15,
  rhythm: 10,
  editability: 15,
}
export const sides = ['nova', 'master']
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
function percentile(values, fraction) {
  return values.length
    ? values.toSorted((a, b) => a - b)[Math.ceil(values.length * fraction) - 1]
    : null
}

// Resample topics as clusters, retaining all three runs within each sampled topic.
export function interval(means, seed) {
  let s = seed
  const sample = () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0
    return means[Math.floor((s / 2 ** 32) * means.length)]
  }
  const draws = Array.from({ length: 10000 }, () => mean(means.map(sample)))
  return [percentile(draws, 0.025), percentile(draws, 0.975)]
}
function summary(rows) {
  return {
    wins: rows.filter((r) => r.result === 'win').length,
    losses: rows.filter((r) => r.result === 'loss').length,
    ties: rows.filter((r) => r.result === 'tie').length,
    difference: mean(rows.map((r) => r.difference)),
  }
}
function resources(rows, stage) {
  const attempts = rows.map((row) => row[stage]).filter(Boolean)
  const sum = (key) => attempts.reduce((n, r) => n + (r[key] ?? 0), 0)
  const times = attempts.map((r) => r.seconds)
  const unknown = attempts.filter((r) => r.costUSD === null).length
  const adopted = sum('adopted')
  return {
    attempted: attempts.length,
    delivered: attempts.filter((r) => r.delivered).length,
    requests: sum('requests'),
    redraws: sum('redraws'),
    interventions: sum('interventions'),
    knownCostUSD: sum('costUSD'),
    unknownCosts: unknown,
    adopted,
    costPerAdoption: unknown || !adopted ? null : sum('costUSD') / adopted,
    seconds: { p50: percentile(times, 0.5), p95: percentile(times, 0.95) },
  }
}
function vote(entry, side) {
  if (!side.initial.delivered) {
    ensure(entry === null, 'Do not grade a missing delivery')
    return 0
  }
  required(entry.notes, 'Review notes')
  ensure(entry.inspectedEditable === true, 'Inspect the editable deck')
  if (side.edit?.delivered)
    ensure(typeof entry.editMatches === 'boolean', 'Review the requested change')
  return Object.entries(weights).reduce((score, [key, w]) => {
    const n = entry.scores[key]
    ensure(Number.isFinite(n) && n >= 0 && n <= 5, 'Invalid score: ' + key)
    return score + (n * w) / 5
  }, 0)
}

export function summarize(pack, ballots) {
  const { pairs, protocol } = pack
  ensure(ballots.length >= 3, 'At least three reviewers')
  const reviewers = new Set(),
    binding = hash(pack)
  for (const b of ballots) {
    const id = required(b.reviewer, 'Reviewer').trim().toLowerCase()
    ensure(
      !reviewers.has(id) && b.pack === binding && b.pairs.length === pairs.length,
      'Duplicate reviewer or stale ballot',
    )
    reviewers.add(id)
  }
  const rows = pairs.map((pair, i) => {
    const row = { id: pair.id, topic: pair.topic }
    for (const side of sides) {
      const evidence = pair[side]
      const votes = ballots.map((b) => {
        const item = b.pairs[i]
        ensure(item.id === pair.id, 'Misaligned pair')
        return item[pair.A === side ? 'A' : 'B']
      })
      const score = mean(votes.map((v) => vote(v, evidence)))
      const dimensions = Object.fromEntries(
        Object.keys(weights).map((k) => [k, mean(votes.map((v) => v?.scores[k] ?? 0))]),
      )
      const edited =
        !!evidence.change?.passed &&
        votes.filter((v) => v?.editMatches === true).length > votes.length / 2
      row[side] = {
        score,
        dimensions,
        edited,
        change: evidence.change,
        observations: votes.map((v) => v?.notes ?? null),
        failures: [
          evidence.initial.failure,
          evidence.edit?.failure,
          evidence.change && !evidence.change.passed && 'Scope or picture mismatch',
          evidence.change?.passed && !edited && 'Revision did not receive majority approval',
        ].filter(Boolean),
      }
    }
    const difference = Math.round((row.nova.score - row.master.score) * 1e9) / 1e9
    const n = pair.nova.initial.delivered,
      m = pair.master.initial.delivered
    const result =
      n !== m ? (n ? 'win' : 'loss') : difference > 2 ? 'win' : difference < -2 ? 'loss' : 'tie'
    return { ...row, difference, result }
  })
  const topics = [...new Set(rows.map((r) => r.topic))].map((topic) => ({
    topic,
    ...summary(rows.filter((r) => r.topic === topic)),
  }))
  ensure(
    topics.length === 10 &&
      rows.length === 30 &&
      topics.every((t) => t.wins + t.losses + t.ties === 3),
    'Incomplete topic matrix',
  )
  const overall = summary(rows)
  const positive = topics.filter((t) => t.difference > 0).length
  const metrics = Object.fromEntries(
    sides.map((side) => {
      const evidence = pairs.map((p) => p[side])
      return [
        side,
        {
          initial: resources(evidence, 'initial'),
          edit: resources(evidence, 'edit'),
          dimensions: Object.fromEntries(
            Object.keys(weights).map((k) => [k, mean(rows.map((row) => row[side].dimensions[k]))]),
          ),
          editSuccess: rows.filter((r) => r[side].edited).length,
          skippedEdits: evidence.filter((e) => !e.edit).length,
          changedOtherPages: evidence.reduce((n, e) => n + (e.change?.otherPages.length ?? 0), 0),
        },
      ]
    }),
  )
  const comparable = Object.values(metrics).every(
    (m) => !m.initial.unknownCosts && !m.edit.unknownCosts,
  )
  return {
    track: protocol.track,
    reviewers: [...reviewers],
    overall,
    topics,
    positive,
    seed: protocol.seed,
    interval95: interval(
      topics.map((t) => t.difference),
      protocol.seed,
    ),
    metrics,
    rows,
    numericGate:
      protocol.track === 'same-budget' &&
      comparable &&
      overall.wins >= 21 &&
      overall.difference >= 10 &&
      positive >= 7,
    requiresIndependentAudit: [
      'engineering gates',
      'billing and model parity',
      'anonymity and reviewer independence',
      'rights and factual accuracy',
    ],
  }
}
