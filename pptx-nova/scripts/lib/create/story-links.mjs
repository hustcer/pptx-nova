import { finishDesign } from '../../../assets/deckkits/shared/design-contract.mjs'
import { directedLink } from './directed-links.mjs'

export const storyVersion = 'pptx-nova-decision-story/v1'
export const directedStyle = storyVersion + '#directed#'
export const directedStory = (content) => content?.meta?.style?.startsWith?.(directedStyle) === true

// Only the opt-in story uses these named roles. Keep ordinary DeckKit builds
// unchanged. Recompute the plan and its hash before quality and drift checks.
export function bindStoryLinks(content, result) {
  if (!directedStory(content)) return result
  if (
    result.designContract?.id !== 'clear-impact' ||
    content.slides[0]?.type !== 'impactReviewSlide' ||
    content.slides[2]?.type !== 'impactProcessSlide'
  )
    throw Error('Expected the registered decision story layout')
  const { patch, designContract: design, designPlan } = result
  const color = design.colors.series
  const steps = content.slides[2].data.steps
  const arrows = new Set(steps.slice(1).map((_, i) => 'S2_StepArrow' + i))
  const old = patch.ops.filter(
    (o) => o.slide === 2 && o.op === 'add-freeform' && arrows.has(o.name),
  )
  if (old.length !== arrows.size || new Set(old.map((o) => o.name)).size !== arrows.size)
    throw Error('Missing process geometry')
  const ops = patch.ops
    .filter(
      (o) =>
        !(
          o.slide === 2 &&
          ((o.op === 'add-freeform' && arrows.has(o.name)) ||
            (o.op === 'set-shape' && arrows.has(o.shape?.name)))
        ),
    )
    .map((o) => (o.op === 'add-text-box' && o.slide === 0 ? { ...o } : o))
  const anchors = new Map(ops.filter((o) => o.op === 'add-text-box').map((o) => [o.name, o]))
  function add(link) {
    const nodes = [link.begin, link.end].map((end) => anchors.get(end.shape.name))
    if (nodes.some((n) => n?.slide !== link.slide))
      throw Error('Missing decision story text anchor')
    // Labels and claims have different font heights. Center the shorter
    // frame within the row so the small gap still gives a level arrow.
    if (link.slide === 0) {
      const center = (n) => parseFloat(n.y) + parseFloat(n.h) / 2
      const mid = Math.max(...nodes.map(center))
      for (const node of nodes) if (center(node) < mid) node.y = mid - parseFloat(node.h) / 2 + 'in'
    }
    ops.push(link)
  }
  // Each overview row points to the claim repeated on its destination page.
  for (let i = 0; i < content.slides.length - 1; i++) {
    const title = 'S0_FindingBody' + i
    const link = directedLink(0, 'S0_Handoff' + i, 'S0_FindingLabel' + i, title, color, {
      handoff: true,
    })
    add(link)
  }
  const vertical = designPlan.layouts[2].layoutId === 'vertical'
  const anchor = vertical ? 'S2_StepIndex' : 'S2_StepTitle'
  for (const [i, name] of [...arrows].entries())
    add(directedLink(2, name, anchor + i, anchor + (i + 1), color, { vertical }))
  return {
    ...finishDesign(design, content, { ...patch, ops }, designPlan.layouts),
    warnings: result.warnings,
  }
}
