import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { POSTER_FAMILY } from './registry.mjs'
import { renderPoster } from './components.mjs'

export const DESIGN = loadDesignContract('cream-poster')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = POSTER_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderPoster(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
