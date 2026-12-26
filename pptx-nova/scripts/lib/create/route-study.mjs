// Development study only. Cartesian owns typography, node fit and the stage.
// No coordinates are inferred from a photograph. All frames below are in inches.
import { isDeepStrictEqual as same } from 'node:util'
import { DESIGN } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { composeCartesianDeck } from '../../../assets/deckkits/cartesian/components.mjs'
import {
  routeExhibit as style,
  styleRouteExhibit,
} from '../../../assets/deckkits/cartesian/exhibit.mjs'
import { finishDesign } from '../../../assets/deckkits/shared/design-contract.mjs'
import { canonicalSha256V1 } from '../runtime/canonical-json.mjs'
import { fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { directedLink } from './directed-links.mjs'

const marker = 'pptx-nova-route-study/v1#'
export const isRouteStudy = (content) => content?.meta?.style?.startsWith?.(marker) === true
const { type } = style
const [left, top, width, height] = DESIGN.cartesian.families[type].variants.wide.regions.stage
const inch = (v) => Number(v.toFixed(6)) + 'in'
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
function validate(task) {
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
  const ids = new Set()
  for (const p of places) {
    fields(p, coordinates === 'topology' ? ['id', 'label'] : ['id', 'label', 'x', 'y'])
    if (
      typeof p.id !== 'string' ||
      !/^[A-Z0-9]$/.test(p.id) ||
      ids.has(p.id) ||
      !text(p.label) ||
      /[\r\n]/.test(p.label)
    )
      throw Error('Invalid station identity or label')
    if (coordinates !== 'topology' && ![p.x, p.y].every(Number.isFinite))
      throw Error('Missing station coordinates')
    ids.add(p.id)
  }
  if (
    !Array.isArray(before) ||
    before.length !== ids.size ||
    new Set(before).size !== ids.size ||
    before.some((id) => !ids.has(id)) ||
    before.indexOf(focus) <= 0 ||
    before.at(-1) === focus ||
    !same(
      after,
      before.filter((id) => id !== focus),
    )
  )
    throw Error('Expected an ordered route bypassing exactly its interior focus')
  const path = before.map((id) => id + ' ' + places.find((p) => p.id === id).label)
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
}

// Each panel uses the full original extent, even when the proposal omits its extreme point.
function projection(points, [x, y, w, h], [nw, nh]) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y)
  const minX = Math.min(...xs),
    minY = Math.min(...ys)
  const dx = Math.max(...xs) - minX,
    dy = Math.max(...ys) - minY
  const scale = Math.min(dx ? (w - nw) / dx : Infinity, dy ? (h - nh) / dy : Infinity)
  if (!Number.isFinite(scale) || scale <= 0 || !Number.isFinite(dx + dy))
    throw Error('Degenerate route extent')
  return {
    scale,
    origin: [x + (w - scale * dx) / 2 - scale * minX, y + (h - scale * dy) / 2 - scale * minY],
  }
}

export function planRouteStudy(task) {
  validate(task)
  const { source, copy, photo } = task
  const { before, after, focus, places } = source
  const topology = source.coordinates === 'topology'
  const points = before.map((id, i) => {
    const p = places.find((p) => p.id === id)
    return topology ? { ...p, x: i, y: 0 } : p
  })
  // Copy belongs to a view. Bind names and photo crops after ordering the views.
  const order = task.comparisonFirst ? [2, 0, 1] : [0, 1, 2]
  const outline = order.map((i) => {
    const page = copy[i]
    return {
      type,
      title: page.title,
      purpose: page.body,
      layoutIntent: page.label + (photo && i < 2 ? '   ·   ' + photo.credit : ''),
      rhythm: ['anchor', 'breathing', 'dense'][i],
      proofObject: { kind: i === 1 || topology ? 'logical' : 'physical', proves: page.body },
    }
  })
  const specimens = []
  const views = outline.map((_, slide) => {
    const nodes = [],
      panels = []
    const node = (cx, cy, w, h, value, size, fill = 'card') => {
      if (!Number.isFinite(cx + cy)) throw Error('Invalid projected route')
      const box = {
        x: (cx - w / 2) / width,
        y: (cy - h / 2) / height,
        w: w / width,
        h: h / height,
        text: value,
        shape: 'rectangle',
        size,
        fill,
      }
      if (
        nodes.some(
          (b) =>
            box.x < b.x + b.w + 0.005 &&
            b.x < box.x + box.w + 0.005 &&
            box.y < b.y + b.h + 0.015 &&
            b.y < box.y + box.h + 0.015,
        )
      )
        throw Error('Route labels collide. Split the view or reduce density.')
      nodes.push(box)
      return 'S' + slide + '_ExhibitNode' + (nodes.length - 1)
    }
    const local = order[slide] === 1,
      compare = order[slide] === 2
    const inset = photo && !compare ? height + style.photo.gap : 0
    const layout = compare ? style.comparison : local ? style.detail : style.overview
    function panel(path, x, w, heading) {
      const round = !topology && !local
      const nw = layout.width,
        nh = round ? nw : layout.height
      const y = layout.top
      const region = projection(
        local ? path.map((id, i) => ({ x: i, y: 0 })) : points,
        [x + 0.08, y, w - 0.16, height - y - 0.06],
        [nw, nh],
      )
      const h = style.heading
      if (heading)
        region.heading = node(x + w / 2, h.center, h.width, h.height, heading, h.size, 'bg')
      const stations = path.map((id, i) => {
        const p = points.find((p) => p.id === id)
        const cx = region.origin[0] + (local ? i : p.x) * region.scale,
          cy = region.origin[1] + (local ? 0 : p.y) * region.scale
        const name = node(
          cx,
          cy,
          nw,
          nh,
          id + (local ? '  ' : '\n') + p.label,
          layout.size,
          id === focus ? 'line' : 'card',
        )
        if (round) nodes.at(-1).shape = 'oval'
        return { id, name, cx: cx + left, cy: cy + top, w: nw, h: nh }
      })
      panels.push({ ...region, stations, kind: local || topology ? 'logical' : 'physical' })
    }
    if (compare) {
      const w = (width - layout.gap) / 2
      panel(before, 0, w, '原路线')
      panel(after, width - w, w, '提议路线')
    } else {
      const index = before.indexOf(focus)
      panel(local ? before.slice(index - 1, index + 2) : before, inset, width - inset)
    }
    const view = { panels }
    if (photo && !compare) {
      const span = local && photo.anchor ? photo.span : 1
      const [ax, ay] = photo.anchor ?? [0.5, 0.5]
      const offset = (v) => Math.max(0, Math.min(1 - span, v - span / 2))
      const x = offset(ax),
        y = offset(ay)
      const side = local ? style.photo.detailSize : height
      view.picture = {
        slotId: style.photo.slotId,
        id: photo.id,
        sha256: photo.sha256,
        anchor: photo.anchor ?? null,
        crop: { left: x, top: y, right: 1 - span - x, bottom: 1 - span - y },
        frame: [left + (height - side) / 2, top + (height - side) / 2, side, side],
      }
    }
    specimens.push({ kind: 'nodes', nodes })
    return view
  })
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: task.brief,
    artDirection: {
      mode: 'read',
      audience: task.audience,
      idea: task.comparisonFirst ? '同尺度对照、全貌、交接' : '全貌、交接、同尺度对照',
      restraint: task.caption,
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: DESIGN.id },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    assumptions: [task.caption],
    slides: outline,
    routeStudy: { task, views },
  }
  const content = {
    meta: { deckkit: 'cartesian', designScope: 'excerpt', style: marker + canonicalSha256V1(task) },
    slides: lock.slides.map(({ type, title, purpose, layoutIntent }, i) => ({
      type,
      layoutId: 'wide',
      data: {
        label: layoutIntent,
        title,
        body: purpose,
        source: task.caption,
        specimen: specimens[i],
      },
    })),
  }
  return { content, lock }
}

// Clip each directed stroke to its two labels. Keep the arrow wings in the same
// editable freeform. No attachment is implied when the drawing is edited.
function stroke(slide, name, a, b, color) {
  const dx = b.cx - a.cx,
    dy = b.cy - a.cy,
    len = Math.hypot(dx, dy)
  const ux = dx / len,
    uy = dy / len
  const trim = (p) => p.w / 2 + 0.04
  if (len - trim(a) - trim(b) < 0.14) throw Error('Route segment too short for an arrow')
  const start = [a.cx + trim(a) * ux, a.cy + trim(a) * uy],
    end = [b.cx - trim(b) * ux, b.cy - trim(b) * uy]
  const wing = (s) => [end[0] - 0.09 * ux + s * 0.052 * uy, end[1] - 0.09 * uy - s * 0.052 * ux]
  const points = [start, end, wing(1), end, wing(-1)]
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1])
  const x = Math.min(...xs),
    y = Math.min(...ys),
    w = Math.max(...xs) - x,
    h = Math.max(...ys) - y
  if (x < left || y < top || x + w > left + width || y + h > top + height)
    throw Error('Route stroke outside stage')
  const units = (v) => Math.round(v * 100000)
  return [
    {
      op: 'add-freeform',
      slide,
      name,
      x: inch(x),
      y: inch(y),
      w: inch(w),
      h: inch(h),
      path: {
        width: units(w),
        height: units(h),
        commands: points.map(([px, py], i) => ({
          type: i === 0 || i === 2 ? 'move' : 'line',
          x: units(px - x),
          y: units(py - y),
        })),
      },
    },
    {
      op: 'set-shape',
      slide,
      shape: { name },
      fill: { type: 'none' },
      line: { color, width: style.strokeWidth },
    },
  ]
}

// Do not draw a shortcut through an unrelated station. Test the continuous
// centerline against circular labels before clipping the two connected ends.
function checkClearance(a, b, stations) {
  const dx = b.cx - a.cx,
    dy = b.cy - a.cy
  for (const p of stations) {
    if (p === a || p === b) continue
    const t = Math.max(
      0,
      Math.min(1, ((p.cx - a.cx) * dx + (p.cy - a.cy) * dy) / (dx * dx + dy * dy)),
    )
    if (Math.hypot(p.cx - a.cx - t * dx, p.cy - a.cy - t * dy) < p.w / 2 + 0.08)
      throw Error('Route crosses station ' + p.id)
  }
}
export function verifyStudyPhoto(photo, assets) {
  const { slotId, kind, fitPolicy } = style.photo
  const asset = assets?.resolveImageSlot({ imageSlots: { [slotId]: photo.id } }, slotId)
  if (
    !asset ||
    asset.path !== 'subject.jpg' ||
    asset.mime !== 'image/jpeg' ||
    asset.kind !== kind ||
    asset.slotId !== slotId ||
    asset.fitPolicy !== fitPolicy ||
    asset.entry.status !== 'available' ||
    !text(asset.entry.source?.kind) ||
    !text(asset.entry.licenseRisk) ||
    ['blocked', 'unknown'].includes(asset.entry.licenseRisk.toLowerCase())
  )
    throw Error('Expected the registered study photograph')
  if (fileSha256(asset.absolutePath) !== photo.sha256) throw Error('Route photograph changed')
  const pixels = asset.entry.pptxUse?.sourcePixels
  if (!pixels || Math.abs(pixels.width / pixels.height - 1) > 0.001)
    throw Error('Expected a measured square study photo')
  return asset
}

export function buildRouteStudy(content, lock, assets) {
  const { task } = lock.routeStudy
  const plan = planRouteStudy(task)
  if (
    !same(content, plan.content) ||
    Object.keys(plan.lock).some((k) => !same(plan.lock[k], lock[k]))
  )
    throw Error('Route content or object mapping changed')
  const { patch, layouts, warnings } = composeCartesianDeck(DESIGN, content)
  styleRouteExhibit(DESIGN, patch.ops, plan.lock.routeStudy)
  const asset = task.photo ? verifyStudyPhoto(task.photo, assets) : null
  for (const [slide, view] of plan.lock.routeStudy.views.entries()) {
    if (view.picture) {
      const name = 'S' + slide + '_ExhibitPhoto'
      const [x, y, w, h] = view.picture.frame.map(inch)
      patch.ops.push(
        {
          op: 'add-image',
          slide,
          name,
          x,
          y,
          w,
          h,
          assetSource: { path: asset.path, mimeType: asset.mime },
        },
        { op: 'set-image', slide, shape: { name }, crop: view.picture.crop },
      )
    }
    for (const [index, panel] of view.panels.entries()) {
      for (const [i, b] of panel.stations.entries()) {
        if (!i) continue
        const a = panel.stations[i - 1],
          name = 'S' + slide + '_ExhibitPath' + index + '_' + a.id + '_' + b.id
        const color = DESIGN.colors[style.strokeColors[index]]
        if (panel.kind === 'logical')
          patch.ops.push(directedLink(slide, name, a.name, b.name, color))
        else {
          checkClearance(a, b, panel.stations)
          patch.ops.push(...stroke(slide, name, a, b, color))
        }
      }
    }
  }
  return { ...finishDesign(DESIGN, content, patch, layouts), warnings }
}
