import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { YEARBOOK_FAMILY } from './registry.mjs'
import { renderYearbook } from './components.mjs'

export const DESIGN = loadDesignContract('ivory-yearbook')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = YEARBOOK_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderYearbook(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
