// Validates a recorded visual judgment; never infers taste from PPTX structure or scores.
export const DESIGN_CRITERIA = [
  'hierarchy',
  'composition',
  'typography',
  'color',
  'specificity',
  'rhythm',
]
export const DESIGN_MODES = ['persuade', 'read', 'operate', 'experience']
const text = (value) => typeof value === 'string' && value.trim().length > 0
const observation = (value) => text(value) && !/^<[^<>]+>$/.test(value.trim())

function checkDecision(value, slides, id) {
  if (
    !Number.isInteger(value?.slide) ||
    (slides && !slides.includes(value.slide)) ||
    !['keep', 'revised'].includes(value.decision) ||
    !['observation', 'action', 'recheck'].every((key) => observation(value[key]))
  )
    throw Error(
      'Review ' +
        id +
        '. Record the affected slide, visible issue, keep/revised decision, action and recheck. Rebuild unresolved pages.',
    )
}

function checkSequence(sequence, slides, id) {
  if (
    !Array.isArray(sequence) ||
    sequence.length !== slides.length ||
    sequence.some((entry, i) => entry?.slide !== slides[i] || !observation(entry.observation)) ||
    new Set(sequence.map((entry) => entry.observation.trim())).size !== slides.length
  )
    throw Error(
      `Review ${id} as a whole. Add sequence: [{slide, observation}, ...] with distinct visible evidence for slides ${slides.join(', ')} in order.`,
    )
}

// Legacy frozen builds have no composition report.
export function verifyComparison(composition, review) {
  if (composition === undefined) return
  const comparison = review?.designReview?.comparison
  if (composition?.reviewId && comparison?.reviewId !== composition.reviewId)
    throw Error(
      'Stale review. Answer the current prompts and record comparison.reviewId from quality.json',
    )
  for (const key of ['reference', 'kept', 'departure', 'revision']) {
    if (!observation(comparison?.[key]))
      throw Error('Missing or placeholder design review comparison.' + key)
  }
  const prompts = composition?.prompts
  if (!Array.isArray(prompts)) throw Error('Missing build composition report')
  const { responses } = comparison
  if (!responses || typeof responses !== 'object' || Array.isArray(responses))
    throw Error('comparison.responses must be an object keyed by composition prompt ID')
  const expected = new Set(prompts.map(({ id }) => id))
  for (const id of Object.keys(responses))
    if (!expected.has(id)) throw Error('Unexpected comparison.responses key: ' + id)
  for (const { id, slides, requiresSequenceReview } of prompts) {
    if (composition.deliveryVersion === 1) {
      checkDecision(responses[id], slides, id)
      if (requiresSequenceReview) {
        checkSequence(responses[id].sequence, slides, id)
        if (composition.decisions && !observation(responses[id].sharedReference))
          throw Error(
            'Review ' + id + ': identify the sharedReference the reader can follow across the run.',
          )
      }
    } else if (!observation(responses[id]))
      throw Error('Review ' + id + ' on slides ' + slides.join(', ') + ' in comparison.responses')
  }
  if (composition.deliveryVersion === 1) {
    const { weakestSlide, signatureMoment, mode } = review.designReview
    checkDecision(weakestSlide, null, 'weakestSlide')
    if (['persuade', 'experience'].includes(mode))
      checkDecision(signatureMoment, null, 'signatureMoment')
  }
}

const validSlide = (slide, count) => Number.isInteger(slide) && slide >= 1 && slide <= count

export function validateDesignReview(review, binding, expectedMode = null) {
  const errors = []
  if (!review || review.schemaVersion !== 'pptx-nova-design-review/v1')
    return ['Create requires design_review.json with rendered design observations']
  if (
    review.candidateSha256 !== binding?.candidateSha256 ||
    review.manifestSha256 !== binding?.manifestSha256
  )
    errors.push('design review is stale: candidate or canonical manifest hash differs')
  if (!DESIGN_MODES.includes(review.mode)) errors.push('design review requires an audience mode')
  if (expectedMode !== null) {
    if (!DESIGN_MODES.includes(expectedMode))
      errors.push(
        'Create delivery requires a valid deck_lock.artDirection.mode; generate a fresh candidate with the intended audience mode locked',
      )
    if (review.mode !== expectedMode)
      errors.push(
        `design review mode "${review.mode}" does not match deck_lock.artDirection.mode "${expectedMode}"`,
      )
  }
  for (const key of ['audience', 'idea', 'visualAnchor', 'intentionalRestraint'])
    if (!text(review.direction?.[key])) errors.push(`design direction.${key} is missing`)
  if (!Array.isArray(review.criteria) || review.criteria.length !== DESIGN_CRITERIA.length)
    errors.push('design review must contain exactly the six design criteria')
  for (const id of DESIGN_CRITERIA) {
    const matches = Array.isArray(review.criteria)
      ? review.criteria.filter((c) => c?.id === id)
      : []
    const criterion = matches[0]
    if (
      matches.length !== 1 ||
      criterion?.verdict !== 'pass' ||
      !text(criterion?.observation) ||
      !Array.isArray(criterion?.slides) ||
      !criterion.slides.length ||
      !criterion.slides.every((s) => validSlide(s, binding?.slideCount))
    )
      errors.push(`design criterion ${id} needs one passing, slide-specific rendered observation`)
  }
  if (
    !validSlide(review.weakestSlide?.slide, binding?.slideCount) ||
    !text(review.weakestSlide?.observation)
  )
    errors.push('design review must name and assess its weakest slide')
  if (
    ['persuade', 'experience'].includes(expectedMode ?? review.mode) &&
    (!validSlide(review.signatureMoment?.slide, binding?.slideCount) ||
      !text(review.signatureMoment?.description))
  )
    errors.push('persuade/experience requires a content-led signature moment')
  if (!Array.isArray(review.unresolvedIssues) || review.unresolvedIssues.length)
    errors.push(
      'design review has missing or unresolved issues; repair the source and review again',
    )
  return errors
}
