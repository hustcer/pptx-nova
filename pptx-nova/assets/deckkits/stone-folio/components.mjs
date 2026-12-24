import { drawPicture } from '../shared/picture-guides.mjs'
import { createOps } from '../shared/core-primitives.kit.mjs'
import { designFont, designTheme } from '../shared/design-contract.mjs'

export function renderFolio(design, layouts) {
  const p = createOps({ textbox: design.textFrame }),
    C = design.colors
  p.ops.push(designTheme(design))
  const font = (size, color = 'ink', bold = false, role = 'body') =>
    designFont(design, role, size, { bold, italic: false, color: C[color] })
  for (const [s, l] of layouts.entries()) {
    p.addSlide(s, C[l.background])
    for (const c of l.components) {
      const name = 'S' + s + '_' + c.name,
        [x, y, w, h] = c.frame.map((v) => v + 'in'),
        target = { slide: s, shape: { name } },
        bounds = { slide: s, name, x, y, w, h }
      if (c.kind === 'pictureFill' || c.kind === 'art') {
        drawPicture(p, design, s, { ...c, artOnly: true })
        // Mac PowerPoint can retain a picture relationship yet export a blank image
        // when the layout lacks preset geometry. Use an explicit fillable rectangle.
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
      } else if (c.kind === 'text')
        p.tx(
          s,
          name,
          ...c.frame,
          c.text,
          font(c.style.sizePt, c.style.color, c.style.bold, c.style.role),
          c.align,
        )
      else if (c.kind === 'box') p.box(s, name, 'rectangle', ...c.frame, C[c.color])
      else if (c.kind === 'path') {
        p.ops.push({
          op: 'add-freeform',
          ...bounds,
          path: {
            width: 1000,
            height: 1000,
            commands: [
              ...c.points.map(([x, y], i) => ({ type: i ? 'line' : 'move', x, y })),
              { type: 'close' },
            ],
          },
        })
        p.fill(s, name, C[c.color])
        p.noLine(s, name)
      } else if (c.kind === 'table') {
        const rows = c.cells.length,
          columns = c.cells[0].length
        p.ops.push(
          { op: 'add-table', ...bounds, rows, columns, data: c.cells },
          {
            op: 'set-table',
            ...target,
            style: { firstRow: false, horizontalBanding: false, verticalBanding: false },
            rows: c.cells.map((_, row) => ({ row, height: c.frame[3] / rows + 'in' })),
            cells: c.cells.flatMap((r, row) =>
              r.map((_, column) => ({
                row,
                column,
                style: {
                  fill: { type: 'solid', color: row === 0 ? C.ink : row % 2 ? C.paper : C.ice },
                  font: font(design.folio.typeScale.table, row ? 'ink' : 'paper', !row),
                  alignment: column ? 'right' : 'left',
                  verticalAnchor: 'middle',
                  marginLeft: '0.12in',
                  marginRight: '0.12in',
                  marginTop: '0.02in',
                  marginBottom: '0.02in',
                  borders: Object.fromEntries(
                    ['top', 'bottom', 'left', 'right'].map((k) => [k, { noLine: true }]),
                  ),
                },
              })),
            ),
          },
        )
      } else if (c.kind === 'chart') {
        const ring = c.chart === 'doughnut',
          color = C[c.color]
        p.ops.push(
          { op: 'add-chart', ...bounds, kind: c.chart, data: c.data },
          {
            op: 'set-chart',
            ...target,
            ...(ring
              ? {
                  series: [
                    {
                      series: 0,
                      points: c.data.categories.map((_, point) => ({
                        point,
                        fill: { type: 'solid', color: [C.accent, C.gray, C.ink][point] },
                        line: { color: C.paper, width: '1pt' },
                      })),
                    },
                  ],
                  plot: { holeSize: 65, firstSliceAngle: 270 },
                }
              : {
                  series: [
                    {
                      series: 0,
                      fill: { type: 'solid', color },
                      line: { color, width: '0pt' },
                      invertIfNegative: false,
                    },
                  ],
                  axes: [
                    {
                      axis: 'category',
                      line: { color: C.gray, width: '0.7pt' },
                      ticks: {
                        font: font(design.folio.typeScale.chart),
                        major: 'none',
                        minor: 'none',
                        labelPosition: 'low',
                      },
                    },
                    {
                      axis: 'value',
                      scale: { min: 0, max: Math.max(...c.data.series[0].values) * 1.32 },
                      line: { color: C.paper, width: '0pt' },
                      gridlines: null,
                      minorGridlines: null,
                      ticks: { visible: false, font: font(11), major: 'none', minor: 'none' },
                    },
                  ],
                  dataLabels: [
                    {
                      showValue: true,
                      showSeriesName: false,
                      showCategoryName: false,
                      position: 'outside-end',
                      font: font(design.folio.typeScale.chart, 'ink', true),
                      numberFormat: '0',
                    },
                  ],
                  plot: { gapWidth: 80 },
                }),
          },
        )
      } else throw Error('Unknown component ' + c.kind)
    }
  }
  // Keep body pairs measurable in canonical PDF and stable across Office hosts.
  for (const op of p.ops) if (op.op === 'set-run') op.font.kern = '72pt'
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
