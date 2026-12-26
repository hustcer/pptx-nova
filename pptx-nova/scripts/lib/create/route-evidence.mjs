import { isDeepStrictEqual as same } from 'node:util'

const text = (s) => typeof s === 'string' && s.trim().length > 0
function fields(obj, allowed) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).some((k) => !allowed.includes(k))
  )
    throw Error('Unsupported route field')
}
// Bind copy and the local handoff to the declared traversal, independent
// of place storage order, page order and the target's coordinate system.
export function routeEvidence(task) {
  fields(task, [
    'id',
    'audience',
    'pages',
    'assets',
    'brief',
    'required',
    'questions',
    'source',
    'copy',
    'copyFor',
    'caption',
    'photo',
    'comparisonFirst',
  ])
  const { source, copy, caption, photo } = task
  if (task.comparisonFirst !== undefined && typeof task.comparisonFirst !== 'boolean')
    throw Error('Invalid route reading order')
  fields(source, [
    'kind',
    'coordinates',
    'direction',
    'focus',
    'places',
    'before',
    'after',
    'reference',
  ])
  const { coordinates, direction, places, before, after, focus } = source
  if (
    !['schematic', 'plan', 'topology'].includes(coordinates) ||
    direction !== 'ordered' ||
    !['synthetic', 'survey'].includes(source.kind) ||
    (coordinates === 'plan' && (source.kind !== 'survey' || !text(source.reference)))
  )
    throw Error('Invalid route position basis or direction')
  if (
    task.pages !== 3 ||
    ![task.audience, task.brief, caption].every(text) ||
    !Array.isArray(copy) ||
    copy.length !== 3 ||
    !Array.isArray(task.assets) ||
    task.assets.length
  )
    throw Error('Expected three route views without inline assets')
  if (coordinates !== 'plan' && !caption.includes('示意'))
    throw Error('Mark unmeasured routes 示意')
  for (const page of copy) {
    fields(page, ['label', 'title', 'body'])
    if (![page.label, page.title, page.body].every(text)) throw Error('Missing route copy')
  }
  // Two headings plus n original and n-1 proposed stations share 12 node slots.
  if (!Array.isArray(places) || places.length < 3 || places.length > 5)
    throw Error('Expected three to five stations')
  const byId = new Map()
  for (const p of places) {
    fields(p, coordinates === 'topology' ? ['id', 'label'] : ['id', 'label', 'x', 'y'])
    if (
      typeof p.id !== 'string' ||
      !/^[A-Z0-9]$/.test(p.id) ||
      byId.has(p.id) ||
      !text(p.label) ||
      /[\r\n]/.test(p.label)
    )
      throw Error('Invalid station identity or label')
    if (coordinates !== 'topology' && ![p.x, p.y].every(Number.isFinite))
      throw Error('Missing station coordinates')
    byId.set(p.id, p)
  }
  const index = Array.isArray(before) ? before.indexOf(focus) : -1
  if (
    index <= 0 ||
    index === before.length - 1 ||
    before.length !== byId.size ||
    new Set(before).size !== byId.size ||
    before.some((id) => !byId.has(id)) ||
    !same(
      after,
      before.filter((id) => id !== focus),
    )
  )
    throw Error('Expected an ordered route bypassing exactly its interior focus')
  const path = before.map((id) => id + ' ' + byId.get(id).label)
  if (!same(task.copyFor, { path, bypass: focus }))
    throw Error(
      'Route changed. Review the three titles, captions and handoffs before updating copyFor.',
    )
  if (photo !== undefined) {
    fields(photo, ['id', 'sha256', 'anchor', 'span', 'credit'])
    if (
      photo.id !== 'subject' ||
      typeof photo.sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(photo.sha256) ||
      !text(photo.credit)
    )
      throw Error('Invalid photo reference')
    if (photo.anchor === undefined) {
      if (photo.span !== undefined) throw Error('Crop needs a verified photo anchor')
    } else if (
      !Array.isArray(photo.anchor) ||
      photo.anchor.length !== 2 ||
      !photo.anchor.every((v) => Number.isFinite(v) && v >= 0 && v <= 1) ||
      !Number.isFinite(photo.span) ||
      photo.span < 0.1 ||
      photo.span > 1
    )
      throw Error('Invalid photo anchor or crop')
  }
  return { before, after, focus, byId, detail: before.slice(index - 1, index + 2) }
}
