import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { need, read, save, same, evidence } from './study-evidence.mjs'
import { studyRunner } from './study-runner.mjs'
import { runtime, applyScoped, verifyTextEdits } from './study-edits.mjs'
import { buildInput, transferPlan } from './transfer-study.mjs'
import { planGains, protocol } from './decision-study.mjs'
export const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/decision-' + name + '.json', import.meta.url))
export const cases = fixture('cases')
const frozen = {
  'decision-study': '93b71e7fab6e1ffe7654f293512712061b101cbbff431e2f15935824a7699bcb',
  'transfer-study': '9bdb882e32a86e70a869ab550b36bd645f66343c664b22b662e440afb8a58811',
}
export function checkProtocol() {
  for (const [name, digest] of Object.entries(frozen))
    same(fileSha256(new URL('./' + name + '.mjs', import.meta.url)), digest, 'Changed study policy')
  return hash({ cases, protocol, frozen })
}
export function prepareCases(root) {
  runtime()
  mkdirSync(root)
  for (const b of cases) {
    const dir = join(root, b.id)
    mkdirSync(dir)
    const { source, plan } = buildInput(b, 'A')
    studyRunner(dir).create('A', source, plan)
    evidence(join(dir, 'A'))
  }
}
function checkedProposal(original, full) {
  const source = original.slides[1].shapes.map((s) => s.textPreview).filter(Boolean)
  const ledger = planGains(full, source)
  const plan = transferPlan(original, full)
  const normalize = (text) => text.trim().replace(/\s+/gu, ' ').toLowerCase()
  const { open, proof } = full.checks
  need(normalize(open.question) !== normalize(proof.question), 'Duplicate decision question')
  const answers = new Set()
  for (const { expected } of plan.targets) {
    const answer = normalize(expected.afterText)
    need(
      expected.changeCategories.includes('text') &&
        answer !== normalize(expected.beforeText) &&
        !answers.has(answer),
      'No additional answer',
    )
    answers.add(answer)
  }
  return { ledger, plan }
}
export function auditDecision(original, full) {
  const { ledger, plan } = checkedProposal(original, full)
  return {
    checks: full.checks,
    ...ledger,
    steps: ledger.steps.map((step, i) => ({
      ...step,
      reason: full.changes[i].reason,
      change: plan.targets[i].expected,
    })),
    stop: full.assessment,
  }
}
export function proposalsFor(original, local, full) {
  const { ledger, plan: complete } = checkedProposal(original, full)
  const first = { ...full, changes: full.changes.slice(0, 1) }
  const plans = {}
  for (const [name, p] of Object.entries({ local, first, full })) {
    const plan = name === 'full' ? complete : transferPlan(original, p)
    // A size-only edit emits no text delta. Keep sourceText and the full native readback.
    for (const target of plan.targets) {
      const { changeCategories } = target.expected
      if (!changeCategories.includes('text')) target.expected = { changeCategories }
    }
    plans[name] = plan
  }
  return { ledger, plans }
}
export function runDecisions(root, out) {
  const identity = runtime(),
    policy = checkProtocol(),
    records = {},
    proposals = fixture('proposals')
  same(proposals.length, cases.length, 'Missing proposals')
  mkdirSync(out)
  for (const [i, b] of cases.entries()) {
    const dir = join(root, b.id, 'A'),
      source = join(dir, 'candidate.pptx')
    const original = read(join(dir, 'design-inspect.json'))
    const { pages, pptx: deck } = evidence(dir)
    const { local, full } = proposals[i]
    same(
      [proposals[i].id, local.number, full.number, proposals[i].pages],
      [b.id, i + 1, i + 1, pages],
      'Unbound proposals',
    )
    const { ledger, plans } = proposalsFor(original, local, full)
    const candidates = { original: { deck, pages } }
    const target = join(out, b.id)
    mkdirSync(target)
    const reuse = new Map()
    for (const [arm, plan] of Object.entries(plans)) {
      const key = hash(plan.patch)
      if (!plan.targets.length) {
        candidates[arm] = { ...candidates.original, reuse: 'original' }
        continue
      }
      if (reuse.has(key)) {
        const other = reuse.get(key)
        candidates[arm] = { ...candidates[other], reuse: other }
        continue
      }
      const path = join(target, arm)
      mkdirSync(path)
      const run = applyScoped(path, source, deck, plan.pages, (inspect) => {
        same(inspect.slides, original.slides, 'Native source drift')
        return plan
      })
      const edited = verifyTextEdits({
        dir: path,
        source,
        parent: candidates.original,
        pages: plan.pages,
        plan,
        run,
      })
      candidates[arm] = { ...edited, ops: plan.patch.ops }
      reuse.set(key, arm)
    }
    records[b.id] = { ledger, candidates }
    console.log(b.id, ledger.before, ledger.steps.length)
  }
  const result = { identity, policy, proposals: hash(proposals), records }
  save(join(out, 'results.json'), result)
  return result
}
