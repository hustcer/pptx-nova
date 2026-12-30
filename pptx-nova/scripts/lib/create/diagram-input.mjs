import { validateDiagram } from './diagram-layout.mjs'
import { diagramTargets } from './diagram-render.mjs'

const DIAGRAM_SLIDE_TYPES = {
  cartesian: 'cartesianSceneSlide',
  'editorial-photo': 'photoStorySlide',
  'midnight-pulse': 'pulseDiagramSlide',
  'sky-compass': 'skyDiagramSlide',
  'teal-journal': 'journalDiagramSlide',
  'paper-scholar': 'scholarDiagramSlide',
  'blue-research': 'researchDiagramSlide',
  'mckinsey-blue': 'mckDiagramSlide',
  'consulting-dark': 'diagramSlide',
}

export const diagramDeckkits = Object.freeze(Object.keys(DIAGRAM_SLIDE_TYPES))

export function diagramContent(deckkit, input) {
  if (!Object.hasOwn(DIAGRAM_SLIDE_TYPES, deckkit))
    throw Error(
      'Choose a diagram-capable DeckKit (' + diagramDeckkits.join(', ') + ') for native diagrams',
    )
  if (
    !Array.isArray(input?.slides) ||
    !input.slides.length ||
    Object.keys(input).some((k) => k !== 'slides')
  )
    throw Error('Expected a diagram input with slides only')
  const ids = new Set()
  const type = DIAGRAM_SLIDE_TYPES[deckkit]
  const slides = input.slides.map((page, i) => {
    const { pageId, label, title, body, source, diagram, imageSlots, ...extra } = page ?? {}
    const path = 'slides[' + i + ']'
    if (Object.keys(extra).length)
      throw Error(path + ': unexpected fields ' + Object.keys(extra).join(', '))
    for (const [key, value] of Object.entries({ pageId, label, title, body, source }))
      if (typeof value !== 'string' || !value.trim()) throw Error(path + '.' + key + ' is required')
    if (pageId.trim() !== pageId || ids.has(pageId))
      throw Error(path + ': invalid or duplicate pageId')
    ids.add(pageId)
    validateDiagram(diagram, path + '.diagram')
    if (diagram.kind === 'annotated' && diagram.imageSlot) {
      if (!['cartesian', 'editorial-photo'].includes(deckkit))
        throw Error(path + ': annotated photos require cartesian or editorial-photo')
      if (
        typeof imageSlots !== 'object' ||
        Array.isArray(imageSlots) ||
        Object.keys(imageSlots ?? {}).length !== 1 ||
        typeof imageSlots?.[diagram.imageSlot] !== 'string' ||
        !imageSlots[diagram.imageSlot].trim()
      )
        throw Error(path + ': bind only ' + diagram.imageSlot + ' in imageSlots')
    }
    if (imageSlots !== undefined && !(diagram.kind === 'annotated' && diagram.imageSlot))
      throw Error(path + '.imageSlots is only valid with an annotated photo diagram')
    const data = { label, title, body, diagram }
    const base =
      deckkit === 'editorial-photo'
        ? { pageId, type, data: { ...data, captions: [source] } }
        : { pageId, type, data: { ...data, source } }
    return imageSlots !== undefined ? { ...base, imageSlots } : base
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
