// Stable DeckKit adapter: coordinates and capacities come from the registered contract.
import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { FOLIO_FAMILY } from './registry.mjs'
import { renderFolio } from './components.mjs'
export const DESIGN = loadDesignContract('stone-folio')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.body.latin
export const FONT_CN = DESIGN.fonts.body.eastAsian
export function createDeck(content) {
  const result = FOLIO_FAMILY.resolve(DESIGN, content)
  return {
    ...finishDesign(DESIGN, content, renderFolio(DESIGN, result.layouts), result.layouts),
    warnings: result.warnings,
  }
}
