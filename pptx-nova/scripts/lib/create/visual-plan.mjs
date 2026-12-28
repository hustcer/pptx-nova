import { readFileSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DESIGN_MODES } from '../review/design-quality.mjs'
import { canonicalSha256V1 } from '../runtime/canonical-json.mjs'
import { planVisualDecisions } from './visual-decisions.mjs'

export const SLIDE_RHYTHM_VALUES = ['anchor', 'dense', 'breathing', 'appendix']
export const VISUAL_DENSITIES = new Set(['low', 'medium', 'high'])

const text = (value) => typeof value === 'string' && value.trim().length > 0
const normalized = (value) =>
  text(value) ? value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '') : ''

// Literal reminders only. A brief may negate, quote or qualify any of these phrases.
const cues = [
  ['quadrants', /四象限|\b(?:four|4)[ -]quadrants?\b/i],
  ['speaker-notes', /演讲稿|讲稿|演讲者备注|\bspeaker notes\b/i],
  ['native-chart', /(?:可编辑|原生|Excel)\s*(?:Excel\s*)?图表|\b(?:editable|native) charts?\b/i],
  ['native-table', /原生表格|\bnative tables?\b/i],
  ['sequence', /[零一二三四五六七八九十\d]+(?:重序列|步流程)|\d+[ -]step sequence/i],
  ['palette', /色谱|\bcolou?r palette\b/i],
]

export function reviewBrief(brief, requirements = []) {
  const reminders = []
  for (const [kind, pattern] of cues) {
    const match = pattern.exec(brief)
    if (match && !requirements.some((item) => item?.kind === kind))
      reminders.push({ kind, phrase: match[0] })
  }
  return reminders
}

function checkPage(slide, page, errors) {
  const { purpose, layoutIntent, proofObject, visualDensity, rhythm } = slide ?? {}
  if (!text(purpose) || !text(proofObject?.kind) || !text(proofObject?.proves))
    errors.push(`Slide ${page} needs purpose, proofObject.kind and proofObject.proves`)
  if (copiesBody(proofObject, slide))
    errors.push(`Slide ${page} proofObject.proves copies body text`)
  if (!SLIDE_RHYTHM_VALUES.includes(rhythm) || !VISUAL_DENSITIES.has(visualDensity))
    errors.push(`Slide ${page} needs a registered rhythm and visualDensity`)
  const labels = [
    purpose,
    slide?.layoutId,
    slide?.macroLayout,
    slide?.slideType,
    slide?.type,
    proofObject?.kind,
  ]
  if (!text(layoutIntent) || labels.some((label) => normalized(label) === normalized(layoutIntent)))
    errors.push(
      `Slide ${page} layoutIntent must describe the viewing order beyond a purpose or layout name`,
    )
}

function copiesBody(proof, slide) {
  return (
    text(proof?.proves) &&
    [slide?.body, slide?.data?.body].some((body) => normalized(body) === normalized(proof.proves))
  )
}

function checkRequirements(requirements, slides, brief, errors) {
  const byId = new Map()
  for (const [index, item] of requirements.entries()) {
    const { id, quote, kind, scope, verify, count } = item ?? {}
    if (!text(id) || id !== id.trim() || byId.has(id)) {
      errors.push(`requirements[${index}] needs a unique id`)
      continue
    }
    if (!text(quote) || (brief !== undefined && !brief.includes(quote)))
      errors.push(`${id} needs a verbatim quote from the brief`)
    if (!text(kind) || !text(verify)) errors.push(`${id} needs kind and verify`)
    if (count !== undefined && (!Number.isSafeInteger(count) || count < 1))
      errors.push(`${id} count must be a positive integer`)
    if (kind === 'quadrants' && count !== 4) errors.push(`${id} quadrants require count 4`)
    if (scope === 'deck') {
      if (!['constraint', 'deliverable'].includes(kind) || count !== undefined)
        errors.push(`${id} reserve deck scope for constraints and deliverables`)
      byId.set(id, [])
      continue
    }
    const pages = scope === 'all' ? slides.map((_, i) => i + 1) : scope
    if (
      !Array.isArray(pages) ||
      !pages.length ||
      new Set(pages).size !== pages.length ||
      pages.some((p) => !Number.isInteger(p) || p < 1 || p > slides.length)
    ) {
      errors.push(`${id} needs a valid one-based page scope`)
      continue
    }
    byId.set(id, pages)
  }

  const trials = []
  for (const [index, slide] of slides.entries()) {
    const page = index + 1
    checkPage(slide, page, errors)
    const objects = new Map()
    if (slide?.objects !== undefined && !Array.isArray(slide.objects))
      errors.push(`Slide ${page} objects must be an array`)
    for (const object of Array.isArray(slide?.objects) ? slide.objects : []) {
      const id = object?.requirement
      if (!byId.get(id)?.includes(page) || objects.has(id))
        errors.push(`Slide ${page} unknown, misplaced or duplicate requirement ${id}`)
      objects.set(id, object)
    }
    const kinds = []
    for (const item of requirements) {
      if (!byId.get(item?.id)?.includes(page)) continue
      const { id, kind, count } = item
      const object = objects.get(id)
      if (!object || object.kind !== kind) {
        errors.push(`Slide ${page} requirement ${id} needs ${kind}`)
        continue
      }
      const items = object.items
      if (
        count !== undefined &&
        (!Array.isArray(items) ||
          items.length !== count ||
          !items.every(text) ||
          new Set(items.map(normalized)).size !== count)
      )
        errors.push(`Slide ${page} requirement ${id} needs ${count} distinct ${kind} items`)
      kinds.push(kind)
    }
    if (kinds.length) trials.push({ page, kinds, status: 'needs-trial' })
  }
  return trials
}

export function assessVisualPlan(outline, brief) {
  const plan = outline?.visualPlan
  const errors = []
  if (plan?.schemaVersion !== 'pptx-nova-visual-plan/v1')
    errors.push('Expected outline.visualPlan schemaVersion pptx-nova-visual-plan/v1')
  for (const key of ['audience', 'setting', 'question', 'answer'])
    if (!text(plan?.[key])) errors.push(`visualPlan.${key} is required`)
  for (const key of ['facts', 'derivations', 'choices']) {
    const entries = plan?.[key]
    if (entries !== undefined && (!Array.isArray(entries) || !entries.every(text)))
      errors.push(`visualPlan.${key} must be an array of non-empty strings`)
  }
  if (!Array.isArray(plan?.requirements)) errors.push('visualPlan.requirements must be an array')
  if (!Array.isArray(outline?.slides) || !outline.slides.length)
    errors.push('Plan at least one slide')
  const requirements = Array.isArray(plan?.requirements) ? plan.requirements : []
  const slides = Array.isArray(outline?.slides) ? outline.slides : []
  const trials = checkRequirements(requirements, slides, brief, errors)
  const decisions = planVisualDecisions(slides, errors)
  const reviewSequence = []
  const seen = new Map()
  for (const [index, slide] of slides.entries()) {
    const beat = normalized(slide?.purpose)
    if (!beat) continue
    if (seen.has(beat)) reviewSequence.push([seen.get(beat), index + 1])
    else seen.set(beat, index + 1)
  }
  return {
    status: errors.length ? 'revise' : 'planned',
    errors,
    reviewBrief: reviewBrief(brief, requirements),
    reviewSequence,
    ...(decisions && !errors.length ? { decisions } : {}),
    coverage: requirements.map((item) => ({
      id: item?.id,
      quote: item?.quote,
      kind: item?.kind,
      ...(item?.count !== undefined ? { count: item.count } : {}),
      scope: item?.scope,
      verify: item?.verify,
    })),
    trials,
    ...(errors.length ? {} : { planSha256: canonicalSha256V1(outline) }),
  }
}

// Older locks can refer to missing outlines or non-JSON notes. Only a declared
// visual plan makes the preselection digest mandatory.
function hasVisualPlan(lock, lockPath) {
  let outline = lock.outline ?? null
  if (outline === null && text(lock.outlinePath)) {
    const path = resolve(dirname(lockPath), lock.outlinePath)
    try {
      if (!statSync(path).isFile()) return false
      outline = JSON.parse(readFileSync(path, 'utf8'))
    } catch {
      return false
    }
  }
  return outline !== null && Object.hasOwn(outline, 'visualPlan')
}

export function artDirectionErrors(lock) {
  const errors = []
  if (!DESIGN_MODES.includes(lock.artDirection?.mode))
    errors.push('Set artDirection.mode to one of ' + DESIGN_MODES.join(', '))
  for (const key of ['audience', 'idea', 'visualAnchor', 'intentionalRestraint'])
    if (!text(lock.artDirection?.[key])) errors.push(`Fill artDirection.${key}`)
  return errors
}

export function checkLockedPlan(lock, lockPath, content) {
  if (!Object.hasOwn(lock, 'visualPlanSha256')) {
    if (hasVisualPlan(lock, lockPath))
      throw Error('Set visualPlanSha256 from planning.planSha256 before building the visual plan')
    return
  }
  if (!lock.outline && !text(lock.outlinePath))
    throw Error('visualPlanSha256 requires outlinePath or an embedded outline')
  const outline =
    lock.outline ?? JSON.parse(readFileSync(resolve(dirname(lockPath), lock.outlinePath), 'utf8'))
  const report = assessVisualPlan(outline)
  if (report.errors.length) throw Error(report.errors.join('; '))
  if (report.planSha256 !== lock.visualPlanSha256)
    throw Error(
      'Outline changed. Repeat design context and reconcile the visual plan before building.',
    )
  if (outline.slides.length !== lock.slides?.length)
    throw Error('Visual plan and lock slide counts differ')
  const errors = artDirectionErrors(lock)
  for (const [index, slide] of lock.slides.entries()) {
    const planned = outline.slides[index]
    const page = index + 1
    if (lock.delivery && (!text(planned.pageId) || planned.pageId !== slide.pageId))
      errors.push(`Slide ${page} pageId changed from the visual plan`)
    const contentSlide = content?.slides?.[index]
    for (const key of ['purpose', 'layoutIntent', 'rhythm', 'visualDensity'])
      if (planned[key] !== slide[key])
        errors.push(`Slide ${page} ${key} changed from the visual plan`)
    const proof = slide.proofObject
    if (proof?.kind !== planned.proofObject.kind || proof?.proves !== planned.proofObject.proves)
      errors.push(`Slide ${page} proofObject changed from the visual plan`)
    if (report.decisions && proof)
      for (const key of ['readerTask', 'focus', 'alternative', 'reason'])
        if (Object.hasOwn(proof, key) && proof[key] !== planned.proofObject[key])
          errors.push(`Slide ${page} proofObject.${key} changed from the visual plan`)
    if (copiesBody(proof, contentSlide))
      errors.push(`Slide ${page} proofObject.proves copies body text`)
    if (
      [
        slide.macroLayout,
        slide.slideType,
        slide.type,
        slide.layoutId,
        contentSlide?.layoutId,
        contentSlide?.type,
      ].some((label) => text(label) && normalized(label) === normalized(slide.layoutIntent))
    )
      errors.push(`Slide ${page} layoutIntent copies a layout name`)
  }
  if (errors.length) throw Error(errors.join('; '))
  return report
}
