import { lampProfile } from './measured-illustration.mjs'
// Bounded Cartesian product study. A locked wordmark is an ordinary editable title.
// The optional height sketch accepts two measurements, never drawing instructions.
import { createDeck, DESIGN } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { finishDesign } from '../../../assets/deckkits/shared/design-contract.mjs'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'

const prefix = 'pptx-nova-product-study/v1#'
export const productStyle = (product) => prefix + hash(product)
export const isProductStudy = (content) => content?.meta?.style?.startsWith?.(prefix) === true
export function productContract(design, product) {
  if (
    !product ||
    design.id !== 'cartesian' ||
    typeof product.color !== 'string' ||
    !/^[0-9A-F]{6}$/.test(product.color)
  )
    throw Error('Invalid study brand color')
  return { ...design, colors: { ...design.colors, studyWordmark: product.color } }
}
export function verifyProductTitle(slides, product) {
  const titles = slides[0].shapes.filter((s) => s.name === 'S0_Title')
  const shape = titles[0],
    runs = shape?.fontFacts?.filter((f) => f.scope === 'textRun')
  if (
    titles.length !== 1 ||
    shape.shapeType !== 'textBox' ||
    runs?.length !== 1 ||
    runs[0].text !== product.wordmark ||
    runs[0].font.color !== product.color ||
    runs[0].font.effectiveColor !== product.color
  )
    throw Error('Editable wordmark text or color drift')
  if (product.heightsCm) {
    const [a, b] = product.heightsCm
    const [left, right] = [0, 1].map((i) => {
      const shapes = slides[1].shapes.filter((s) => s.name === 'S1_ExhibitLamp' + i)
      if (shapes.length !== 1 || shapes[0].shapeType !== 'freeform')
        throw Error('Missing native height sketch')
      return shapes[0].bbox
    })
    if (
      !(
        [left.hEmu, right.hEmu, left.yEmu, right.yEmu].every(Number.isSafeInteger) &&
        left.hEmu > 0 &&
        right.hEmu > 0 &&
        Math.abs(left.hEmu / right.hEmu - a / b) < 0.0001 &&
        Math.abs(left.yEmu + left.hEmu - right.yEmu - right.hEmu) <= 12
      )
    )
      throw Error('Height ratio or baseline drift')
  }
}

export const heightLabelY = (cm, max) => Number((0.83 - (0.44 * cm) / max).toFixed(5))
function sketch(ops, slide, heights, color) {
  const variant = DESIGN.cartesian.families.cartesianSceneSlide.variants[slide?.layoutId]
  const nodes = slide?.data?.specimen?.nodes
  if (
    slide?.type !== 'cartesianSceneSlide' ||
    !variant?.regions?.stage ||
    nodes?.length !== 2 ||
    !Array.isArray(heights) ||
    heights.length !== 2 ||
    !heights.every((n) => Number.isSafeInteger(n) && n > 0) ||
    heights[0] >= heights[1] ||
    heights[0] / heights[1] < 0.3
  )
    throw Error('Invalid folding lamp study')
  const [x, y, w, h] = variant.regions.stage
  for (const [i, cm] of heights.entries()) {
    const node = nodes[i]
    if (
      node.text !== cm + ' cm' ||
      node.x !== i * 0.5 + 0.32 ||
      node.y !== heightLabelY(cm, heights[1]) ||
      node.w !== 0.16 ||
      node.h !== 0.22
    )
      throw Error('Lamp measurement or position changed')
    const height = (0.88 * h * cm) / heights[1]
    const name = 'S1_ExhibitLamp' + i
    ops.push(
      ...lampProfile({
        slide: 1,
        name,
        extended: i === 1,
        box: [x + w * (0.035 + i * 0.5), y + h * 0.94 - height, w * 0.265, height],
        line: { color, width: '2pt' },
      }),
    )
  }
}
export function buildProductStudy(content, lock) {
  const product = lock?.productStudy
  if (
    !product ||
    lock.designStudy?.stage !== 'trial' ||
    lock.brand?.colors?.wordmark !== product.color ||
    content.meta.deckkit !== 'cartesian' ||
    content.meta.style !== productStyle(product) ||
    Object.keys(product).some((k) => !['wordmark', 'color', 'heightsCm'].includes(k)) ||
    content.slides.some((s) => s.imageSlots) ||
    content.slides[0]?.type !== 'cartesianCoverSlide' ||
    typeof product.wordmark !== 'string' ||
    !product.wordmark.trim() ||
    content.slides[0].data.title !== product.wordmark
  )
    throw Error('Invalid product study identity')
  const { patch, designPlan, warnings } = createDeck(content)
  const runs = patch.ops.filter(
    (o) => o.slide === 0 && o.op === 'set-run' && o.shape?.name === 'S0_Title',
  )
  if (runs.length !== 1) throw Error('Wordmark needs one editable title run')
  runs[0].font.color = product.color
  if (Object.hasOwn(product, 'heightsCm'))
    sketch(patch.ops, content.slides[1], product.heightsCm, DESIGN.colors.ink)
  const result = finishDesign(productContract(DESIGN, product), content, patch, designPlan.layouts)
  result.designPlan.productStudy = product
  return { ...result, warnings }
}
