import { finishDesign, loadDesignContract } from '../shared/design-contract.mjs'
import { resolvePhoto } from './layouts.mjs'
import { render } from './components.mjs'
export const DESIGN = loadDesignContract('editorial-photo')
export const C = DESIGN.colors
export const FONT_EN = DESIGN.fonts.body.latin
export const FONT_CN = DESIGN.fonts.body.eastAsian
export function createDeck(content, options = {}) {
  const { layouts, warnings } = resolvePhoto(DESIGN, content, options.assets)
  return {
    ...finishDesign(DESIGN, content, render(DESIGN, content, layouts, options.assets), layouts),
    warnings,
  }
}
