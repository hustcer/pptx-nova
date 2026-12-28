// Inspect exposes the fill kind but not the stop list or shadow. Check the
// DrawingML subset emitted by renderDiagram, including theme identity.
import { indexPage } from './link-readback.mjs'

const drawing = [
  'http://schemas.openxmlformats.org/drawingml/2006/main',
  'http://purl.oclc.org/ooxml/drawingml/main',
]
const attr = (node, key) => node?.attrs.find((a) => !a.uri && a.local === key)?.value
const is = (node, key) => drawing.includes(node?.uri) && node.local === key
const one = (nodes) => (nodes.length === 1 ? nodes[0] : undefined)
const ratio = (value) => String(Math.round(value * 100000))

function colorMatches(parent, spec) {
  const color = one(parent.children)
  const scheme = spec.color?.schemeClr ?? spec.schemeClr
  if (scheme) {
    if (!is(color, 'schemeClr') || attr(color, 'val') !== scheme) return false
  } else if (!is(color, 'srgbClr') || !spec.color || attr(color, 'val') !== spec.color) return false

  const alpha = spec.alpha ?? spec.color?.alpha ?? 1
  if (color.children.length === 0) return alpha === 1
  const opacity = one(color.children)
  return is(opacity, 'alpha') && attr(opacity, 'val') === ratio(alpha)
}

function fillMatches(props, fill) {
  const node = one(
    props.children.filter((n) => drawing.includes(n.uri) && n.local.endsWith('Fill')),
  )
  if (fill.type === 'none') return is(node, 'noFill')
  if (fill.type === 'solid') return is(node, 'solidFill') && colorMatches(node, fill)
  if (fill.type !== 'gradient' || !is(node, 'gradFill') || node.children.length !== 2) return false
  const [list, axis] = node.children
  // DrawingML linear gradients use the opposite rotation to the patch angle.
  return (
    is(list, 'gsLst') &&
    is(axis, 'lin') &&
    attr(axis, 'ang') === String(((360 - fill.angle) % 360) * 60000) &&
    ['0', 'false'].includes(attr(axis, 'scaled')) &&
    list.children.length === fill.stops.length &&
    list.children.every(
      (stop, i) =>
        is(stop, 'gs') &&
        attr(stop, 'pos') === ratio(fill.stops[i].position) &&
        colorMatches(stop, fill.stops[i]),
    )
  )
}

function emu(value) {
  const match = /^(\d+(?:\.\d+)?)(pt|in|cm|mm|px|emu)$/.exec(value)
  if (!match) return null
  const units = { pt: 12700, in: 914400, cm: 360000, mm: 36000, px: 9525, emu: 1 }
  return String(Math.round(Number(match[1]) * units[match[2]]))
}

function effectMatches(props, effect) {
  const list = one(props.children.filter((n) => is(n, 'effectLst') || is(n, 'effectDag')))
  if (!is(list, 'effectLst')) return false
  const shadow = effect?.shadow
  if (!shadow) return effect?.inherit === false && list.children.length === 0
  const node = one(list.children)
  return (
    is(node, shadow.inner ? 'innerShdw' : 'outerShdw') &&
    attr(node, 'blurRad') === emu(shadow.blur) &&
    attr(node, 'dist') === emu(shadow.distance) &&
    attr(node, 'dir') === String(shadow.angle * 60000) &&
    colorMatches(node, shadow)
  )
}

export function diagramMaterials(tree) {
  const find = indexPage(tree)
  return (inspected, op, kind) => {
    const { shape, id } = find(inspected.name)
    const props = one(shape.children.filter((c) => c.uri === shape.uri && c.local === 'spPr'))
    const preset =
      kind === 'round-rect'
        ? 'roundRect'
        : kind === 'rectangle'
          ? 'rect'
          : kind === 'oval' || kind === 'ellipse'
            ? 'ellipse'
            : null
    const geometry = one(
      props?.children.filter((n) => is(n, 'prstGeom') || is(n, 'custGeom')) ?? [],
    )
    if (
      id !== String(inspected.id) ||
      !is(geometry, 'prstGeom') ||
      attr(geometry, 'prst') !== preset
    )
      throw Error('Diagram readback mismatch at ' + inspected.name + ' geometry')
    if (!fillMatches(props, op.fill))
      throw Error('Diagram readback mismatch at ' + inspected.name + ' fill')
    if (!effectMatches(props, op.effect))
      throw Error('Diagram readback mismatch at ' + inspected.name + ' effect')
  }
}
