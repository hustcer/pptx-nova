import { readPptxPackage } from '../pptx/pptx-package.mjs'

// Only the generated, straight rectangle-to-rectangle links are covered.
// An extension with the same local name cannot stand in for DrawingML.
const P = [
  'http://schemas.openxmlformats.org/presentationml/2006/main',
  'http://purl.oclc.org/ooxml/presentationml/main',
]
const A = [
  'http://schemas.openxmlformats.org/drawingml/2006/main',
  'http://purl.oclc.org/ooxml/drawingml/main',
]
const attr = (n, key) => n.attrs.find((a) => !a.uri && a.local === key)?.value
function need(ok, why) {
  if (!ok) throw Error('Native arrow readback: ' + why)
}
function children(n, key, ns = A) {
  return n.children.filter((c) => ns.includes(c.uri) && c.local === key)
}
function one(n, key, ns = A) {
  const items = children(n, key, ns)
  need(items.length === 1, 'expected one ' + key)
  return items[0]
}
const on = (v) => v === '1' || v === 'true'
function frame(shape, preset = 'rect') {
  const props = one(shape, 'spPr', P)
  const xf = one(props, 'xfrm'),
    off = one(xf, 'off'),
    ext = one(xf, 'ext')
  const x = Number(attr(off, 'x')),
    y = Number(attr(off, 'y')),
    w = Number(attr(ext, 'cx')),
    h = Number(attr(ext, 'cy'))
  const horizontal = on(attr(xf, 'flipH')),
    vertical = on(attr(xf, 'flipV'))
  need(
    Number(attr(xf, 'rot') ?? 0) === 0 &&
      [x, y, w, h].every(Number.isSafeInteger) &&
      w >= 0 &&
      h >= 0,
    'invalid transform',
  )
  if (shape.local === 'cxnSp') {
    need(attr(one(props, 'prstGeom'), 'prst') === 'line', 'unexpected connector geometry')
    return [
      [horizontal ? x + w : x, vertical ? y + h : y],
      [horizontal ? x : x + w, vertical ? y : y + h],
    ]
  }
  need(
    !horizontal && !vertical && w > 0 && h > 0 && attr(one(props, 'prstGeom'), 'prst') === preset,
    'invalid node',
  )
  return [
    [x + w / 2, y],
    [x, y + h / 2],
    [x + w / 2, y + h],
    [x + w, y + h / 2],
  ]
}
export function indexPage(tree, renames = []) {
  const entries = []
  const shapes = one(one(tree, 'cSld', P), 'spTree', P)
  for (const shape of shapes.children) {
    if (
      !P.includes(shape.uri) ||
      !['sp', 'cxnSp', 'graphicFrame', 'pic', 'grpSp'].includes(shape.local)
    )
      continue
    const nv = shape.children.find((n) => P.includes(n.uri) && n.local.startsWith('nv'))
    if (!nv) continue
    const props = one(nv, 'cNvPr', P)
    entries.push({
      shape,
      nv,
      id: attr(props, 'id'),
      name: attr(props, 'name'),
      hidden: on(attr(props, 'hidden')),
    })
  }
  return (name, kind = 'sp') => {
    for (const op of renames) if (op.shape.name === name) name = op.name
    const matches = entries.filter((e) => e.name === name)
    const item = matches[0]
    need(
      matches.length === 1 &&
        item.shape.local === kind &&
        !item.hidden &&
        item.id &&
        entries.filter((e) => e.id === item.id).length === 1,
      'missing, ambiguous or hidden ' + name,
    )
    return item
  }
}
// A freeform's points are local to its frame. A reflection can reverse a
// route while preserving every local command and the inspected bounding box.
export function checkFreeformArrow(item, expected) {
  const props = one(item.shape, 'spPr', P)
  const xf = one(props, 'xfrm')
  need(
    Number(attr(xf, 'rot') ?? 0) === 0 &&
      ['flipH', 'flipV'].every((k) => ['0', 'false'].includes(attr(xf, k) ?? '0')) &&
      children(props, 'noFill').length === 1 &&
      children(props, 'custGeom').length === 1,
    'transformed route stroke ' + item.name,
  )
  const path = one(one(one(props, 'custGeom'), 'pathLst'), 'path')
  need(['1', 'true'].includes(attr(path, 'stroke') ?? '1'), 'invisible path ' + item.name)
  checkLine(props, expected, item.name, { freeform: true })
}
function checkLine(props, expected, name, { freeform = false } = {}) {
  const line = one(props, 'ln')
  const color = one(one(line, 'solidFill'), 'srgbClr')
  const dash = children(line, 'prstDash')
  const ends = freeform
    ? !children(line, 'headEnd').length && !children(line, 'tailEnd').length
    : attr(one(line, 'headEnd'), 'type') === 'none' &&
      expected.tailEnd?.type &&
      attr(one(line, 'tailEnd'), 'type') === expected.tailEnd.type &&
      attr(one(line, 'tailEnd'), 'w') === 'lg' &&
      (attr(one(line, 'tailEnd'), 'len') ?? 'med') === 'med'
  need(
    ends &&
      !children(line, 'noFill').length &&
      !children(line, 'custDash').length &&
      Number(attr(line, 'w')) === Math.round(parseFloat(expected.width) * 12700) &&
      attr(color, 'val')?.toUpperCase() === expected.color.toUpperCase() &&
      color.children.length === 0 &&
      (expected.dash
        ? dash.length === 1 && attr(dash[0], 'val') === expected.dash
        : dash.length === 0),
    'hidden or altered arrow ' + name,
  )
}
export function checkDirectedLinks(tree, links, shape = indexPage(tree)) {
  for (const link of links) {
    const arrow = shape(link.name, 'cxnSp')
    const sites = one(arrow.nv, 'cNvCxnSpPr', P)
    const actual = frame(arrow.shape)
    // Even valid site IDs can route through a node if it has been moved
    // across its neighbour. The gap on the outgoing axis must stay positive.
    const axis = link.begin.site === 2 ? 1 : 0
    need(actual[1][axis] > actual[0][axis], 'misrouted or collapsed link ' + link.name)
    for (const [i, end] of [link.begin, link.end].entries()) {
      const binding = one(sites, i ? 'endCxn' : 'stCxn')
      const node = shape(end.shape.name)
      const target = frame(node.shape)[end.site]
      need(
        attr(binding, 'id') === node.id &&
          attr(binding, 'idx') === String(end.site) &&
          target?.every((v, j) => Math.abs(v - actual[i][j]) <= 1),
        'unbound or misrouted link ' + link.name,
      )
    }
    checkLine(one(arrow.shape, 'spPr', P), link.line, link.name)
  }
}
const compact = (text) => text.replace(/\s/g, '')
function copy(item) {
  const body = one(item.shape, 'txBody', P)
  return compact(
    children(body, 'p')
      .flatMap((p) => children(p, 'r'))
      .flatMap((r) => children(r, 't'))
      .map((t) => t.text)
      .join(''),
  )
}
// Compare the native shape with inspect before using its slide-local ID as evidence.
export function checkStation(item, shape, label, preset, fill) {
  const sites = frame(item.shape, preset)
  const { xEmu: x, yEmu: y, wEmu: w, hEmu: h } = shape.bbox
  const color = one(one(one(item.shape, 'spPr', P), 'solidFill'), 'srgbClr')
  need(
    sites[1][0] === x && sites[0][1] === y && sites[3][0] === x + w && sites[2][1] === y + h,
    'station frame mismatch ' + item.name,
  )
  need(copy(item) === compact(label), 'station label mismatch ' + item.name)
  need(
    attr(color, 'val')?.toUpperCase() === fill.toUpperCase() && !color.children.length,
    'station emphasis mismatch ' + item.name,
  )
}
export function verifyStoryLinks(file, lock, patch) {
  const pkg = readPptxPackage(file)
  const slides = pkg.slides()
  need(
    slides.length === lock.slides.length && slides.every((s) => !s.hidden),
    'missing or hidden story page',
  )
  const trees = slides.map((s) => pkg.partTree(s.part))
  // checkStory has already validated this suffix. Morph can rename any
  // endpoint or connector, including several times on the same slide.
  const indexes = trees.map((tree, i) =>
    indexPage(
      tree,
      patch.ops.filter((o) => o.slide === i && o.op === 'set-shape' && o.name),
    ),
  )
  const links = patch.ops.filter((o) => o.op === 'add-connector')
  const { handoffs } = lock.decisionStory.visual
  const steps = lock.decisionStory.brief.route.path.length
  need(links.length === handoffs.length + steps - 1, 'incomplete story links')
  for (const page of [0, 2])
    checkDirectedLinks(
      trees[page],
      links.filter((o) => o.slide === page),
      indexes[page],
    )
  for (let i = 0; i < steps; i++) {
    const name = 'S2_StepTitle' + i
    const title = patch.ops.find(
      (o) => o.slide === 2 && o.op === 'set-text-frame' && o.shape.name === name && o.text,
    )
    need(title && copy(indexes[2](name)) === compact(title.text), 'route drift for ' + name)
  }
  for (const { arrow, targetSlide, title, section } of handoffs) {
    const link = links.find((o) => o.name === arrow)
    const target = indexes[targetSlide]
    need(
      link &&
        copy(indexes[0](link.begin.shape.name)) === compact(section) &&
        copy(indexes[0](link.end.shape.name)) === compact(title) &&
        copy(target('S' + targetSlide + '_Title')) === compact(title) &&
        copy(target('S' + targetSlide + '_Section')) === compact(section),
      'destination drift for ' + arrow,
    )
  }
  return { arrows: links.length, handoffs: handoffs.length }
}
