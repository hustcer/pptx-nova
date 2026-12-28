// These are starting points for trials, not a ranking of DeckKits. The agent
// supplies the content-specific judgment. Keep it inside the hashed outline.
const tasks = {
  'compare-values': ['native-chart', 'native-table'],
  lookup: ['native-table', 'aligned-text'],
  process: ['native-diagram', 'sequence'],
  dependency: ['native-diagram', 'linked-shapes'],
  spatial: ['photo', 'illustration'],
  claim: ['statement', 'annotated-text'],
  parallel: ['aligned-text', 'cards'],
}

export function readerTaskTrials() {
  return structuredClone(tasks)
}

const meaningful = (value) =>
  typeof value === 'string' && value.trim() && !/^<[^<>]+>$/.test(value.trim())

export function planVisualDecisions(slides, errors) {
  if (!slides.some((s) => s?.proofObject?.readerTask !== undefined)) return undefined
  return slides.map((slide, i) => {
    const { readerTask, kind, proves, focus, alternative, reason } = slide?.proofObject ?? {}
    const page = i + 1
    if (typeof readerTask !== 'string' || !Object.hasOwn(tasks, readerTask)) {
      errors.push(
        `Slide ${page} proofObject.readerTask must be one of ${Object.keys(tasks).join(', ')}`,
      )
      return null
    }
    const [firstTrial, secondTrial] = tasks[readerTask]
    const fallback = kind === firstTrial ? secondTrial : firstTrial
    if (!meaningful(kind) || kind !== kind.trim())
      errors.push(`Slide ${page} needs a proofObject.kind without placeholders or outer whitespace`)
    if (
      !meaningful(focus) ||
      !meaningful(alternative) ||
      alternative.trim() === kind ||
      alternative.trim() === focus.trim()
    )
      errors.push(`Slide ${page} needs a visible focus and a rejected alternative with a reason`)
    if (kind === 'cards' && readerTask !== 'parallel')
      errors.push(`Slide ${page} reserve equal cards for parallel items with a shared reading task`)
    if ((kind !== firstTrial || reason !== undefined) && !meaningful(reason))
      errors.push(
        `Slide ${page} explain the choice of ${kind} over ${firstTrial} in proofObject.reason`,
      )
    return {
      page,
      readerTask,
      purpose: slide.purpose,
      proves,
      focus,
      kind,
      layoutIntent: slide.layoutIntent,
      alternative,
      firstTrial,
      fallback,
      ...(reason ? { reason } : {}),
    }
  })
}

// Presence only. An incidental chart or photo cannot establish that the
// evidence is visible or supports the claim. Show that question beside the PNG.
export function bindVisualDecisions(composition, decisions, patch) {
  if (!decisions) return
  const expected = { 'native-chart': 'add-chart', 'native-table': 'add-table' }
  const pictures = new Set(composition.picturePages)
  const objects = decisions.map(() => new Set())
  for (const op of patch.ops) objects[op.slide]?.add(op.op)
  composition.decisions = decisions.map((item, i) => {
    const { page, kind, firstTrial, fallback } = item
    const form = composition.structures[i]
    const missing =
      kind === 'native-diagram'
        ? !form.startsWith('diagram-')
        : kind === 'photo'
          ? !pictures.has(page)
          : Object.hasOwn(expected, kind) && !objects[i].has(expected[kind])
    if (missing || kind !== firstTrial)
      composition.prompts.push({
        id: 'choice-' + page,
        slides: [page],
        question: missing
          ? `No ${kind} detected. Verify the actual object or repair the plan and rebuild. Trial ${fallback} if the brief permits.`
          : `Why does ${kind} serve this task better than ${firstTrial}? Check the visible evidence and editability.`,
      })
    return { ...item, form, evidenceCheck: missing ? 'missing' : 'inspect' }
  })
}

export function decisionNote(item) {
  return [
    `Reader task: ${item.purpose}. Evidence: ${item.proves}.`,
    `Find ${item.focus}. ${item.layoutIntent}.`,
    `Choice: ${item.kind}. Alternative: ${item.alternative}.`,
    item.reason,
  ]
    .filter(Boolean)
    .join(' ')
}
