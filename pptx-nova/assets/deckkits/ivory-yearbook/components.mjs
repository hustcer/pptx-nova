import { drawPicture } from '../shared/picture-guides.mjs'
import { createOps } from '../shared/core-primitives.kit.mjs'
import { designFont, designTheme } from '../shared/design-contract.mjs'

export function renderYearbook(design, layouts) {
  const p = createOps({ textbox: design.textFrame })
  const C = design.colors
  const scale = design.yearbook.typeScale
  p.ops.push(designTheme(design))

  const font = (size, color = 'black', bold = false, role = 'body', italic = false) =>
    designFont(design, role, size, { bold, italic, color: C[color] })

  for (const [s, l] of layouts.entries()) {
    p.addSlide(s, C[l.background])
    for (const c of l.components) {
      const name = 'S' + s + '_' + c.name
      const [x, y, w, h] = c.frame.map((v) => v + 'in')
      const target = { slide: s, shape: { name } }
      const bounds = { slide: s, name, x, y, w, h }

      if (c.kind === 'pictureFill' || c.kind === 'art') {
        drawPicture(p, design, s, { ...c, artOnly: true })
        if (c.strokes?.length) {
          for (const [key, strokeColor, pt] of c.strokes) {
            p.ops.push({
              op: 'set-shape',
              slide: s,
              shape: { name: `${name}${key}` },
              line: { color: C[strokeColor], width: `${pt}pt` },
            })
          }
        }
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
      } else if (c.kind === 'connector') {
        p.ops.push(
          {
            op: 'add-connector',
            slide: s,
            name,
            kind: 'straight',
            begin: { x: `${c.begin[0]}in`, y: `${c.begin[1]}in` },
            end: { x: `${c.end[0]}in`, y: `${c.end[1]}in` },
          },
          {
            op: 'set-shape',
            ...target,
            line: {
              color: C[c.color],
              width: `${c.widthPt ?? 1.5}pt`,
              ...(c.dash ? { dash: c.dash } : {}),
              ...(c.tailEnd ? { tailEnd: c.tailEnd } : {}),
              ...(c.headEnd ? { headEnd: c.headEnd } : {}),
            },
          },
        )
      } else if (c.kind === 'text') {
        const paras = String(c.text).split('\n')
        p.ops.push(
          { op: 'add-text-box', ...bounds },
          {
            op: 'set-text-frame',
            ...target,
            text: c.text,
            frame: {
              verticalAnchor: c.verticalAnchor ?? 'top',
              marginLeft: '0in',
              marginRight: '0in',
              marginTop: '0in',
              marginBottom: '0in',
            },
          },
        )
        paras.forEach((line, pi) => {
          p.ops.push({
            op: 'set-paragraph',
            ...target,
            paragraph: pi,
            format: { alignment: c.align ?? 'left' },
          })
          if (line.length > 0) {
            p.ops.push({
              op: 'set-run',
              ...target,
              paragraph: pi,
              run: 0,
              font: font(
                c.style.sizePt,
                c.style.color,
                c.style.bold,
                c.style.role,
                Boolean(c.style.italic),
              ),
            })
          }
        })
      } else if (c.kind === 'box') {
        const shapeKind = c.shapeKind ?? (c.cornerRadius ? 'roundRect' : 'rectangle')
        const addOp = { op: 'add-shape', ...bounds, kind: shapeKind }
        if (c.cornerRadius) addOp.cornerRadius = c.cornerRadius
        p.ops.push(addOp, {
          op: 'set-shape',
          ...target,
          fill: c.color ? { type: 'solid', color: C[c.color] } : { type: 'none' },
          line: c.line
            ? {
                color: C[c.line],
                width: `${c.lineWidthPt ?? 1}pt`,
                ...(c.dash ? { dash: c.dash } : {}),
              }
            : { noLine: true },
        })
      } else if (c.kind === 'shapeText') {
        const padX = c.padX ?? 0.06
        const shapeKind = c.shapeKind ?? (c.cornerRadius ? 'roundRect' : 'rectangle')
        const addOp = { op: 'add-shape', ...bounds, kind: shapeKind }
        if (c.cornerRadius) addOp.cornerRadius = c.cornerRadius
        p.ops.push(
          addOp,
          {
            op: 'set-shape',
            ...target,
            fill: c.fill ? { type: 'solid', color: C[c.fill] } : { type: 'none' },
            line: c.line
              ? { color: C[c.line], width: `${c.lineWidthPt ?? 1.2}pt` }
              : { noLine: true },
          },
          {
            op: 'set-text-frame',
            ...target,
            text: c.text,
            frame: {
              verticalAnchor: c.verticalAnchor ?? 'middle',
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
      } else if (c.kind === 'table') {
        const rows = c.cells.length
        const columns = c.cells[0].length
        const headerH = c.headerH ?? 0.52
        const bodyH = (c.frame[3] - headerH) / (rows - 1)
        const rightCols = new Set(c.rightCols ?? [])
        const boldCols = new Set(c.boldCols ?? [])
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
                  fill: { type: 'solid', color: row === 0 ? C.sand : C.paper },
                  font: font(
                    row === 0 ? scale.label : (c.cellSizePt ?? scale.table),
                    'black',
                    row === 0 || boldCols.has(column),
                  ),
                  alignment: rightCols.has(column) ? 'right' : 'left',
                  verticalAnchor: 'middle',
                  marginLeft: column === 0 ? '0.10in' : '0.08in',
                  marginRight: '0.10in',
                  marginTop: '0.04in',
                  marginBottom: '0.04in',
                  borders: {
                    top:
                      row === 0
                        ? {
                            color: C[c.topBorderColor ?? 'rule'],
                            width: `${c.topBorderPt ?? 0.85}pt`,
                          }
                        : { noLine: true },
                    bottom: {
                      color:
                        row === 0 || row === rows - 1 ? C[c.frameBorderColor ?? 'rule'] : C.rule,
                      width:
                        row === 0 || row === rows - 1 ? `${c.frameBorderPt ?? 0.85}pt` : '0.75pt',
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
        const allVals = c.data.series.flatMap((sr) => sr.values)
        const minV = Math.min(0, ...allVals)
        const maxV = Math.max(1, ...allVals)
        const allInts = allVals.every(Number.isInteger)
        const numFmt = c.numberFormat ?? (allInts ? '#,##0' : '0.0')
        const seriesColors = c.seriesColors ?? ['navy']
        const yMax = c.yMax ?? Number((maxV * 1.24).toFixed(2))
        const yMin = minV < 0 ? Number((minV * 1.24).toFixed(2)) : 0
        p.ops.push(
          { op: 'add-chart', ...bounds, kind: 'column', data: c.data },
          {
            op: 'set-chart',
            ...target,
            series: c.data.series.map((_, si) => ({
              series: si,
              fill: { type: 'solid', color: C[seriesColors[si] ?? 'navy'] },
              line: { color: C[seriesColors[si] ?? 'navy'], width: '0pt' },
              invertIfNegative: false,
            })),
            axes: [
              {
                axis: 'category',
                line: { color: C.black, width: '1pt' },
                ticks: {
                  font: font(c.catFontPt ?? scale.chart, 'black', false),
                  major: 'none',
                  minor: 'none',
                },
              },
              {
                axis: 'value',
                scale: { min: yMin, max: yMax },
                line: { color: C.rule, width: '0.75pt' },
                gridlines: { color: C.rule, width: '0.6pt' },
                ticks: {
                  font: font(scale.chart, 'muted', false),
                  major: 'none',
                  minor: 'none',
                },
              },
            ],
            ...(c.showLegend
              ? { legend: { position: 'bottom', font: font(scale.chart, 'black', false) } }
              : {}),
            dataLabels: [
              {
                showValue: true,
                showSeriesName: false,
                showCategoryName: false,
                position: 'outside-end',
                font: font(11.5, c.labelColor ?? 'black', true),
                numberFormat: numFmt,
              },
            ],
            plot: {
              gapWidth: c.gapWidth ?? 75,
              ...(c.data.series.length > 1 ? { overlap: 0 } : {}),
            },
          },
        )
      } else {
        throw Error('Unknown yearbook component: ' + c.kind)
      }
    }
  }

  for (const op of p.ops) if (op.op === 'set-run') op.font.kern = '72pt'
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
