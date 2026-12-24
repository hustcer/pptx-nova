import { drawPicture } from '../shared/picture-guides.mjs'
import { createOps } from '../shared/core-primitives.kit.mjs'
import { designFont, designTheme } from '../shared/design-contract.mjs'

export function renderMemo(design, layouts) {
  const p = createOps({ textbox: design.textFrame })
  const C = design.colors
  const scale = design.memo.typeScale
  p.ops.push(designTheme(design))

  const font = (size, color = 'ink', bold = false, role = 'body') =>
    designFont(design, role, size, { bold, color: C[color] })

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
      } else if (c.kind === 'freeform') {
        p.ops.push(
          {
            op: 'add-freeform',
            ...bounds,
            path: { width: 1000, height: 1000, commands: c.commands },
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
              width: `${c.widthPt ?? 1.25}pt`,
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
              font: font(c.style.sizePt, c.style.color, c.style.bold, c.style.role),
            })
          }
        })
      } else if (c.kind === 'box') {
        const shapeKind = c.shapeKind ?? 'rectangle'
        p.ops.push(
          { op: 'add-shape', ...bounds, kind: shapeKind },
          {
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
          },
        )
      } else if (c.kind === 'shapeText') {
        const padX = c.padX ?? 0.08
        const shapeKind = c.shapeKind ?? 'rectangle'
        p.ops.push(
          { op: 'add-shape', ...bounds, kind: shapeKind },
          {
            op: 'set-shape',
            ...target,
            fill: c.fill ? { type: 'solid', color: C[c.fill] } : { type: 'none' },
            line: c.line
              ? { color: C[c.line], width: `${c.lineWidthPt ?? 1}pt` }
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
        const headerH = c.headerH ?? 0.48
        const bodyH = (c.frame[3] - headerH) / (rows - 1)
        const rightCols = new Set(c.rightCols ?? [])
        const centerCols = new Set(c.centerCols ?? [])
        const boldCols = new Set(c.boldCols ?? [])
        const rowStyles = c.cellStyles ?? null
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
                const custom = rowStyles?.[`${row}:${column}`]
                const bg = custom?.fill ? C[custom.fill] : row === 0 ? C.navy : C.paper
                const fg = custom?.color
                  ? custom.color
                  : row === 0
                    ? 'white'
                    : boldCols.has(column)
                      ? 'navy'
                      : 'ink'
                const isBold = custom?.bold ?? (row === 0 || boldCols.has(column))
                const alignment =
                  custom?.align ??
                  (centerCols.has(column) ? 'center' : rightCols.has(column) ? 'right' : 'left')
                return {
                  row,
                  column,
                  style: {
                    fill: { type: 'solid', color: bg },
                    font: font(c.cellSizePt ?? scale.table, fg, isBold),
                    alignment,
                    verticalAnchor: 'middle',
                    marginLeft: '0.08in',
                    marginRight: '0.08in',
                    marginTop: '0.03in',
                    marginBottom: '0.03in',
                    borders: {
                      top: row === 0 ? { color: C.navy, width: '0.85pt' } : { noLine: true },
                      bottom: { color: row === 0 ? C.navy : C.rule, width: '0.75pt' },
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
        const chartKind = c.chartKind ?? 'column'
        p.ops.push({ op: 'add-chart', ...bounds, kind: chartKind, data: c.data })
        if (chartKind === 'doughnut') {
          const sliceColors = c.sliceColors ?? ['navy', 'steel', 'mist', 'copper']
          p.ops.push({
            op: 'set-chart',
            ...target,
            plot: { holeSize: c.holeSize ?? 58 },
            series: [
              {
                series: 0,
                points: c.data.categories.map((_, pi) => ({
                  point: pi,
                  fill: { type: 'solid', color: C[sliceColors[pi % sliceColors.length]] },
                })),
              },
            ],
            legend: { position: 'bottom', font: font(scale.chart, 'ink', false) },
            dataLabels: [{ showValue: false, showCategoryName: false, showSeriesName: false }],
          })
        } else if (chartKind === 'line') {
          const allVals = c.data.series.flatMap((sr) => sr.values)
          const minV = Math.min(...allVals)
          const maxV = Math.max(...allVals)
          const span = Math.max(1, maxV - minV)
          const yMin = c.yMin ?? Math.floor(minV - span * 0.6)
          const yMax = c.yMax ?? Math.ceil(maxV + span * 0.8)
          const allInts = allVals.every(Number.isInteger)
          const numFmt = c.numberFormat ?? (allInts ? '#,##0' : '0.0')
          const seriesColors = c.seriesColors ?? ['copper', 'navy']
          p.ops.push({
            op: 'set-chart',
            ...target,
            series: c.data.series.map((_, si) => ({
              series: si,
              line: { color: C[seriesColors[si] ?? 'copper'], width: '2.25pt' },
              marker: { symbol: 'circle', size: 7, fill: C[seriesColors[si] ?? 'copper'] },
            })),
            axes: [
              {
                axis: 'category',
                line: { color: C.rule, width: '0.75pt' },
                ticks: { font: font(scale.chart, 'muted', false), major: 'none', minor: 'none' },
              },
              {
                axis: 'value',
                scale: { min: yMin, max: yMax },
                line: { color: C.rule, width: '0.75pt' },
                gridlines: { color: C.rule, width: '0.6pt' },
                ticks: { font: font(scale.chart, 'muted', false), major: 'none', minor: 'none' },
              },
            ],
            dataLabels: [
              {
                showValue: true,
                showSeriesName: false,
                showCategoryName: false,
                position: 'above',
                font: font(11, 'ink', true),
                numberFormat: numFmt,
              },
            ],
          })
        } else {
          const allVals = c.data.series.flatMap((sr) => sr.values)
          const minV = Math.min(0, ...allVals)
          const maxV = Math.max(1, ...allVals)
          const allInts = allVals.every(Number.isInteger)
          const numFmt = c.numberFormat ?? (allInts ? '#,##0' : '0.0')
          const seriesColors = c.seriesColors ?? ['navy', 'copper']
          const yMax = c.yMax ?? Number((maxV * 1.24).toFixed(2))
          const yMin = minV < 0 ? Number((minV * 1.24).toFixed(2)) : 0
          p.ops.push({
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
                line: { color: C.rule, width: '0.85pt' },
                ticks: { font: font(scale.chart, 'ink', false), major: 'none', minor: 'none' },
              },
              {
                axis: 'value',
                scale: { min: yMin, max: yMax },
                line: { color: C.rule, width: '0.75pt' },
                gridlines: { color: C.rule, width: '0.6pt' },
                ticks: { font: font(scale.chart, 'muted', false), major: 'none', minor: 'none' },
              },
            ],
            ...(c.showLegend
              ? { legend: { position: 'bottom', font: font(scale.chart, 'ink', false) } }
              : {}),
            dataLabels: [
              {
                showValue: true,
                showSeriesName: false,
                showCategoryName: false,
                position: 'outside-end',
                font: font(10.5, 'ink', true),
                numberFormat: numFmt,
              },
            ],
            plot: {
              gapWidth: c.gapWidth ?? 72,
              ...(c.data.series.length > 1 ? { overlap: 0 } : {}),
            },
          })
        }
      } else {
        throw Error('Unknown copper-memo component: ' + c.kind)
      }
    }
  }

  for (const op of p.ops) if (op.op === 'set-run') op.font.kern = '72pt'
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
