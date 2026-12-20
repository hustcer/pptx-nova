import { imagePolicies, photoColors } from './layouts.mjs'
import { createOps, fitImageRect } from '../shared/core-primitives.kit.mjs'
import { designTheme, designFont } from '../shared/design-contract.mjs'
import { digest, readBounded } from '../../../scripts/lib/images/common.mjs'
import { calloutEnd } from '../../../scripts/lib/images/geometry.mjs'
export function render(design, content, layouts, assets) {
  const p = createOps({ textbox: design.textFrame }),
    C = photoColors(design, layouts[0]?.palette ?? 'indigo')
  p.ops.push(designTheme({ ...design, colors: C }))
  for (const [s, slide] of content.slides.entries()) {
    const { components, dark } = layouts[s]
    p.addSlide(s, dark ? C.ink : C.paper)
    const named = (key) => 'S' + s + '_' + key
    function tx(key, frame, value, style, color, align = 'left') {
      const st = design.photo.styles[style]
      p.tx(
        s,
        named(key),
        ...frame,
        value,
        designFont(design, st.role, st.sizePt, { color: C[color], bold: st.bold }),
        align,
      )
    }
    for (const c of components) {
      const name = named(c.name),
        [x, y, w, h] = c.frame
      const op = (op, extra) => p.ops.push({ op, slide: s, ...extra })
      const rect = { x: x + 'in', y: y + 'in', w: w + 'in', h: h + 'in', name }
      if (c.kind === 'text') tx(c.name, c.frame, c.value, c.key, c.color, c.align)
      else if (c.kind === 'image') {
        const asset = assets?.resolveImageSlot(slide, c.slotId)
        if (!asset) throw Error('Missing slot ' + c.slotId)
        if (!imagePolicies(layouts[s].layoutId).includes(asset.fitPolicy))
          throw Error('Unsupported fit policy for ' + layouts[s].layoutId)
        const fit = fitImageRect(...c.frame, asset.ratio, asset.fitPolicy)
        const use = asset.entry?.pptxUse
        if (use?.resolvedCrop) {
          const { left = 0, top = 0, right = 0, bottom = 0 } = use.resolvedCrop
          const [rw, rh] = asset.ratio.split(':').map(Number)
          if (
            asset.fitPolicy !== 'cover' ||
            ![left, right, top, bottom].every((v) => Number.isFinite(v) && v >= 0 && v < 1) ||
            left + right >= 1 ||
            top + bottom >= 1 ||
            Math.abs((rw * (1 - left - right) * h) / (rh * (1 - top - bottom) * w) - 1) > 0.001
          )
            throw Error('Invalid resolved crop')
          fit.crop = use.resolvedCrop
        }
        p.addImage(s, name, fit.x, fit.y, fit.w, fit.h, { path: asset.path, mimeType: asset.mime })
        p.setImageCrop(s, name, fit.crop)
        if (use?.callout) {
          if (
            layouts[s].layoutId !== 'editorial-left' ||
            !['user', 'licensed'].includes(asset.entry.source?.kind) ||
            asset.entry.licenseRisk !== 'none' ||
            !use.sourcePixels ||
            !use.callout.basis?.trim() ||
            !asset.absolutePath ||
            digest(readBounded(asset.absolutePath)) !== use.callout.contentHash
          )
            throw Error('L1 requires verified coordinates on authorized editorial-left art')
          const [u, v] = calloutEnd(use.callout, c.frame, fit)
          const a = x + 0.25,
            b = y + 0.35
          p.box(s, named('KeyPlate'), 'rectangle', a, b, 1.94, 0.54, C.ink)
          tx('Part', [a + 0.12, b + 0.12, 1.7, 0.32], use.callout.label, 'label', 'white')
          op('add-connector', {
            name: named('Leader'),
            kind: 'straight',
            begin: { x: a + 1.94 + 'in', y: b + 0.27 + 'in' },
            end: { x: u + 'in', y: v + 'in' },
          })
          op('set-shape', {
            shape: { name: named('Leader') },
            line: { width: '1.6pt', color: C.ink },
          })
        }
      } else if (c.kind === 'chart') {
        const { role, sizePt } = design.photo.styles.data
        const font = designFont(design, role, sizePt, { color: C.body })
        op('add-chart', {
          ...rect,
          kind: 'column',
          variant: 'clustered',
          legend: 'bottom',
          data: c.data,
        })
        op('set-chart', {
          shape: { name },
          legend: { position: 'bottom', includeInLayout: false, font },
          axes: [
            {
              axis: 'category',
              ticks: { font, major: 'none', minor: 'none', labelPosition: 'low' },
            },
            {
              axis: 'value',
              gridlines: { color: C.line, width: '0.5pt' },
              ticks: { font, major: 'none', minor: 'none' },
            },
          ],
          series: [{ series: 0, fill: { type: 'solid', color: C.sea }, invertIfNegative: false }],
        })
      } else if (c.kind === 'table') {
        const rows = c.cells.length
        op('add-table', { ...rect, rows, columns: 3, data: c.cells })
        op('set-table', {
          shape: { name },
          style: { firstRow: false, horizontalBanding: false, verticalBanding: false },
          columns: [0.46, 0.27, 0.27].map((ratio, column) => ({ column, width: w * ratio + 'in' })),
          rows: c.cells.map((_, row) => ({ row, height: h / rows + 'in' })),
          cells: c.cells.flatMap((line, row) =>
            line.map((_, column) => ({
              row,
              column,
              style: {
                fill: { type: 'solid', color: row ? C.paper : C.ink },
                font: designFont(design, 'body', 14, { bold: !row, color: row ? C.body : C.white }),
                verticalAnchor: 'middle',
                alignment: column ? 'right' : 'left',
                marginLeft: '0.16in',
                marginRight: '0.16in',
                marginTop: '0.04in',
                marginBottom: '0.04in',
                borders: {
                  top: { noLine: true },
                  left: { noLine: true },
                  right: { noLine: true },
                  bottom: { color: C.line, width: '0.6pt' },
                },
              },
            })),
          ),
        })
      } else if (c.fade) {
        op('add-shape', { ...rect, kind: 'rectangle' })
        op('set-shape', {
          shape: { name },
          line: { noLine: true },
          fill: {
            type: 'gradient',
            angle: c.fade.angle,
            stops: c.fade.stops.map((stop) => ({ ...stop, color: C[c.color] })),
          },
        })
      } else p.box(s, name, c.kind, ...c.frame, C[c.color])
    }
  }
  return { schemaVersion: 'pptx-patch/v1', ops: p.ops }
}
