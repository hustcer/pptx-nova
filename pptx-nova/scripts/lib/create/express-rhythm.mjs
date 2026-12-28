// Suggest edits on copies. The registered resolver owns capacity and cadence,
// while the author owns meaning, locks, evidence and motion targets.
import { validateDeckkitContent } from '../../../assets/deckkits/shared/validate-deckkit.mjs'
import { createAssetContext, readAssetManifest } from '../assets/asset-manifest.mjs'

function processRuns(slides) {
  const runs = []
  for (let i = 0; i < slides.length;) {
    const start = i
    while (slides[i]?.data?.diagram?.kind === 'process') i++
    if (i - start >= 3) runs.push(Array.from({ length: i - start }, (_, n) => start + n))
    if (start === i) i++
  }
  return runs
}

function mechanism(slide) {
  const { steps, branches, emphasis } = slide.data.diagram
  if (branches || !Array.isArray(steps) || steps.length !== 3) return
  const [input, action, output] = steps
  return { kind: 'mechanism', inputs: [input], action, output, ...(emphasis ? { emphasis } : {}) }
}

// Try the center first, then its neighbors. Do not turn a conditional path
// into an unconditional chain or infer additional inputs from prose.
function processAdvice(slides, run, fit) {
  const pages = run.map((i) => i + 1)
  const center = (run[0] + run.at(-1)) / 2
  const plain = run
    .filter((i) => !slides[i].data.diagram.branches)
    .sort((a, b) => Math.abs(a - center) - Math.abs(b - center))
  const focus = plain[0] ?? run[0]
  const result = {
    pages,
    focus: focus + 1,
    title: slides[focus].data.title,
    check: plain.length
      ? 'Keep the overview. Show a distinct cause, contrast or worked example on the focus page. Preserve genuine handoffs and branches.'
      : 'Keep each decision and exit. Compare the distinct conditions and owners before repeating the same branch layout.',
  }
  for (const i of plain.slice(0, 3)) {
    const diagram = mechanism(slides[i])
    if (!diagram) continue
    const candidate = slides.slice()
    candidate[i] = { ...slides[i], data: { ...slides[i].data, diagram } }
    const capacity = fit(candidate)
    if (!capacity) continue
    result.alternative = {
      page: i + 1,
      title: slides[i].data.title,
      diagram,
      layoutId: capacity[i].layoutId,
      condition:
        'Only if the middle action transforms the input into this output. Keep chronology for instructions or dialogue. Recheck the outline and animation targets.',
      rendered: false,
    }
    break
  }
  return result
}

export function inspectExpressRhythm(content, errors, { deckkit, assets } = {}) {
  const slides = content.slides
  if (!Array.isArray(slides)) return {}
  const runs = processRuns(slides)
  const match = errors
    .join('\n')
    .match(/slides\[(\d+)\]: repeated composition exceeds registered cadence/)
  if (!match && (!runs.length || errors.length)) return {}
  const context = assets ? createAssetContext(readAssetManifest(assets), assets) : null
  let remaining = 6
  const fit = (proposed) => {
    if (remaining-- <= 0) return null
    const check = validateDeckkitContent(
      { ...content, slides: proposed },
      { deckkit, assets: context, mode: 'delivery' },
    )
    return check.valid && check.designCapacity?.length === slides.length
      ? check.designCapacity
      : null
  }
  const result = {}
  if (match && slides[Number(match[1])]) {
    const index = Number(match[1])
    let start = index,
      end = index
    const type = slides[index].type
    while (start > 0 && slides[start - 1]?.type === type) start--
    while (end + 1 < slides.length && slides[end + 1]?.type === type) end++
    const range = Array.from({ length: end - start + 1 }, (_, i) => start + i)
    result.cadence = {
      page: index + 1,
      pages: range.map((i) => i + 1),
      check:
        'Change the repeated frame in the draft, then prepare again. Preserve explicit user constraints. A layout change alone does not change the reading task.',
    }
    for (const indices of [[index], [index - 1], range]) {
      const changes = new Set(
        indices.filter((i) => i >= start && slides[i].layoutId && slides[i].layoutId !== 'auto'),
      )
      if (!changes.size) continue
      const capacity = fit(slides.map((s, i) => (changes.has(i) ? { ...s, layoutId: 'auto' } : s)))
      if (!capacity) continue
      result.cadence.tryAuto = [...changes].map((i) => ({
        page: i + 1,
        resolvesTo: capacity[i].layoutId,
      }))
      break
    }
  }
  if (runs.length) result.processRuns = runs.map((run) => processAdvice(slides, run, fit))
  return result
}
