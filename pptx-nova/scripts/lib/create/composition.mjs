// Inspect the emitted design, including mirrored layouts and image aliases.
// These are questions for a reviewer. Repetition can be the right design.
const inches = (v) =>
  typeof v === 'string' && /^-?[\d.]+in$/.test(v) ? Number(v.slice(0, -2)) : NaN
// Fractions of the canvas exclude small decorations and labels from layout estimates.
const minImageArea = 0.08
const minText = { width: 0.18, height: 0.08 }
const fullPage = { width: 0.9, height: 0.85 }
const minBandWidth = 0.78
const minSplitHeight = 0.48
const minSequence = 3
const minPreviousHan = 6

function hasIsolatedEnding(op) {
  if (!['set-text-frame', 'add-shape', 'add-text-box'].includes(op.op)) return false
  if (typeof op.text !== 'string') return false
  const lines = op.text.trim().split(/\r\n|\r|\n/)
  return (
    lines.length > 1 &&
    /^\p{Script=Han}$/u.test(lines.at(-1).replace(/[\s\p{P}]/gu, '')) &&
    (lines.at(-2).match(/\p{Script=Han}/gu) ?? []).length >= minPreviousHan
  )
}

export function inspectComposition(patch, count, contract, diagrams = []) {
  const width = contract?.canvas?.widthIn
  const height = contract?.canvas?.heightIn
  const pages = Array.from({ length: count }, () => ({
    images: [],
    text: [],
    data: false,
    frames: [],
    drawing: false,
  }))
  const crops = new Map()
  const reuse = new Map()
  const shortLines = new Set()
  const prompts = []
  for (const op of patch.ops) {
    const page = pages[op.slide]
    if (!page) continue
    // Only authored breaks are observable here. Runtime wrapping still needs PNG inspection.
    if (hasIsolatedEnding(op)) shortLines.add(op.slide + 1)
    if (['add-table', 'add-chart'].includes(op.op)) page.data = true
    if (op.op === 'add-freeform') page.drawing = true
    if (op.op === 'set-image' && op.crop) crops.set(op.slide + ':' + op.shape?.name, op.crop)
    if (!['add-image', 'add-text-box'].includes(op.op)) continue
    const x = inches(op.x) / width,
      w = inches(op.w) / width,
      h = inches(op.h) / height
    if (![x, w, h].every(Number.isFinite)) continue
    if (op.op === 'add-text-box') {
      if (w >= minText.width && h >= minText.height) {
        page.text.push(x + w / 2)
        const y = inches(op.y) / height
        if (Number.isFinite(y))
          page.frames.push(
            [Math.min(x, 1 - x - w), y, w, h].map((v) => Math.round(v * 20)).join('/'),
          )
      }
    } else if (w * h >= minImageArea) {
      page.images.push({ x, w, h })
      const source = op.assetSource?.path
      if (!source) continue
      if (!reuse.has(source)) reuse.set(source, [])
      reuse.get(source).push({
        slide: op.slide + 1,
        shape: op.name || `large picture ${page.images.length}`,
      })
    }
  }
  const diagramForms = new Map(diagrams.map(({ page, kind }) => [page, 'diagram-' + kind]))
  const forms = pages.map(({ images, text, data }, index) => {
    if (diagramForms.has(index + 1)) return diagramForms.get(index + 1)
    if (data) return 'data'
    if (!images.length) return 'other'
    if (images.length > 1) return 'spread'
    const [{ x, w, h }] = images
    if (w >= fullPage.width && h >= fullPage.height) return 'full'
    if (w >= minBandWidth) return 'band'
    if (h >= minSplitHeight && text.some((cx) => cx < x || cx > x + w)) return 'split'
    return 'image'
  })
  const sequence = forms.map((form, i) => {
    const page = pages[i]
    if (form === 'other' && page.frames.length && !page.drawing)
      return 'text-' + page.frames.sort().join('|')
    return form
  })
  for (let i = 0; i < count;) {
    let end = i + 1
    while (end < count && sequence[end] === sequence[i]) end++
    if (end - i >= minSequence && sequence[i] !== 'other') {
      const form = forms[i] === 'other' ? 'text' : forms[i]
      prompts.push({
        id: 'sequence-' + (i + 1),
        slides: Array.from({ length: end - i }, (_, j) => i + j + 1),
        ...(form === 'split' ? { requiresSequenceReview: true } : {}),
        question:
          form === 'split'
            ? 'Repeated split composition. Compare the whole run with captions covered. What visible change does each page contribute? Recompose interchangeable views and recheck both neighbors.'
            : `Repeated ${form} composition. Does the sequence reveal a change or just alternate sides?`,
      })
    }
    i = end
  }
  let picture = 0
  for (const occurrences of reuse.values()) {
    const slides = new Set(occurrences.map((item) => item.slide))
    if (slides.size < 2) continue
    const rects = occurrences.map((o) => crops.get(o.slide - 1 + ':' + o.shape) ?? {})
    const similar = rects.some((a, i) =>
      rects
        .slice(0, i)
        .some(
          (b, j) =>
            occurrences[i].slide !== occurrences[j].slide &&
            ['left', 'right', 'top', 'bottom'].every(
              (key) => Math.abs((a[key] ?? 0) - (b[key] ?? 0)) <= 0.03,
            ),
        ),
    )
    prompts.push({
      id: 'picture-' + ++picture,
      slides: [...slides].sort((a, b) => a - b),
      occurrences,
      question:
        (similar ? 'Same picture source with nearly identical crops. ' : 'Same picture source. ') +
        'Check the subject, crop and purpose of each return.',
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

export function photoReviewNote(forms) {
  if (!forms?.some((form) => ['split', 'band', 'image', 'full', 'spread'].includes(form))) return ''
  const count = forms.filter((form) => form === 'split').length
  return `Single-picture splits: ${count}/${forms.length}. Compare the fitted views at thumbnail size. For landscapes and architecture prefer quiet, unoccupied views. Replace distracting crowds or foreground figures unless people are the subject or essential for scale.`
}

export function compositionNote({ id, slides, question, occurrences }, slide) {
  const locations = occurrences
    ?.filter((item) => slide === undefined || item.slide === slide)
    .map((item) => `${item.slide}: ${item.shape}`)
  const targets = locations?.length ? locations.join(', ') : 'slides ' + slides.join(', ')
  return `${id} (${targets}): ${question}`
}
