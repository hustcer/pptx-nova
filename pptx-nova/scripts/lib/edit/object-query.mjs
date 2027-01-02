import { digest } from '../reconstruction/io.mjs'

const brief = (value) =>
  typeof value === 'string' && value.length > 120 ? value.slice(0, 119) + '…' : value
const identity = ({ id, name, shapeType }) => ({ id, name: brief(name), shapeType })
const points = (box) => {
  if (!box) return
  const values = ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k) => Number(box[k] ?? NaN))
  if (values.every(Number.isSafeInteger)) return values.map((v) => v / 12700)
}

export function validateInspect(report) {
  if (
    report?.schemaVersion !== 'pptx-inspect/v1' ||
    report.status !== 'success' ||
    !Array.isArray(report.slides) ||
    report.presentation?.slideCount !== report.slides.length ||
    !report.slides.every((s, i) => s?.index === i && Array.isArray(s.shapes))
  )
    throw Error('Expected a complete successful pptx-inspect/v1 report in slide order')
}

function windowOf(rows, { offset = 0, limit = 12 }, project) {
  const items = rows.slice(offset, offset + limit).map(project)
  return {
    total: rows.length,
    offset,
    items,
    nextOffset: offset + items.length < rows.length ? offset + items.length : null,
  }
}

function describe(shape) {
  const path = shape.freeform?.path
  return {
    ...identity(shape),
    bboxPt: points(shape.bbox),
    textPreview: brief(shape.textPreview) || undefined,
    members: shape.groupChildTransforms?.length,
    freeform: shape.freeform && {
      status: shape.freeform.status,
      commandCount: path?.commands.length,
    },
    connector: shape.connector && {
      beginId: shape.connector.begin?.shapeId,
      endId: shape.connector.end?.shapeId,
    },
    targetSlide: shape.clickAction?.targetSlide,
  }
}

function slideRows(slide) {
  const rows = []
  for (const [z, shape] of slide.shapes.entries()) {
    rows.push({ shape, z })
    for (const child of shape.groupChildTransforms ?? []) rows.push({ shape: child, owner: shape })
  }
  return rows
}

export function targetForId(slide, id, rows = slide && slideRows(slide)) {
  if (!slide) throw Error('Slide index out of range')
  const found = rows.filter((r) => r.shape.id === id)
  if (
    found.length !== 1 ||
    found[0].owner ||
    !Number.isSafeInteger(id) ||
    id < 1 ||
    found[0].shape.patchSelector?.id !== id
  )
    throw Error('Missing or ambiguous numeric patch selector')
  return {
    slide: slide.index,
    selector: { shape: { id } },
    resolvedIdentity: { slide: slide.index, id, name: found[0].shape.name ?? null },
  }
}

function overlaps(a, b) {
  if (!a || !b) return false
  return a[0] <= b[0] + b[2] && b[0] <= a[0] + a[2] && a[1] <= b[1] + b[3] && b[1] <= a[1] + a[3]
}

function sample(rows, project) {
  return { total: rows.length, items: rows.slice(0, 8).map(project) }
}

function context(slide, shape, z, count) {
  const linked = [],
    foreground = []
  const box = points(shape.bbox)
  const endpoints = [shape.connector?.begin?.shapeId, shape.connector?.end?.shapeId].filter(
    Number.isSafeInteger,
  )
  for (const [index, other] of slide.shapes.entries()) {
    if (index === z) continue
    if (
      endpoints.includes(other.id) ||
      [other.connector?.begin?.shapeId, other.connector?.end?.shapeId].includes(shape.id)
    )
      linked.push(identity(other))
    if (index > z && overlaps(box, points(other.bbox))) foreground.push(identity(other))
  }
  const animations = (slide.animations ?? []).filter((a) =>
    a.targets?.some((t) => t.shapeId === shape.id),
  )
  const i = slide.index
  return {
    adjacentPairs: [
      [i - 1, i],
      [i, i + 1],
    ].filter(([a, b]) => a >= 0 && b < count),
    connections: sample(linked, (v) => v),
    foregroundBoxCandidates: sample(foreground, (v) => v),
    animationIds: sample(animations, (a) => a.id),
  }
}

export function queryObjects(report, layout, options) {
  const { slide: index, id, name, group, text, detail = 'summary' } = options
  const { slideCount, objectCount, riskCount, actionableRiskCount } = layout.summary
  const result = {
    slideCount,
    objectCount,
    riskCount,
    actionableRiskCount,
    slideSize: report.presentation.slideSize,
  }
  if (index !== undefined && !report.slides[index]) throw Error('Slide index out of range')
  if (detail === 'risks') {
    const risks = layout.risks.filter((r) => index === undefined || r.slide === index)
    const counts = new Map()
    for (const risk of risks) counts.set(risk.code, (counts.get(risk.code) ?? 0) + 1)
    result.byCode = Object.fromEntries(counts)
    result.risks = windowOf(
      risks,
      options,
      ({ slide, objectId, objectName, code, severity, classification }) => ({
        slide,
        objectId,
        objectName: brief(objectName),
        code,
        severity,
        classification,
      }),
    )
    return result
  }
  if (index === undefined) {
    result.slides = windowOf(report.slides, options, (s) => ({
      slide: s.index,
      slideId: s.slideId,
      name: brief(s.name),
      objects: s.shapes.length,
      groups: s.shapes.filter((o) => o.shapeType === 'group').length,
      firstTextPreview: brief(s.shapes.find((o) => o.textPreview)?.textPreview),
    }))
    return result
  }
  const slide = report.slides[index]
  result.slide = {
    index,
    slideId: slide.slideId,
    partName: slide.partName,
    objects: slide.shapes.length,
  }
  const rows = slideRows(slide)
  if (group !== undefined) {
    const parents = rows.filter((r) => r.shape.id === group)
    if (parents.length !== 1 || parents[0].owner || parents[0].shape.shapeType !== 'group')
      throw Error('Expected one top-level group ID on the selected slide')
  }
  const exact = id !== undefined || name !== undefined
  const matches = rows.filter(({ shape, owner }) => {
    if (group !== undefined) return owner?.id === group
    if (id !== undefined) return shape.id === id
    if (name !== undefined) return shape.name === name
    return !owner && (text === undefined || shape.textPreview?.includes(text))
  })
  result.matches = windowOf(matches, options, ({ shape, owner, z }) =>
    owner
      ? {
          ...identity(shape),
          parentId: shape.parentId,
          topLevelGroup: identity(owner),
          identityOnly: true,
        }
      : { ...describe(shape), zOrder: z },
  )
  if (!exact) return result
  if (matches.length !== 1)
    throw Error(
      matches.length
        ? 'Ambiguous object identity. Matching IDs include ' +
            matches
              .slice(0, 8)
              .map((r) => r.shape.id)
              .join(', ')
        : 'Object not found',
    )
  const row = matches[0],
    { shape, z, owner } = row
  if (owner) {
    if (detail !== 'summary')
      throw Error('Only group member identities are disclosed. Inspect the owning group.')
    return result
  }
  result.target = targetForId(slide, shape.id, rows)
  result.context = context(slide, shape, z, slideCount)
  result.risks = sample(
    layout.risks.filter(
      (r) =>
        r.slide === index &&
        (r.objectId === shape.id || r.objectId === null || r.objectId === undefined),
    ),
    (r) => ({ code: r.code, severity: r.severity, classification: r.classification }),
  )
  const path = shape.freeform?.path
  if (path)
    result.path = {
      width: path.width,
      height: path.height,
      commandCount: path.commands.length,
      contours: path.commands.filter((c) => c.type === 'move').length,
      sha256: digest(JSON.stringify(path)),
    }
  if (detail === 'path') {
    if (!path) throw Error('Target does not disclose an editable freeform path')
    result.path.commands = path.commands
  }
  if (detail === 'full') result.object = shape
  return result
}
