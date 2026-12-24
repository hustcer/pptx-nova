import { drawPicture } from '../shared/picture-guides.mjs'
import { createOps } from '../shared/core-primitives.kit.mjs'
import { designFont, designTheme } from '../shared/design-contract.mjs'

export function renderCitron(design, layouts) {
  const p = createOps({ textbox: design.textFrame })
  const C = design.colors
  const scale = design.citron.typeScale
  p.ops.push(designTheme(design))

  const font = (size, color = 'black', bold = false, role = 'body') =>
    designFont(design, role, size, { bold, italic: false, color: C[color] })

  for (const [s, l] of layouts.entries()) {
    p.addSlide(s, C[l.background])
    for (const c of l.components) {
      const name = 'S' + s + '_' + c.name
      const [x, y, w, h] = c.frame.map((v) => v + 'in')
      const target = { slide: s, shape: { name } }
      const bounds = { slide: s, name, x, y, w, h }

      if (c.kind === 'pictureFill' || c.kind === 'art') {
        drawPicture(p, design, s, { ...c, artOnly: true })
        if (c.kind === 'pictureFill') {
          const ratio = (c.frame[2] / c.frame[3]).toFixed(2)
          const layer = name + '_Fill_' + ratio + 'x1'
          p.shape(s, layer, 'rectangle', ...c.frame)
          p.ops.push({
            op: 'set-shape',
            slide: s,
            shape: { name: layer },
            fill: { type: 'none' },
            line: { noLine: true },
          })
        }
      } else if (c.kind === 'freeform') {
        const commands = c.points.map((pt, i) =>
          pt.length === 2
            ? { type: i ? 'line' : 'move', x: pt[0], y: pt[1] }
            : { type: 'cubic', x1: pt[0], y1: pt[1], x2: pt[2], y2: pt[3], x: pt[4], y: pt[5] },
        )
        commands.push({ type: 'close' })
        p.ops.push({
          op: 'add-freeform',
          ...bounds,
          path: { width: 1000, height: 1000, commands },
        })
        p.fill(s, name, C[c.color])
        p.noLine(s, name)
      } else if (c.kind === 'text') {
        p.tx(
          s,
          name,
          ...c.frame,
          c.text,
          font(c.style.sizePt, c.style.color, c.style.bold, c.style.role),
          c.align,
        )
      } else if (c.kind === 'richText') {
        const paras = [[]]
        for (const r of c.runs) {
          const parts = String(r.text).split('\n')
          parts.forEach((part, idx) => {
            if (idx > 0) paras.push([])
            if (part.length > 0 || idx === 0) paras[paras.length - 1].push({ ...r, text: part })
          })
        }
        const initialText = paras.map((pr) => pr[0]?.text ?? '').join('\n')
        p.ops.push(
          { op: 'add-text-box', ...bounds },
          {
            op: 'set-text-frame',
            ...target,
            text: initialText,
            frame: {
              verticalAnchor: c.verticalAnchor ?? 'top',
              marginLeft: '0in',
              marginRight: '0in',
              marginTop: '0in',
              marginBottom: '0in',
            },
          },
        )
        paras.forEach((pr, pi) => {
          const first = pr[0] ?? { text: '' }
          p.ops.push(
            {
              op: 'set-paragraph',
              ...target,
              paragraph: pi,
              format: { alignment: c.align ?? 'left' },
            },
            {
              op: 'set-run',
              ...target,
              paragraph: pi,
              run: 0,
              font: font(
                first.sizePt ?? c.style.sizePt,
                first.color ?? c.style.color,
                Boolean(first.bold),
                first.role ?? c.style.role,
              ),
            },
          )
          for (let ri = 1; ri < pr.length; ri++) {
            const r = pr[ri]
            p.ops.push({
              op: 'add-run',
              ...target,
              paragraph: pi,
              text: r.text,
              font: font(
                r.sizePt ?? c.style.sizePt,
                r.color ?? c.style.color,
                Boolean(r.bold),
                r.role ?? c.style.role,
              ),
            })
          }
        })
      } else if (c.kind === 'box') {
        if (c.line || c.cornerRadius > 0) {
          p.ops.push(
            {
              op: 'add-shape',
              ...bounds,
              kind: c.cornerRadius > 0 ? 'rounded-rectangle' : 'rectangle',
              ...(c.cornerRadius > 0 ? { cornerRadius: `${c.cornerRadius}in` } : {}),
            },
            {
              op: 'set-shape',
              ...target,
              fill: c.color ? { type: 'solid', color: C[c.color] } : { type: 'none' },
              line: c.line
                ? { color: C[c.line], width: `${c.lineWidthPt ?? 1}pt` }
                : { noLine: true },
            },
          )
        } else {
          p.box(s, name, 'rectangle', ...c.frame, C[c.color])
        }
      } else if (c.kind === 'shapeText') {
        const isPill = c.cornerRadius > 0
        const padX = c.padX ?? (isPill ? 0.08 : 0.06)
        p.ops.push(
          {
            op: 'add-shape',
            ...bounds,
            kind: isPill ? 'rounded-rectangle' : 'rectangle',
            ...(isPill ? { cornerRadius: `${c.cornerRadius}in` } : {}),
          },
          {
            op: 'set-shape',
            ...target,
            fill: c.fill ? { type: 'solid', color: C[c.fill] } : { type: 'none' },
            line: c.line ? { color: C[c.line], width: '1pt' } : { noLine: true },
          },
          {
            op: 'set-text-frame',
            ...target,
            text: c.text,
            frame: {
              verticalAnchor: 'middle',
              marginLeft: `${padX}in`,
              marginRight: `${padX}in`,
              marginTop: '0in',
              marginBottom: '0in',
            },
          },
          {
            op: 'set-paragraph',
            ...target,
            paragraph: 0,
            format: { alignment: c.align ?? 'center' },
          },
          {
            op: 'set-run',
            ...target,
            paragraph: 0,
            run: 0,
            font: font(c.style.sizePt, c.style.color, c.style.bold, c.style.role),
          },
        )
      } else if (c.kind === 'stamp') {
        p.ops.push(
          { op: 'add-shape', ...bounds, kind: 'rectangle', rotation: 90 },
          { op: 'set-shape', ...target, fill: { type: 'none' }, line: { noLine: true } },
          {
            op: 'set-text-frame',
            ...target,
            text: c.text,
            frame: {
              verticalAnchor: 'middle',
              marginLeft: '0in',
              marginRight: '0in',
              marginTop: '0in',
              marginBottom: '0in',
            },
          },
          { op: 'set-paragraph', ...target, paragraph: 0, format: { alignment: 'center' } },
          {
            op: 'set-run',
            ...target,
            paragraph: 0,
            run: 0,
            font: font(c.style.sizePt, c.style.color, false, c.style.role),
          },
        )
      } else if (c.kind === 'table') {
        const rows = c.cells.length
        const columns = c.cells[0].length
        const headerH = 0.5
        const bodyH = (c.frame[3] - headerH) / (rows - 1)
        p.ops.push(
          { op: 'add-table', ...bounds, rows, columns, data: c.cells },
          {
            op: 'set-table',
            ...target,
            style: { firstRow: false, horizontalBanding: false, verticalBanding: false },
            columns: c.colWidths.map((cw, column) => ({ column, width: `${cw}in` })),
            rows: c.cells.map((_, row) => ({
              row,
              height: `${row === 0 ? headerH : bodyH}in`,
            })),
            cells: c.cells.flatMap((r, row) =>
              r.map((_, column) => {
                const isHighlight = c.highlightRow !== undefined && row === c.highlightRow + 1
                const fillColor = isHighlight ? C[c.accent] : C.paper
                return {
                  row,
                  column,
                  style: {
                    fill: { type: 'solid', color: fillColor },
                    font: font(
                      row === 0 ? scale.label : scale.table,
                      'black',
                      row === 0 || column === 0 || column === columns - 1,
                    ),
                    alignment: column === 0 ? 'left' : 'right',
                    verticalAnchor: 'middle',
                    marginLeft: column === 0 ? '0.06in' : '0.08in',
                    marginRight: column === columns - 1 ? '0.06in' : '0.08in',
                    marginTop: '0.04in',
                    marginBottom: '0.04in',
                    borders: {
                      top: row === 0 ? { color: C.black, width: '1.5pt' } : { noLine: true },
                      bottom: {
                        color: row === 0 || row === rows - 1 ? C.black : C.ruleLight,
                        width: row === 0 || row === rows - 1 ? '1.25pt' : '0.75pt',
                      },
                      left: { noLine: true },
                      right: { noLine: true },
                    },
                  },
                }
              }),
            ),
          },
        )
      } else if (c.kind === 'chart') {
        const isRing = c.chart === 'doughnut'
        const values = c.data.series[0].values
        const minV = Math.min(0, ...values)
        const maxV = Math.max(1, ...values)
        p.ops.push(
          { op: 'add-chart', ...bounds, kind: c.chart, data: c.data },
          {
            op: 'set-chart',
            ...target,
            ...(isRing
              ? {
                  series: [
                    {
                      series: 0,
                      points: c.data.categories.map((_, point) => ({
                        point,
                        fill: { type: 'solid', color: C[c.colors[point]] },
                        line: { color: C.paper, width: '2.5pt' },
                      })),
                    },
                  ],
                  plot: { holeSize: 64, firstSliceAngle: 270 },
                }
              : {
                  series: [
                    {
                      series: 0,
                      fill: { type: 'solid', color: C.black },
                      line: { color: C.black, width: '0pt' },
                      invertIfNegative: false,
                    },
                  ],
                  axes: [
                    {
                      axis: 'category',
                      line: { color: C.black, width: '1pt' },
                      ticks: {
                        font: font(scale.chart, 'black', false),
                        major: 'none',
                        minor: 'none',
                        labelPosition: 'low',
                      },
                    },
                    {
                      axis: 'value',
                      scale: {
                        min: minV < 0 ? Number((minV * 1.28).toFixed(2)) : 0,
                        max: Number((maxV * 1.22).toFixed(2)),
                      },
                      line: { color: C.paper, width: '0pt' },
                      gridlines: null,
                      minorGridlines: null,
                      ticks: {
                        visible: false,
                        font: font(scale.chart, 'muted', false),
                        major: 'none',
                        minor: 'none',
                      },
                    },
                  ],
                  dataLabels: [
                    {
                      showValue: true,
                      showSeriesName: false,
                      showCategoryName: false,
                      position: 'outside-end',
                      font: font(12, 'black', true),
                      numberFormat: values.every(Number.isInteger) ? '0' : '0.0',
                    },
                  ],
                  plot: { gapWidth: 70 },
                }),
          },
        )
      } else {
        throw Error('Unknown component ' + c.kind)
      }
    }
  }

  for (const op of p.ops) if (op.op === 'set-run') op.font.kern = '72pt'
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
