import { join } from 'node:path'
import { mkdirSync } from 'node:fs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { read, save, need, same } from './study-evidence.mjs'
import { runtime, applyScoped, verifyTextEdits } from './study-edits.mjs'
import { combine, topics } from './design-combine.mjs'
import { formalPlan } from './design-wave.mjs'
import { scoreCombination } from './combination-votes.mjs'

const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/' + name + '.json', import.meta.url))
const parents = fixture('combination-observations').records
const copy = fixture('holdout-copy')
// These checks describe literal evidence in native text, not semantic equivalence.
export function inspectCues(slides, rules) {
  const gaps = []
  for (const { page, name, required, minPt } of rules) {
    need(
      Number.isSafeInteger(page) &&
        page > 0 &&
        typeof name === 'string' &&
        name.trim() &&
        Array.isArray(required) &&
        required.length > 0 &&
        required.every((v) => typeof v === 'string' && v.trim()) &&
        Number.isFinite(minPt) &&
        minPt > 0,
      'Invalid cue rule',
    )
    const objects = slides[page - 1]?.shapes.filter((s) => s.name === name) ?? []
    if (objects.length !== 1) {
      gaps.push({ page, name, issue: 'unresolved', count: objects.length })
      continue
    }
    const runs = objects[0].fontFacts.filter((r) => r.scope === 'textRun' && r.text?.trim())
    const missing = required.filter(
      (s) => !runs.some((r) => r.text.toLowerCase().includes(s.toLowerCase())),
    )
    if (missing.length) gaps.push({ page, name, issue: 'missing', missing })
    if (runs.some((r) => !(r.font?.effectiveSizePt >= minPt)))
      gaps.push({ page, name, issue: 'small', minPt })
  }
  return gaps
}

function cues(id) {
  const slides = combine(id).plan.content.slides
  const donor = formalPlan(id, 'C', copy).plan.content.slides
  if (id === 'lamp') {
    const power = slides[0].data.subtitle.split('. ').at(-1)
    need(
      power === 'Cable power only.' &&
        donor[0].data.subtitle === 'Only the folded lamp fits a 20 cm shelf.',
      'Unverified decision or constraint',
    )
    return [
      {
        slide: 0,
        name: 'S0_Description',
        from: slides[0].data.subtitle,
        to: 'Fold to fit a 20 cm shelf. ' + power,
      },
    ]
  }
  need(id === 'bookings', 'Unknown decision')
  const changes = [
    [1, 'Title', 'title'],
    [2, 'Quote', 'quote'],
    [2, 'Attribution', 'attribution'],
  ]
  return changes.map(([slide, role, key]) => {
    const text = (rows) =>
      role === 'Attribution' ? rows[slide].data[key].toUpperCase() : rows[slide].data[key]
    return {
      slide,
      name: 'S' + slide + '_' + role,
      from: text(slides),
      to: text(donor),
      ...(role === 'Attribution' ? { pt: 15 } : {}),
    }
  })
}

// Reviewers identify the missing decision; only approved content fields can supply it.
export function continuityPlan(id, original) {
  const targets = [],
    ops = [],
    expected = structuredClone(original.slides.map((s) => s.shapes))
  const request =
    id === 'lamp'
      ? '封面同时交代收纳条件与供电限制'
      : '图题说明排序变化，结尾解释基数并按区成对列出数值'
  for (const { slide, name, from, to, pt } of cues(id)) {
    const matches = expected[slide].filter((s) => s.name === name)
    const t = matches[0],
      r = t?.fontFacts?.[0]
    need(
      matches.length === 1 &&
        t.shapeType === 'textBox' &&
        t.fontFacts.length === 1 &&
        r.scope === 'textRun' &&
        r.paragraph === 0 &&
        r.run === 0 &&
        r.text === from &&
        t.textPreview === from,
      'Source cue mismatch',
    )
    const shape = { id: t.id }
    targets.push({
      id: name,
      slide,
      opIndexes: [ops.length],
      selector: { shape },
      resolvedIdentity: { slide, id: t.id, name },
      expected: {
        beforeText: from,
        afterText: to,
        changeCategories: pt ? ['text', 'style'] : ['text'],
      },
    })
    ops.push({
      op: 'set-run',
      slide,
      shape,
      paragraph: 0,
      run: 0,
      sourceText: from,
      text: to,
      ...(pt ? { font: { size: pt + 'pt' } } : {}),
    })
    t.textPreview = r.text = to
    if (pt) r.font.sizePt = r.font.effectiveSizePt = pt
  }
  return {
    patch: { schemaVersion: 'pptx-patch/v1', ops },
    targets,
    request,
    scope: targets.length === 1 ? 'single-object' : 'multi-slide',
    operationKind: 'text-edit',
    expected,
  }
}

function revise(root, dir, id) {
  const parent = parents[id],
    source = join(root, id, 'candidate.pptx')
  const pages = [...new Set(cues(id).map((t) => t.slide + 1))]
  const score = scoreCombination().results[id]
  need(score.CD.use.winner === 'C' && score.DE.beauty.winner === 'E', 'Reassess the diagnosis')
  same(fileSha256(source), parent.deck, 'Unexpected edited deck')
  const rules = fixture('decision-cues')[id]
  let plan
  const run = applyScoped(dir, source, parent.deck, pages, (o) => {
    const gaps = inspectCues(o.slides, rules)
    save(join(dir, 'gaps.json'), gaps)
    plan = continuityPlan(id, o)
    const key = (t) => [t.page, t.name].join('/')
    same(
      new Set(gaps.map(key)),
      new Set(plan.targets.map((t) => key({ page: t.slide + 1, name: t.id }))),
      'Diagnosis does not match scope',
    )
    return plan
  })
  same(inspectCues(run.final.slides, rules), [], 'Unresolved cues')
  return verifyTextEdits({ dir, source, parent, pages, plan, run })
}

export function continueStudy(root, out) {
  const identity = runtime(),
    records = {}
  mkdirSync(out)
  for (const id of topics) {
    const dir = join(out, id)
    mkdirSync(dir)
    records[id] = revise(root, dir, id)
    save(join(dir, 'result.json'), records[id])
  }
  save(join(out, 'continuity.json'), { identity, records })
}
