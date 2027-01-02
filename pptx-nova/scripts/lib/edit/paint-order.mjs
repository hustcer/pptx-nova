import { readPptxPackage } from '../pptx/pptx-package.mjs'

export function child(node, local, uri = node.uri) {
  const matches = node.children.filter((n) => n.local === local && n.uri === uri)
  if (matches.length !== 1) throw Error('Expected one ' + local + ' in ' + node.qname)
  return matches[0]
}

export function attribute(node, local) {
  const matches = node.attrs.filter((a) => !a.uri && a.local === local)
  if (matches.length !== 1) throw Error('Expected one ' + local + ' on ' + node.qname)
  return matches[0].value
}

// Do not flatten groups into their parent's paint order. Names and numeric
// selectors, however, must be unambiguous across the entire slide.
export function paintOrder(root) {
  const tree = child(child(root, 'cSld'), 'spTree')
  const byName = new Map(),
    ids = new Set()
  function read(parent, path) {
    const rows = []
    for (const node of parent.children) {
      if (node.uri === root.uri && ['nvGrpSpPr', 'grpSpPr', 'extLst'].includes(node.local)) continue
      const nv = {
        sp: 'nvSpPr',
        pic: 'nvPicPr',
        cxnSp: 'nvCxnSpPr',
        grpSp: 'nvGrpSpPr',
        graphicFrame: 'nvGraphicFramePr',
      }[node.local]
      if (node.uri !== root.uri || !nv)
        throw Error('Unsupported paint-order container: ' + node.qname)
      const props = child(child(node, nv), 'cNvPr')
      const id = Number(attribute(props, 'id')),
        name = attribute(props, 'name')
      if (!Number.isSafeInteger(id) || id < 1 || ids.has(id))
        throw Error('Invalid or duplicate shape ID: ' + id)
      ids.add(id)
      const row = { id, name, parentIds: path, zOrder: rows.length, node }
      rows.push(row)
      if (!byName.has(name)) byName.set(name, [])
      byName.get(name).push(row)
      if (node.local === 'grpSp') row.members = read(node, [...path, id])
    }
    return rows
  }
  const rows = read(tree, [])
  function unique(name) {
    const found = byName.get(name) ?? []
    if (found.length !== 1)
      throw Error('Expected one shape named ' + name + ', found ' + found.length)
    return found[0]
  }
  return { tree, rows, unique, byName }
}

export function groupRange(order, groupName, members) {
  if (order.byName.has(groupName)) throw Error('Group name already in use: ' + groupName)
  const start = order.unique(members[0]).zOrder
  for (const [i, name] of members.entries()) {
    if (order.rows[start + i] !== order.unique(name))
      throw Error('Expected adjacent top-level members in paint order: ' + name)
  }
  const next = order.rows[start + members.length]
  if (next && (!next.name.trim() || order.unique(next.name) !== next))
    throw Error('Cannot establish a unique foreground anchor')
  return { start, next }
}

export function groupPlacement(source, slide, groupName, members) {
  if (!source) throw Error('Grouping existing members requires --source <pptx> for paint order')
  const pkg = readPptxPackage(source)
  const page = pkg.slides()[slide]
  if (!page) throw Error('Missing group source slide')
  const { next } = groupRange(paintOrder(pkg.partTree(page.part)), groupName, members)
  if (!next) return []
  return [
    {
      op: 'reorder-shape',
      slide,
      shape: { name: groupName },
      anchor: { name: next.name },
      placement: 'before',
    },
  ]
}
