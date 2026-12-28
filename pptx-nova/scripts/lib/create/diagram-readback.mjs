import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { planDiagram } from './diagram-layout.mjs'
import { diagramMaterials } from './diagram-materials.mjs'
import { diagramName } from './diagram-render.mjs'

// Rebuild intent from source and the registered frame. An omitted patch operation
// must not also remove the corresponding expectation from the readback.
export function diagramReadback(content, plan, inspect, patch, candidate) {
  // The host decides the palette. Check its explicit colors against actual PPTX
  // objects, including the unlabelled marks that carry quantitative evidence.
  const pkg = readPptxPackage(candidate)
  const slides = pkg.slides()
  const materials = new Map()
  const presets = new Map()
  const textColors = new Map()
  const lineColors = new Map()
  const connectorKinds = new Map()
  const photos = new Map()
  for (const op of patch.ops) {
    const name = op.shape?.name ?? op.name
    if (!name?.startsWith(diagramName(op.slide, ''))) continue
    if (op.op === 'add-shape') presets.set(name, op.kind)
    if (op.op === 'set-shape' && op.fill) materials.set(name, op)
    if (op.op === 'set-run' && op.font?.color) textColors.set(name, op.font.color)
    if (op.op === 'add-connector') {
      lineColors.set(name, op.line?.color)
      connectorKinds.set(name, op.kind ?? 'straight')
    }
    if (op.op === 'add-image') {
      photos.set(name, {
        x: parseFloat(op.x),
        y: parseFloat(op.y),
        w: parseFloat(op.w),
        h: parseFloat(op.h),
        crop: {},
      })
    }
    if (op.op === 'set-image' && op.crop && photos.has(name)) {
      photos.get(name).crop = op.crop
    }
  }
  const pages = []
  for (const [i, slide] of content.slides.entries()) {
    const data = slide.data?.diagram
    if (!data) continue
    const checkMaterial = diagramMaterials(pkg.partTree(slides[i].part))
    const layout = plan.layouts.find((l) => l.slideIndex === i)
    const stage = layout?.components.filter((c) => c.kind === 'nativeDiagram')
    if (stage?.length !== 1) throw Error('Missing unique diagram stage on page ' + (i + 1))
    const photoFit = photos.get(diagramName(i, 'Photo')) ?? null
    const { nodes, links, photo } = planDiagram(data, stage[0].frame, { photoFit })
    const shapes = inspect.slides.find((s) => s.index === i)?.shapes ?? []
    const objects = shapes.filter((s) => s.name?.startsWith(diagramName(i, '')))
    const byName = new Map(objects.map((s) => [s.name, s]))
    const get = (key) => byName.get(diagramName(i, key))
    const fail = (key) => {
      throw Error('Diagram readback mismatch at ' + diagramName(i, key))
    }
    if (
      objects.length !== nodes.length + links.length + (photo ? 1 : 0) ||
      byName.size !== objects.length
    )
      fail(' (object count)')
    if (photo) {
      if (!photoFit) fail('Photo')
      const picture = get('Photo')
      if (picture?.shapeType !== 'picture') fail('Photo')
      const expectedBox = [photoFit.x, photoFit.y, photoFit.w, photoFit.h]
      for (const [j, field] of ['xEmu', 'yEmu', 'wEmu', 'hEmu'].entries()) {
        const value = Number(picture.bbox?.[field])
        if (!Number.isFinite(value) || Math.abs(value - expectedBox[j] * 914400) > 2) fail('Photo')
      }
      const crop = photoFit.crop ?? {}
      if (
        !picture.image?.crop ||
        ['left', 'right', 'top', 'bottom'].some(
          (k) =>
            !Number.isFinite(picture.image.crop[k]) ||
            Math.abs(picture.image.crop[k] - (crop[k] ?? 0)) > 0.00001,
        )
      )
        fail('Photo crop')
    }
    for (const n of nodes) {
      const shape = get(n.key)
      if (shape?.shapeType !== 'autoShape') fail(n.key)
      const op = materials.get(shape.name)
      const fill = op?.fill
      const scheme = fill?.color?.schemeClr ?? fill?.schemeClr
      const filled = fill?.type === 'solid' || fill?.type === 'gradient'
      if (
        !fill ||
        shape.fillType !== fill.type ||
        (fill.type === 'solid' &&
          (scheme
            ? shape.fillSchemeColor !== scheme
            : !fill.color || shape.fillColor !== fill.color)) ||
        (fill.type === 'gradient' && (!Array.isArray(fill.stops) || fill.stops.length < 2)) ||
        ((!n.text || n.focus) && !filled)
      )
        fail(n.key + ' fill')
      checkMaterial(shape, op, presets.get(shape.name))
      const runs = shape.fontFacts?.filter((f) => f.scope === 'textRun' && f.text) ?? []
      const color = textColors.get(shape.name)
      if (
        runs.map((r) => r.text).join('') !== n.text ||
        runs.some((r) => r.font?.sizePt !== n.size || !color || r.font.color !== color)
      )
        fail(n.key)
      for (const [j, field] of ['xEmu', 'yEmu', 'wEmu', 'hEmu'].entries()) {
        const value = Number(shape.bbox?.[field])
        if (!Number.isFinite(value) || Math.abs(value - n.frame[j] * 914400) > 2) fail(n.key)
      }
    }
    for (const e of links) {
      const key = e.from + 'To' + e.to
      const shape = get(key)
      const line = shape?.connector
      const expectedKind = connectorKinds.get(shape?.name) ?? 'straight'
      if (
        line?.kind !== expectedKind ||
        shape.lineNoFill ||
        !shape.lineColor ||
        shape.lineColor !== lineColors.get(shape.name) ||
        line.begin?.shapeId !== get(e.from).id ||
        line.begin?.site !== e.begin ||
        line.end?.shapeId !== get(e.to).id ||
        line.end?.site !== e.end ||
        (line.headEnd?.type ?? 'none') !== 'none' ||
        (line.tailEnd?.type ?? 'none') !== (e.arrow ? 'triangle' : 'none')
      )
        fail(key)
    }
    pages.push({
      page: i + 1,
      pageId: slide.pageId,
      kind: data.kind,
      nodes: nodes.length,
      links: links.length,
      ...(photo ? { photo: true } : {}),
    })
  }
  return pages
}
