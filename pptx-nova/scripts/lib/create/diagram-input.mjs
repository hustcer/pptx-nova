import { validateDiagram } from './diagram-layout.mjs'
import { diagramTargets } from './diagram-render.mjs'

export function diagramContent(deckkit, input) {
  if (!['editorial-photo', 'cartesian', 'midnight-pulse'].includes(deckkit))
    throw Error('Choose cartesian, midnight-pulse or editorial-photo for native diagrams')
  if (
    !Array.isArray(input?.slides) ||
    !input.slides.length ||
    Object.keys(input).some((k) => k !== 'slides')
  )
    throw Error('Expected a diagram input with slides only')
  const ids = new Set()
  const slides = input.slides.map((page, i) => {
    const { pageId, label, title, body, source, diagram, ...extra } = page ?? {}
    const path = 'slides[' + i + ']'
    if (Object.keys(extra).length)
      throw Error(path + ': unexpected fields ' + Object.keys(extra).join(', '))
    for (const [key, value] of Object.entries({ pageId, label, title, body, source }))
      if (typeof value !== 'string' || !value.trim()) throw Error(path + '.' + key + ' is required')
    if (pageId.trim() !== pageId || ids.has(pageId))
      throw Error(path + ': invalid or duplicate pageId')
    ids.add(pageId)
    validateDiagram(diagram, path + '.diagram')
    const data = { label, title, body, diagram }
    if (deckkit === 'midnight-pulse')
      return { pageId, type: 'pulseDiagramSlide', data: { ...data, source } }
    return deckkit === 'cartesian'
      ? { pageId, type: 'cartesianSceneSlide', data: { ...data, source } }
      : { pageId, type: 'photoStorySlide', data: { ...data, captions: [source] } }
  })
  return { meta: { deckkit, designScope: 'excerpt' }, slides }
}

export function diagramPages(layouts, slides) {
  return layouts.flatMap(({ components, slideIndex, layoutId }) =>
    (components ?? [])
      .filter((c) => c.kind === 'nativeDiagram')
      .map((c) => ({
        page: slideIndex + 1,
        pageId: slides[slideIndex]?.pageId,
        layoutId,
        ...diagramTargets(c, slideIndex),
      })),
  )
}
