import {
  readPptxPackage,
  isDrawing,
  isPresentation,
  isRelationship,
} from '../pptx/pptx-package.mjs'
import { digest, requireRecord } from '../reconstruction/io.mjs'

const attr = (node, key) => node?.attrs.find((a) => !a.uri && a.local === key)?.value
const child = (node, key, test = isPresentation) =>
  node?.children.find((n) => test(n) && n.local === key)
const yes = (value) => ['1', 'true'].includes(value)
const kinds = [
  'preset',
  'freeform',
  'textBox',
  'connector',
  'group',
  'chart',
  'table',
  'picture',
  'placeholder',
  'unknown',
]
const chartUris = new Set([
  'http://schemas.openxmlformats.org/drawingml/2006/chart',
  'http://purl.oclc.org/ooxml/drawingml/chart',
  'http://schemas.microsoft.com/office/drawing/2014/chartex',
])

function classify(node, nv, placeholder) {
  if (!isPresentation(node)) return 'unknown'
  switch (node.local) {
    case 'grpSp':
      return 'group'
    case 'cxnSp':
      return 'connector'
    case 'pic':
      return 'picture'
    case 'graphicFrame': {
      const data = child(child(node, 'graphic', isDrawing), 'graphicData', isDrawing)
      if (child(data, 'tbl', isDrawing)) return 'table'
      if (child(data, 'chart', (n) => chartUris.has(n.uri))) return 'chart'
      break
    }
    case 'sp': {
      const props = child(node, 'spPr')
      if (child(props, 'custGeom', isDrawing)) return 'freeform'
      if (yes(attr(child(nv, 'cNvSpPr'), 'txBox'))) return 'textBox'
      if (child(props, 'prstGeom', isDrawing)) return 'preset'
      if (placeholder) return 'placeholder'
    }
  }
  return 'unknown'
}

function shapeText(node) {
  return (
    child(node, 'txBody')
      ?.children.filter((n) => isDrawing(n) && n.local === 'p')
      .map((p) =>
        p.children
          .filter(isDrawing)
          .map((run) => {
            if (run.local === 'br') return '\n'
            if (run.local === 'r') return child(run, 't', isDrawing)?.text ?? ''
            return ''
          })
          .join(''),
      )
      .join('\n') ?? ''
  )
}

function describe(node, parents) {
  const nv = node.children.find((n) => isPresentation(n) && n.local.startsWith('nv'))
  const meta = child(nv, 'cNvPr')
  const ph = child(child(nv, 'nvPr'), 'ph')
  const text = isPresentation(node) && node.local === 'sp' ? shapeText(node) : ''
  const kind = classify(node, nv, ph)
  const locks = child(child(nv, 'cNvSpPr'), 'spLocks', isDrawing)
  const textLocked = yes(attr(locks, 'noTextEdit'))
  const fields = child(node, 'txBody')?.children.some((p) => child(p, 'fld', isDrawing))
  return {
    id: attr(meta, 'id') ?? null,
    name: attr(meta, 'name') ?? '',
    parents,
    element: node.qname,
    kind,
    editScope:
      { picture: 'whole-picture', unknown: 'unverified', placeholder: 'placeholder' }[kind] ??
      'native',
    ...(textLocked ? { textLocked } : {}),
    ...(fields ? { fields } : {}),
    hidden: yes(attr(meta, 'hidden')),
    ...(ph ? { placeholder: attr(ph, 'type') ?? 'obj' } : {}),
    ...(text ? { text } : {}),
  }
}

function planMedia(value) {
  if (!value || typeof value !== 'object') return false
  return (
    value.type === 'picture' ||
    ['image', 'assetSource', 'bytesBase64', 'posterFrame'].some((k) => Object.hasOwn(value, k)) ||
    Object.values(value).some(planMedia)
  )
}

function inspectPlan(bytes, record) {
  const patch = JSON.parse(bytes)
  if (patch?.schemaVersion !== 'pptx-patch/v1' || !Array.isArray(patch.ops) || !patch.ops.length)
    throw Error('Expected nonempty pptx-patch/v1')
  patch.ops.forEach((op, index) => {
    if (typeof op?.op !== 'string' || !op.op.trim())
      throw Error('Invalid patch operation at ' + index)
    if (['add-image', 'set-image', 'add-video'].includes(op.op) || planMedia(op))
      record('planned-media', { index, op: op.op, name: op.name })
  })
  return { sha256: digest(bytes), operations: patch.ops.length }
}

function checkText(expected, parts, findings) {
  if (!Array.isArray(expected) || !expected.length)
    throw Error('Expected a nonempty text requirements array')
  for (const item of expected) {
    requireRecord(item, ['slide', 'id', 'text'], 'text requirement')
    const { slide, id, text } = item
    if (
      !Number.isSafeInteger(slide) ||
      slide < 1 ||
      typeof id !== 'string' ||
      !/^\d+$/.test(id) ||
      typeof text !== 'string' ||
      !text.trim()
    )
      throw Error('Invalid text requirement')
    const page = parts.find((p) => p.slide === slide)
    const hits = page?.objects.filter((o) => o.id === id) ?? []
    const [hit] = hits
    if (
      hits.length !== 1 ||
      hit.hidden ||
      hit.textLocked ||
      hit.fields ||
      hit.text !== text ||
      hit.parents.some((parent) => page.objects.some((o) => o.id === parent && o.hidden))
    )
      findings.push({
        reason: 'editable-text-mismatch',
        blocking: true,
        slide,
        id,
        expected: text,
        matches: hits.length,
        actual: hit?.text,
      })
  }
}

function mediaGraph(pkg, names) {
  const edges = new Map()
  const media = new Map()
  for (const part of names) {
    if (/^ppt\/media\//i.test(part) || /^(image|audio|video)\//i.test(pkg.contentType(part)))
      media.set(part, { part, bytes: pkg.partSize(part), usage: 'unused' })
  }
  const slides = pkg.deliverySlides((owner, edge, target) => {
    const type = edge.type.split('/').at(-1)
    if (!owner && type === 'thumbnail' && target) {
      media.set(target, { part: target, bytes: pkg.partSize(target), usage: 'thumbnail' })
      return
    }
    if (!edges.has(owner)) edges.set(owner, new Map())
    const visual =
      ['image', 'audio', 'video', 'media', 'hdphoto'].includes(type) || media.has(target)
    if (visual && target && !media.has(target))
      media.set(target, { part: target, bytes: pkg.partSize(target), usage: 'unused' })
    edges.get(owner).set(edge.id, { target, external: edge.external, visual, used: false })
  })
  if (!slides.length) throw Error('No registered slides')
  return { slides, edges, media }
}

// Mark references at their markup site. A relationship without a use is not a drawn picture.
function scanMedia(node, context, location, relations, media, record) {
  const pictureFill = node.local === 'blipFill' && (isDrawing(node) || isPresentation(node))
  if (pictureFill && context.object?.editScope === 'native')
    context.object.editScope = 'native-with-picture-fill'
  const image =
    (isDrawing(node) &&
      ['blip', 'videoFile', 'audioFile', 'quickTimeFile', 'wavAudioFile'].includes(node.local)) ||
    (node.uri === 'urn:schemas-microsoft-com:vml' && node.local === 'imagedata') ||
    (node.uri.startsWith('http://schemas.microsoft.com/office/') &&
      ['svgBlip', 'imgLayer', 'media'].includes(node.local))
  if (!image && !pictureFill && !node.attrs.length) return
  const where = () => ({
    ...location,
    id: context.object?.id,
    parents: context.object?.parents,
    element: node.qname,
    role: context.preview
      ? 'preview'
      : context.background
        ? 'background'
        : context.object?.kind === 'picture'
          ? 'picture'
          : 'fill-or-media',
  })
  let linked = false
  for (const a of node.attrs) {
    if (!isRelationship(a) && !(node.local === 'imagedata' && a.local === 'relid')) continue
    const edge = relations?.get(a.value)
    if (!edge?.visual && !image) continue
    linked = true
    if (edge) edge.used = true
    const ref = {
      ...where(),
      relationship: a.value,
      external: edge?.external,
      target: edge?.target,
    }
    if (media.has(edge?.target)) media.get(edge.target).usage = 'referenced'
    record(
      !edge ? 'missing-media-relationship' : edge.external ? 'external-media' : 'embedded-media',
      ref,
    )
  }
  if ((image && !linked) || (pictureFill && !child(node, 'blip', isDrawing)))
    record('unresolved-media', where())
}

// Keep physical parts separate. A master may be shared by multiple pages or unused.
export function nativeInventory(bytes, { nativeOnly = false, patch, expectedText } = {}) {
  const pkg = readPptxPackage(bytes)
  const findings = []
  const record = (reason, location) => findings.push({ reason, blocking: nativeOnly, ...location })
  const plan = patch ? inspectPlan(patch, record) : null
  const parts = []
  const counts = Object.fromEntries(kinds.map((k) => [k, 0]))
  const names = pkg.partNames()
  const { slides, edges, media } = mediaGraph(pkg, names)
  const pages = new Map(slides.map((s) => [s.part, s]))
  const unusedRelationships = []
  const scope = new Set([...pages.keys(), ...pkg.sharedParts])
  for (const part of names) {
    if (!scope.has(part) && !(/\.(xml|vml)$/i.test(part) || pkg.contentType(part).endsWith('+xml')))
      continue
    const root = pkg.partTree(part)
    const objects = []
    const page = pages.get(part)
    const location = { part, slide: page?.slide }
    const relations = edges.get(part)
    const tree = scope.has(part) ? child(child(root, 'cSld'), 'spTree') : undefined
    if (scope.has(part) && (!tree || !isPresentation(root)))
      throw Error('Missing shape tree in ' + part)
    if (tree)
      parts.push({
        ...location,
        root: root.local,
        hidden: page?.hidden,
        layout: page ? pkg.relatedPart(part, undefined, { kind: 'slideLayout' }) : undefined,
        master:
          root.local === 'sldLayout'
            ? pkg.relatedPart(part, undefined, { kind: 'slideMaster' })
            : undefined,
        objects,
      })
    function walk(node, context, member = false) {
      if (
        member &&
        !(isPresentation(node) && ['nvGrpSpPr', 'grpSpPr', 'extLst'].includes(node.local))
      ) {
        const parents =
          context.object?.kind === 'group' ? [...context.object.parents, context.object.id] : []
        const object = describe(node, parents)
        objects.push(object)
        counts[object.kind]++
        context = { ...context, object }
        if (['picture', 'unknown'].includes(object.kind))
          record(object.kind, {
            ...location,
            id: object.id,
            name: object.name,
            parents,
            element: node.qname,
          })
        if (
          page &&
          node.local === 'sp' &&
          object.placeholder &&
          !object.fields &&
          !object.text?.trim()
        )
          record('empty-placeholder', { ...location, id: object.id, name: object.name })
      }
      if (isPresentation(node) && node.local === 'bg') context = { ...context, background: true }
      if (['oleObj', 'Fallback'].includes(node.local)) context = { ...context, preview: true }
      scanMedia(node, context, location, relations, media, record)
      const members = node === tree || (context.object?.kind === 'group' && node.local === 'grpSp')
      for (const next of node.children) walk(next, context, members)
    }
    walk(root, {})
  }
  for (const [part, relations] of edges) {
    for (const [relationship, edge] of relations) {
      if (edge.visual && !edge.used)
        unusedRelationships.push({
          part,
          relationship,
          target: edge.target,
          external: edge.external,
        })
    }
  }

  if (expectedText !== undefined) checkText(expectedText, parts, findings)
  const violations = findings.filter((f) => f.blocking).length
  return {
    schemaVersion: 'native-inventory/v1',
    sha256: digest(bytes),
    nativeOnly,
    plan,
    expectedText,
    status: violations ? 'blocked' : 'ok',
    counts,
    parts,
    media: [...media.values()],
    unusedRelationships,
    findings,
    violations,
  }
}
