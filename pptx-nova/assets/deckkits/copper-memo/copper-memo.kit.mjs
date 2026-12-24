import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { MEMO_FAMILY } from './registry.mjs'
import { renderMemo } from './components.mjs'

export const DESIGN = loadDesignContract('copper-memo')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = MEMO_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderMemo(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
