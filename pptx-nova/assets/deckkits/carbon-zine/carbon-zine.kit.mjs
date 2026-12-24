import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { CARBON_FAMILY } from './registry.mjs'
import { renderCarbon } from './components.mjs'

export const DESIGN = loadDesignContract('carbon-zine')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = CARBON_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderCarbon(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
