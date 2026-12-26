// Replay the frozen M3.4-A experiment. No human ballot, timing or promotion fields.
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { need, pagePath, read, same } from './study-evidence.mjs'

const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/' + name + '.json', import.meta.url))
const plan = fixture('ai-plan')
const formal = fixture('formal-observations')
const tasks = fixture('briefs')
const arms = ['A', 'B', 'C']
const contrasts = ['B', 'C']
const dimensions = ['beauty', 'preference']
export const planId = '38662aed6c9557b311ef0c8d6070cc7c79eb33d53d3640cff43e88ad092f722e'
same(hash(plan), planId, 'AI review plan changed')
same(plan.batch, formal.batch, 'Changed formal batch')
same(hash(tasks), formal.method.briefs, 'Changed questions')

export function verifyPages(root) {
  let count = 0
  for (const { id, pages } of tasks)
    for (const arm of arms) {
      const dir = join(root, id, arm)
      same(fileSha256(join(dir, 'candidate.pptx')), formal.topics[id].arms[arm], 'Changed deck')
      same(
        Array.from({ length: pages }, (_, i) => fileSha256(join(dir, pagePath(i + 1)))),
        plan.pages[id][arm],
        'Changed pages',
      )
      count += pages
    }
  return count
}

const valid = (x, max) => Number.isInteger(x) && x >= 1 && x <= max
function check(row, i, pages, pair) {
  need(
    Array.isArray(row) && row.length === (pair ? 6 : 4) && row[0] === i + 1,
    'Missing or reordered response',
  )
  const reason = row.at(-1)
  need(
    typeof reason === 'string' && reason.trim().length > 0 && valid(row[pair ? 3 : 2], pages),
    'Missing page evidence',
  )
  if (pair)
    need(
      row.slice(1, 3).every((x) => ['L', 'R', 'T'].includes(x)) && valid(row[4], 3),
      'Invalid comparison',
    )
  else need(valid(row[1], 4), 'Invalid answer')
}

function tally(choices, labels) {
  return Object.fromEntries(labels.map((k) => [k, choices.filter((x) => x === k).length]))
}

function verdict(rows, arm, key) {
  const votes = tally(
    rows.map((v) => v[key]),
    ['A', arm, 'T'],
  )
  return { votes, winner: votes.A >= 4 ? 'A' : votes[arm] >= 4 ? arm : 'none' }
}

export function scoreAI(data) {
  need(data.kind === 'm34-ai-v1' && data.plan === planId, 'Wrong ballot type or plan')
  const { readers } = data
  need(
    Array.isArray(readers) &&
      readers.length === 6 &&
      new Set(readers.map((r) => r.reader)).size === 6,
    'Expected six readers',
  )
  const answers = [],
    votes = [],
    controls = []
  const pages = (id) => plan.pages[id].A.length
  for (const [n, { single, pairs }] of plan.assignments.entries()) {
    const reader = n + 1
    const response = readers.find((r) => r.reader === reader)
    need(response?.single?.length === 12 && response.pairs?.length === 30, 'Incomplete AI review')
    same(
      hash({ reader, single: response.single, pairs: response.pairs }),
      response.digest,
      'Changed reader record',
    )
    single.forEach(({ id, arm, options }, i) => {
      const row = response.single[i]
      check(row, i, pages(id), false)
      const [, choice, page, reason] = row
      answers.push({ reader, id, arm, correct: options[choice - 1] === 0, page, reason })
    })
    const records = pairs.map(({ id, sides, type }, i) => {
      const row = response.pairs[i]
      check(row, i, pages(id), true)
      const [, visual, use, page, confidence, reason] = row
      const decode = (x) => (x === 'T' ? 'T' : sides[x === 'L' ? 0 : 1])
      return {
        reader,
        id,
        type,
        round: i + 1,
        sides,
        beauty: decode(visual),
        preference: decode(use),
        page,
        confidence,
        reason,
      }
    })
    for (const v of records) {
      if (v.type === 'main') votes.push(v)
      else {
        const ref =
          v.type === 'same'
            ? null
            : records.find(
                (r) =>
                  r.id === v.id &&
                  r.type === 'main' &&
                  r.sides[0] === v.sides[1] &&
                  r.sides[1] === v.sides[0],
              )
        const match = Object.fromEntries(
          dimensions.map((k) => [k, v[k] === (ref === null ? 'T' : ref[k])]),
        )
        controls.push({ ...v, original: ref?.round, match })
      }
    }
  }
  const cases = tasks.map(({ id, category, split }) => {
    const byArm = Object.fromEntries(
      contrasts.map((arm) => {
        const rows = votes.filter((v) => v.id === id && v.sides.includes(arm))
        return [arm, Object.fromEntries(dimensions.map((k) => [k, verdict(rows, arm, k)]))]
      }),
    )
    return { id, category, split, ...byArm }
  })
  function summarize(group) {
    const correct = Object.fromEntries(
      arms.map((a) => [
        a,
        answers.filter((r) => group.some((t) => t.id === r.id) && r.arm === a && r.correct).length,
      ]),
    )
    const summary = { cases: group.length, answersPerArm: group.length * 2, correct }
    for (const arm of contrasts)
      summary[arm] = Object.fromEntries(
        dimensions.map((k) => [
          k,
          tally(
            group.map((t) => t[arm][k].winner),
            ['A', arm, 'none'],
          ),
        ]),
      )
    return summary
  }
  function agreement(type) {
    const rows = controls.filter((c) => c.type === type)
    return {
      n: rows.length,
      ...Object.fromEntries(dimensions.map((k) => [k, rows.filter((r) => r.match[k]).length])),
    }
  }
  const identical = agreement('same'),
    mirror = agreement('mirror')
  const position = Object.fromEntries(
    dimensions.map((k) => [
      k,
      tally(
        votes.map((v) => (v[k] === 'T' ? 'T' : v[k] === v.sides[0] ? 'L' : 'R')),
        ['L', 'R', 'T'],
      ),
    ]),
  )
  const consistencyPassed = dimensions.every(
    (k) => identical[k] === identical.n && mirror[k] >= mirror.n * 0.9,
  )
  // Diagnostics only. A first-page citation does not measure reading time.
  const diagnostics = {
    firstPage: tally(
      answers.filter((v) => v.page === 1).map((v) => v.arm),
      arms,
    ),
    splitDecisions: votes.filter((v) => v.beauty !== v.preference).length,
    // A layout change on another page can still affect this page's reading.
    unchangedCitations: votes
      .filter(
        ({ id, page, sides: [a, b] }) =>
          plan.pages[id][a][page - 1] === plan.pages[id][b][page - 1],
      )
      .map(({ reader, round, id, page }) => ({ reader, round, id, page })),
  }
  const groups = [...new Set(tasks.flatMap((t) => [t.category, t.split]))]
  const byGroup = Object.fromEntries(
    groups.map((g) => [g, summarize(cases.filter((r) => r.category === g || r.split === g))]),
  )
  return {
    kind: data.kind,
    plan: planId,
    batch: plan.batch,
    totals: summarize(cases),
    identical,
    mirror,
    position,
    consistencyPassed,
    diagnostics,
    byGroup,
    cases,
    answers,
    votes,
    controls,
  }
}
