import { imagePolicies, photoColors } from './layouts.mjs'
import { renderDiagram } from '../../../scripts/lib/create/diagram-render.mjs'
import { createOps, fitImageRect } from '../shared/core-primitives.kit.mjs'
import { designTheme, designFont } from '../shared/design-contract.mjs'
import { digest, readBounded } from '../../../scripts/lib/images/common.mjs'
import { calloutEnd } from '../../../scripts/lib/images/geometry.mjs'

function pictureLayout(p, layout, defined, background) {
  const slots = layout.components.filter((c) => c.kind === 'placeholder')
  if (!slots.length) return p.addSlide(layout.slideIndex, background)
  const name = 'Photo ' + layout.layoutId
  // add-slide materializes each layout placeholder once, including its geometry.
  if (!defined.has(name)) {
    p.ops.push({ op: 'add-layout', name, type: 'cust' })
    for (const slot of slots) {
      const [x, y, w, h] = slot.frame.map((v) => v + 'in')
      p.ops.push({
        op: 'add-layout-placeholder',
        layout: name,
        type: 'pic',
        idx: slot.idx,
        name: slot.name,
        x,
        y,
        w,
        h,
      })
    }
    defined.add(name)
  }
  p.ops.push(
    { op: 'add-slide', layout: name },
    {
      op: 'set-slide-background',
      slide: layout.slideIndex,
      fill: { type: 'solid', color: background },
    },
  )
}

// Keep the print entirely inside the picture frame. Opaque replacement art
// covers the native paths and guide in a single insertion.
function printMat(p, C, layout, slot, name, idx, plate) {
  const [x, y, w, h] = slot.frame
  const s = layout.slideIndex
  const { role, layoutId } = layout
  const hero = !!plate || role === 'chapter' || role === 'cover'
  const spread = role === 'grid' || role === 'pair'
  const mirror = plate ? !!plate.frame[0] : /-right$/.test(layoutId)
  const gold = hero || mirror || layoutId === 'vertical-rail'
  const px = (u) => (mirror ? 1000 - u : u)
  function sheet(key, color, [start, x1, y1, x2, y2, end]) {
    const id = name + key
    p.ops.push({
      op: 'add-freeform',
      slide: s,
      name: id,
      x: x + 'in',
      y: y + 'in',
      w: w + 'in',
      h: h + 'in',
      path: {
        width: 1000,
        height: 1000,
        commands: [
          { type: 'move', x: px(0), y: start },
          { type: 'cubic', x1: px(x1), y1, x2: px(x2), y2, x: px(1000), y: end },
          { type: 'line', x: px(1000), y: 1000 },
          { type: 'line', x: px(0), y: 1000 },
          { type: 'close' },
        ],
      },
    })
    p.fill(s, id, color)
    p.noLine(s, id)
  }
  p.box(s, name + 'Mat', 'rectangle', ...slot.frame, gold ? C.signal : C.mint)
  if (!spread || idx === 2) {
    const d = Math.min(w, h) * (hero ? 0.54 : spread ? 0.29 : 0.34)
    const cx = spread ? 0.5 : mirror ? 0.31 : 0.69
    p.box(
      s,
      name + 'Sun',
      'oval',
      x + w * cx - d / 2,
      y + h * (spread ? 0.29 : 0.14),
      d,
      d,
      gold ? C.paper : C.print_orange,
    )
  }
  // Adjacent prints share a horizon at the gutter. Each has its own editable paths.
  const folds = [
    [360, 375, 360, 610, 490, 550],
    [550, 420, 640, 675, 730, 680],
    [680, 310, 635, 700, 360, 360],
  ]
  const edges = [
    [820, 350, 865, 665, 775, 735],
    [735, 370, 690, 660, 540, 525],
    [525, 425, 500, 700, 720, 760],
  ]
  sheet(
    'Fold',
    gold ? C.print_orange : C.signal,
    spread ? folds[idx - 1] : [330, 330, 340, 620, 880, 680],
  )
  sheet(
    'Edge',
    gold ? C.print_red : C.print_orange,
    spread ? edges[idx - 1] : [800, 390, 800, 720, 475, 430],
  )
  // On a continuous spread the upper margin stays clear of all three curves.
  return {
    y: spread ? y + 0.19 : y + h - 0.79,
    color: gold ? C.white : C.ink,
    // Give the white guide its own backing on the dark freeform edge.
    backing: gold && !spread ? C.print_red : null,
  }
}

function pictureGuide(p, op, design, C, layout, slot, name) {
  const idx = slot.idx
  const layer = layout.components.find((c) => c.name === 'Layer')
  const plate = layout.components.find((c) => c.name === 'Scrim')
  const [x, y, w, h] = slot.frame
  const slide = layout.slideIndex
  const label = layer
    ? { y: y + h / 2 + 0.42, color: C.ink }
    : printMat(p, C, layout, slot, name, idx, plate)
  const guide = name + 'Guide'
  const ratio =
    Math.abs(w / h - 16 / 9) < 0.001
      ? '16:9'
      : Math.abs(w / h - 4 / 3) < 0.001
        ? '4:3'
        : (w / h).toFixed(2) + ':1'
  // Empty native picture placeholders sit above the guide so an opaque photo covers it.
  const left = plate && !plate.frame[0] ? plate.frame[2] : 0
  const right = plate?.frame[0] ? plate.frame[0] : x + w
  p.tx(
    slide,
    guide,
    (x + left + right) / 2 - 1.5,
    label.y,
    3,
    0.36,
    'PHOTO 0' + idx + '     /     ' + ratio,
    designFont(design, 'body', layer ? 14 : 12, {
      color: label.color,
      bold: true,
    }),
    'center',
  )
  if (label.backing) p.fill(slide, guide, label.backing)
  op('set-shape', {
    shape: { placeholder: 'pic', idx },
    name,
    fill: { type: 'none' },
    // The guide supplies the visible artwork. A second rectangular outline
    // on the foreground placeholder can obscure the circular composition.
    line: { noLine: true },
  })
  op('reorder-shape', {
    shape: { name },
    anchor: { name: guide },
    placement: 'after',
  })
}

export function render(design, content, layouts, assets) {
  const p = createOps({ textbox: design.textFrame }),
    C = photoColors(design, layouts[0]?.palette ?? 'saffron')
  p.ops.push(designTheme({ ...design, colors: C }))
  const defined = new Set()
  for (const [s, slide] of content.slides.entries()) {
    const { components, dark } = layouts[s]
    pictureLayout(p, layouts[s], defined, dark ? C.ink : C.paper)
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
      else if (c.kind === 'nativeDiagram') {
        const paint = dark
          ? {
              ink: C.white,
              accent: C.signal,
              soft: C.accent,
              panel: C.sea,
              secondary: C.print_orange,
              surface: C.ink,
              reverse: C.ink,
              rule: C.print_orange,
              outline: true,
              openSteps: true,
              corners: 'round',
              branchConnector: 'elbow',
              gradient: {
                header: [C.accent, C.sea],
                focus: [C.signal, C.mint],
                bar: [C.signal, C.print_orange],
              },
            }
          : {
              ink: C.ink,
              accent: C.accent,
              soft: C.mist,
              panel: C.white,
              secondary: C.signal,
              surface: C.paper,
              reverse: C.white,
              rule: C.line,
              outline: true,
              openSteps: true,
              corners: 'round',
              branchConnector: 'elbow',
              gradient: {
                header: [C.ink, C.sea],
                focus: [C.accent, C.ink],
                bar: [C.accent, C.sea],
              },
            }
        renderDiagram(p, s, c, design.fonts, paint, { assets, slide })
      } else if (c.kind === 'card') {
        p.shape(s, name, 'rectangle', ...c.frame)
        op('set-shape', {
          shape: { name },
          fill: { type: 'solid', color: C[c.color] },
          line: { color: C[c.border ?? 'line'], width: '0.75pt' },
          effect: { inherit: false },
        })
      } else if (c.kind === 'contour') {
        op('add-freeform', { ...rect, path: c.pathData })
        op('set-shape', {
          shape: { name },
          fill: { type: 'solid', color: C[c.color] },
          line: { noLine: true },
          effect: { inherit: false },
        })
      } else if (c.kind === 'placeholder') pictureGuide(p, op, design, C, layouts[s], c, name)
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
          series: [
            {
              series: 0,
              fill: {
                type: 'solid',
                color: layouts[s].palette === 'saffron' ? C.print_orange : C.sea,
              },
              invertIfNegative: false,
            },
          ],
          dataLabels: [
            {
              showValue: true,
              showSeriesName: false,
              showCategoryName: false,
              showLegendKey: false,
              position: 'outside-end',
              font: designFont(design, role, sizePt, { color: C.ink, bold: true }),
              numberFormat: 'General',
            },
          ],
          plot: { gapWidth: 65 },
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
