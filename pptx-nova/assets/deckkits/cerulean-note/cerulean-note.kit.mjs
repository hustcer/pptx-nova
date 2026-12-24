import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { NOTE_FAMILY } from './registry.mjs'
import { renderNote } from './components.mjs'

export const DESIGN = loadDesignContract('cerulean-note')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.display.latin
export const FONT_CN = DESIGN.fonts.display.eastAsian

export function createDeck(content, options = {}) {
  const result = NOTE_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(
      DESIGN,
      content,
      renderNote(DESIGN, result.layouts, content, options),
      result.layouts,
    ),
    warnings: result.warnings,
  }
}
