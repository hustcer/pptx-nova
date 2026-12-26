import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { formalPlan } from './design-wave.mjs'
import { read, save, same, need, evidence } from './study-evidence.mjs'
import { studyRunner } from './study-runner.mjs'
import { runtime } from './study-edits.mjs'
import { scoreAI } from './design-ai-review.mjs'
import { verifyProductTitle } from '../../pptx-nova/scripts/lib/create/product-study.mjs'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'

const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/' + name + '.json', import.meta.url))
const formal = fixture('formal-observations')
const inputs = fixture('holdout-copy')
const frozenPages = fixture('ai-plan').pages
const votes = scoreAI(fixture('ai-ballots'))
const specs = {
  lamp: {
    page: 3,
    fields: ['quoteMark', 'quote', 'attribution'],
    names: ['S2_QuoteMark', 'S2_Quote', 'S2_Attribution'],
  },
  bookings: { page: 1, fields: ['subtitle'], names: ['S0_Description'] },
}
export const topics = Object.keys(specs)
export function combine(id) {
  need(topics.includes(id), 'Unknown study')
  const { page, fields, names } = specs[id]
  const choice = votes.cases.find((t) => t.id === id).C
  need(choice.beauty.winner === 'A' && choice.preference.winner === 'C', 'No split mandate')
  const base = formalPlan(id, 'A', inputs)
  const other = formalPlan(id, 'C', inputs)
  same(base.source, other.source, 'Different brief')
  const { content, lock } = base.plan
  const slide = content.slides[page - 1]
  for (const key of fields) slide.data[key] = other.plan.content.slides[page - 1].data[key]
  Object.assign(lock.slides[page - 1], {
    title: slide.data.title ?? slide.data.quote,
    purpose: slide.data.subtitle ?? slide.data.attribution,
  })
  lock.designStudy = { topic: id, name: 'D', stage: 'trial' }
  return {
    ...base,
    decision: {
      id,
      page,
      fields,
      names,
      choice,
      parents: formal.topics[id].arms,
      review: votes.plan,
    },
  }
}

// A owns layout and formatting. Only the designated runs inherit C's text.
export function verifyComposition({ page, names }, native) {
  for (const [i, s] of native.A.entries()) {
    if (i !== page - 1) {
      same(native.D[i], s, 'Native page drift')
      continue
    }
    const expected = structuredClone(s.shapes)
    for (const name of names) {
      const shape = expected.find((t) => t.name === name)
      const donor = native.C[i].shapes.find((t) => t.name === name)
      need(
        shape?.fontFacts.length === 1 &&
          donor?.fontFacts.length === 1 &&
          shape.textPreview !== donor.textPreview,
        'Missing composition target',
      )
      shape.textPreview = donor.textPreview
      shape.fontFacts[0].text = donor.fontFacts[0].text
    }
    same(native.D[i].shapes, expected, 'Unexpected composition objects')
  }
}

export function compose(root) {
  const identity = runtime()
  mkdirSync(root)
  const records = {}
  for (const id of topics) {
    const dir = join(root, id)
    mkdirSync(dir)
    const runner = studyRunner(dir)
    const { source, plan, decision } = combine(id)
    save(join(dir, 'decision.json'), decision)
    const pages = {},
      native = {},
      decks = {}
    for (const arm of ['A', 'C', 'D']) {
      const build = arm === 'D' ? { source, plan } : formalPlan(id, arm, inputs)
      if (arm !== 'D')
        build.plan.lock.designStudy = { topic: id, name: arm, stage: 'trial', batch: formal.batch }
      runner.create(arm, build.source, build.plan)
      const out = join(dir, arm),
        record = evidence(out)
      if (arm !== 'D') {
        same(record.pptx, decision.parents[arm], 'Parent deck drift')
        same(record.pages, frozenPages[id][arm], 'Parent render drift')
      }
      decks[arm] = record.pptx
      pages[arm] = record.pages
      if (id === 'bookings') {
        const report = read(join(out, 'design-readback.json'))
        need(report.status === 'pass' && report.checkedCharts === 2, 'Missing chart readback')
      }
      native[arm] = read(join(out, 'design-inspect.json')).slides
      if (id === 'lamp') verifyProductTitle(native[arm], plan.lock.productStudy)
    }
    const changed = pages.A.flatMap((h, i) => (h !== pages.D[i] ? [i + 1] : []))
    same(changed, [decision.page], 'Unexpected changed page')
    verifyComposition(decision, native)
    records[id] = { decision, pages, changed, objects: hash(native.D), deck: decks.D }
    console.log(id, changed)
  }
  save(join(root, 'composition.json'), { identity, records })
}
