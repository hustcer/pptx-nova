import { drawPicture } from '../shared/picture-guides.mjs'
import { createOps } from '../shared/core-primitives.kit.mjs'
import { designFont, designTheme } from '../shared/design-contract.mjs'

export function renderCarbon(design, layouts) {
  const p = createOps({ textbox: design.textFrame })
  const C = design.colors
  const scale = design.carbon.typeScale
  p.ops.push(designTheme(design))

  const font = (size, color = 'white', bold = false, role = 'body') =>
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
        // Explicit transparent fillable rectangle on top of darkroom art layers
        // for one-click PowerPoint "Shape Fill -> Picture" without empty layout placeholders.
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
      } else if (c.kind === 'text') {
        p.tx(
          s,
          name,
          ...c.frame,
          c.text,
          font(c.style.sizePt, c.style.color, c.style.bold, c.style.role),
          c.align,
        )
      } else if (c.kind === 'box') {
        p.box(s, name, 'rectangle', ...c.frame, C[c.color])
      } else if (c.kind === 'shapeText') {
        const isPill = c.cornerRadius > 0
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
            line: c.line ? { color: C[c.line], width: '0.9pt' } : { noLine: true },
          },
          {
            op: 'set-text-frame',
            ...target,
            text: c.text,
            frame: {
              verticalAnchor: 'middle',
              marginLeft: isPill ? '0.06in' : '0.12in',
              marginRight: isPill ? '0.06in' : '0.10in',
              marginTop: '0in',
              marginBottom: '0in',
            },
          },
          {
            op: 'set-paragraph',
            ...target,
            paragraph: 0,
            format: { alignment: c.align },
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
          {
            op: 'add-shape',
            ...bounds,
            kind: 'rectangle',
            rotation: 90,
          },
          {
            op: 'set-shape',
            ...target,
            fill: { type: 'none' },
            line: { noLine: true },
          },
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
          {
            op: 'set-paragraph',
            ...target,
            paragraph: 0,
            format: { alignment: 'center' },
          },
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
        const headerH = 0.48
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
              r.map((_, column) => ({
                row,
                column,
                style: {
                  fill: { type: 'solid', color: C.carbon },
                  font: font(
                    row === 0 ? scale.label : scale.table,
                    row === 0 ? 'silver' : 'white',
                    row === 0 || column === 1,
                  ),
                  alignment: column === 0 ? 'left' : 'right',
                  verticalAnchor: 'middle',
                  marginLeft: column === 0 ? '0.02in' : '0.08in',
                  marginRight: column === columns - 1 ? '0.02in' : '0.08in',
                  marginTop: '0.04in',
                  marginBottom: '0.04in',
                  borders: {
                    top: row === 0 ? { color: C.white, width: '1pt' } : { noLine: true },
                    bottom: {
                      color: row === 0 ? C.white : C.hairline,
                      width: row === 0 ? '1pt' : '0.75pt',
                    },
                    left: { noLine: true },
                    right: { noLine: true },
                  },
                },
              })),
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
                        line: { color: C.carbon, width: '2pt' },
                      })),
                    },
                  ],
                  plot: { holeSize: 64, firstSliceAngle: 270 },
                }
              : {
                  series: [
                    {
                      series: 0,
                      fill: { type: 'solid', color: C.white },
                      line: { color: C.white, width: '0pt' },
                      invertIfNegative: false,
                    },
                  ],
                  axes: [
                    {
                      axis: 'category',
                      line: { color: C.rule, width: '0.75pt' },
                      ticks: {
                        font: font(scale.chart, 'white', false),
                        major: 'none',
                        minor: 'none',
                        labelPosition: 'low',
                      },
                    },
                    {
                      axis: 'value',
                      scale: {
                        min: minV < 0 ? Number((minV * 1.25).toFixed(2)) : 0,
                        max: Number((maxV * 1.24).toFixed(2)),
                      },
                      line: { color: C.carbon, width: '0pt' },
                      gridlines: null,
                      minorGridlines: null,
                      ticks: {
                        visible: false,
                        font: font(scale.chart, 'ash', false),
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
                      font: font(12, 'white', true),
                      numberFormat: values.every(Number.isInteger) ? '0' : '0.0',
                    },
                  ],
                  plot: { gapWidth: 68 },
                }),
          },
        )
      } else {
        throw Error('Unknown component ' + c.kind)
      }
    }
  }

  // Keep body text pairs measurable in canonical PDF rendered-contrast and stable across hosts.
  for (const op of p.ops) if (op.op === 'set-run') op.font.kern = '72pt'
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
