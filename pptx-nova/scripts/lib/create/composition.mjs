// Inspect the emitted design, including mirrored layouts and image aliases.
// These are questions for a reviewer. Repetition can be the right design.
const inches = (v) =>
  typeof v === 'string' && /^-?[\d.]+in$/.test(v) ? Number(v.slice(0, -2)) : NaN
const nonblank = (v) => typeof v === 'string' && v.trim().length > 0

export function inspectComposition(patch, count, contract) {
  const width = contract?.canvas?.widthIn
  const height = contract?.canvas?.heightIn
  const pages = Array.from({ length: count }, () => ({ images: [], text: [], data: false }))
  const reuse = new Map()
  const shortLines = new Set()
  const prompts = []
  for (const op of patch.ops) {
    const page = pages[op.slide]
    if (!page) continue
    // Only authored breaks are observable here. Runtime wrapping still needs PNG inspection.
    if (op.op === 'set-text-frame' && typeof op.text === 'string') {
      const lines = op.text.trim().split(/\r?\n/)
      const last = lines.at(-1).replace(/[\s\p{P}]/gu, '')
      if (
        lines.length > 1 &&
        /^\p{Script=Han}$/u.test(last) &&
        (lines.at(-2).match(/\p{Script=Han}/gu) ?? []).length >= 6
      )
        shortLines.add(op.slide + 1)
    }
    if (['add-table', 'add-chart'].includes(op.op)) page.data = true
    if (!['add-image', 'add-text-box'].includes(op.op)) continue
    const x = inches(op.x) / width,
      w = inches(op.w) / width,
      h = inches(op.h) / height
    if (![x, w, h].every(Number.isFinite)) continue
    if (op.op === 'add-text-box') {
      if (w >= 0.18 && h >= 0.08) page.text.push(x + w / 2)
    } else if (w * h >= 0.08) {
      page.images.push({ x, w, h })
      const source = op.assetSource?.path
      if (!source) continue
      if (!reuse.has(source)) reuse.set(source, new Set())
      reuse.get(source).add(op.slide + 1)
    }
  }
  const forms = pages.map(({ images, text, data }) => {
    if (data) return 'data'
    if (!images.length) return 'other'
    if (images.length > 1) return 'spread'
    const [{ x, w, h }] = images
    if (w >= 0.9 && h >= 0.85) return 'full'
    if (w >= 0.78) return 'band'
    if (h >= 0.48 && text.some((cx) => cx < x || cx > x + w)) return 'split'
    return 'image'
  })
  for (let i = 0; i < count;) {
    let end = i + 1
    while (end < count && forms[end] === forms[i]) end++
    if (end - i >= 3 && !['other', 'data'].includes(forms[i])) {
      prompts.push({
        id: 'sequence-' + (i + 1),
        slides: Array.from({ length: end - i }, (_, j) => i + j + 1),
        question:
          'Repeated ' +
          forms[i] +
          ' composition. Does the sequence reveal a change or just alternate sides?',
      })
    }
    i = end
  }
  for (const slides of reuse.values()) {
    if (slides.size < 2) continue
    prompts.push({
      id: 'picture-' + (prompts.length + 1),
      slides: [...slides].sort((a, b) => a - b),
      question: 'Same picture source. Check the subject, crop and purpose of each return.',
    })
  }
  for (const slide of shortLines)
    prompts.push({
      id: 'last-line-' + slide,
      slides: [slide],
      question:
        'A single Han character ends a multi-line block. Inspect the break at reading size.',
    })
  return { forms, prompts }
}

// The bound quality report identifies new Create builds. Legacy frozen inputs stay valid.
export function verifyComparison(composition, review) {
  if (composition === undefined) return
  const comparison = review?.designReview?.comparison
  for (const key of ['reference', 'kept', 'departure', 'revision']) {
    if (!nonblank(comparison?.[key])) throw Error('Missing design review comparison.' + key)
  }
  const prompts = composition?.prompts
  if (!Array.isArray(prompts)) throw Error('Missing build composition report')
  for (const { id, slides } of prompts) {
    if (!nonblank(comparison.responses?.[id]))
      throw Error('Review ' + id + ' on slides ' + slides.join(', ') + ' in comparison.responses')
  }
}
