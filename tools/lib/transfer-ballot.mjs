import { score, validateBriefs } from './design-ballot.mjs'
import { need, same } from './study-evidence.mjs'

// Freeze an objective per-topic outcome separately from preference. There
// are two first exposures per arm; only compare speed on perfect ties.
export function transferScore(tasks, assignments, ballots) {
  validateBriefs(tasks)
  const result = score(tasks, assignments, ballots)
  const { comprehensionThreshold: legacyPreferenceAndSpeed, ...report } = result
  let wins = 0
  for (const row of report.reports) {
    const times = (arm) => {
      const group = row.answers.filter((a) => a.arm === arm)
      same(group.length, 2, 'Unbalanced exposure')
      return group.filter((a) => a.correct).map((a) => a.ms)
    }
    const a = times('A'),
      c = times('C')
    const advantage = c.length - a.length || (a.length === 2 ? a[0] + a[1] - c[0] - c[1] : 0)
    row.understanding = advantage > 0 ? 'C' : advantage < 0 ? 'A' : 'tie'
    if (advantage > 0) wins++
  }
  const { A, C } = report.totals
  return {
    ...report,
    legacyPreferenceAndSpeed,
    understandingWins: wins,
    understandingThreshold:
      wins >= 8 &&
      C.accuracy >= A.accuracy &&
      A.correctMedianMs !== null &&
      C.correctMedianMs !== null &&
      C.correctMedianMs < A.correctMedianMs,
    promotionApproved: false,
  }
}

export function verifyReview(tasks, review, hash) {
  same(review.batch, hash, 'Wrong review batch')
  same(Object.keys(review.notes).sort(), tasks.map((t) => t.id).sort(), 'Missing topic review')
  for (const { id } of tasks) {
    const row = review.notes[id]
    need(
      row.facts === true &&
        row.copy === true &&
        row.conditions === true &&
        row.assets === true &&
        typeof row.observation === 'string' &&
        row.observation.trim(),
      'Review incomplete: ' + id,
    )
  }
}
