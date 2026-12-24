import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { CITRON_FAMILY } from './registry.mjs'
import { renderCitron } from './components.mjs'

export const DESIGN = loadDesignContract('citron-press')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = CITRON_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderCitron(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
