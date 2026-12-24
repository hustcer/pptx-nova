import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { AQUA_FAMILY } from './registry.mjs'
import { render } from './components.mjs'
export const DESIGN = loadDesignContract('aqua-civic')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian
export function createDeck(content, options = {}) {
  const result = AQUA_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      render(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
