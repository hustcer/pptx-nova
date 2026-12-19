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

const dimensionsOf = (fn) => Object.fromEntries(Object.keys(weights).map((k) => [k, fn(k)]))
const margin = (a, b) => Math.round((a - b) * 1e9) / 1e9
function verdict(n, m, difference) {
  if (n !== m) return n ? 'win' : 'loss'
  return difference > 2 ? 'win' : difference < -2 ? 'loss' : 'tie'
}
function panelSummary(pairs, rows, reviewers, differences) {
  const renders = pairs.flatMap((p) => {
    if (!sides.every((side) => p[side].initial.delivered && p[side].initial.deck)) return []
    return [hash(sides.map((side) => p[side].initial.deck.pages.map((page) => page.png)))]
  })
  return {
    renderedPairs: renders.length,
    distinctPairs: new Set(renders).size,
    unanimous: rows.filter((row) => new Set(row.votes).size === 1).length,
    opposed: rows
      .filter((row) => row.votes.includes('win') && row.votes.includes('loss'))
      .map((row) => row.id),
    reviewers: reviewers.map((id, i) => ({
      id,
      ...summary(rows.map((row, j) => ({ result: row.votes[i], difference: differences[j][i] }))),
    })),
    contributions: dimensionsOf((key) =>
      mean(
        rows.map(
          (row) => ((row.nova.dimensions[key] - row.master.dimensions[key]) * weights[key]) / 5,
        ),
      ),
    ),
  }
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
  const differences = []
  const rows = pairs.map((pair, i) => {
    const row = { id: pair.id, topic: pair.topic }
    const scores = {}
    for (const side of sides) {
      const evidence = pair[side]
      const votes = ballots.map((b) => {
        const item = b.pairs[i]
        ensure(item.id === pair.id, 'Misaligned pair')
        return item[pair.A === side ? 'A' : 'B']
      })
      scores[side] = votes.map((v) => vote(v, evidence))
      const score = mean(scores[side])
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
    const difference = margin(row.nova.score, row.master.score)
    const n = pair.nova.initial.delivered,
      m = pair.master.initial.delivered
    const deltas = scores.nova.map((score, j) => margin(score, scores.master[j]))
    differences.push(deltas)
    return {
      ...row,
      difference,
      result: verdict(n, m, difference),
      votes: deltas.map((d) => verdict(n, m, d)),
    }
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
    panel: panelSummary(pairs, rows, [...reviewers], differences),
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

// Keep the original experiment and its ballots immutable. Compare relative
// margins, since a second blind reading can also move the unchanged control.
export function retest(before, priorBallots, after, ballots) {
  const conditions = (p) => {
    const copy = { ...p.protocol }
    delete copy.novaCommit
    delete copy.novaTree
    return hash(copy)
  }
  ensure(
    before.protocol.track === 'same-images' && conditions(before) === conditions(after),
    'Retest requires the same fixed-image protocol',
  )
  const baseline = summarize(before, priorBallots),
    current = summarize(after, ballots)
  ensure(hash(before) !== hash(after), 'Expected a new blind packet')
  for (const [i, p] of before.pairs.entries()) {
    const q = after.pairs[i]
    ensure(p.id === q.id && p.topic === q.topic, 'Different paired samples')
    for (const stage of ['initial', 'edit']) {
      const a = p.master[stage],
        b = q.master[stage]
      ensure(
        a?.delivered &&
          b?.delivered &&
          a.deck &&
          b.deck &&
          hash(a.deck.pages) === hash(b.deck.pages),
        'Changed or missing control: ' + p.id,
      )
    }
  }
  const change = (side) =>
    mean(current.rows.map((row, i) => row[side].score - baseline.rows[i][side].score))
  const topics = current.topics.map((t, i) => ({
    topic: t.topic,
    difference: margin(t.difference, baseline.topics[i].difference),
  }))
  return {
    baseline: hash(before),
    ballots: priorBallots.map(hash),
    novaChange: change('nova'),
    controlDrift: change('master'),
    difference: margin(current.overall.difference, baseline.overall.difference),
    dimensions: dimensionsOf((k) =>
      margin(current.panel.contributions[k], baseline.panel.contributions[k]),
    ),
    topics,
    interval95: interval(
      topics.map((t) => t.difference),
      after.protocol.seed,
    ),
  }
}
