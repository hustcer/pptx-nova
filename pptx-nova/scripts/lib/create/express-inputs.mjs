// Resolve shared authoring fields once. Explicit disagreements are never repaired by position.
import { isDeepStrictEqual } from 'node:util'
import { artDirectionErrors, assessVisualPlan } from './visual-plan.mjs'
import { deliveryPlan } from './delivery-proof.mjs'

function fill(target, key, value, label, errors) {
  if (value === undefined) return
  if (Object.hasOwn(target, key) && !isDeepStrictEqual(target[key], value))
    errors.push(label + ': conflicting ' + key)
  else target[key] = value
}

export function prepareExpressInputs(draft) {
  const { brief, outline, lock, content } = structuredClone(draft)
  if (
    typeof brief !== 'string' ||
    !brief.trim() ||
    !Array.isArray(outline?.slides) ||
    !Array.isArray(content?.slides) ||
    !lock?.deckkit?.id ||
    !outline.slides.length ||
    outline.slides.length !== content.slides.length
  )
    throw Error('Provide brief, outline and content with matching slides, and lock.deckkit.id')
  const errors = artDirectionErrors(lock)
  if (lock.outline || (lock.outlinePath && lock.outlinePath !== 'outline.json'))
    errors.push('Use the single draft outline, stored as outline.json')
  lock.outlinePath = 'outline.json'
  fill(lock, 'schemaVersion', 'pptx-nova-deck-lock/v1', 'Lock', errors)
  fill(lock, 'mode', 'express', 'Lock', errors)
  content.meta ??= {}
  fill(content.meta, 'deckkit', lock.deckkit.id, 'Content', errors)
  if (outline.visualPlan)
    fill(outline.visualPlan, 'schemaVersion', 'pptx-nova-visual-plan/v1', 'Plan', errors)
  const plan = assessVisualPlan(outline, brief)
  errors.push(...plan.errors)
  if (!plan.decisions && !plan.errors.length)
    errors.push('Provide proofObject.readerTask, focus and alternative on each planned page')
  fill(lock, 'visualPlanSha256', plan.planSha256, 'Outline', errors)
  lock.slides ??= outline.slides.map(() => ({}))
  if (!Array.isArray(lock.slides) || lock.slides.length !== outline.slides.length)
    throw Error('Lock and outline slide counts differ')
  const ids = new Set()
  for (const [i, planned] of outline.slides.entries()) {
    const label = 'Slide ' + (i + 1)
    const slide = content.slides[i]
    const page = lock.slides[i]
    if (!planned || !page || !slide)
      throw Error(label + ': expected outline, lock and content objects')
    if (
      typeof planned.pageId !== 'string' ||
      !planned.pageId.trim() ||
      planned.pageId !== planned.pageId.trim() ||
      ids.has(planned.pageId)
    )
      errors.push(label + ': supply a unique stable outline pageId')
    ids.add(planned.pageId)
    for (const key of [
      'pageId',
      'purpose',
      'layoutIntent',
      'proofObject',
      'visualDensity',
      'rhythm',
      'targets',
      'assets',
      'layoutId',
      'macroLayout',
      'claimTitle',
      'slideType',
    ])
      fill(page, key, planned[key], label, errors)
    fill(slide, 'pageId', planned.pageId, label, errors)
    // A split heading has no single data.title. Preserve an explicit reading
    // title and otherwise keep both authored lines, without adding schema fields.
    const { title, titleA, titleB } = slide.data ?? {}
    const split = [titleA, titleB].every((line) => typeof line === 'string' && line.trim())
    const heading =
      title ??
      slide.title ??
      planned.title ??
      (split ? (page.title ?? [titleA, titleB].join('\n')) : undefined)
    fill(page, 'title', heading, label, errors)
    fill(page, 'slideType', slide.type, label, errors)
    fill(slide, 'layoutId', planned.layoutId, label, errors)
    if (planned.title !== undefined) fill(page, 'title', planned.title, label, errors)
    if (planned.type !== undefined) fill(page, 'slideType', planned.type, label, errors)
  }
  if (lock.delivery || plan.coverage.length) {
    lock.delivery ??= {}
    fill(lock.delivery, 'schemaVersion', 'pptx-nova-delivery/v1', 'Delivery', errors)
    for (const note of Array.isArray(lock.delivery.notes) ? lock.delivery.notes : []) {
      if (!note) continue
      const page = lock.slides.find((p) => p.pageId === note.pageId)
      if (page) fill(note, 'title', page.title, note.pageId, errors)
    }
    const needsPatch = outline.slides.some(
      (p) => Array.isArray(p.objects) && p.objects.some((o) => o?.target === 'unique'),
    )
    if (!plan.errors.length && !needsPatch) {
      try {
        deliveryPlan(lock, content, plan)
      } catch (error) {
        errors.push(error.message)
      }
    }
  }
  return { outline, lock, content, errors, reminders: plan.reviewBrief }
}

// The author must request a unique object explicitly. Never choose the first
// chart, infer a requirement from prose, or overwrite a supplied binding.
export function resolveExpressTargets({ outline, lock, errors }, patch) {
  for (const [slide, planned] of outline.slides.entries()) {
    if (!Array.isArray(planned.objects)) continue
    for (const object of planned.objects) {
      if (object?.target !== 'unique') continue
      const op =
        object.kind === 'native-table'
          ? 'add-table'
          : object.kind === 'native-chart'
            ? 'add-chart'
            : null
      const matches = op ? patch.ops.filter((item) => item.slide === slide && item.op === op) : []
      const label = 'Slide ' + (slide + 1) + ' requirement ' + object.requirement
      if (matches.length !== 1 || !matches[0].name) {
        errors.push(
          label + ': unique requires exactly one named native table or chart of the declared kind',
        )
        continue
      }
      const page = lock.slides[slide]
      if (
        page.targets !== undefined &&
        (!page.targets || typeof page.targets !== 'object' || Array.isArray(page.targets))
      ) {
        errors.push(label + ': invalid targets')
        continue
      }
      if (!Object.hasOwn(page.targets ?? {}, object.requirement))
        page.targets = { ...page.targets, [object.requirement]: [matches[0].name] }
      else if (!isDeepStrictEqual(page.targets[object.requirement], [matches[0].name]))
        errors.push(label + ': conflicting named target')
    }
  }
}
