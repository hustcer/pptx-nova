// Each label belongs to its native shape. Connectors bind only after all owners exist.
import { directedLink } from './directed-links.mjs'

export const diagramName = (slide, key) => 'S' + slide + '_Diagram' + key

const TEXT_ONLY_STYLES = new Set(['number', 'heading', 'caption', 'plain', 'note'])
const BRANCH_RELATIONS = new Set(['hierarchy', 'mechanism', 'decomposition', 'architecture'])

function nodeShapeKind(plan, n, paint) {
  if (n.style === 'pin') return 'oval'
  if (!n.focus && TEXT_ONLY_STYLES.has(n.style)) return 'rectangle'
  // Contiguous stacked decomposition bars must remain sharp rectangles so segments abut cleanly.
  if (plan.relation === 'decomposition' && n.key.startsWith('Share')) return 'rectangle'
  return paint.corners === 'sharp' ? 'rectangle' : 'round-rect'
}

function nodeFill(plan, n, fill, paint) {
  if (!fill) return { type: 'none' }
  if (n.style === 'pin') return { type: 'solid', color: fill }
  const grad = paint.gradient
  if (grad && typeof grad === 'object') {
    const key = n.focus
      ? 'focus'
      : n.style === 'header'
        ? 'header'
        : n.style === 'panel'
          ? 'panel'
          : plan.relation === 'funnel' && (n.style === 'bar' || n.style === 'stripe')
            ? n.style
            : null
    const stops = key ? grad[key] : null
    if (Array.isArray(stops) && stops.length === 2 && stops[0] && stops[1]) {
      return {
        type: 'gradient',
        angle: key === 'bar' || key === 'stripe' ? 0 : 135,
        stops: [
          { position: 0, color: stops[0] },
          { position: 1, color: stops[1] },
        ],
      }
    }
  }
  return { type: 'solid', color: fill }
}

function nodeEffect(n, fill, paint) {
  if (paint.shadow && fill && (n.focus || n.style === 'panel' || n.style === 'header')) {
    return {
      shadow: {
        color: paint.shadow.color ?? paint.ink,
        alpha: paint.shadow.alpha ?? 0.12,
        blur: paint.shadow.blur ?? '6pt',
        distance: paint.shadow.distance ?? '2pt',
        angle: paint.shadow.angle ?? 90,
      },
    }
  }
  return { inherit: false }
}

function connectorKind(plan, paint, edge) {
  if (paint.connectorKind) return paint.connectorKind
  // OOXML bentConnector3 routes horizontally first (H-V-H), so any connector
  // entering or leaving top/bottom sites (0 or 2) scrapes along the shape edge
  // and points arrowheads sideways. Keep vertical-site connectors straight.
  if (edge.begin === 0 || edge.begin === 2 || edge.end === 0 || edge.end === 2)
    return 'straight'
  if (BRANCH_RELATIONS.has(plan.relation) || plan.hasBranches || plan.photo)
    return paint.branchConnector ?? 'elbow'
  return 'straight'
}

export function renderDiagram(p, slide, plan, fonts, paint, options = {}) {
  const name = (key) => diagramName(slide, key)
  const { ink, accent, soft, panel, surface, reverse, rule } = paint
  if (plan.photo) {
    const asset = options.assets?.resolveImageSlot(options.slide, plan.photo.slotId)
    if (!asset) throw Error('Annotated photo requires a bound asset for ' + plan.photo.slotId)
    const { fit } = plan.photo
    p.addImage(slide, name('Photo'), fit.x, fit.y, fit.w, fit.h, {
      path: asset.path,
      mimeType: asset.mime,
    })
    p.setImageCrop(slide, name('Photo'), fit.crop)
  }
  const fills = {
    panel,
    soft,
    header: ink,
    bar: accent,
    stripe: paint.secondary,
    dot: accent,
    pin: accent,
    empty: soft,
  }
  for (const n of plan.nodes) {
    const id = name(n.key)
    const open = paint.openSteps && plan.relation === 'process' && !plan.hasBranches && n.primary
    const fill = n.focus ? accent : open ? undefined : fills[n.style]
    const color =
      n.focus || n.style === 'pin'
        ? reverse
        : n.style === 'header'
          ? surface
          : ['heading', 'number', 'caption'].includes(n.style)
            ? accent
            : ink
    const kind = nodeShapeKind(plan, n, paint)
    p.shape(slide, id, kind, ...n.frame)
    if (n.text) p.ops.at(-1).text = n.text
    const outlined =
      paint.outline && !n.focus && (n.style === 'panel' || n.style === 'soft') && !open
    const isDecompShare = plan.relation === 'decomposition' && n.key.startsWith('Share')
    const line =
      n.style === 'pin'
        ? { color: surface, width: '1pt' }
        : isDecompShare
          ? { color: surface, width: '0.75pt' }
          : outlined
            ? { color: rule, width: '0.75pt' }
            : { noLine: true }
    p.ops.push({
      op: 'set-shape',
      slide,
      shape: { name: id },
      fill: nodeFill(plan, n, fill, paint),
      line,
      effect: nodeEffect(n, fill, paint),
    })
    if (!n.text) continue
    const display = ['number', 'heading'].includes(n.style)
    const font = fonts[display ? 'display' : 'body']
    p.runFont(slide, id, {
      name: font.latin,
      eastAsian: font.eastAsian,
      size: n.size + 'pt',
      color,
      bold:
        !display &&
        Boolean(n.focus || n.style === 'header' || n.style === 'caption' || n.style === 'pin'),
    })
    const cardPad = kind === 'round-rect' && fill ? '0.06in' : '0in'
    p.ops.push(
      {
        op: 'set-paragraph',
        slide,
        shape: { name: id },
        paragraph: 0,
        format: {
          alignment: n.style === 'note' ? 'left' : 'center',
          lineSpacing: 1.1,
          spaceAfter: '0pt',
        },
      },
      {
        op: 'set-text-frame',
        slide,
        shape: { name: id },
        frame: {
          marginTop: '0in',
          marginBottom: '0in',
          marginLeft: n.style === 'note' ? '0.1in' : cardPad,
          marginRight: n.style === 'note' ? '0in' : cardPad,
          verticalAnchor: 'middle',
          autofit: { mode: 'none' },
        },
      },
    )
  }
  for (const edge of plan.links) {
    const op = directedLink(
      slide,
      name(edge.from + 'To' + edge.to),
      name(edge.from),
      name(edge.to),
      accent,
      { kind: connectorKind(plan, paint, edge) },
    )
    op.begin.site = edge.begin
    op.end.site = edge.end
    if (!edge.arrow) {
      op.line.tailEnd = { type: 'none' }
      op.line.width = '1.2pt'
    }
    p.ops.push(op)
  }
}

export function diagramTargets(plan, slide) {
  const name = (key) => diagramName(slide, key)
  return {
    kind: plan.relation,
    ...(plan.photo ? { photo: name('Photo') } : {}),
    targets: plan.nodes.filter((n) => n.primary).map((n) => name(n.key)),
    labels: plan.nodes
      .filter((n) => n.text)
      .map((n) => ({
        name: name(n.key),
        text: n.text,
        sizePt: n.size,
        ...(n.focus ? { emphasis: true } : {}),
      })),
    links: plan.links.map(({ from, to, arrow }) => ({
      name: name(from + 'To' + to),
      from: name(from),
      to: name(to),
      arrow,
    })),
  }
}
