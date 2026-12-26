import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { read, need, same } from './study-evidence.mjs'
const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/' + name + '.json', import.meta.url))
const baseline = fixture('ai-plan').pages
const combined = fixture('combination-observations').records
const first = '7bea78aafe0ebc3b8f1b05528182d9e0173f34075704a30b70a9e7445c3c2104'
const second = '247b8e96101a72536f2d9c3199073ca5dfcc6947c87f1aade6da3fef333e02ec'
const continuity = fixture('continuity-observations').records
function images([id, sides]) {
  const pages = (a) =>
    a === 'F'
      ? continuity[id].pages
      : a === 'D'
        ? combined[id].composedPages
        : a === 'E'
          ? combined[id].pages
          : baseline[id][a]
  return [0, 1, 2].flatMap((i) => [...sides].map((a) => pages(a)[i]))
}
function count(rows, field, pair) {
  const votes = Object.fromEntries(
    [...pair, 'T'].map((a) => [a, rows.filter((r) => r[field] === a).length]),
  )
  return { votes, winner: [...pair].find((a) => votes[a] >= 4) ?? 'none' }
}
export function scoreCombination(data = fixture('combination-ballots')) {
  return score(data, first, ['AD', 'CD', 'DE'])
}
export function scoreContinuity(data = fixture('continuity-ballots')) {
  return score(data, second, ['AF', 'CF', 'EF'])
}
function score({ roles, prompt, rule, records }, frozen, comparisons) {
  const packets = records.map(({ reader, rows }) => ({ reader, rows, pngs: rows.flatMap(images) }))
  same(hash({ roles, prompt, rule, packets }), frozen, 'Changed allocation or source pages')
  const votes = []
  for (const { reader, rows, answers, digest } of records) {
    need(Array.isArray(answers) && answers.length === 6, 'Incomplete comparison')
    same(hash({ reader, rows, answers }), digest, 'Changed ballot')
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
      const decode = (x) => (x === 'T' ? 'T' : sides[x === 'L' ? 0 : 1])
      votes.push({
        id,
        reader,
        sides,
        beauty: decode(row[1]),
        use: decode(row[2]),
        page: row[3],
        reason: row[4],
      })
    })
  }
  const results = {}
  for (const id of Object.keys(combined)) {
    const topic = votes.filter((v) => v.id === id)
    const rows = (pair) => topic.filter((v) => v.sides === pair || v.sides === pair[1] + pair[0])
    const result = {}
    for (const pair of comparisons) {
      const sample = rows(pair)
      need(
        sample.length === 6 && sample.filter((v) => v.sides === pair).length === 3,
        'Unbalanced pair',
      )
      result[pair] = { beauty: count(sample, 'beauty', pair), use: count(sample, 'use', pair) }
    }
    const visual = rows(comparisons[0]).filter((v) => v.beauty !== 'A')
    const practical = rows(comparisons[1]).filter((v) => v.use !== 'C')
    const joint = visual.filter((v) => practical.some((u) => u.reader === v.reader)).length
    result.retention = {
      visual: visual.length,
      practical: practical.length,
      joint,
      passed: visual.length >= 4 && practical.length >= 4,
    }
    results[id] = result
  }
  return { frozen, results, votes }
}
