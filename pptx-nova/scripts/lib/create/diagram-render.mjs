// Each label belongs to its native shape. Connectors bind only after all owners exist.
import { directedLink } from './directed-links.mjs'

export const diagramName = (slide, key) => 'S' + slide + '_Diagram' + key

export function renderDiagram(p, slide, plan, fonts, paint) {
  const name = (key) => diagramName(slide, key)
  const { ink, accent, soft, panel, surface, reverse, rule } = paint
  const fills = {
    panel,
    soft,
    header: ink,
    bar: accent,
    stripe: paint.secondary,
    dot: accent,
    empty: soft,
  }
  for (const n of plan.nodes) {
    const id = name(n.key)
    const open = paint.openSteps && plan.relation === 'process' && n.primary
    const fill = n.focus ? accent : open ? undefined : fills[n.style]
    const color = n.focus
      ? reverse
      : n.style === 'header'
        ? surface
        : ['heading', 'number', 'caption'].includes(n.style)
          ? accent
          : ink
    p.shape(slide, id, 'rectangle', ...n.frame)
    if (n.text) p.ops.at(-1).text = n.text
    const outlined = paint.outline && !n.focus && n.style === 'panel' && !open
    p.ops.push({
      op: 'set-shape',
      slide,
      shape: { name: id },
      fill: fill ? { type: 'solid', color: fill } : { type: 'none' },
      line: outlined ? { color: rule, width: '0.75pt' } : { noLine: true },
      effect: { inherit: false },
    })
    if (!n.text) continue
    const display = ['number', 'heading'].includes(n.style)
    const font = fonts[display ? 'display' : 'body']
    p.runFont(slide, id, {
      name: font.latin,
      eastAsian: font.eastAsian,
      size: n.size + 'pt',
      color,
      bold: !display && Boolean(n.focus || n.style === 'header' || n.style === 'caption'),
    })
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
          marginLeft: n.style === 'note' ? '0.1in' : '0in',
          marginRight: '0in',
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
