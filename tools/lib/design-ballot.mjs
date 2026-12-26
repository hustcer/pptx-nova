import { randomInt, randomUUID } from 'node:crypto'
import { need, same } from './study-evidence.mjs'

export function validateBriefs(tasks) {
  const ids = new Set()
  for (const t of tasks) {
    need(/^[a-z][a-z-]+$/.test(t.id) && !ids.has(t.id), 'Duplicate or invalid brief')
    ids.add(t.id)
    need(
      ['zh', 'en', 'mixed'].includes(t.language) &&
        ['development', 'holdout'].includes(t.split) &&
        Number.isSafeInteger(t.pages) &&
        t.pages >= 2 &&
        Array.isArray(t.assets) &&
        t.required.length > 0 &&
        t.distractors.length === 3 &&
        new Set([t.answer, ...t.distractors]).size === 4 &&
        [t.brief, t.audience, t.answer, t.question, ...t.required, ...t.distractors].every(
          (s) => typeof s === 'string' && s.trim(),
        ),
      'Incomplete brief ' + t.id,
    )
  }
  need(ids.size === 12, 'Expected twelve briefs')
  for (const c of ['business', 'mechanism', 'product', 'text']) {
    const group = tasks.filter((t) => t.category === c)
    need(
      group.length === 3 && group.filter((t) => t.split === 'holdout').length === 1,
      'Bad split for ' + c,
    )
  }
}
function shuffle(items) {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}
export function schedule(tasks) {
  const order = shuffle(tasks)
  const arms = shuffle(['A', 'B', 'C'])
  const offsets = shuffle(order.map((_, i) => i % 3))
  // Balance A's side both within each contrast and in the first and second rounds.
  // Columns: C first, A on the right against B, A on the right against C.
  const positions = order.map(() => shuffle(['000', '111', '010', '101', '001', '110']))
  return Array.from({ length: 6 }, (_, reader) => {
    const single = [],
      pairs = []
    for (let i = 0; i < order.length; i++) {
      const t = order[(i + reader) % order.length],
        index = order.indexOf(t)
      const options = shuffle([t.answer, ...t.distractors])
      single.push({
        id: t.id,
        arm: arms[(offsets[index] + reader) % 3],
        options,
        answer: options.indexOf(t.answer),
      })
      const [reverse, B, C] = positions[index][reader]
      for (const arm of reverse === '1' ? ['C', 'B'] : ['B', 'C']) {
        const sides = (arm === 'B' ? B : C) === '1' ? [arm, 'A'] : ['A', arm]
        pairs.push({ id: t.id, arm, sides })
      }
    }
    return { token: randomUUID(), single, pairs }
  })
}
const median = (values) => {
  if (!values.length) return null
  const a = values.slice().sort((a, b) => a - b)
  return (a[Math.floor((a.length - 1) / 2)] + a[Math.floor(a.length / 2)]) / 2
}
export function score(tasks, assignments, ballots) {
  need(
    assignments.length === 6 &&
      ballots.length === 6 &&
      new Set(ballots.map((b) => b.token)).size === 6,
    'Need six distinct completed ballots',
  )
  const reports = tasks.map(({ id, category, pages }) => {
    const answers = [],
      votes = []
    for (const { token, single, pairs } of assignments) {
      const b = ballots.find((r) => r.token === token)
      need(
        b && b.single.length === single.length && b.pairs.length === pairs.length,
        'Missing or incomplete ballot',
      )
      const i = single.findIndex((s) => s.id === id),
        q = single[i],
        a = b.single[i]
      need(
        Number.isInteger(a.choice) &&
          a.choice >= 0 &&
          a.choice < 4 &&
          Number.isSafeInteger(a.ms) &&
          a.ms > 0,
        'Invalid answer or clock',
      )
      answers.push({ arm: q.arm, correct: a.choice === q.answer, ms: a.ms })
      pairs.forEach(({ id: key, arm, sides }, j) => {
        if (key !== id) return
        const r = b.pairs[j]
        need(
          [r.beauty, r.preference].every((x) => [0, 1, 2].includes(x)) &&
            Number.isInteger(r.page) &&
            r.page > 0 &&
            r.page <= pages &&
            typeof r.reason === 'string' &&
            r.reason.trim(),
          'Missing page-specific judgment',
        )
        votes.push({
          arm,
          beauty: sides[r.beauty] ?? 'tie',
          preference: sides[r.preference] ?? 'tie',
          page: r.page,
          reason: r.reason,
        })
      })
    }
    const majority = (arm, key) => {
      const rows = votes.filter((v) => v.arm === arm)
      same(rows.length, 6, 'Incomplete comparison')
      return [arm, 'A'].find((x) => rows.filter((v) => v[key] === x).length > 3) ?? 'tie'
    }
    return {
      id,
      category,
      answers,
      votes,
      visual: majority('B', 'beauty'),
      overall: majority('C', 'preference'),
      visualC: majority('C', 'beauty'),
      overallB: majority('B', 'preference'),
    }
  })
  function summary(rows) {
    const answers = rows.flatMap((r) => r.answers)
    const stats = (arm) => {
      const all = answers.filter((a) => a.arm === arm),
        right = all.filter((a) => a.correct)
      return {
        n: all.length,
        accuracy: right.length / all.length,
        correctMedianMs: median(right.map((a) => a.ms)),
      }
    }
    return {
      cases: rows.length,
      visualWins: rows.filter((r) => r.visual === 'B').length,
      overallWins: rows.filter((r) => r.overall === 'C').length,
      A: stats('A'),
      B: stats('B'),
      C: stats('C'),
    }
  }
  const byCategory = Object.fromEntries(
    [...new Set(tasks.map((t) => t.category))].map((c) => [
      c,
      summary(reports.filter((r) => r.category === c)),
    ]),
  )
  const totals = summary(reports)
  const { A, C } = totals
  const full = tasks.length === 12
  if (full) validateBriefs(tasks)
  return {
    full,
    totals,
    byCategory,
    visualThreshold:
      full && totals.visualWins >= 8 && Object.values(byCategory).every((c) => c.visualWins > 0),
    comprehensionThreshold:
      full &&
      totals.overallWins >= 8 &&
      C.accuracy >= A.accuracy &&
      C.correctMedianMs !== null &&
      A.correctMedianMs !== null &&
      C.correctMedianMs < A.correctMedianMs,
    reports,
  }
}
