import { isDeepStrictEqual } from 'node:util'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { planRequestStory, proofSlide, closingSlide } from './request-story.mjs'

export function verifyStableObjects(before, after, changed) {
  function stable(inspect) {
    return inspect.slides.map(({ slideId, layout, transition, animations, hasTiming, shapes }) => ({
      slideId,
      layout,
      transition,
      animations,
      hasTiming,
      shapes: shapes.map((shape) => {
        if (!changed.includes(shape.name)) return shape
        const copy = { ...shape }
        delete copy.textPreview
        delete copy.chart
        copy.fontFacts = copy.fontFacts?.map((f) => ({ ...f, text: undefined }))
        return copy
      }),
    }))
  }
  if (!isDeepStrictEqual(stable(before), stable(after)))
    throw Error(
      'Unrelated request objects, order, fonts or timing changed. Inspect before proceeding.',
    )
}

const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
const C = 'http://schemas.openxmlformats.org/drawingml/2006/chart'
function descendants(node, uri, local) {
  return [
    ...(node.uri === uri && node.local === local ? [node] : []),
    ...node.children.flatMap((c) => descendants(c, uri, local)),
  ]
}
const attr = (node, key) => node?.attrs.find((a) => a.local === key && !a.uri)?.value

// Standard design readback covers chart series and text. Check the two
// generated notes and the single Q4 point override through their actual parts.
export function verifyRequestObjects(file, patch) {
  const pkg = readPptxPackage(file),
    slides = pkg.slides()
  const notes = patch.ops.filter((o) => o.op === 'set-slide-notes')
  if (
    !isDeepStrictEqual(
      notes.map((o) => o.slide),
      [proofSlide, closingSlide],
    )
  )
    throw Error('Missing request notes')
  for (const op of notes) {
    const part = pkg.relatedPart(slides[op.slide].part, undefined, { kind: 'notesSlide' })
    const bodies = part
      ? descendants(pkg.partTree(part), P, 'sp').filter((sp) =>
          descendants(sp, P, 'ph').some((ph) => attr(ph, 'type') === 'body'),
        )
      : []
    if (
      bodies.length !== 1 ||
      descendants(bodies[0], A, 't')
        .map((n) => n.text)
        .join('') !== op.text
    )
      throw Error('Request speaker notes mismatch on slide ' + (op.slide + 1))
  }
  const chart = patch.ops.find(
    (o) => o.op === 'set-chart' && o.slide === proofSlide && o.series?.[0]?.points?.length,
  )
  const [expected] = chart.series[0].points
  const owner = slides[proofSlide].part
  const frames = descendants(pkg.partTree(owner), P, 'graphicFrame').filter(
    (n) => attr(descendants(n, P, 'cNvPr')[0], 'name') === chart.shape.name,
  )
  const links = frames.length === 1 ? descendants(frames[0], C, 'chart') : []
  const id =
    links.length === 1 &&
    links[0].attrs.find(
      (a) =>
        a.local === 'id' &&
        a.uri === 'http://schemas.openxmlformats.org/officeDocument/2006/relationships',
    )?.value
  const part = id && pkg.relatedPart(owner, id, { kind: 'chart' })
  const points = part ? descendants(pkg.partTree(part), C, 'dPt') : []
  function child(node, uri, local) {
    const found = node?.children.filter((c) => c.uri === uri && c.local === local)
    return found?.length === 1 ? found[0] : undefined
  }
  const properties = child(points[0], C, 'spPr')
  const fill = child(properties, A, 'solidFill')
  if (
    points.length !== 1 ||
    attr(descendants(points[0], C, 'idx')[0], 'val') !== String(expected.point) ||
    attr(child(fill, A, 'srgbClr'), 'val') !== expected.fill.color
  )
    throw Error('Request chart emphasis mismatch on slide 4')
  return { notes: notes.length, emphasis: points.length }
}

// A handoff may propose fresh slide-local selectors, never authorize edits.
// Resolve the whole set or none if identities are ambiguous or grouped.
export function resolveRequestTargets(inspect, story) {
  const plan = planRequestStory(story.input, story.scope)
  if (inspect.slides.length !== plan.content.slides.length) return null
  const targets = []
  for (const { slide, name, kind } of plan.bindings) {
    const page = inspect.slides[slide]
    if (page.index !== slide) return null
    if (kind === 'notes') {
      if (!page.hasNotes) return null
      targets.push({ slide, kind })
      continue
    }
    const matches = page.shapes.filter((s) => s.name === name)
    const shape = matches[0]
    if (
      matches.length !== 1 ||
      shape.contentKind !== (kind === 'text' ? 'text' : 'chart') ||
      !Number.isInteger(shape.id) ||
      shape.patchSelector?.id !== shape.id ||
      page.shapes.filter((s) => s.id === shape.id).length !== 1
    )
      return null
    targets.push({ slide, kind, name, id: shape.id })
  }
  return targets
}
