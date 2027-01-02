import { isDeepStrictEqual as equal } from 'node:util'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { attribute, child, paintOrder, groupRange } from './paint-order.mjs'
import { validateInspect } from './object-query.mjs'
import { requireRecord } from '../reconstruction/io.mjs'

function need(ok, message) {
  if (!ok) throw Error(message)
}

export function checkGroupSpec(spec) {
  requireRecord(
    spec,
    ['sourceSha256', 'slideId', 'subjectId', 'role', 'groupName', 'members', 'dxEmu', 'dyEmu'],
    'group verification',
  )
  const { sourceSha256, slideId, subjectId, role, groupName, members, dxEmu, dyEmu } = spec
  need(
    typeof sourceSha256 === 'string' && /^[a-f0-9]{64}$/.test(sourceSha256),
    'Expected sourceSha256',
  )
  need(Number.isSafeInteger(slideId) && slideId > 0, 'Expected stable slideId')
  need(
    Array.isArray(members) &&
      members.length >= 2 &&
      new Set([groupName, ...members]).size === members.length + 1,
    'Expected distinct group and member names',
  )
  need(
    [subjectId, role, groupName, ...members].every((v) => typeof v === 'string' && v.trim()),
    'Expected subjectId, role and nonempty names',
  )
  need(
    [dxEmu, dyEmu].every(Number.isSafeInteger) && (dxEmu !== 0 || dyEmu !== 0),
    'Expected a nonzero integer EMU translation',
  )
}

const identity = ({ id, name, zOrder, parentIds }) => ({ id, name, zOrder, parentIds })
function read(snapshot, slideId) {
  const { file, report } = snapshot
  validateInspect(report)
  const pages = report.slides.filter((p) => p.slideId === slideId)
  need(pages.length === 1, 'Missing or ambiguous slideId ' + slideId)
  const page = pages[0],
    pkg = readPptxPackage(file)
  need(pkg.slides()[page.index]?.part === page.partName, 'Inspect slide part mismatch')
  const root = pkg.partTree(page.partName),
    order = paintOrder(root)
  need(
    page.shapes.length === order.rows.length &&
      order.rows.every(
        ({ id, name }, i) => page.shapes[i].id === id && page.shapes[i].name === name,
      ),
    'Inspect shape identity or paint order mismatch',
  )
  return { pkg, root, order, page }
}

function unchangedParts(before, after) {
  const part = before.page.partName
  need(
    part === after.page.partName && before.page.index === after.page.index,
    'Unexpected slide relocation',
  )
  need(equal(before.pkg.partNames(), after.pkg.partNames()), 'Package parts changed')
  for (const key of before.pkg.partNames()) {
    if (key !== part)
      need(
        before.pkg.partBytes(key).equals(after.pkg.partBytes(key)),
        'Unrelated package part changed: ' + key,
      )
  }
}

function groupState(state, spec) {
  const { order, page } = state
  const row = order.unique(spec.groupName)
  need(!row.parentIds.length && row.members, 'Expected a top-level group: ' + row.name)
  const shape = page.shapes[row.zOrder]
  need(shape.shapeType === 'group' && shape.patchSelector?.id === row.id, 'Group selector mismatch')
  need(
    equal(
      row.members.map((m) => m.name),
      spec.members,
    ),
    'Group membership or order changed: ' + row.name,
  )
  const children = shape.groupChildTransforms?.filter((c) => c.parentId === row.id)
  need(
    equal(
      children?.map((c) => [c.id, c.name]),
      row.members.map((m) => [m.id, m.name]),
    ),
    'Group readback does not cover its members',
  )
  for (const m of row.members) order.unique(m.name)
  const xfrm = child(child(row.node, 'grpSpPr'), 'xfrm', pageDrawingNamespace(row.node))
  const off = child(xfrm, 'off')
  const bbox = shape.bbox
  const frame = [...pair(off), ...pair(child(xfrm, 'ext'), 'cx', 'cy')]
  need(
    equal(frame, [bbox?.xEmu, bbox?.yEmu, bbox?.wEmu, bbox?.hEmu]),
    'Group frame differs from inspect',
  )
  return { row, off, xfrm, frame }
}

// Grouping must not introduce a click action, a visibility flag, a lock,
// an effect or a second transform that disappears when we unwrap the group.
function checkNewWrapper(row, xfrm) {
  const nv = child(row.node, 'nvGrpSpPr')
  const properties = child(row.node, 'grpSpPr')
  const identity = child(nv, 'cNvPr')
  const locks = child(nv, 'cNvGrpSpPr')
  const application = child(nv, 'nvPr')
  need(
    row.node.children.length === row.members.length + 2 &&
      nv.children.length === 3 &&
      properties.children.length === 1 &&
      [row.node, nv, properties, locks, application, xfrm].every((n) => !n.attrs.length) &&
      [identity, locks, application].every((n) => !n.children.length) &&
      identity.attrs.length === 2 &&
      xfrm.children.length === 4 &&
      xfrm.children.every((n) => n.attrs.length === 2 && !n.children.length),
    'Unexpected group properties: ' + row.name,
  )
}

function pageDrawingNamespace(node) {
  return node.uri === 'http://purl.oclc.org/ooxml/presentationml/main'
    ? 'http://purl.oclc.org/ooxml/drawingml/main'
    : 'http://schemas.openxmlformats.org/drawingml/2006/main'
}
function pair(node, x = 'x', y = 'y') {
  return [x, y].map((k) => {
    const raw = attribute(node, k)
    need(/^-?\d+$/.test(raw) && Number.isSafeInteger(Number(raw)), 'Invalid transform ' + k)
    return Number(raw)
  })
}

// Compare the entire slide after undoing exactly one structural change on a
// private XML copy. This includes timing, navigation, text, styles and masks.
function checkGrouping(source, grouped, group, spec) {
  const { start } = groupRange(source.order, spec.groupName, spec.members)
  const { row, xfrm, frame } = group
  need(row.zOrder === start, 'Group crossed a foreground or background object: ' + row.name)
  const original = source.order.rows.slice(start, start + spec.members.length)
  checkNewWrapper(row, xfrm)
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity
  for (const member of original) {
    const box = source.page.shapes[member.zOrder].bbox
    need(
      [box?.xEmu, box?.yEmu, box?.wEmu, box?.hEmu].every(Number.isSafeInteger),
      'Missing member frame: ' + member.name,
    )
    left = Math.min(left, box.xEmu)
    top = Math.min(top, box.yEmu)
    right = Math.max(right, box.xEmu + box.wEmu)
    bottom = Math.max(bottom, box.yEmu + box.hEmu)
  }
  need(
    equal(frame, [left, top, right - left, bottom - top]),
    'Group frame does not match the selected members',
  )
  need(
    equal(
      original.map((m) => m.id),
      row.members.map((m) => m.id),
    ),
    'Member IDs changed',
  )
  need(
    equal(pair(child(xfrm, 'chOff')), frame.slice(0, 2)) &&
      equal(pair(child(xfrm, 'chExt'), 'cx', 'cy'), frame.slice(2)),
    'Grouping changed the child coordinate system',
  )
  const ids = new Set([row.id, ...original.map((m) => m.id)])
  for (const animation of source.page.animations ?? [])
    need(
      !animation.targets.some((t) => ids.has(t.shapeId)),
      'Animated member requires a separate edit: ' + animation.id,
    )
  const root = structuredClone(grouped.root)
  const tree = child(child(root, 'cSld'), 'spTree')
  const index = grouped.order.tree.children.indexOf(row.node)
  tree.children.splice(index, 1, ...row.members.map((m) => m.node))
  need(equal(root, source.root), 'Grouping changed members or unrelated slide content')
}

export function verifyGroupEdit(spec, source, grouped, moved) {
  checkGroupSpec(spec)
  need(source.sha256 === spec.sourceSha256, 'Stale source binding')
  const first = read(source, spec.slideId)
  const before = grouped ? read(grouped, spec.slideId) : first
  const after = read(moved, spec.slideId)
  const a = groupState(before, spec),
    b = groupState(after, spec)
  const ids = new Set([a.row.id, ...a.row.members.map((m) => m.id)])
  for (const shape of before.page.shapes) {
    for (const { connector } of [shape, ...(shape.groupConnectors ?? [])]) {
      need(
        !connector || (!ids.has(connector.begin?.shapeId) && !ids.has(connector.end?.shapeId)),
        'Connector binding requires a separate edit: ' + shape.name,
      )
    }
  }
  need(
    a.row.members.every((m) => !m.members && m.node.local !== 'cxnSp'),
    'Nested groups and connectors require separate verification',
  )
  if (grouped) {
    unchangedParts(first, before)
    checkGrouping(first, before, a, spec)
  }
  unchangedParts(before, after)
  const [x, y, w, h] = a.frame
  need(equal(b.frame, [x + spec.dxEmu, y + spec.dyEmu, w, h]), 'Unexpected group translation')
  // The parsed moved tree belongs to this invocation. No package bytes are modified.
  for (const attr of b.off.attrs)
    if (!attr.uri && ['x', 'y'].includes(attr.local)) attr.value = attribute(a.off, attr.local)
  need(equal(before.root, after.root), 'Movement changed more than the group offset')
  const anchor = before.order.rows[a.row.zOrder + 1]
  return {
    instance: { slideId: spec.slideId, subjectId: spec.subjectId, role: spec.role },
    slide: before.page.index,
    part: before.page.partName,
    group: identity(a.row),
    translationEmu: [spec.dxEmu, spec.dyEmu],
    originalMembers: grouped
      ? spec.members.map((name) => identity(first.order.unique(name)))
      : undefined,
    members: a.row.members.map(identity),
    foreground: anchor ? identity(anchor) : null,
    beforeEmu: a.frame,
    afterEmu: b.frame,
    animationIds: (before.page.animations ?? [])
      .filter((a) => a.targets.some((t) => t.shapeId === b.row.id))
      .map((a) => a.id),
  }
}
