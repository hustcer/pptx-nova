import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { OUTLOOK_FAMILY } from './registry.mjs'
import { renderOutlook } from './components.mjs'

export const DESIGN = loadDesignContract('mint-outlook')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = OUTLOOK_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderOutlook(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
