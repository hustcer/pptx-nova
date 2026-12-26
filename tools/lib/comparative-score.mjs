import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { need, same } from './study-evidence.mjs'
import { fixture, freeze, cases, packets } from './comparative-run.mjs'
import { judge, protocol } from './comparative-study.mjs'

const observationDigest = 'a5f0a433feed0f083c08ff059a366693c1ed242904337d35216da6df79859018'
const replyDigest = 'f98e56fdafb83dcd249a01e5867cca9927779fc0335df6ef0a218b99a20d59fc'

export function checkObservations(obs) {
  same(freeze(), obs.setup, 'Changed experiment')
  same(hash(obs), observationDigest, 'Changed rendering')
  for (const b of cases) {
    const versions = obs.records[b.id]
    same(
      Object.keys(versions).sort(),
      b.control ? [b.control] : [...protocol.arms].sort(),
      'Unexpected versions',
    )
    if (b.control) continue
    const { value, claim, pair } = versions
    same(new Set([value, claim, pair].map((v) => v.pages[2])).size, 3, 'Duplicate closing')
    for (const v of [claim, pair]) {
      same(v.source, value.deck, 'Wrong baseline')
      same(v.pages.slice(0, 2), value.pages.slice(0, 2), 'Page drift')
      same(
        v.targets.map((t) => [t.slide, t.name]),
        [[2, 'S2_Quote']],
        'Changed scope',
      )
      same(Object.keys(v.pixels), ['3'], 'Unexpected render change')
    }
  }
}
export function evaluateResponses(responses) {
  same(responses.length, packets.length, 'Incomplete panel')
  return responses.flatMap(({ reader, answers }, i) => {
    same(reader, i + 1, 'Reordered reader')
    same(answers.length, packets[i].length, 'Missing answers')
    return packets[i].map(([id, arm], j) => {
      const b = cases.find((c) => c.id === id)
      const row = answers[j]
      return { reader, id, arm, answer: row.slice(1), ...judge(b, arm, row, j + 1) }
    })
  })
}
function count(rows) {
  need(rows.length, 'No votes')
  const tally = (key) => rows.filter((r) => r[key]).length
  return {
    n: rows.length,
    choice: tally('choice'),
    category: tally('category'),
    verified: tally('verified'),
    overclaim: tally('overclaim'),
    invented: tally('invented'),
    exact: tally('exact'),
  }
}
export function scoreComparisons(responses = fixture('responses')) {
  const obs = fixture('observations')
  checkObservations(obs)
  const votes = evaluateResponses(responses)
  same(hash(responses), replyDigest, 'Changed answers')
  const summary = Object.fromEntries(
    [...protocol.arms, 'mismatch', 'conflict'].map((arm) => [
      arm,
      count(votes.filter((v) => v.arm === arm)),
    ]),
  )
  const perCase = Object.fromEntries(
    cases.map((b) => [
      b.id,
      Object.fromEntries(
        (b.control ? [b.control] : protocol.arms).map((arm) => [
          arm,
          count(votes.filter((v) => v.id === b.id && v.arm === arm)),
        ]),
      ),
    ]),
  )
  return { summary, perCase, votes }
}
