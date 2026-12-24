import { pictureSlot } from '../shared/picture-guides.mjs'
import { textUnits } from '../shared/design-contract.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Bespoke domain-neutral stepped-paper architectural plates.
// Zero bundled bitmaps; transparent pictureFill rectangle sits above vector art so authors
// can apply Shape Fill -> Picture directly in PowerPoint.
function architecturalPlate(
  frame,
  idx,
  preview,
  accent = 'emerald',
  motif = 'cover',
  mirror = false,
) {
  let mat = 'paper'
  let layers = []
  let strokes = []
  if (motif === 'cover') {
    mat = 'paper'
    layers = [
      [
        'SkyCutout',
        'sky',
        'path',
        [240, 0],
        [1000, 0],
        [1000, 860],
        [180, 860],
        [180, 740],
        [110, 740],
        [110, 610],
        [45, 610],
        [45, 460],
        [110, 460],
        [110, 310],
        [170, 310],
        [170, 150],
        [240, 150],
      ],
      [
        'NavyBase',
        'navy',
        'path',
        [45, 815],
        [620, 815],
        [620, 755],
        [1000, 755],
        [1000, 1000],
        [45, 1000],
      ],
      ['ArchColumn', 'paper', 'path', [430, 145], [810, 145], [810, 815], [430, 815]],
      ['SandLedger', 'sand', 'path', [195, 455], [565, 455], [565, 760], [195, 760]],
      ['SlabRule1', 'rule', 'rectangle', 0.6, 0.56, 0.16, 0.002],
      ['SlabRule2', 'rule', 'rectangle', 0.6, 0.63, 0.12, 0.002],
      ['SlabRule3', 'rule', 'rectangle', 0.6, 0.7, 0.14, 0.002],
      ['HubOuter', 'navy', 'circle', 0.62, 0.34, 0.22],
      ['HubCore', accent, 'circle', 0.62, 0.34, 0.097],
      ['AccentBlock', accent, 'rectangle', 0.16, 0.825, 0.38, 0.065],
      ['WaterA', 'slateDark', 'rectangle', 0.14, 0.925, 0.72, 0.002],
      ['WaterB', 'slateDark', 'rectangle', 0.24, 0.955, 0.62, 0.002],
    ]
    strokes = [
      ['ArchColumn', 'navy', 1.2],
      ['SandLedger', 'navy', 1.1],
    ]
  } else if (motif === 'plateA') {
    mat = 'sand'
    layers = [
      [
        'StepSky',
        'sky',
        'path',
        [320, 0],
        [1000, 0],
        [1000, 740],
        [180, 740],
        [180, 420],
        [320, 420],
      ],
      ['BaseNavy', 'navy', 'rectangle', 0, 0.72, 1, 0.28],
      ['Monolith', 'paper', 'rectangle', 0.22, 0.18, 0.34, 0.54],
      ['Node', accent, 'circle', 0.68, 0.38, 0.24],
    ]
    strokes = [['Monolith', 'navy', 1.0]]
  } else if (motif === 'plateB') {
    mat = 'sand'
    layers = [
      ['TopNavy', 'navy', 'rectangle', 0, 0, 0.58, 0.66],
      ['RightSky', 'sky', 'rectangle', 0.58, 0.14, 0.42, 0.86],
      ['BandAccent', accent, 'rectangle', 0.12, 0.58, 0.58, 0.18],
      ['PaperBlock', 'paper', 'rectangle', 0.16, 0.16, 0.26, 0.32],
    ]
  } else {
    mat = 'sand'
    layers = [
      [
        'SkyDiag',
        'sky',
        'path',
        [0, 0],
        [740, 0],
        [740, 360],
        [1000, 360],
        [1000, 1000],
        [0, 1000],
      ],
      ['NavyCol', 'navy', 'rectangle', 0.54, 0.24, 0.34, 0.76],
      ['AccentBar', accent, 'rectangle', 0.12, 0.68, 0.52, 0.16],
      ['Ring', 'paper', 'circle', 0.28, 0.32, 0.26],
    ]
    strokes = [['Ring', 'navy', 1.2]]
  }
  return {
    ...pictureSlot('plate' + idx, frame, mat, 'black', layers, mirror, idx),
    strokes,
    kind: preview ? 'pictureFill' : 'art',
  }
}

const SEG_COLORS = [
  { fill: 'navy', fg: 'white' },
  { fill: 'cobalt', fg: 'white' },
  { fill: 'emerald', fg: 'black' },
  { fill: 'forest', fg: 'white' },
]

const MIX_COLORS = (accent) => [
  { fill: 'navy', fg: 'white' },
  { fill: 'cobalt', fg: 'white' },
  { fill: accent, fg: 'black' },
  { fill: 'sky', fg: 'black' },
]

const BUBBLE_COLORS = (accent) => ['sky', 'navy', 'cobalt', accent, 'forest']

function estWidthIn(str, sizePt = 12, padX = 0) {
  let u = 0
  for (const ch of String(str)) {
    if (/[\u3000-\u9fff]/.test(ch)) u += 1.05
    else if (/[MW]/.test(ch)) u += 0.86
    else if (/[A-Z0-9%]/.test(ch)) u += 0.68
    else if (/[ il1.,|·:!'’\-–—]/.test(ch)) u += 0.3
    else if (/[frtjc]/.test(ch)) u += 0.43
    else u += 0.57
  }
  const visualW = (u * sizePt) / 72
  const fitW = (textUnits(String(str)) * sizePt * 1.08) / 72 + 0.08
  return Math.max(visualW, fitW) + padX * 2
}

export function compose(design, role, regions, data, page, preview, layoutId) {
  const s = design.yearbook.typeScale
  const comps = []
  const push = (...items) => comps.push(...items)

  const box = (name, frame, color, opts = {}) => ({
    kind: 'box',
    name,
    frame,
    color,
    ...opts,
  })

  const hRule = (name, x, y, w, color = 'rule', pt = 0.85) => box(name, [x, y, w, pt / 72], color)

  const vRule = (name, x, y, h, color = 'rule', pt = 0.85) => box(name, [x, y, pt / 72, h], color)

  const conn = (name, begin, end, color, widthPt = 1.5, opts = {}) => ({
    kind: 'connector',
    name,
    frame: [
      Math.min(begin[0], end[0]),
      Math.min(begin[1], end[1]),
      Math.max(0.02, Math.abs(end[0] - begin[0])),
      Math.max(0.02, Math.abs(end[1] - begin[1])),
    ],
    begin,
    end,
    color,
    widthPt,
    ...opts,
  })

  const text = (
    name,
    frame,
    str,
    sizePt,
    color,
    bold,
    path,
    align = 'left',
    { role: fontRole = 'body', verticalAnchor = 'top', italic = false, budgetW = null } = {},
  ) => {
    const style = {
      role: fontRole,
      sizePt,
      lineHeight: sizePt >= 23 ? 1.18 : 1.5,
      color,
      bold,
      italic,
    }
    const fit = fitTextPlan(str, frame, style, path)
    const allocatedFrame = budgetW ? [frame[0], frame[1], budgetW, frame[3]] : frame
    return {
      ...fit,
      kind: 'text',
      name,
      frame,
      allocatedFrame,
      text: str,
      style,
      align,
      verticalAnchor,
      path,
    }
  }

  const shapeText = (
    name,
    frame,
    str,
    fill,
    sizePt,
    color,
    bold,
    path,
    {
      align = 'center',
      padX = 0.06,
      shapeKind = 'rectangle',
      line = null,
      lineWidthPt = 1.2,
      role: fontRole = 'body',
      verticalAnchor = 'middle',
      budgetW = null,
    } = {},
  ) => {
    const style = { role: fontRole, sizePt, lineHeight: sizePt >= 23 ? 1.18 : 1.5, color, bold }
    const inner = [frame[0] + padX, frame[1], Math.max(0.2, frame[2] - padX * 2), frame[3]]
    const fit = fitTextPlan(str, inner, style, path)
    const allocatedFrame = budgetW ? [frame[0], frame[1], budgetW, frame[3]] : frame
    return {
      ...fit,
      kind: 'shapeText',
      name,
      frame,
      allocatedFrame,
      text: str,
      fill,
      line,
      lineWidthPt,
      shapeKind,
      padX,
      align,
      verticalAnchor,
      style,
      path,
    }
  }

  const bodyChrome = (accent) => {
    push(
      box('EyebrowSq', [0.62, 0.44, 0.12, 0.12], accent),
      text(
        'Eyebrow',
        [0.82, 0.4, 6.8, 0.25],
        data.eyebrow.toUpperCase(),
        s.label,
        'black',
        true,
        'eyebrow',
      ),
      text(
        'Title',
        [0.62, 0.72, 12.08, 0.46],
        data.title,
        s.title,
        'black',
        true,
        'title',
        'left',
        { role: 'display' },
      ),
      text('Scope', [0.62, 1.2, 12.08, 0.25], data.scope, s.meta, 'muted', false, 'scope'),
      text('Source', [0.62, 6.84, 11.2, 0.25], data.source, s.meta, 'muted', false, 'source'),
      text(
        'PageNum',
        [12.08, 6.84, 0.62, 0.25],
        page,
        s.meta,
        'muted',
        false,
        'structural',
        'right',
      ),
    )
  }

  const takeaway = (y, accent, x0 = 0.62, maxW = 12.08) => {
    const pre = data.takeaway ?? ''
    const hi = data.takeawayHighlight ?? ''
    const post = data.takeawayAfter ?? ''
    if (!hi) {
      push(text('Takeaway', [x0, y, maxW, 0.34], pre, s.takeaway, 'black', true, 'takeaway'))
      return
    }
    const w1 = pre ? Math.min(maxW - 2.6, Math.max(0.6, estWidthIn(pre, s.takeaway) + 0.06)) : 0
    const wH = Math.min(
      maxW - w1 - (post ? 1.1 : 0.1),
      Math.max(0.95, estWidthIn(hi, s.takeaway, 0.05) + 0.16),
    )
    const xH = pre ? x0 + w1 + 0.03 : x0
    const x2 = xH + wH + 0.05
    if (pre)
      push(
        text('TakeawayPre', [x0, y, w1, 0.34], pre, s.takeaway, 'black', true, 'takeaway', 'left', {
          verticalAnchor: 'middle',
          budgetW: maxW - 2.6,
        }),
      )
    push(
      shapeText(
        'TakeawayHi',
        [xH, y + 0.01, wH, 0.32],
        hi,
        accent,
        s.takeaway,
        'black',
        true,
        'takeawayHighlight',
        {
          padX: 0.05,
          budgetW: 3.2,
        },
      ),
    )
    if (post)
      push(
        text(
          'TakeawayPost',
          [x2, y, Math.max(1.0, x0 + maxW - x2), 0.34],
          post,
          s.takeaway,
          'black',
          true,
          'takeawayAfter',
          'left',
          { verticalAnchor: 'middle' },
        ),
      )
  }

  // ==========================================================================
  // 1. COVER
  // ==========================================================================
  if (role === 'cover') {
    const accent = data.accent ?? 'emerald'
    const [cx, , cw] = regions.copy
    const artRight = layoutId === 'art-right'
    const divX = artRight ? 8.38 : 4.78
    push(
      text('HeaderBar', [cx, 0.44, cw, 0.25], data.headerBar, s.meta, 'muted', false, 'headerBar'),
      box('EyebrowSq', [cx, 1.18, 0.12, 0.12], accent),
      text(
        'Eyebrow',
        [cx + 0.22, 1.14, cw - 0.22, 0.25],
        data.eyebrow,
        s.label,
        'muted',
        true,
        'eyebrow',
      ),
      text(
        'Title',
        [cx, 1.6, cw - 0.15, 1.5],
        data.title,
        s.cover,
        'black',
        true,
        'title',
        'left',
        { role: 'display' },
      ),
      text(
        'Epigraph',
        [cx, 3.22, cw - 0.2, 0.4],
        data.epigraph,
        s.epigraph,
        'black',
        false,
        'epigraph',
        'left',
        {
          role: 'epigraph',
          italic: true,
        },
      ),
      text('ScopeLine', [cx, 3.84, cw - 0.08, 0.3], data.scope, 11.5, 'muted', false, 'scope'),
      text(
        'CoverageLine',
        [cx, 4.18, cw - 0.08, 0.3],
        data.coverage,
        11.5,
        'muted',
        false,
        'coverage',
      ),
      text('Thesis', [cx, 4.78, cw - 0.08, 0.3], data.thesis, 11.5, 'black', true, 'thesis'),
      box('ThesisRule', [cx, 5.14, 1.32, 0.06], accent),
      text(
        'IndexLabel',
        [cx, 5.44, 3.2, 0.25],
        (data.indexLabel ?? 'CHAPTER INDEX').toUpperCase(),
        s.meta,
        'muted',
        false,
        'indexLabel',
      ),
      hRule('IndexRule', cx, 5.72, cw - 0.2, 'rule', 0.85),
    )
    const idxW = cw - 0.2
    const colW = idxW / data.chapters.length
    data.chapters.forEach((ch, i) => {
      const ix = cx + i * colW
      if (i === 0) push(box('IndexSq0', [ix + 0.04, 5.96, 0.09, 0.09], accent))
      push(
        text(
          `ChNum${i}`,
          [ix + 0.06, 5.88, colW - 0.12, 0.44],
          ch.num,
          23,
          'black',
          true,
          `chapters[${i}].num`,
          'center',
          { role: 'numeral' },
        ),
        text(
          `ChLbl${i}`,
          [ix + 0.06, 6.34, colW - 0.12, 0.25],
          ch.label,
          s.meta,
          'muted',
          false,
          `chapters[${i}].label`,
          'center',
        ),
      )
      if (i > 0) push(vRule(`ChDiv${i}`, ix, 5.92, 0.56, 'rule', 0.75))
    })
    push(
      text('Footer', [cx, 6.84, cw, 0.25], data.footer, s.meta, 'muted', false, 'footer'),
      vRule('VertDivider', divX, 0.42, 6.56, 'rule', 0.85),
      box('VertAccent', [divX - 0.015, 3.85, 0.04, 1.15], accent),
      architecturalPlate(regions.art, 1, preview, accent, 'cover', !artRight),
    )
    return comps
  }

  // ==========================================================================
  // 2. JUDGMENT — Dual Native Clustered Column Charts + Open KPI Rail
  // ==========================================================================
  if (role === 'judgment') {
    const accent = data.accent ?? 'gold'
    bodyChrome(accent)
    const [chX, , chW] = regions.charts
    const [rX, , rW] = regions.rail
    const subW = (chW - 0.28) / 2

    data.charts.forEach((ch, idx) => {
      const cx = chX + idx * (subW + 0.28)
      const isHi = idx === 1
      if (isHi) {
        const hiW = Math.min(subW, Math.max(1.5, estWidthIn(ch.delta, s.hero) + 0.34))
        push(
          shapeText(
            `Delta${idx}Val`,
            [cx, 1.54, hiW, 0.62],
            ch.delta,
            accent,
            s.hero,
            'black',
            true,
            `charts[${idx}].delta`,
            { padX: 0.08, role: 'numeral', budgetW: subW },
          ),
        )
      } else {
        push(
          text(
            `Delta${idx}Val`,
            [cx, 1.54, subW, 0.62],
            ch.delta,
            s.hero,
            'black',
            true,
            `charts[${idx}].delta`,
            'left',
            { role: 'numeral' },
          ),
        )
      }
      push(
        text(
          `Delta${idx}Sub`,
          [cx, 2.18, subW, 0.25],
          ch.deltaSubtitle,
          s.meta,
          'muted',
          false,
          `charts[${idx}].deltaSubtitle`,
        ),
        text(
          `ChTitle${idx}`,
          [cx, 2.64, subW, 0.3],
          ch.chartTitle,
          12.5,
          'black',
          true,
          `charts[${idx}].chartTitle`,
          'center',
        ),
        {
          kind: 'chart',
          name: `Chart${idx}`,
          frame: [cx, 2.94, subW, 2.88],
          data: {
            categories: [ch.categoryLabel],
            series: [
              { name: ch.priorLabel, values: [ch.priorValue] },
              { name: ch.currentLabel, values: [ch.currentValue] },
            ],
          },
          seriesColors: ['stone', 'navy'],
          yMax: ch.yMax,
          showLegend: true,
          gapWidth: 60,
          labelColor: 'black',
          path: `charts[${idx}]`,
        },
      )
    })
    push(
      text(
        'ChartFoot',
        [chX, 5.92, chW, 0.25],
        data.chartNote,
        s.meta,
        'muted',
        false,
        'chartNote',
      ),
    )

    // Open hairline KPI rail
    push(
      text('RailHead', [rX, 1.64, rW, 0.3], data.railTitle, 12.5, 'black', true, 'railTitle'),
      hRule('RailTopRule', rX, 2.02, rW, 'rule', 0.85),
    )
    const step = data.kpis.length === 3 ? 1.24 : 0.96
    data.kpis.forEach((k, i) => {
      const ky = 2.18 + i * step
      push(
        text(
          `KpiVal${i}`,
          [rX, ky, rW, 0.48],
          k.value,
          s.kpi,
          'black',
          true,
          `kpis[${i}].value`,
          'left',
          { role: 'numeral' },
        ),
        text(
          `KpiDesc${i}`,
          [rX, ky + 0.48, rW, 0.36],
          k.label,
          s.meta,
          'muted',
          false,
          `kpis[${i}].label`,
        ),
      )
      if (i < data.kpis.length - 1)
        push(hRule(`KpiRule${i}`, rX, ky + step - 0.08, rW, 'rule', 0.75))
    })

    takeaway(6.44, accent)
    return comps
  }

  // ==========================================================================
  // 3. GROWTH — Multi-Period Native Column + 100% Stacked Bar & Multiples
  // ==========================================================================
  if (role === 'growth') {
    const accent = data.accent ?? 'emerald'
    bodyChrome(accent)
    const [px, , pw] = regions.plot
    const [rx, , rw] = regions.profile

    // Highlighted net-add strip above chart
    const preW = Math.min(2.6, Math.max(0.8, estWidthIn(data.netAddPrefix, 13) * 1.05 + 0.14))
    const hiW = Math.min(1.9, Math.max(0.85, estWidthIn(data.netAddHighlight, 13) * 1.15 + 0.24))
    const postX = px + preW + hiW + 0.12
    push(
      text(
        'AddPre',
        [px, 1.72, preW, 0.32],
        data.netAddPrefix,
        13,
        'black',
        true,
        'netAddPrefix',
        'left',
        { verticalAnchor: 'middle', budgetW: 2.6 },
      ),
      shapeText(
        'AddHi',
        [px + preW + 0.04, 1.72, hiW, 0.32],
        data.netAddHighlight,
        accent,
        13,
        'black',
        true,
        'netAddHighlight',
        { padX: 0.05, budgetW: 1.9 },
      ),
      text(
        'AddPost',
        [postX, 1.72, Math.max(1.2, px + pw - postX), 0.32],
        data.netAddSuffix,
        13,
        'black',
        true,
        'netAddSuffix',
        'left',
        { verticalAnchor: 'middle' },
      ),
      text(
        'ChartSub',
        [px, 2.18, pw, 0.28],
        data.chartTitle,
        12,
        'black',
        true,
        'chartTitle',
        'center',
      ),
      {
        kind: 'chart',
        name: 'GrowthChart',
        frame: [px, 2.5, pw, 3.68],
        data: {
          categories: data.points.map((pt) => pt.label),
          series: [{ name: data.seriesName, values: data.points.map((pt) => pt.value) }],
        },
        seriesColors: ['navy'],
        yMax: data.yMax,
        showLegend: false,
        gapWidth: 90,
        catFontPt: 11,
        labelColor: 'navy',
        path: 'points',
      },
    )

    // Profile column: 100% stacked horizontal bar + 2x2 legend + shift + 2 multiples
    push(
      text('AgeTitle', [rx, 1.72, rw, 0.3], data.profileTitle, 12.5, 'black', true, 'profileTitle'),
    )
    let sx = rx
    data.segments.forEach((seg, i) => {
      const sw = (rw * seg.pct) / 100
      const pal = SEG_COLORS[i % SEG_COLORS.length]
      if (seg.pct >= 12) {
        push(
          shapeText(
            `AgeSeg${i}`,
            [sx, 2.08, sw, 0.36],
            `${seg.pct}%`,
            pal.fill,
            s.label,
            pal.fg,
            true,
            'derived',
            { padX: 0.02 },
          ),
        )
      } else {
        push(box(`AgeSeg${i}`, [sx, 2.08, sw, 0.36], pal.fill))
      }
      sx += sw
    })
    data.segments.forEach((seg, i) => {
      const col = i % 2
      const row = Math.floor(i / 2)
      const lx = rx + col * (rw / 2 + 0.04)
      const ly = 2.6 + row * 0.34
      const pal = SEG_COLORS[i % SEG_COLORS.length]
      push(
        box(`LegSq${i}`, [lx, ly + 0.05, 0.12, 0.12], pal.fill),
        text(
          `LegTxt${i}`,
          [lx + 0.2, ly, rw / 2 - 0.24, 0.25],
          `${seg.label} · ${seg.pct}%`,
          s.meta,
          'black',
          false,
          `segments[${i}].label`,
        ),
      )
    })
    push(
      hRule('RightRule1', rx, 3.42, rw, 'rule', 0.85),
      text('ShiftLbl', [rx, 3.62, rw, 0.25], data.shiftLabel, s.meta, 'muted', false, 'shiftLabel'),
      text(
        'ShiftVal',
        [rx, 3.92, rw, 0.48],
        data.shiftValue,
        s.kpi,
        'black',
        true,
        'shiftValue',
        'left',
        { role: 'numeral' },
      ),
      hRule('RightRule2', rx, 4.56, rw, 'rule', 0.85),
    )
    const mW = (rw - 0.22) / 2
    data.multiples.forEach((m, i) => {
      const mx = rx + i * (mW + 0.22)
      push(
        text(
          `Mult${i}Val`,
          [mx, 4.74, mW, 0.48],
          m.value,
          s.kpi,
          'black',
          true,
          `multiples[${i}].value`,
          'left',
          { role: 'numeral' },
        ),
        text(
          `Mult${i}Desc`,
          [mx, 5.24, mW, 0.72],
          m.label,
          s.meta,
          'muted',
          false,
          `multiples[${i}].label`,
        ),
      )
    })

    takeaway(6.44, accent)
    return comps
  }

  // ==========================================================================
  // 4. MIX — 100% Mix Strip + 2D Bubble Coordinate Plot + 2 Sand Notes
  // ==========================================================================
  if (role === 'mix') {
    const accent = data.accent ?? 'blush'
    bodyChrome(accent)
    const [sx0, sy0, sw0] = regions.strip
    const [px0, py0, pw0] = regions.plot
    const [nx0, ny0, nw0] = regions.notes

    push(text('MixHead', [sx0, sy0, sw0, 0.28], data.stripTitle, 11.5, 'black', true, 'stripTitle'))
    const mixPal = MIX_COLORS(accent)
    let mx = sx0
    data.segments.forEach((seg, i) => {
      const segW = (sw0 * seg.pct) / 100
      const pal = mixPal[i % mixPal.length]
      push(
        shapeText(
          `MixSeg${i}`,
          [mx, sy0 + 0.3, segW, 0.4],
          seg.label,
          pal.fill,
          10.5,
          pal.fg,
          true,
          `segments[${i}].label`,
          {
            align: 'left',
            padX: 0.08,
          },
        ),
      )
      mx += segW
    })

    // 2D Bubble Coordinate Grid
    const gx0 = px0 + 0.86
    const gy0 = py0 + 0.42
    const gw = pw0 - 1.03
    const gh = 2.46
    push(
      text(
        'PlotYHead',
        [px0, py0, 2.15, 0.25],
        data.yAxisLabel,
        s.meta,
        'muted',
        false,
        'yAxisLabel',
      ),
      text(
        'PlotTitle',
        [px0 + 2.25, py0 - 0.02, 2.95, 0.3],
        data.plotTitle,
        12,
        'black',
        true,
        'plotTitle',
        'center',
      ),
    )
    const ySteps = 4
    for (let i = 0; i <= ySteps; i++) {
      const val = Math.round((data.yMax / ySteps) * i)
      const gy = gy0 + gh - (i / ySteps) * gh
      push(
        hRule(`GridY${i}`, gx0, gy, gw, i === 0 ? 'muted' : 'rule', i === 0 ? 1.0 : 0.65),
        text(
          `YTick${i}`,
          [gx0 - 0.64, gy - 0.13, 0.56, 0.25],
          `${val}${data.yUnit ?? '%'}`,
          s.meta,
          'muted',
          false,
          'structural',
          'right',
        ),
      )
    }
    const xSteps = 7
    for (let i = 0; i <= xSteps; i++) {
      const val = Math.round((data.xMax / xSteps) * i)
      const gx = gx0 + (i / xSteps) * gw
      push(
        vRule(`GridX${i}`, gx, gy0, gh, i === 0 ? 'muted' : 'rule', i === 0 ? 1.0 : 0.65),
        text(
          `XTick${i}`,
          [gx - 0.22, gy0 + gh + 0.14, 0.5, 0.25],
          `${val}${data.xUnit ?? '%'}`,
          s.meta,
          'muted',
          false,
          'structural',
          'center',
        ),
      )
    }
    push(
      text(
        'XAxisTitle',
        [gx0 + gw / 2 - 1.7, gy0 + gh + 0.4, 3.4, 0.26],
        data.xAxisLabel,
        11,
        'black',
        true,
        'xAxisLabel',
        'center',
      ),
    )
    const maxSize = Math.max(...data.bubbles.map((b) => b.size), 1)
    const bCols = BUBBLE_COLORS(accent)
    data.bubbles.forEach((b, i) => {
      const bx = gx0 + (b.x / data.xMax) * gw
      const by = gy0 + gh - (b.y / data.yMax) * gh
      const d = 0.22 + Math.sqrt(b.size / maxSize) * 0.16
      const fill = b.focus ? accent : bCols[i % bCols.length]
      push(box(`Bub${i}`, [bx - d / 2, by - d / 2, d, d], fill, { shapeKind: 'ellipse' }))
      const lw = Math.min(2.25, Math.max(1.45, estWidthIn(b.label, s.label, 0.05) + 0.12))
      const lx = b.focus
        ? Math.max(px0 + 5.3, Math.min(gx0 + gw - lw, bx - lw / 2))
        : Math.max(gx0, Math.min(gx0 + gw - lw, bx - lw / 2))
      // Place top-half focus labels cleanly above top gridline, lower ones cleanly above/below bubble avoiding gridlines
      const ly = b.focus
        ? py0 - 0.02
        : i % 2 === 0
          ? Math.max(gy0 + 0.06, by - d / 2 - 0.28)
          : Math.min(gy0 + gh - 0.3, by + d / 2 + 0.14)
      if (b.focus) {
        push(
          shapeText(
            `BubLbl${i}`,
            [lx, ly, lw, 0.28],
            b.label,
            accent,
            s.label,
            'black',
            true,
            `bubbles[${i}].label`,
            { padX: 0.05 },
          ),
        )
      } else {
        push(
          text(
            `BubLbl${i}`,
            [lx, ly, lw, 0.25],
            b.label,
            s.label,
            'black',
            true,
            `bubbles[${i}].label`,
            'center',
          ),
        )
      }
    })

    // Two warm-sand rounded conclusion cards
    data.notes.forEach((nt, i) => {
      const cy = ny0 + i * 1.74
      push(
        box(`CardBg${i}`, [nx0, cy, nw0, 1.58], 'sand', { cornerRadius: '0.10in' }),
        text(
          `CardHead${i}`,
          [nx0 + 0.24, cy + 0.2, nw0 - 0.48, 0.28],
          nt.heading,
          12,
          'black',
          true,
          `notes[${i}].heading`,
        ),
        text(
          `CardBody${i}`,
          [nx0 + 0.24, cy + 0.54, nw0 - 0.48, 0.92],
          nt.body,
          s.body,
          'black',
          false,
          `notes[${i}].body`,
        ),
      )
    })

    takeaway(6.44, accent)
    return comps
  }

  // ==========================================================================
  // 5. RANKING — Native Open Hairline Table + Aligned Proportional Rank Bars
  // ==========================================================================
  if (role === 'ranking') {
    const accent = data.accent ?? 'lilac'
    bodyChrome(accent)
    const [tx0, ty0, tw0, th0] = regions.table
    const [sx0, sy0, sw0, sh0] = regions.synthesis
    const isRail = layoutId === 'table-rail'

    const colWidths = isRail ? [1.72, 1.24, 1.38, 3.08, 1.2] : [2.2, 1.85, 2.05, 4.38, 1.6]
    const headerH = 0.56
    const rowH = Math.min(0.84, (th0 - headerH) / data.rows.length)
    const actualH = headerH + rowH * data.rows.length
    const cells = [data.headers, ...data.rows.map((r) => [r.entity, r.col1, r.col2, '', r.share])]
    push({
      kind: 'table',
      name: 'CorridorTable',
      frame: [tx0, ty0, tw0, actualH],
      cells,
      colWidths,
      headerH,
      cellSizePt: isRail ? 11 : 12,
      rightCols: [1, 2, 4],
      boldCols: [],
      topBorderColor: 'rule',
      frameBorderColor: 'rule',
      path: 'rows',
    })

    // Aligned proportional rank bars inside empty Col 3
    const barColX = tx0 + colWidths[0] + colWidths[1] + colWidths[2] + 0.12
    const maxBarW = colWidths[3] - 1.05
    const maxVal = Math.max(...data.rows.map((r) => r.rankValue), 1) * 1.08
    data.rows.forEach((r, i) => {
      const ry = ty0 + headerH + i * rowH + (rowH - 0.22) / 2
      const bw = Math.max(0.28, (r.rankValue / maxVal) * maxBarW)
      push(
        box(`RankBar${i}`, [barColX, ry, bw, 0.22], r.focus ? accent : 'navy'),
        text(
          `RankVal${i}`,
          [barColX + bw + 0.1, ry - 0.03, 0.78, 0.28],
          r.rankDisplay,
          11.5,
          'black',
          true,
          `rows[${i}].rankDisplay`,
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
      )
    })

    if (isRail) {
      push(
        box('SynthCard', [sx0, sy0, sw0, sh0], 'sand', { cornerRadius: '0.10in' }),
        text(
          'TableNote',
          [sx0 + 0.22, sy0 + 0.24, sw0 - 0.44, 1.32],
          data.note,
          s.meta,
          'muted',
          false,
          'note',
        ),
        hRule('SynthRule', sx0 + 0.22, sy0 + 1.68, sw0 - 0.44, 'rule', 0.85),
        text(
          'Drivers',
          [sx0 + 0.22, sy0 + 1.84, sw0 - 0.44, 0.96],
          data.drivers,
          11.5,
          'black',
          true,
          'drivers',
        ),
      )
      const hiText = data.takeawayHighlight
        ? `${data.takeaway} ${data.takeawayHighlight} ${data.takeawayAfter ?? ''}`.trim()
        : data.takeaway
      push(
        text(
          'Takeaway',
          [sx0 + 0.22, sy0 + 2.94, sw0 - 0.44, 1.24],
          hiText,
          11.5,
          'black',
          true,
          'takeaway',
        ),
      )
    } else {
      push(
        text('TableNote', [sx0, sy0, sw0, 0.26], data.note, s.meta, 'muted', false, 'note'),
        hRule('BottomRule', sx0, sy0 + 0.34, sw0, 'rule', 0.85),
        text('Drivers', [sx0, sy0 + 0.5, sw0, 0.28], data.drivers, 12, 'black', true, 'drivers'),
      )
      takeaway(sy0 + 0.88, accent, sx0, sw0)
    }
    return comps
  }

  // ==========================================================================
  // 6. GAP — Paired Supply-vs-Gap Bars + Outcome KPIs & Slope + Conclusion Card
  // ==========================================================================
  if (role === 'gap') {
    const accent = data.accent ?? 'rose'
    bodyChrome(accent)
    const [bx, by, bw] = regions.bars
    const [ox, oy, ow] = regions.outcomes
    const [cx, cy, cw, ch] = regions.conclusion

    data.bars.forEach((b, i) => {
      const y = by + i * 1.34
      const sw = bw * (b.supply / b.demand)
      const gw = bw - sw
      push(
        text(
          `GapHead${i}`,
          [bx, y, bw - 2.35, 0.28],
          b.title,
          12,
          'black',
          true,
          `bars[${i}].title`,
        ),
        text(
          `GapDem${i}`,
          [bx + bw - 2.3, y, 2.3, 0.28],
          b.demandLabel,
          11.5,
          'black',
          true,
          `bars[${i}].demandLabel`,
          'right',
        ),
        shapeText(
          `SupBar${i}`,
          [bx, y + 0.3, sw, 0.42],
          b.supplyLabel,
          'navy',
          11,
          'white',
          true,
          `bars[${i}].supplyLabel`,
          {
            align: 'left',
            padX: 0.12,
          },
        ),
        shapeText(
          `DefBar${i}`,
          [bx + sw, y + 0.3, gw, 0.42],
          b.gapLabel,
          accent,
          11,
          'black',
          true,
          `bars[${i}].gapLabel`,
          {
            align: 'center',
            padX: 0.04,
          },
        ),
        text(
          `GapFoot${i}`,
          [bx, y + 0.8, bw, 0.25],
          b.note,
          s.meta,
          'muted',
          false,
          `bars[${i}].note`,
        ),
      )
    })

    // Outcomes + 2-point trajectory arrow slope
    push(
      text('OutHead', [ox, oy, 5.4, 0.28], data.outcomesTitle, 12, 'black', true, 'outcomesTitle'),
    )
    data.outcomes.forEach((o, i) => {
      const kx = ox + i * 2.66
      push(
        text(
          `OutVal${i}`,
          [kx, oy + 0.42, 2.3, 0.48],
          o.value,
          s.kpi,
          'black',
          true,
          `outcomes[${i}].value`,
          'left',
          { role: 'numeral' },
        ),
        text(
          `OutLbl${i}`,
          [kx, oy + 0.9, 2.48, 0.48],
          o.label,
          s.meta,
          'muted',
          false,
          `outcomes[${i}].label`,
        ),
      )
    })
    const sx1 = ox + 5.44
    const sx2 = Math.min(ox + ow - 0.72, ox + 7.18)
    const up = data.slope.afterValue >= data.slope.beforeValue
    const sy1 = up ? oy + 0.88 : oy + 0.5
    const sy2 = up ? oy + 0.5 : oy + 0.88
    push(
      conn(
        'SlopeArrow',
        [sx1 + 0.08, sy1 + (up ? -0.02 : 0.02)],
        [sx2 - 0.08, sy2 + (up ? 0.02 : -0.02)],
        'black',
        2.0,
        {
          tailEnd: { type: 'triangle', width: 'small', length: 'small' },
        },
      ),
      box('SlopeDot0', [sx1 - 0.07, sy1 - 0.07, 0.14, 0.14], 'black', { shapeKind: 'ellipse' }),
      box('SlopeDot1', [sx2 - 0.07, sy2 - 0.07, 0.14, 0.14], accent, { shapeKind: 'ellipse' }),
      text(
        'SlopeVal1',
        [Math.min(ox + ow - 1.8, sx2 - 0.9), Math.min(sy1, sy2) - 0.36, 1.8, 0.28],
        data.slope.afterLabel,
        12,
        'black',
        true,
        'slope.afterLabel',
        'center',
      ),
      text(
        'SlopeVal0',
        [sx1 - 0.36, Math.max(sy1, sy2) + 0.14, 1.65, 0.25],
        data.slope.beforeLabel,
        s.meta,
        'muted',
        false,
        'slope.beforeLabel',
      ),
      text(
        'SlopeCap',
        [sx1 - 0.12, oy + 1.4, 2.42, 0.25],
        data.slope.caption,
        s.meta,
        'muted',
        false,
        'slope.caption',
      ),
    )

    // Warm-sand rounded conclusion box
    push(
      box('ConcCard', [cx, cy, cw, ch], 'sand', { cornerRadius: '0.10in' }),
      text(
        'ConcHead',
        [cx + 0.26, cy + 0.24, cw - 0.52, 0.3],
        data.conclusion.heading,
        12.5,
        'black',
        true,
        'conclusion.heading',
      ),
      text(
        'ConcBody',
        [cx + 0.26, cy + 0.62, cw - 0.52, 1.24],
        data.conclusion.body,
        s.body,
        'black',
        false,
        'conclusion.body',
      ),
      text(
        'ConcBody2',
        [cx + 0.26, cy + 1.92, cw - 0.52, 0.96],
        data.conclusion.action,
        s.body,
        'black',
        true,
        'conclusion.action',
      ),
    )

    takeaway(6.44, accent)
    return comps
  }

  // ==========================================================================
  // 7. RISK REGISTER — Open Black-Ruled Register + Probability & Impact + Stance
  // ==========================================================================
  if (role === 'risk') {
    const accent = data.accent ?? 'peach'
    bodyChrome(accent)
    const [rx, ry0, rw, rh] = regions.register
    const [sx, sy0, sw] = regions.stance
    const isWide = layoutId === 'register-wide'

    const cW = isWide ? [2.55, 2.25, 1.45, 2.85, 2.98] : [2.05, 2.05, 1.24, 2.02, 2.16]
    const cX = [rx]
    for (let i = 0; i < 4; i++) cX.push(cX[i] + cW[i])

    data.headers.forEach((h, i) => {
      push(
        text(
          `RH${i}`,
          [cX[i], ry0, cW[i] - 0.08, 0.25],
          h,
          s.label,
          'muted',
          false,
          `headers[${i}]`,
        ),
      )
    })
    push(hRule('RTopRule', rx, ry0 + 0.32, rw, 'black', 1.25))

    const bodyH = rh - 0.4
    const rowH = bodyH / data.risks.length
    const trackW = isWide ? 1.35 : 1.18
    data.risks.forEach((rk, i) => {
      const y = ry0 + 0.4 + i * rowH
      const midY = y + rowH / 2
      push(
        text(
          `RkName${i}`,
          [cX[0], y + 0.08, cW[0] - 0.12, rowH - 0.18],
          rk.name,
          11.5,
          'black',
          true,
          `risks[${i}].name`,
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
        box(`RkTrk${i}`, [cX[1], midY - 0.09, trackW, 0.18], 'sand'),
        box(
          `RkBar${i}`,
          [cX[1], midY - 0.09, Math.max(0.1, trackW * Math.min(1, rk.probability / 60)), 0.18],
          accent,
        ),
        text(
          `RkPct${i}`,
          [cX[1] + trackW + 0.1, midY - 0.14, 0.64, 0.28],
          `${rk.probability}%`,
          11.5,
          'black',
          true,
          'derived',
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
      )
      for (let d = 0; d < 3; d++) {
        push(
          box(
            `RkDot${i}_${d}`,
            [cX[2] + d * 0.16, midY - 0.055, 0.11, 0.11],
            d < rk.impactLevel ? 'black' : 'sand',
          ),
        )
      }
      push(
        text(
          `RkImp${i}`,
          [cX[2] + 0.52, midY - 0.14, cW[2] - 0.56, 0.28],
          rk.impactLabel,
          11,
          'black',
          true,
          `risks[${i}].impactLabel`,
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
        text(
          `RkMit${i}`,
          [cX[3], y + 0.08, cW[3] - 0.12, rowH - 0.18],
          rk.mitigation,
          s.body,
          'black',
          false,
          `risks[${i}].mitigation`,
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
        text(
          `RkTgt${i}`,
          [cX[4], y + 0.08, cW[4] - 0.06, rowH - 0.18],
          rk.target,
          s.body,
          'black',
          false,
          `risks[${i}].target`,
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
        hRule(
          `RRowRule${i}`,
          rx,
          y + rowH - 0.04,
          rw,
          i === data.risks.length - 1 ? 'black' : 'rule',
          i === data.risks.length - 1 ? 1.25 : 0.75,
        ),
      )
    })

    if (isWide) {
      push(
        hRule('StanceRule', sx, sy0, sw, 'black', 1.1),
        text(
          'StanceHead',
          [sx, sy0 + 0.12, 1.9, 0.25],
          data.stance.heading,
          s.label,
          'muted',
          true,
          'stance.heading',
        ),
        text(
          'StanceVal',
          [sx, sy0 + 0.36, 1.85, 0.56],
          data.stance.metric,
          30,
          'black',
          true,
          'stance.metric',
          'left',
          { role: 'numeral' },
        ),
        text(
          'StancePre',
          [sx + 2.05, sy0 + 0.16, 3.1, 0.3],
          data.stance.before,
          s.body,
          'black',
          false,
          'stance.before',
        ),
        shapeText(
          'StanceHi',
          [sx + 5.2, sy0 + 0.14, 2.35, 0.3],
          data.stance.highlight,
          accent,
          s.body,
          'black',
          true,
          'stance.highlight',
          { padX: 0.05 },
        ),
        text(
          'StancePost',
          [sx + 2.05, sy0 + 0.5, sw - 2.1, 0.42],
          data.stance.after,
          s.body,
          'black',
          false,
          'stance.after',
        ),
      )
    } else {
      push(
        text(
          'StanceHead',
          [sx, sy0, sw, 0.25],
          data.stance.heading,
          s.label,
          'muted',
          false,
          'stance.heading',
        ),
        hRule('StanceRule', sx, sy0 + 0.32, sw, 'black', 1.25),
        text(
          'StanceVal',
          [sx, sy0 + 0.48, sw, 0.6],
          data.stance.metric,
          s.hero,
          'black',
          true,
          'stance.metric',
          'left',
          { role: 'numeral' },
        ),
        text(
          'StancePre',
          [sx, sy0 + 1.22, sw, 0.5],
          data.stance.before,
          s.body,
          'black',
          false,
          'stance.before',
        ),
        shapeText(
          'StanceHi',
          [
            sx,
            sy0 + 1.74,
            Math.min(sw, Math.max(1.5, estWidthIn(data.stance.highlight, s.body) * 1.1 + 0.24)),
            0.3,
          ],
          data.stance.highlight,
          accent,
          s.body,
          'black',
          true,
          'stance.highlight',
          { align: 'left', padX: 0.05, budgetW: sw },
        ),
        text(
          'StancePost',
          [sx, sy0 + 2.1, sw, 1.38],
          data.stance.after,
          s.body,
          'black',
          false,
          'stance.after',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 8. OUTLOOK | RESOLUTION — Scenario Fan + Action List + Triggers
  // ==========================================================================
  if (role === 'outlook') {
    const accent = data.accent ?? 'mint'
    bodyChrome(accent)
    const [fx, fy, fw] = regions.fan
    const [ax, ay, aw] = regions.actions

    // Data-derived vertical mapping for the 3 scenarios
    const vals = [data.upside.value, data.base.value, data.downside.value, data.actualValue]
    const vMax = Math.max(...vals)
    const vMin = Math.min(...vals)
    const span = Math.max(1e-6, vMax - vMin)
    const yTop = fy + 0.18
    const yBot = fy + 2.74
    const mapY = (v) => yBot - ((v - vMin) / span) * (yBot - yTop)

    const x0 = fx + 0.86
    const x1 = fx + 4.76
    const fyStart = Math.max(yTop + 0.55, Math.min(yBot - 0.35, mapY(data.actualValue)))
    const fyUp = yTop
    const fyMid = Math.max(yTop + 0.88, Math.min(yBot - 1.15, mapY(data.base.value)))
    const fyDn = yBot

    push(
      vRule('TargetAxis', x1, fy, 3.68, 'rule', 1.0),
      text(
        'TargetYr',
        [x1 - 0.55, fy + 3.74, 1.1, 0.25],
        data.targetPeriod,
        s.meta,
        'muted',
        false,
        'targetPeriod',
        'center',
      ),
      conn('RayUp', [x0 + 0.08, fyStart - 0.04], [x1 - 0.08, fyUp + 0.04], 'stone', 1.75, {
        dash: 'dash',
      }),
      conn('RayBase', [x0 + 0.08, fyStart - 0.02], [x1 - 0.08, fyMid + 0.02], 'black', 2.4),
      conn('RayDn', [x0 + 0.08, fyStart + 0.03], [x1 - 0.08, fyDn - 0.03], 'stone', 1.75, {
        dash: 'dash',
      }),
      box('NodeStart', [x0 - 0.09, fyStart - 0.09, 0.18, 0.18], 'black', { shapeKind: 'ellipse' }),
      box('NodeUp', [x1 - 0.09, fyUp - 0.09, 0.18, 0.18], 'stone', { shapeKind: 'ellipse' }),
      box('NodeMid', [x1 - 0.09, fyMid - 0.09, 0.18, 0.18], 'black', { shapeKind: 'ellipse' }),
      box('NodeDn', [x1 - 0.09, fyDn - 0.09, 0.18, 0.18], 'stone', { shapeKind: 'ellipse' }),
      text(
        'BaseVal',
        [fx + 0.22, fyStart - 0.5, 1.3, 0.42],
        data.actualDisplay,
        18,
        'black',
        true,
        'actualDisplay',
        'center',
        { role: 'numeral' },
      ),
      text(
        'BaseLbl',
        [fx, fyStart + 0.18, 2.05, 0.25],
        data.actualLabel,
        s.meta,
        'muted',
        false,
        'actualLabel',
      ),
    )
    const lblX = x1 + 0.22
    const lblW = fx + fw - lblX
    push(
      text(
        'ScenUpH',
        [lblX, fyUp - 0.3, lblW, 0.28],
        data.upside.heading,
        11.5,
        'black',
        true,
        'upside.heading',
      ),
      text(
        'ScenUpD',
        [lblX, fyUp, lblW, 0.48],
        data.upside.detail,
        s.meta,
        'muted',
        false,
        'upside.detail',
      ),
      text(
        'ScenMidH',
        [lblX, fyMid - 0.3, lblW, 0.28],
        data.base.heading,
        11.5,
        'black',
        true,
        'base.heading',
      ),
      text(
        'ScenMidD',
        [lblX, fyMid, lblW, 0.48],
        data.base.detail,
        s.meta,
        'muted',
        false,
        'base.detail',
      ),
      text(
        'ProbLbl',
        [lblX, fyMid + 0.62, 1.48, 0.28],
        data.weightedLabel,
        12,
        'black',
        true,
        'weightedLabel',
        'left',
        { verticalAnchor: 'middle' },
      ),
      shapeText(
        'ProbVal',
        [
          lblX + 1.52,
          fyMid + 0.62,
          Math.min(lblW - 1.54, Math.max(0.76, estWidthIn(data.weightedValue, 12) * 1.1 + 0.24)),
          0.28,
        ],
        data.weightedValue,
        accent,
        12,
        'black',
        true,
        'weightedValue',
        { padX: 0.04 },
      ),
      text(
        'ScenDnH',
        [lblX, fyDn - 0.28, lblW, 0.28],
        data.downside.heading,
        11.5,
        'black',
        true,
        'downside.heading',
      ),
      text(
        'ScenDnD',
        [lblX, fyDn + 0.02, lblW, 0.48],
        data.downside.detail,
        s.meta,
        'muted',
        false,
        'downside.detail',
      ),
    )

    // Action list (supports optional semantic icon inset on ActWho{i})
    push(
      text('ActHead', [ax, ay, aw, 0.3], data.actionsTitle, 12.5, 'black', true, 'actionsTitle'),
      hRule('ActTopRule', ax, ay + 0.34, aw, 'black', 1.25),
    )
    data.actions.forEach((act, i) => {
      const y = ay + 0.58 + i * 1.12
      const hasIcon = Boolean(act.icon)
      if (!hasIcon) push(box(`ActSq${i}`, [ax, y + 0.06, 0.12, 0.12], accent))
      push(
        text(
          `ActWho${i}`,
          [hasIcon ? ax : ax + 0.22, y, hasIcon ? aw : aw - 0.22, 0.28],
          act.actor,
          12,
          'black',
          true,
          `actions[${i}].actor`,
        ),
        text(
          `ActDesc${i}`,
          [ax, y + 0.34, aw, 0.62],
          act.action,
          s.body,
          'black',
          false,
          `actions[${i}].action`,
        ),
      )
      if (i < data.actions.length - 1) push(hRule(`ActRule${i}`, ax, y + 0.98, aw, 'rule', 0.75))
    })

    push(
      hRule('TrigRule', 0.62, 6.2, 12.08, 'rule', 0.85),
      text('Triggers', [0.62, 6.38, 12.08, 0.32], data.triggers, 11.5, 'black', true, 'triggers'),
    )
    return comps
  }

  // ==========================================================================
  // 9. SECTION DIVIDER — Deep Navy or Warm Paper w/ Stepped Blocks
  // ==========================================================================
  if (role === 'section') {
    const accent = data.accent ?? 'mint'
    const dark = layoutId === 'navy-stepped'
    const fg = dark ? 'white' : 'black'
    const sub = dark ? 'slateDark' : 'muted'
    const numColor = dark ? 'gold' : 'navy'
    const ruleClr = dark ? 'cobalt' : 'rule'
    const topRuleClr = dark ? 'slateDark' : 'black'

    const [hx, hy, hw] = regions.hero
    const [stX, stY, stW] = regions.steps
    const [qx, qy0, qw] = regions.questions

    push(
      box('SecSq', [0.62, 0.56, 0.13, 0.13], accent),
      text(
        'SecTag',
        [0.86, 0.52, 7.2, 0.25],
        data.eyebrow.toUpperCase(),
        s.label,
        sub,
        true,
        'eyebrow',
      ),
    )

    if (dark) {
      push(
        box('StepBlock0', [stX + stW - 2.05, stY, 2.05, 0.42], 'sky'),
        box('StepBlock1', [stX + stW - 2.75, stY + 0.5, 2.75, 0.42], 'cobalt'),
        box('StepBlock2', [stX, stY + 1.0, stW, 0.42], accent),
        text(
          'SecNum',
          [stX, stY + 1.48, stW, 1.28],
          data.sectionNumber,
          s.sectionNum,
          'white',
          true,
          'sectionNumber',
          'right',
          { role: 'numeral' },
        ),
      )
    } else {
      push(
        box('StepBlock0', [stX + 1.65, stY, stW - 1.65, 0.62], 'sky'),
        box('StepBlock1', [stX + 0.85, stY + 0.74, stW - 0.85, 0.62], 'cobalt'),
        box('StepBlock2', [stX, stY + 1.48, stW, 0.62], 'navy'),
        box('StepBlock3', [stX + 1.15, stY + 2.22, stW - 1.15, 0.42], accent),
        text(
          'SecNum',
          [stX, stY + 2.86, stW, 1.28],
          data.sectionNumber,
          s.sectionNum,
          'navy',
          true,
          'sectionNumber',
          'right',
          { role: 'numeral' },
        ),
      )
    }

    push(
      text('SecTitle', [hx, hy, hw, 1.5], data.title, s.sectionTitle, fg, true, 'title', 'left', {
        role: 'display',
      }),
      text('SecLead', [hx, hy + 1.54, hw - 0.15, 0.68], data.lead, 13, sub, false, 'lead'),
      hRule('QRuleTop', qx, qy0, qw, topRuleClr, 0.9),
    )

    const qStep = data.questions.length === 2 ? 0.92 : 0.72
    data.questions.forEach((q, i) => {
      const y = qy0 + 0.18 + i * qStep
      push(
        text(
          `QNum${i}`,
          [qx, y, 0.44, 0.28],
          q.num,
          12,
          numColor,
          true,
          `questions[${i}].num`,
          'left',
          { role: 'numeral' },
        ),
        text(
          `QTxt${i}`,
          [qx + 0.48, y, qw - 0.48, 0.56],
          q.text,
          s.body,
          fg,
          false,
          `questions[${i}].text`,
        ),
      )
      if (i < data.questions.length - 1)
        push(hRule(`QRule${i}`, qx, y + qStep - 0.12, qw, ruleClr, 0.75))
    })

    push(
      text('SecFoot', [0.62, 6.84, 9.6, 0.25], data.footer, s.meta, sub, false, 'footer'),
      text('SecPage', [12.08, 6.84, 0.62, 0.25], page, s.meta, sub, false, 'structural', 'right'),
    )
    return comps
  }

  // ==========================================================================
  // 10. TIMELINE — Horizontal Alternating-Node Axis OR Vertical Stepped Rail
  // ==========================================================================
  if (role === 'timeline') {
    const accent = data.accent ?? 'gold'
    bodyChrome(accent)
    const [ax, ay, aw, ah] = regions.axis
    const [nx, ny, nw, nh] = regions.note

    if (layoutId === 'alternating-axis') {
      const spineY = ay + 2.06
      push(hRule('Spine', ax, spineY, aw, 'navy', 1.8))
      const step = aw / data.nodes.length
      const boxW = Math.min(2.24, step - 0.16)
      data.nodes.forEach((node, i) => {
        const cx = ax + step * (i + 0.5)
        const above = i % 2 === 0
        const d = node.focus ? 0.24 : 0.18
        push(
          conn(
            `Stem${i}`,
            [cx, above ? spineY - 0.64 : spineY + 0.14],
            [cx, above ? spineY - 0.14 : spineY + 0.64],
            node.focus ? 'navy' : 'stone',
            1.2,
            { dash: 'dash' },
          ),
          box(`Node${i}`, [cx - d / 2, spineY - d / 2, d, d], node.focus ? accent : 'navy', {
            shapeKind: 'ellipse',
            ...(node.focus ? { line: 'navy', lineWidthPt: 1.5 } : {}),
          }),
        )
        const bx = cx - boxW / 2
        const topY = above ? ay - 0.12 : spineY + 0.68
        if (node.focus) {
          const dw = Math.min(boxW, Math.max(1.0, estWidthIn(node.date, s.label) * 1.15 + 0.24))
          push(
            shapeText(
              `Date${i}`,
              [cx - dw / 2, topY, dw, 0.28],
              node.date,
              accent,
              s.label,
              'black',
              true,
              `nodes[${i}].date`,
              { padX: 0.04, budgetW: boxW },
            ),
          )
        } else {
          push(
            text(
              `Date${i}`,
              [bx, topY, boxW, 0.26],
              node.date,
              s.label,
              'navy',
              true,
              `nodes[${i}].date`,
              'center',
            ),
          )
        }
        push(
          text(
            `Head${i}`,
            [bx, topY + 0.32, boxW, 0.28],
            node.title,
            12,
            'black',
            true,
            `nodes[${i}].title`,
            'center',
          ),
          text(
            `Body${i}`,
            [bx, topY + 0.62, boxW, 0.98],
            node.detail,
            s.body,
            'muted',
            false,
            `nodes[${i}].detail`,
            'center',
          ),
        )
      })
      takeaway(ny, accent, nx, nw)
    } else {
      // stepped-rail: left vertical spine with dated rows + right warm-sand governance note card
      const spineX = ax + 1.38
      push(vRule('Spine', spineX, ay + 0.16, ah - 0.32, 'navy', 1.8))
      const rowH = ah / data.nodes.length
      data.nodes.forEach((node, i) => {
        const cy = ay + rowH * (i + 0.5)
        const d = node.focus ? 0.2 : 0.15
        if (node.focus) {
          push(
            shapeText(
              `Date${i}`,
              [ax, cy - 0.15, 1.14, 0.3],
              node.date,
              accent,
              s.label,
              'black',
              true,
              `nodes[${i}].date`,
              { padX: 0.04, budgetW: 1.14 },
            ),
          )
        } else {
          push(
            text(
              `Date${i}`,
              [ax, cy - 0.13, 1.14, 0.26],
              node.date,
              s.label,
              'navy',
              true,
              `nodes[${i}].date`,
              'right',
            ),
          )
        }
        push(
          box(`Node${i}`, [spineX - d / 2, cy - d / 2, d, d], node.focus ? accent : 'navy', {
            shapeKind: 'ellipse',
            ...(node.focus ? { line: 'navy', lineWidthPt: 1.4 } : {}),
          }),
          text(
            `Head${i}`,
            [spineX + 0.28, cy - 0.26, 2.05, 0.28],
            node.title,
            11.5,
            'black',
            true,
            `nodes[${i}].title`,
          ),
          text(
            `Body${i}`,
            [spineX + 2.4, cy - 0.28, aw - 3.82, 0.58],
            node.detail,
            s.body,
            'muted',
            false,
            `nodes[${i}].detail`,
            'left',
            {
              verticalAnchor: 'middle',
            },
          ),
        )
        if (i < data.nodes.length - 1)
          push(hRule(`StepRule${i}`, spineX + 0.28, ay + (i + 1) * rowH, aw - 1.66, 'rule', 0.75))
      })
      push(
        box('NoteCard', [nx, ny, nw, nh], 'sand', { cornerRadius: '0.10in' }),
        text(
          'NoteHead',
          [nx + 0.26, ny + 0.26, nw - 0.52, 0.3],
          data.noteHeading ?? 'Execution Discipline',
          12.5,
          'black',
          true,
          'noteHeading',
        ),
        hRule('NoteRule', nx + 0.26, ny + 0.64, nw - 0.52, 'black', 1.1),
      )
      const fullNote = data.takeawayHighlight
        ? `${data.takeaway} ${data.takeawayHighlight} ${data.takeawayAfter ?? ''}`.trim()
        : data.takeaway
      push(
        text(
          'Takeaway',
          [nx + 0.26, ny + 0.84, nw - 0.52, 1.8],
          fullNote,
          12,
          'black',
          true,
          'takeaway',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 11. SPOTLIGHT — Field Dossiers with Lightweight Editable pictureFill Plates
  // ==========================================================================
  if (role === 'spotlight') {
    const accent = data.accent ?? 'lilac'
    bodyChrome(accent)
    const [gx, gy, gw, gh] = regions.gallery
    const motifs = ['plateA', 'plateB', 'plateC']

    if (layoutId === 'triptych-plates') {
      const gap = 0.36
      const cw = (gw - gap * (data.cases.length - 1)) / data.cases.length
      data.cases.forEach((cs, i) => {
        const cx = gx + i * (cw + gap)
        const cAcc = cs.accent ?? accent
        push(
          architecturalPlate([cx, gy, cw, 2.02], i + 1, preview, cAcc, motifs[i % motifs.length]),
          text(
            `CaseNum${i}`,
            [cx, gy + 2.12, 0.54, 0.42],
            cs.num,
            18,
            'navy',
            true,
            `cases[${i}].num`,
            'left',
            { role: 'numeral' },
          ),
          text(
            `CaseReg${i}`,
            [cx + 0.56, gy + 2.22, cw - 0.56, 0.25],
            cs.region.toUpperCase(),
            s.label,
            'muted',
            true,
            `cases[${i}].region`,
          ),
          shapeText(
            `CaseMet${i}`,
            [
              cx,
              gy + 2.58,
              Math.min(cw, Math.max(1.55, estWidthIn(cs.metric, 11.5) * 1.15 + 0.26)),
              0.3,
            ],
            cs.metric,
            cAcc,
            11.5,
            'black',
            true,
            `cases[${i}].metric`,
            { align: 'left', padX: 0.07, budgetW: cw },
          ),
          text(
            `CaseClaim${i}`,
            [cx, gy + 2.98, cw, 0.68],
            cs.claim,
            12.5,
            'black',
            true,
            `cases[${i}].claim`,
          ),
          hRule(`CaseRule${i}`, cx, gy + 3.74, cw, 'rule', 0.75),
          text(
            `CaseProof${i}`,
            [cx, gy + 3.86, cw, 0.68],
            cs.proof,
            s.body,
            'muted',
            false,
            `cases[${i}].proof`,
          ),
        )
      })
    } else {
      // dossier-split: large left architectural plate + right stacked open hairline dossiers
      const plateW = 4.68
      const listX = gx + plateW + 0.46
      const listW = gw - plateW - 0.46
      const leadAcc = data.cases[0]?.accent ?? accent
      push(architecturalPlate([gx, gy, plateW, gh], 1, preview, leadAcc, 'plateA'))
      const rowH = gh / data.cases.length
      data.cases.forEach((cs, i) => {
        const ry = gy + i * rowH
        const cAcc = cs.accent ?? accent
        const metW = Math.min(2.1, Math.max(1.4, estWidthIn(cs.metric, 11) * 1.12 + 0.24))
        push(
          text(
            `CaseNum${i}`,
            [listX, ry + 0.04, 0.5, 0.42],
            cs.num,
            18,
            'navy',
            true,
            `cases[${i}].num`,
            'left',
            { role: 'numeral' },
          ),
          text(
            `CaseReg${i}`,
            [listX + 0.54, ry + 0.12, listW - metW - 0.68, 0.25],
            cs.region.toUpperCase(),
            s.label,
            'muted',
            true,
            `cases[${i}].region`,
          ),
          shapeText(
            `CaseMet${i}`,
            [listX + listW - metW, ry + 0.08, metW, 0.3],
            cs.metric,
            cAcc,
            11,
            'black',
            true,
            `cases[${i}].metric`,
            { padX: 0.06, budgetW: 2.1 },
          ),
          text(
            `CaseClaim${i}`,
            [listX, ry + 0.46, listW, 0.48],
            cs.claim,
            12,
            'black',
            true,
            `cases[${i}].claim`,
          ),
          text(
            `CaseProof${i}`,
            [listX, ry + 0.94, listW, 0.46],
            cs.proof,
            s.body,
            'muted',
            false,
            `cases[${i}].proof`,
          ),
        )
        if (i < data.cases.length - 1)
          push(hRule(`CaseRule${i}`, listX, ry + rowH - 0.06, listW, 'rule', 0.85))
      })
    }

    takeaway(6.44, accent)
    return comps
  }

  // ==========================================================================
  // 12. DECISION & GOVERNANCE — Stance Badge + Native Open Table + 3 Pillars
  // ==========================================================================
  if (role === 'decision') {
    const accent = data.accent ?? 'emerald'
    bodyChrome(accent)
    const [stX, stY, stW] = regions.stance
    const [tx0, ty0, tw0, th0] = regions.table
    const [px0, py0, pw0, ph0] = regions.pillars
    const isRail = layoutId === 'stance-rail'

    const lblW = Math.min(2.2, Math.max(1.45, estWidthIn(data.stanceLabel, 11.5) * 1.08 + 0.16))
    const badgeW = Math.min(2.65, Math.max(1.5, estWidthIn(data.stanceBadge, 11.5) * 1.12 + 0.26))
    const noteX = stX + lblW + badgeW + 0.2
    push(
      text(
        'StanceLbl',
        [stX, stY + 0.02, lblW, 0.3],
        data.stanceLabel,
        11.5,
        'muted',
        true,
        'stanceLabel',
        'left',
        { verticalAnchor: 'middle', budgetW: 2.2 },
      ),
      shapeText(
        'StanceBadge',
        [stX + lblW + 0.06, stY, badgeW, 0.32],
        data.stanceBadge,
        accent,
        11.5,
        'black',
        true,
        'stanceBadge',
        { padX: 0.07, budgetW: 2.65 },
      ),
    )
    if (!isRail) {
      push(
        text(
          'StanceNote',
          [noteX, stY + 0.02, Math.max(1.8, stX + stW - noteX), 0.3],
          data.stanceNote,
          11.5,
          'black',
          true,
          'stanceNote',
          'left',
          {
            verticalAnchor: 'middle',
          },
        ),
      )
    }

    const colWidths = isRail ? [2.72, 2.34, 1.82, 1.22] : [4.28, 3.45, 2.65, 1.7]
    const cells = [data.headers, ...data.rows]
    push({
      kind: 'table',
      name: 'DecisionTable',
      frame: [tx0, ty0, tw0, th0],
      cells,
      colWidths,
      headerH: 0.48,
      cellSizePt: s.table,
      rightCols: [3],
      boldCols: [0, 3],
      topBorderColor: 'black',
      topBorderPt: 1.25,
      frameBorderColor: 'black',
      frameBorderPt: 1.1,
      path: 'rows',
    })

    if (isRail) {
      push(
        text(
          'StanceNote',
          [px0, py0, pw0, 0.76],
          data.stanceNote,
          11.5,
          'black',
          true,
          'stanceNote',
        ),
      )
      const startY = py0 + 0.86
      const step = (ph0 - 0.86) / data.pillars.length
      data.pillars.forEach((pil, i) => {
        const y = startY + i * step
        const hasIcon = Boolean(pil.icon)
        push(hRule(`PilRule${i}`, px0, y, pw0, 'navy', 1.25))
        if (!hasIcon) push(box(`PilSq${i}`, [px0, y + 0.16, 0.12, 0.12], accent))
        push(
          text(
            `PilHead${i}`,
            [hasIcon ? px0 : px0 + 0.22, y + 0.1, hasIcon ? pw0 : pw0 - 0.22, 0.28],
            pil.heading,
            12,
            'black',
            true,
            `pillars[${i}].heading`,
          ),
          text(
            `PilDesc${i}`,
            [px0, y + 0.44, pw0, Math.max(0.76, step - 0.56)],
            pil.detail,
            s.body,
            'muted',
            false,
            `pillars[${i}].detail`,
          ),
        )
      })
    } else {
      const pGap = 0.4
      const cw = (pw0 - pGap * (data.pillars.length - 1)) / data.pillars.length
      data.pillars.forEach((pil, i) => {
        const cx = px0 + i * (cw + pGap)
        const hasIcon = Boolean(pil.icon)
        push(hRule(`PilRule${i}`, cx, py0, cw, 'navy', 1.25))
        if (!hasIcon) push(box(`PilSq${i}`, [cx, py0 + 0.16, 0.12, 0.12], accent))
        push(
          text(
            `PilHead${i}`,
            [hasIcon ? cx : cx + 0.22, py0 + 0.1, hasIcon ? cw : cw - 0.22, 0.28],
            pil.heading,
            12,
            'black',
            true,
            `pillars[${i}].heading`,
          ),
          text(
            `PilDesc${i}`,
            [cx, py0 + 0.44, cw, 0.88],
            pil.detail,
            s.body,
            'muted',
            false,
            `pillars[${i}].detail`,
          ),
        )
      })
    }
    return comps
  }

  throw Error('Unknown Ivory Yearbook role: ' + role)
}
