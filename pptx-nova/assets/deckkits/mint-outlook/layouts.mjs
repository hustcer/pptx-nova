import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Lightweight editable architectural/infrastructure plates in the mint-outlook visual language.
// Zero bundled bitmaps; when meta.photoMode is "placeholder", a transparent pictureFill rectangle
// (S<n>_Picture<k>_Fill_<ratio>x1) sits above the quiet vector guide so PowerPoint authors can
// apply Shape Fill -> Picture directly. Supporting plates stay quieter than titles and metrics.
function outlookPlate(frame, idx, preview, motif = 'storage', mirror = false, emphasis = false) {
  let layers = []
  let strokes = []
  const mark = (u, v, w) => (emphasis ? [['FocusBar', 'mint', 'rectangle', u, v, w, 0.022]] : [])

  if (motif === 'cover') {
    layers = [
      ['Base', 'lavSoft', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      ['Band', 'mintTint', 'path', [0, 620], [640, 620], [640, 740], [0, 740]],
      ['BlockA', 'paper', 'rectangle', 0.12, 0.22, 0.34, 0.4],
      ['BlockB', 'paper', 'rectangle', 0.52, 0.32, 0.36, 0.3],
      ['AccentTop', 'mint', 'rectangle', 0.12, 0.22, 0.34, 0.028],
      ['AccentSide', 'lavender', 'rectangle', 0.52, 0.32, 0.36, 0.024],
      ['Tile1', 'cobalt', 'rectangle', 0.18, 0.32, 0.09, 0.06],
      ['Tile2', 'mint', 'rectangle', 0.31, 0.32, 0.09, 0.06],
      ['Tile3', 'lavTrack', 'rectangle', 0.18, 0.42, 0.22, 0.02],
      ['Tile4', 'rule', 'rectangle', 0.58, 0.42, 0.22, 0.014],
      ['Tile5', 'rule', 'rectangle', 0.58, 0.48, 0.16, 0.014],
      ['Mast', 'navy', 'rectangle', 0.84, 0.14, 0.016, 0.6],
    ]
    strokes = [
      ['BlockA', 'rule', 0.85],
      ['BlockB', 'rule', 0.85],
    ]
  } else if (motif === 'storage') {
    layers = [
      ['Mesa', 'lavSoft', 'path', [0, 560], [280, 445, 640, 485, 1000, 580], [1000, 740], [0, 740]],
      ['Sun', 'paper', 'circle', 0.8, 0.27, 0.24],
      ['Ground', 'lavSoft', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      [
        'Apron',
        'mintTint',
        'path',
        [0, 825],
        [340, 790, 680, 855, 1000, 810],
        [1000, 1000],
        [0, 1000],
      ],
      ['Canopy', 'lavTrack', 'path', [105, 385], [885, 340], [885, 376], [105, 421]],
      ['Unit1', 'paper', 'rectangle', 0.11, 0.45, 0.23, 0.29],
      ['Unit2', 'paper', 'rectangle', 0.385, 0.45, 0.23, 0.29],
      ['Unit3', 'paper', 'rectangle', 0.66, 0.45, 0.23, 0.29],
      ['Vent1', 'lavSoft', 'rectangle', 0.145, 0.545, 0.16, 0.048],
      ['Vent2', 'lavSoft', 'rectangle', 0.42, 0.545, 0.16, 0.048],
      ['Vent3', 'lavSoft', 'rectangle', 0.695, 0.545, 0.16, 0.048],
      ['Plinth', 'lavender', 'rectangle', 0.11, 0.726, 0.78, 0.014],
      ...mark(0.11, 0.45, 0.23),
    ]
    strokes = [1, 2, 3].map((n) => ['Unit' + n, 'rule', 0.85])
  } else if (motif === 'substation') {
    layers = [
      [
        'Coast',
        'lavSoft',
        'path',
        [0, 585],
        [300, 485, 660, 460, 1000, 560],
        [1000, 740],
        [0, 740],
      ],
      ['Sun', 'paper', 'circle', 0.24, 0.27, 0.22],
      ['Ground', 'lavSoft', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      [
        'SeaSweep',
        'mintTint',
        'path',
        [0, 810],
        [320, 775, 680, 845, 1000, 800],
        [1000, 1000],
        [0, 1000],
      ],
      ['Mast', 'slate', 'path', [827, 740], [832, 315], [838, 315], [843, 740]],
      ['Blade1', 'lavender', 'path', [830, 314], [858, 140], [867, 142], [840, 316]],
      ['Blade2', 'lavender', 'path', [839, 311], [918, 439], [911, 447], [831, 319]],
      ['Blade3', 'lavender', 'path', [837, 320], [724, 367], [722, 356], [834, 310]],
      ['Hub', 'slate', 'circle', 0.835, 0.315, 0.048],
      ['BayA', 'paper', 'rectangle', 0.1, 0.43, 0.36, 0.31],
      ['BayACap', 'lavTrack', 'rectangle', 0.1, 0.43, 0.36, 0.032],
      ['BayALouver1', 'lavSoft', 'rectangle', 0.14, 0.52, 0.28, 0.042],
      ['BayALouver2', 'lavSoft', 'rectangle', 0.14, 0.6, 0.28, 0.042],
      ['BayB', 'paper', 'rectangle', 0.5, 0.52, 0.22, 0.22],
      ['BayBCore', 'mintTint', 'rectangle', 0.535, 0.575, 0.15, 0.095],
      ['Plinth', 'lavender', 'rectangle', 0.1, 0.726, 0.62, 0.014],
      ...mark(0.1, 0.43, 0.36),
    ]
    strokes = [
      ['BayA', 'rule', 0.85],
      ['BayB', 'rule', 0.85],
    ]
  } else {
    layers = [
      [
        'Headland',
        'lavSoft',
        'path',
        [0, 575],
        [320, 480, 680, 455, 1000, 555],
        [1000, 740],
        [0, 740],
      ],
      ['Sun', 'paper', 'circle', 0.22, 0.27, 0.22],
      ['Ground', 'lavSoft', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      [
        'WaterSweep',
        'mintTint',
        'path',
        [0, 825],
        [300, 795, 660, 855, 1000, 815],
        [1000, 1000],
        [0, 1000],
      ],
      ['CraneLegL', 'lavender', 'rectangle', 0.695, 0.31, 0.015, 0.43],
      ['CraneLegR', 'lavender', 'rectangle', 0.845, 0.31, 0.015, 0.43],
      ['CraneStrut', 'lavTrack', 'rectangle', 0.695, 0.48, 0.165, 0.018],
      ['CraneApex', 'lavender', 'rectangle', 0.77, 0.18, 0.015, 0.13],
      ['CraneStayL', 'lavender', 'path', [777, 184], [568, 312], [580, 312], [777, 195]],
      ['CraneStayR', 'lavender', 'path', [777, 184], [906, 312], [894, 312], [777, 195]],
      ['CraneBoom', 'slate', 'rectangle', 0.54, 0.31, 0.38, 0.024],
      ['CraneTrolley', 'slate', 'rectangle', 0.568, 0.334, 0.036, 0.02],
      ['Hall', 'paper', 'rectangle', 0.08, 0.44, 0.36, 0.3],
      ['HallCap', 'lavTrack', 'rectangle', 0.08, 0.44, 0.36, 0.032],
      ['HallBay1', 'lavSoft', 'rectangle', 0.115, 0.55, 0.12, 0.18],
      ['HallBay2', 'lavSoft', 'rectangle', 0.285, 0.55, 0.12, 0.18],
      ['StackA', 'paper', 'rectangle', 0.48, 0.58, 0.155, 0.16],
      ['StackB', 'mintTint', 'rectangle', 0.48, 0.475, 0.155, 0.095],
      ['QuayEdge', 'lavender', 'rectangle', 0.08, 0.726, 0.82, 0.014],
      ...mark(0.08, 0.44, 0.36),
    ]
    strokes = [
      ['Hall', 'rule', 0.85],
      ['StackA', 'rule', 0.85],
      ['StackB', 'rule', 0.85],
    ]
  }

  return {
    ...pictureSlot('plate' + idx, frame, 'surfaceSoft', 'navy', layers, mirror, idx),
    strokes: [['Mat', 'rule', 0.75], ...strokes],
    kind: preview ? 'pictureFill' : 'art',
  }
}

const MOTIFS = ['storage', 'substation', 'terminal']
const MX = 0.6
const CW = 12.133
const FOOT_RULE_Y = 6.96
const FOOT_Y = 7.03

export function compose(design, role, regions, data, page, preview, layoutId) {
  const s = design.outlook.typeScale
  const comps = []
  const push = (...items) => comps.push(...items)

  const box = (name, frame, color, opts = {}) => ({
    kind: 'box',
    name,
    frame,
    color,
    ...opts,
  })

  const hRule = (name, x, y, w, color = 'rule', pt = design.outlook.rulePt) =>
    box(name, [x, y, w, pt / 72], color)

  const vRule = (name, x, y, h, color = 'rule', pt = design.outlook.rulePt) =>
    box(name, [x, y, pt / 72, h], color)

  const conn = (name, begin, end, color = 'cobalt', widthPt = 1.5, opts = {}) => ({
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
    path,
    { bold = false, align = 'left', verticalAnchor = 'top', roleName = 'body' } = {},
  ) => {
    const style = {
      role: roleName,
      sizePt,
      bold,
      color,
      lineHeight: sizePt >= 23 ? 1.18 : 1.5,
    }
    const fit = fitTextPlan(String(str), frame, style, path)
    return {
      ...fit,
      name,
      align,
      verticalAnchor,
    }
  }

  const shapeText = (
    name,
    frame,
    str,
    sizePt,
    fg,
    fill,
    path,
    {
      bold = false,
      align = 'left',
      verticalAnchor = 'middle',
      line = null,
      lineWidthPt = 1.0,
      padX = 0.2,
      padY = 0.06,
      shapeKind = 'roundRect',
      cornerRadius = '0.08in',
    } = {},
  ) => {
    const inner = [frame[0] + padX, frame[1] + padY, frame[2] - padX * 2, frame[3] - padY * 2]
    const style = {
      role: 'body',
      sizePt,
      bold,
      color: fg,
      lineHeight: sizePt >= 23 ? 1.18 : 1.5,
    }
    const fit = fitTextPlan(String(str), inner, style, path)
    return {
      ...fit,
      kind: 'shapeText',
      name,
      frame,
      allocatedFrame: frame,
      align,
      verticalAnchor,
      fill,
      line,
      lineWidthPt,
      padX,
      padY,
      shapeKind,
      cornerRadius,
    }
  }

  // Multi-run rich text with per-field capacity bindings (avoids overestimating small unit runs at large numeral size)
  const richText = (
    name,
    frame,
    paragraphs,
    bindings,
    { align = 'left', verticalAnchor = 'top' } = {},
  ) => {
    for (const b of bindings) {
      const style = {
        role: b.role ?? 'body',
        sizePt: b.sizePt,
        bold: Boolean(b.bold),
        color: b.color ?? 'navy',
        lineHeight: b.sizePt >= 23 ? 1.18 : 1.5,
      }
      fitTextPlan(String(b.text), b.frame, style, b.path)
    }
    return {
      kind: 'richText',
      name,
      frame,
      allocatedFrame: frame,
      align,
      verticalAnchor,
      paragraphs,
      text: paragraphs.map((pr) => pr.runs.map((r) => r.text).join('')).join('\n'),
      bindings: bindings.map((b) => ({
        path: b.path,
        allocatedFrame: b.frame,
        style: {
          role: b.role ?? 'body',
          sizePt: b.sizePt,
          bold: Boolean(b.bold),
          color: b.color ?? 'navy',
          lineHeight: b.sizePt >= 23 ? 1.18 : 1.5,
        },
      })),
    }
  }

  const addBodyChrome = () => {
    push(
      text('Eyebrow', [MX, 0.4, CW, 0.25], data.eyebrow, s.meta, 'muted', 'eyebrow'),
      text('Title', [MX, 0.68, CW, 0.48], data.title, s.title, 'navy', 'title', {
        bold: true,
        roleName: 'display',
      }),
      text('Subtitle', [MX, 1.17, CW, 0.26], data.subtitle, s.subtitle, 'slate', 'subtitle'),
      hRule('FootRule', MX, FOOT_RULE_Y, CW, 'rule', 0.75),
      text(
        'FootCenter',
        [MX + 1.8, FOOT_Y, CW - 3.6, 0.25],
        data.runningTitle,
        s.meta,
        'muted',
        'runningTitle',
        { align: 'center' },
      ),
      text('FootPage', [MX + CW - 1.1, FOOT_Y, 1.1, 0.25], page, s.meta, 'muted', 'structural', {
        align: 'right',
      }),
    )
  }

  // =========================================================================
  // 1. COVER (executive-cover | plate-right)
  // =========================================================================
  if (role === 'cover') {
    const [hx, hy, hw] = regions.hero
    const [kx, ky] = regions.kpis
    const [dx, dy, dw, dh] = regions.decision

    // Top chrome
    push(
      box('TopDot', [MX, 0.45, 0.11, 0.11], 'mint'),
      text('Eyebrow', [MX + 0.2, 0.4, 7.2, 0.25], data.eyebrow, s.meta, 'muted', 'eyebrow'),
      text(
        'TopRight',
        [MX + 7.4, 0.4, CW - 7.4, 0.25],
        data.codeLine,
        s.meta,
        'muted',
        'codeLine',
        {
          align: 'right',
        },
      ),
      hRule('TopRule', MX, 0.72, CW, 'rule', 0.75),
    )

    // 2-line hero title (second line splits prefix + cobalt highlight)
    const titlePt = layoutId === 'plate-right' ? 24 : s.cover
    const titleH = layoutId === 'plate-right' ? 1.66 : 1.5
    const line1Frame = [hx, hy, hw, titleH / 2]
    const pLen = Math.max(1, data.titleLine2Prefix.length)
    const aLen = Math.max(1, data.titleLine2Accent.length)
    const pRatio = Math.min(0.72, Math.max(0.28, pLen / (pLen + aLen)))
    const prefixW = hw * pRatio
    const accentW = hw * (1 - pRatio)
    push(
      richText(
        'HeroTitle',
        [hx, hy, hw, titleH],
        [
          {
            runs: [
              {
                text: data.titleLine1,
                sizePt: titlePt,
                color: 'navy',
                bold: true,
                role: 'display',
              },
            ],
          },
          {
            runs: [
              {
                text: data.titleLine2Prefix,
                sizePt: titlePt,
                color: 'navy',
                bold: true,
                role: 'display',
              },
              {
                text: data.titleLine2Accent,
                sizePt: titlePt,
                color: 'cobalt',
                bold: true,
                role: 'display',
              },
            ],
          },
        ],
        [
          {
            path: 'titleLine1',
            text: data.titleLine1,
            frame: line1Frame,
            sizePt: titlePt,
            bold: true,
            color: 'navy',
            role: 'display',
          },
          {
            path: 'titleLine2Prefix',
            text: data.titleLine2Prefix,
            frame: [hx, hy + titleH / 2, prefixW, titleH / 2],
            sizePt: titlePt,
            bold: true,
            color: 'navy',
            role: 'display',
          },
          {
            path: 'titleLine2Accent',
            text: data.titleLine2Accent,
            frame: [hx + prefixW, hy + titleH / 2, accentW, titleH / 2],
            sizePt: titlePt,
            bold: true,
            color: 'cobalt',
            role: 'display',
          },
        ],
      ),
      text(
        'Subtitle',
        [hx, hy + titleH + 0.14, hw, layoutId === 'plate-right' ? 0.56 : 0.34],
        data.subtitle,
        11.5,
        'slate',
        'subtitle',
      ),
    )

    // Two KPIs with mint & lavender square markers
    const kpiGap = layoutId === 'plate-right' ? 3.85 : 4.2
    const kpiW = layoutId === 'plate-right' ? 3.65 : 3.95
    data.kpis.forEach((k, i) => {
      const ix = kx + i * kpiGap
      const numW = kpiW * 0.58
      const unitW = kpiW * 0.42
      push(
        box(`KpiDot${i}`, [ix, ky, 0.11, 0.11], i === 0 ? 'mint' : 'lavender'),
        text(
          `KpiLbl${i}`,
          [ix, ky + 0.22, kpiW, 0.26],
          k.label,
          s.meta,
          'slate',
          `kpis[${i}].label`,
        ),
        richText(
          `KpiVal${i}`,
          [ix, ky + 0.5, kpiW, 0.56],
          [
            {
              runs: [
                { text: k.value, sizePt: s.kpiBig, color: 'navy', bold: true, role: 'numeral' },
                { text: ` ${k.unit}`, sizePt: 13, color: 'slate', bold: false },
              ],
            },
          ],
          [
            {
              path: `kpis[${i}].value`,
              text: k.value,
              frame: [ix, ky + 0.5, numW, 0.56],
              sizePt: s.kpiBig,
              bold: true,
              color: 'navy',
              role: 'numeral',
            },
            {
              path: `kpis[${i}].unit`,
              text: k.unit,
              frame: [ix + numW, ky + 0.5, unitW, 0.56],
              sizePt: 13,
              bold: false,
              color: 'slate',
            },
          ],
        ),
        text(
          `KpiNote${i}`,
          [ix, ky + 1.08, kpiW, 0.48],
          k.note,
          s.meta,
          'muted',
          `kpis[${i}].note`,
        ),
      )
    })

    if (layoutId === 'executive-cover') {
      push(
        hRule('MidRule', dx, dy, dw, 'rule', 0.75),
        text('MetaLeft', [dx, dy + 0.16, 7.6, 0.26], data.metaLeft, s.meta, 'navy', 'metaLeft'),
        text(
          'MetaRight',
          [dx + 7.7, dy + 0.16, dw - 7.7, 0.26],
          data.metaRight,
          s.meta,
          'muted',
          'metaRight',
          {
            align: 'right',
          },
        ),
        ...['mint', 'lavender', 'navy'].map((col, i) =>
          box(`Swatch${i}`, [dx + i * 0.17, dy + 0.48, 0.11, 0.11], col),
        ),
        box('DecBar', [dx, dy + 0.8, dw, 0.64], 'mintTint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.08in',
        }),
        box('DecDot', [dx + 0.24, dy + 1.06, 0.11, 0.11], 'navy'),
        text(
          'DecTag',
          [dx + 0.44, dy + 0.99, 1.2, 0.26],
          data.decisionTag,
          11,
          'navy',
          'decisionTag',
          {
            bold: true,
          },
        ),
        text(
          'DecBody',
          [dx + 1.7, dy + 0.99, dw - 1.9, 0.28],
          data.decisionText,
          11,
          'navy',
          'decisionText',
        ),
      )
    } else {
      // plate-right: left metadata + compact mint decision panel, right editable geometric plate
      push(
        hRule('MidRule', hx, 5.24, hw, 'rule', 0.75),
        text('MetaLeft', [hx, 5.32, hw, 0.25], data.metaLeft, s.meta, 'navy', 'metaLeft'),
        text('MetaRight', [hx, 5.56, hw - 0.7, 0.25], data.metaRight, s.meta, 'muted', 'metaRight'),
        ...['mint', 'lavender', 'navy'].map((col, i) =>
          box(`Swatch${i}`, [hx + hw - 0.5 + i * 0.17, 5.62, 0.11, 0.11], col),
        ),
        box('DecBar', [hx, 5.9, hw, 0.84], 'mintTint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.08in',
        }),
        box('DecDot', [hx + 0.18, 6.26, 0.11, 0.11], 'navy'),
        text(
          'DecTag',
          [hx + 0.36, 5.96, 1.2, 0.25],
          data.decisionTag,
          10.5,
          'navy',
          'decisionTag',
          {
            bold: true,
          },
        ),
        text(
          'DecBody',
          [hx + 0.36, 6.22, hw - 0.52, 0.48],
          data.decisionText,
          10.5,
          'navy',
          'decisionText',
        ),
        outlookPlate([dx, dy, dw, dh], 1, preview, 'cover', false, true),
      )
    }

    push(
      hRule('FootRule', MX, FOOT_RULE_Y, CW, 'rule', 0.75),
      text('FootSrc', [MX, FOOT_Y, 6.7, 0.25], data.source, s.meta, 'muted', 'source'),
      text(
        'FootMid',
        [MX + 6.8, FOOT_Y, 4.1, 0.25],
        data.runningTitle,
        s.meta,
        'muted',
        'runningTitle',
        {
          align: 'center',
        },
      ),
      text('FootPage', [MX + CW - 1.1, FOOT_Y, 1.1, 0.25], page, s.meta, 'muted', 'structural', {
        align: 'right',
      }),
    )
  }

  // =========================================================================
  // 2. SECTION DIVIDER (navy-mosaic | mint-band)
  // =========================================================================
  else if (role === 'section') {
    const isDark = layoutId === 'navy-mosaic'
    const [hx, hy, hw] = regions.hero
    const [qx, qy, qw, qh] = regions.questions
    const [mx, my, mw, mh] = regions.mosaic

    // Top eyebrow & footer adapted for dark or light ground
    push(
      box('SecDot', [MX, 0.45, 0.11, 0.11], 'mint'),
      text(
        'Eyebrow',
        [MX + 0.2, 0.4, 7.6, 0.25],
        data.eyebrow,
        s.meta,
        isDark ? 'inkSub' : 'muted',
        'eyebrow',
      ),
      hRule('FootRule', MX, FOOT_RULE_Y, CW, isDark ? 'slate' : 'rule', 0.75),
      text(
        'FootCenter',
        [MX + 1.8, FOOT_Y, CW - 3.6, 0.25],
        data.runningTitle,
        s.meta,
        isDark ? 'inkSub' : 'muted',
        'runningTitle',
        { align: 'center' },
      ),
      text(
        'FootPage',
        [MX + CW - 1.1, FOOT_Y, 1.1, 0.25],
        page,
        s.meta,
        isDark ? 'inkSub' : 'muted',
        'structural',
        {
          align: 'right',
        },
      ),
    )

    // Oversized section number + title + summary
    push(
      text(
        'SecNum',
        [hx, hy, 2.0, 0.88],
        data.sectionNumber,
        s.sectionNum,
        isDark ? 'mint' : 'cobalt',
        'sectionNumber',
        { bold: true, roleName: 'numeral' },
      ),
      text(
        'SecTitle',
        [hx, hy + 0.88, hw, isDark ? 1.62 : 1.04],
        data.title,
        isDark ? s.sectionTitle : 28,
        isDark ? 'paper' : 'navy',
        'title',
        { bold: true, roleName: 'display' },
      ),
      text(
        'SecSum',
        [hx, hy + (isDark ? 2.52 : 1.94), hw, 0.74],
        data.summary,
        12,
        isDark ? 'inkSub' : 'slate',
        'summary',
      ),
    )

    // Key questions
    push(
      text(
        'QHead',
        [qx, qy, qw, 0.26],
        data.questionsHeading,
        s.label,
        isDark ? 'mint' : 'cobalt',
        'questionsHeading',
        { bold: true },
      ),
      hRule('QTop', qx, qy + 0.3, qw, isDark ? 'slate' : 'rule', 0.75),
    )
    const qStep = (qh - 0.42) / data.questions.length
    data.questions.forEach((q, i) => {
      const itemY = qy + 0.46 + i * qStep
      push(
        box(`QDot${i}`, [qx, itemY + 0.08, 0.11, 0.11], i === 0 ? 'mint' : 'lavender'),
        text(
          `QTag${i}`,
          [qx + 0.22, itemY, 0.56, 0.28],
          q.tag,
          11,
          isDark ? 'mint' : 'cobalt',
          `questions[${i}].tag`,
          { bold: true },
        ),
        text(
          `QTxt${i}`,
          [qx + 0.84, itemY, qw - 0.84, qStep - 0.16],
          q.text,
          11.5,
          isDark ? 'paper' : 'navy',
          `questions[${i}].text`,
        ),
      )
    })

    // Signature design.md PART B right-side "arrow tile + rounded-square mosaic"
    if (isDark) {
      // Top-right mint arrow tile + 3x3 rounded-square mosaic below
      const gap = 0.14
      const tileW = (mw - gap * 2) / 3
      const arrowH = 1.24
      push(
        box('ArrowTile', [mx, my, mw, arrowH], 'mint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.14in',
        }),
        box('ArrowGlyph', [mx + mw * 0.34, my + arrowH * 0.28, mw * 0.32, arrowH * 0.44], 'navy', {
          shapeKind: 'rightArrow',
        }),
      )
      const mosaicTop = my + arrowH + 0.22
      const tileH = (mh - arrowH - 0.22 - gap * 2) / 3
      const paletteGrid = [
        ['lavender', 'mintTint', 'cobalt'],
        ['mint', 'lavTrack', 'lavender'],
        ['cobalt', 'mintPanel', 'mint'],
      ]
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          push(
            box(
              `Mos${r}_${c}`,
              [mx + c * (tileW + gap), mosaicTop + r * (tileH + gap), tileW, tileH],
              paletteGrid[r][c],
              { shapeKind: 'roundRect', cornerRadius: '0.12in' },
            ),
          )
        }
      }
    } else {
      // Light variant: sleek 2x4 vertical mosaic strip on right
      const gap = 0.14
      const tileW = (mw - gap) / 2
      const arrowH = 1.0
      push(
        box('ArrowTile', [mx, my, mw, arrowH], 'mint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.12in',
        }),
        box('ArrowGlyph', [mx + mw * 0.32, my + arrowH * 0.28, mw * 0.36, arrowH * 0.44], 'navy', {
          shapeKind: 'rightArrow',
        }),
      )
      const mosaicTop = my + arrowH + 0.2
      const tileH = (mh - arrowH - 0.2 - gap * 2) / 3
      const gridColors = [
        ['mintTint', 'lavender'],
        ['lavTrack', 'mintPanel'],
        ['cobalt', 'mint'],
      ]
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 2; c++) {
          push(
            box(
              `Mos${r}_${c}`,
              [mx + c * (tileW + gap), mosaicTop + r * (tileH + gap), tileW, tileH],
              gridColors[r][c],
              { shapeKind: 'roundRect', cornerRadius: '0.1in' },
            ),
          )
        }
      }
    }
  }

  // =========================================================================
  // 3. ATTRIBUTION WATERFALL BRIDGE + DRIVERS (bridge-left | bridge-top)
  // =========================================================================
  else if (role === 'bridge') {
    addBodyChrome()
    const [wx, wy, ww, wh] = regions.waterfall
    const [dx, dy, dw, dh] = regions.drivers
    const [nx, ny, nw, nh] = regions.note

    push(
      text('ChartHead', [wx, wy, ww, 0.31], data.chartHeading, s.subhead, 'navy', 'chartHeading', {
        bold: true,
      }),
    )

    // Reconciled Waterfall Bridge (data-derived geometry)
    const plotX = wx + 0.72
    const plotY = wy + 0.5
    const plotW = ww - 0.8
    const plotH = wh - 0.96
    let peak = 0
    let runSum = 0
    for (const [bi, it] of data.items.entries()) {
      if (bi === 0 || it.kind === 'total') runSum = it.value
      else runSum += it.value
      peak = Math.max(peak, runSum, it.value)
    }
    const maxVal = data.yMax ?? Math.ceil((peak * 1.12) / 100) * 100
    const yToPos = (v) => plotY + plotH - (v / maxVal) * plotH
    const ticks = layoutId === 'bridge-top' ? 4 : 6

    for (let i = 0; i <= ticks; i++) {
      const val = Math.round((maxVal / ticks) * i)
      const gy = yToPos(val)
      if (i > 0) push(hRule(`Grid${i}`, plotX, gy, plotW, 'rule', 0.5))
      push(
        text(
          `YTick${i}`,
          [wx, gy - 0.13, 0.64, 0.26],
          val.toLocaleString('en-US'),
          s.chart,
          'muted',
          'derived',
          {
            align: 'right',
          },
        ),
      )
    }
    push(hRule('XAxis', plotX, plotY + plotH, plotW, 'slate', 1.0))

    const n = data.items.length
    const slotW = plotW / n
    const barW = slotW * 0.58
    let running = 0
    let prevRight = null
    let prevTopY = null

    data.items.forEach((it, i) => {
      const bx = plotX + i * slotW + (slotW - barW) / 2
      let topV
      let botV
      if (i === 0 || it.kind === 'total') {
        botV = 0
        topV = it.value
        running = it.value
      } else {
        botV = running
        topV = running + it.value
        running = topV
      }
      const yTop = yToPos(Math.max(topV, botV))
      const yBot = yToPos(Math.min(topV, botV))
      const bh = Math.max(0.06, yBot - yTop)
      if (prevRight !== null) {
        push(hRule(`Conn${i}`, prevRight, prevTopY, bx - prevRight, 'muted', 0.75))
      }
      push(
        box(`Bar${i}`, [bx, yTop, barW, bh], it.kind === 'step' && it.value < 0 ? 'red' : 'azure'),
      )
      const lbl =
        it.kind === 'step'
          ? it.value >= 0
            ? `+${it.value.toLocaleString('en-US')}`
            : it.value.toLocaleString('en-US')
          : it.value.toLocaleString('en-US')
      push(
        text(
          `Val${i}`,
          [bx - 0.14, yTop - 0.27, barW + 0.28, 0.26],
          lbl,
          s.chart,
          'navy',
          'derived',
          {
            bold: true,
            align: 'center',
          },
        ),
        text(
          `Cat${i}`,
          [plotX + i * slotW - 0.04, plotY + plotH + 0.08, slotW + 0.08, 0.3],
          it.label,
          s.chart,
          'navy',
          `items[${i}].label`,
          { align: 'center' },
        ),
      )
      prevRight = bx + barW
      prevTopY = yToPos(topV)
    })

    // Drivers (rail right OR horizontal columns bottom) — supports optional semanticIcons on DrTag{i}
    if (layoutId === 'bridge-left') {
      push(
        text('RailHead', [dx, dy, dw, 0.31], data.railHeading, s.subhead, 'navy', 'railHeading', {
          bold: true,
        }),
        hRule('RailTop', dx, dy + 0.35, dw, 'rule', 0.75),
      )
      const rowH = (dh - 0.48) / data.drivers.length
      data.drivers.forEach((dr, i) => {
        const ry = dy + 0.48 + i * rowH
        if (i > 0) push(hRule(`DrRule${i}`, dx, ry - 0.1, dw, 'rule', 0.75))
        push(
          text(
            `DrTag${i}`,
            [dx, ry + 0.06, 0.32, 0.26],
            dr.tag,
            s.label,
            'cobalt',
            `drivers[${i}].tag`,
            {
              bold: true,
            },
          ),
          richText(
            `DrTop${i}`,
            [dx + 0.38, ry, dw - 0.38, 0.42],
            [
              {
                runs: [
                  { text: `${dr.kicker}  `, sizePt: 10.5, color: 'muted', bold: false },
                  { text: dr.metric, sizePt: s.kpiMed, color: 'navy', bold: true, role: 'numeral' },
                ],
              },
            ],
            [
              {
                path: `drivers[${i}].kicker`,
                text: dr.kicker,
                frame: [dx + 0.38, ry, (dw - 0.38) * 0.56, 0.42],
                sizePt: 10.5,
                color: 'muted',
              },
              {
                path: `drivers[${i}].metric`,
                text: dr.metric,
                frame: [dx + 0.38 + (dw - 0.38) * 0.56, ry, (dw - 0.38) * 0.44, 0.42],
                sizePt: s.kpiMed,
                bold: true,
                color: 'navy',
                role: 'numeral',
              },
            ],
          ),
          text(
            `DrBody${i}`,
            [dx + 0.38, ry + 0.44, dw - 0.38, rowH - 0.54],
            dr.detail,
            s.body,
            'navy',
            `drivers[${i}].detail`,
          ),
        )
      })
    } else {
      push(
        text('RailHead', [dx, dy, dw, 0.31], data.railHeading, s.subhead, 'navy', 'railHeading', {
          bold: true,
        }),
        hRule('RailTop', dx, dy + 0.34, dw, 'rule', 0.75),
      )
      const gap = 0.26
      const cw = (dw - gap * (data.drivers.length - 1)) / data.drivers.length
      data.drivers.forEach((dr, i) => {
        const cx = dx + i * (cw + gap)
        push(
          text(
            `DrTag${i}`,
            [cx, dy + 0.42, 0.32, 0.26],
            dr.tag,
            s.label,
            'cobalt',
            `drivers[${i}].tag`,
            {
              bold: true,
            },
          ),
          text(
            `DrKick${i}`,
            [cx + 0.36, dy + 0.42, cw - 0.36, 0.26],
            dr.kicker,
            10.5,
            'muted',
            `drivers[${i}].kicker`,
          ),
          text(
            `DrMet${i}`,
            [cx, dy + 0.68, cw, 0.39],
            dr.metric,
            17,
            'navy',
            `drivers[${i}].metric`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          text(
            `DrBody${i}`,
            [cx, dy + 1.07, cw, 0.5],
            dr.detail,
            10.5,
            'navy',
            `drivers[${i}].detail`,
          ),
        )
      })
    }

    push(text('Note', [nx, ny, nw, nh], data.note, s.meta, 'muted', 'note'))
  }

  // =========================================================================
  // 4. MULTI-SERIES LINE TREND + INCREMENT RANKING + MINT PANEL (chart-left | chart-right)
  // =========================================================================
  else if (role === 'trend') {
    addBodyChrome()
    const [cx, cy, cw, ch] = regions.chart
    const [rx, ry, rw, rh] = regions.ranking
    const [px, py, pw, ph] = regions.conclusion
    const [nx, ny, nw, nh] = regions.note

    push(
      text('ChartHead', [cx, cy, cw, 0.31], data.chartHeading, s.subhead, 'navy', 'chartHeading', {
        bold: true,
      }),
      {
        kind: 'chart',
        chartKind: 'line',
        name: 'TrendChart',
        frame: [cx, cy + 0.36, cw, ch - 0.38],
        data: {
          categories: data.chart.categories,
          series: data.chart.series,
        },
        yMin: data.chart.yMin,
        yMax: data.chart.yMax,
        seriesColors: ['azure', 'teal', 'lavender', 'amber'],
        showLegend: true,
        showDataLabels: false,
      },
      text('RankHead', [rx, ry, rw, 0.31], data.rankHeading, s.subhead, 'navy', 'rankHeading', {
        bold: true,
      }),
      hRule('RankTop', rx, ry + 0.35, rw, 'rule', 0.75),
    )

    const stepH = (rh - 0.44) / data.ranking.length
    data.ranking.forEach((rk, i) => {
      const itemY = ry + 0.46 + i * stepH
      if (i > 0) push(hRule(`RkRule${i}`, rx, itemY - 0.1, rw, 'rule', 0.75))
      push(
        text(
          `RkName${i}`,
          [rx, itemY, rw - 1.15, 0.28],
          rk.name,
          11.5,
          'navy',
          `ranking[${i}].name`,
          {
            bold: true,
          },
        ),
        text(
          `RkDet${i}`,
          [rx, itemY + 0.28, rw - 1.15, 0.26],
          rk.detail,
          10.5,
          'slate',
          `ranking[${i}].detail`,
        ),
        text(
          `RkDelta${i}`,
          [rx + rw - 1.1, itemY + 0.04, 1.1, 0.42],
          rk.delta,
          18.5,
          'navy',
          `ranking[${i}].delta`,
          {
            bold: true,
            align: 'right',
            roleName: 'numeral',
          },
        ),
      )
    })

    push(
      shapeText(
        'Conclusion',
        [px, py, pw, ph],
        data.conclusion,
        11,
        'navy',
        'mintPanel',
        'conclusion',
        {
          bold: true,
          padX: 0.2,
          padY: 0.08,
        },
      ),
      text('Note', [nx, ny, nw, nh], data.note, s.meta, 'muted', 'note'),
    )
  }

  // =========================================================================
  // 5. NATIVE COLUMN CHART + TWO-COLUMN ARGUMENT (chart-right | chart-left)
  // =========================================================================
  else if (role === 'column') {
    addBodyChrome()
    const [ax, ay, aw, ah] = regions.argument
    const [px, py, pw, ph] = regions.conclusion
    const [cx, cy, cw, ch] = regions.chart
    const [nx, ny, nw, nh] = regions.note

    push(
      text(
        'ArgHead',
        [ax, ay, aw, 0.31],
        data.argumentHeading,
        s.subhead,
        'navy',
        'argumentHeading',
        {
          bold: true,
        },
      ),
      hRule('ArgTop', ax, ay + 0.35, aw, 'navy', 1.5),
    )

    const aStep = (ah - 0.48) / data.arguments.length
    data.arguments.forEach((arg, i) => {
      const itemY = ay + 0.48 + i * aStep
      if (i > 0) push(hRule(`ArgRule${i}`, ax, itemY - 0.1, aw, 'rule', 0.75))
      push(
        box(
          `ArgDot${i}`,
          [ax, itemY + 0.08, 0.11, 0.11],
          i === 0 ? 'mint' : i === 1 ? 'lavender' : 'cobalt',
        ),
        text(
          `ArgT${i}`,
          [ax + 0.22, itemY, aw - 0.22, 0.28],
          arg.heading,
          12,
          'navy',
          `arguments[${i}].heading`,
          {
            bold: true,
          },
        ),
        text(
          `ArgB${i}`,
          [ax + 0.22, itemY + 0.3, aw - 0.22, aStep - 0.4],
          arg.body,
          10.5,
          'slate',
          `arguments[${i}].body`,
        ),
      )
    })

    const panelFill = data.panelTone === 'lavender' ? 'lavTrack' : 'mintPanel'
    push(
      shapeText(
        'Conclusion',
        [px, py, pw, ph],
        data.conclusion,
        11,
        'navy',
        panelFill,
        'conclusion',
        {
          bold: true,
          padX: 0.2,
          padY: 0.08,
        },
      ),
      text('ChartHead', [cx, cy, cw, 0.31], data.chartHeading, s.subhead, 'navy', 'chartHeading', {
        bold: true,
      }),
      {
        kind: 'chart',
        chartKind: 'column',
        name: 'ColChart',
        frame: [cx, cy + 0.36, cw, ch - 0.38],
        data: {
          categories: data.chart.categories,
          series: data.chart.series,
        },
        seriesColors: ['azure', 'lavender'],
        showLegend: data.chart.series.length > 1,
        gapWidth: data.chart.series.length > 1 ? 85 : 105,
      },
      text('Note', [nx, ny, nw, nh], data.note, s.meta, 'muted', 'note'),
    )
  }

  // =========================================================================
  // 6. OPEN RANKED MATRIX + INLINE LAVENDER/MINT BARS (bars-inline | summary-rail)
  // =========================================================================
  else if (role === 'matrix') {
    addBodyChrome()
    const [tx, ty, tw, th] = regions.table
    const [nx, ny, nw, nh] = regions.note
    const [cx, cy, cw, ch] = regions.conclusion

    const headerH = 0.44
    const colRatios =
      layoutId === 'summary-rail' ? [0.28, 0.24, 0.12, 0.18, 0.18] : [0.26, 0.28, 0.1, 0.19, 0.17]
    const colWidths = colRatios.map((r) => tw * r)
    const cells = [
      data.headers,
      ...data.rows.map((r) => [r.group, '', r.shareText, r.investment, r.yoy]),
    ]
    const cellStyles = {}
    const heavyAboveRows = []
    data.rows.forEach((r, idx) => {
      const ri = idx + 1
      if (r.highlight) {
        heavyAboveRows.push(ri)
        cellStyles[`${ri}:0`] = { bold: true, color: 'navy' }
        cellStyles[`${ri}:2`] = { bold: true, color: 'navy', align: 'right' }
        cellStyles[`${ri}:4`] = { bold: true, color: 'green', align: 'right' }
      } else if (idx === 0) {
        cellStyles[`${ri}:0`] = { bold: true, color: 'navy' }
        cellStyles[`${ri}:2`] = { bold: true, color: 'navy', align: 'right' }
      }
    })

    push({
      kind: 'table',
      name: 'MatrixTbl',
      frame: [tx, ty, tw, th],
      cells,
      colWidths,
      headerH,
      rightCols: [2, 3, 4],
      heavyAboveRows,
      cellStyles,
    })

    // Inline lavender/mint bars inside dedicated bar column (col 1)
    const barColX = tx + colWidths[0] + 0.14
    const barMaxW = Math.max(0.9, colWidths[1] - 0.28)
    const bodyH = (th - headerH) / data.rows.length
    data.rows.forEach((r, i) => {
      const barY = ty + headerH + i * bodyH + bodyH / 2 - 0.055
      const bw = Math.max(0.12, (r.share / data.barMax) * barMaxW)
      push(
        box(`Track${i}`, [barColX, barY, barMaxW, 0.11], 'lavTrack'),
        box(`Fill${i}`, [barColX, barY, bw, 0.11], r.highlight ? 'mint' : 'lavender'),
      )
    })

    push(text('Note', [nx, ny, nw, nh], data.note, s.meta, 'muted', 'note'))

    if (layoutId === 'bars-inline') {
      push(
        shapeText(
          'Conclusion',
          [cx, cy, cw, ch],
          data.conclusion,
          11.5,
          'navy',
          'mintPanel',
          'conclusion',
          {
            bold: true,
            padX: 0.24,
            padY: 0.08,
          },
        ),
      )
    } else {
      push(
        box('RailBg', [cx, cy, cw, ch], 'mintPanel', {
          shapeKind: 'roundRect',
          cornerRadius: '0.1in',
        }),
        box('RailDot', [cx + 0.22, cy + 0.26, 0.11, 0.11], 'navy'),
        text(
          'RailLbl',
          [cx + 0.42, cy + 0.2, cw - 0.6, 0.26],
          'SYNTHESIS',
          10.5,
          'navy',
          'structural',
          {
            bold: true,
          },
        ),
        hRule('RailRule', cx + 0.22, cy + 0.54, cw - 0.44, 'navy', 1.2),
        text(
          'Conclusion',
          [cx + 0.22, cy + 0.72, cw - 0.44, ch - 0.94],
          data.conclusion,
          12,
          'navy',
          'conclusion',
          {
            bold: true,
          },
        ),
      )
    }
  }

  // =========================================================================
  // 7. 3-COLUMN ECONOMICS + KEY READOUTS (readout-rail | readout-band)
  // =========================================================================
  else if (role === 'economics') {
    addBodyChrome()
    const [cx, cy, cw] = regions.columns
    const [rx, ry, rw, rh] = regions.readouts
    const [sx, sy, sw, sh] = regions.synthesis

    const colGap = 0.32
    const colW = (cw - colGap * 2) / 3

    if (layoutId === 'readout-rail') {
      data.columns.forEach((col, i) => {
        const ix = cx + i * (colW + colGap)
        const titleW = col.tag ? colW * 0.64 : colW
        const tagW = colW * 0.36
        push(
          richText(
            `ColHead${i}`,
            [ix, cy, colW, 0.34],
            [
              {
                runs: [
                  { text: col.title, sizePt: 12.5, color: 'navy', bold: true },
                  ...(col.tag
                    ? [{ text: `  ${col.tag}`, sizePt: 10.5, color: 'muted', bold: false }]
                    : []),
                ],
              },
            ],
            [
              {
                path: `columns[${i}].title`,
                text: col.title,
                frame: [ix, cy, titleW, 0.34],
                sizePt: 12.5,
                bold: true,
                color: 'navy',
              },
              ...(col.tag
                ? [
                    {
                      path: `columns[${i}].tag`,
                      text: col.tag,
                      frame: [ix + titleW, cy, tagW, 0.34],
                      sizePt: 10.5,
                      color: 'muted',
                    },
                  ]
                : []),
            ],
          ),
          hRule(`ColTop${i}`, ix, cy + 0.38, colW, 'navy', 2.0),
          text(
            `ColLead${i}`,
            [ix, cy + 0.54, colW, 0.86],
            col.thesis,
            11,
            'navy',
            `columns[${i}].thesis`,
            {
              bold: true,
            },
          ),
          hRule(`ColMid${i}`, ix, cy + 1.48, colW, 'rule', 0.75),
        )
        col.metrics.forEach((m, mi) => {
          const my = cy + 1.66 + mi * 0.78
          push(
            richText(
              `ColM${i}_${mi}`,
              [ix, my, colW, 0.56],
              [
                {
                  runs: [
                    {
                      text: `${m.value}  `,
                      sizePt: 12,
                      color: 'navy',
                      bold: true,
                      role: 'numeral',
                    },
                    { text: m.label, sizePt: 10.5, color: 'slate', bold: false },
                  ],
                },
              ],
              [
                {
                  path: `columns[${i}].metrics[${mi}].value`,
                  text: m.value,
                  frame: [ix, my, colW * 0.34, 0.56],
                  sizePt: 12,
                  bold: true,
                  color: 'navy',
                  role: 'numeral',
                },
                {
                  path: `columns[${i}].metrics[${mi}].label`,
                  text: m.label,
                  frame: [ix + colW * 0.34, my, colW * 0.66, 0.56],
                  sizePt: 10.5,
                  color: 'slate',
                },
              ],
            ),
          )
        })
      })

      push(
        vRule('RailDiv', rx - 0.2, ry, rh, 'rule', 0.75),
        text('RailHead', [rx, ry, rw, 0.26], data.railHeading, s.meta, 'muted', 'railHeading', {
          bold: true,
        }),
      )
      const rYs = [ry + 0.54, ry + 1.66, ry + 2.44, ry + 3.22]
      data.readouts.forEach((rd, i) => {
        const itemY = rYs[i]
        if (i > 0) push(hRule(`RdRule${i}`, rx, itemY - 0.07, rw, 'rule', 0.75))
        push(
          richText(
            `RdItem${i}`,
            [rx, itemY, rw, 0.65],
            [
              {
                runs: [
                  {
                    text: rd.value,
                    sizePt: 16.5,
                    color: rd.tone ?? 'navy',
                    bold: true,
                    role: 'numeral',
                  },
                ],
              },
              { runs: [{ text: rd.caption, sizePt: 10.5, color: 'slate', bold: false }] },
            ],
            [
              {
                path: `readouts[${i}].value`,
                text: rd.value,
                frame: [rx, itemY, rw, 0.37],
                sizePt: 16.5,
                bold: true,
                color: rd.tone ?? 'navy',
                role: 'numeral',
              },
              {
                path: `readouts[${i}].caption`,
                text: rd.caption,
                frame: [rx, itemY + 0.37, rw, 0.28],
                sizePt: 10.5,
                color: 'slate',
              },
            ],
          ),
        )
      })
    } else {
      // readout-band: horizontal 3–4 KPI strip on top + 3 open columns below
      push(
        text('RailHead', [rx, ry, rw, 0.26], data.railHeading, s.meta, 'muted', 'railHeading', {
          bold: true,
        }),
        hRule('BandTop', rx, ry + 0.29, rw, 'rule', 0.75),
      )
      const bGap = 0.24
      const bw = (rw - bGap * (data.readouts.length - 1)) / data.readouts.length
      data.readouts.forEach((rd, i) => {
        const bx = rx + i * (bw + bGap)
        if (i > 0) push(vRule(`BandDiv${i}`, bx - bGap / 2, ry + 0.36, 0.76, 'rule', 0.75))
        push(
          text(
            `RdVal${i}`,
            [bx, ry + 0.34, bw, 0.4],
            rd.value,
            18,
            rd.tone ?? 'navy',
            `readouts[${i}].value`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          text(
            `RdSub${i}`,
            [bx, ry + 0.74, bw, 0.42],
            rd.caption,
            10.5,
            'slate',
            `readouts[${i}].caption`,
          ),
        )
      })

      data.columns.forEach((col, i) => {
        const ix = cx + i * (colW + colGap)
        const titleW = col.tag ? colW * 0.66 : colW
        const tagW = colW * 0.34
        push(
          richText(
            `ColHead${i}`,
            [ix, cy, colW, 0.32],
            [
              {
                runs: [
                  { text: col.title, sizePt: 12.5, color: 'navy', bold: true },
                  ...(col.tag
                    ? [{ text: `  ${col.tag}`, sizePt: 10.5, color: 'muted', bold: false }]
                    : []),
                ],
              },
            ],
            [
              {
                path: `columns[${i}].title`,
                text: col.title,
                frame: [ix, cy, titleW, 0.32],
                sizePt: 12.5,
                bold: true,
                color: 'navy',
              },
              ...(col.tag
                ? [
                    {
                      path: `columns[${i}].tag`,
                      text: col.tag,
                      frame: [ix + titleW, cy, tagW, 0.32],
                      sizePt: 10.5,
                      color: 'muted',
                    },
                  ]
                : []),
            ],
          ),
          hRule(`ColTop${i}`, ix, cy + 0.34, colW, 'navy', 2.0),
          text(
            `ColLead${i}`,
            [ix, cy + 0.48, colW, 0.74],
            col.thesis,
            10.5,
            'navy',
            `columns[${i}].thesis`,
            {
              bold: true,
            },
          ),
          hRule(`ColMid${i}`, ix, cy + 1.28, colW, 'rule', 0.75),
        )
        col.metrics.forEach((m, mi) => {
          const my = cy + 1.4 + mi * 0.56
          push(
            richText(
              `ColM${i}_${mi}`,
              [ix, my, colW, 0.48],
              [
                {
                  runs: [
                    {
                      text: `${m.value}  `,
                      sizePt: 11.5,
                      color: 'navy',
                      bold: true,
                      role: 'numeral',
                    },
                    { text: m.label, sizePt: 10.5, color: 'slate', bold: false },
                  ],
                },
              ],
              [
                {
                  path: `columns[${i}].metrics[${mi}].value`,
                  text: m.value,
                  frame: [ix, my, colW * 0.32, 0.48],
                  sizePt: 11.5,
                  bold: true,
                  color: 'navy',
                  role: 'numeral',
                },
                {
                  path: `columns[${i}].metrics[${mi}].label`,
                  text: m.label,
                  frame: [ix + colW * 0.32, my, colW * 0.68, 0.48],
                  sizePt: 10.5,
                  color: 'slate',
                },
              ],
            ),
          )
        })
      })
    }

    push(
      hRule('BotRule', sx, sy, sw, 'navy', 1.5),
      text('Synthesis', [sx, sy + 0.14, sw, sh - 0.14], data.synthesis, 11.2, 'navy', 'synthesis', {
        bold: true,
      }),
    )
  }

  // =========================================================================
  // 8. FOUR-COLUMN SURVEY / FOCUS PANEL (four-columns | focus-panel)
  // =========================================================================
  else if (role === 'fourcol') {
    addBodyChrome()
    const [px, py, pw, ph] = regions.pillars
    const [bx, by, bw, bh] = regions.panels

    if (layoutId === 'four-columns') {
      const gap = 0.28
      const colW = (pw - gap * 3) / 4
      data.pillars.forEach((pl, i) => {
        const ix = px + i * (colW + gap)
        push(
          hRule(`PlTop${i}`, ix, py, colW, i % 2 === 0 ? 'navy' : 'cobalt', 2.0),
          text(
            `PillarTag${i}`,
            [ix, py + 0.16, 0.34, 0.28],
            pl.tag,
            s.label,
            'cobalt',
            `pillars[${i}].tag`,
            {
              bold: true,
            },
          ),
          text(
            `PlTitle${i}`,
            [ix + 0.4, py + 0.14, colW - 0.4, 0.56],
            pl.title,
            12.5,
            'navy',
            `pillars[${i}].title`,
            {
              bold: true,
            },
          ),
          text(
            `PlMet${i}`,
            [ix, py + 0.82, colW, 0.42],
            pl.metric,
            s.kpiMed,
            'navy',
            `pillars[${i}].metric`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          hRule(`PlRule${i}`, ix, py + 1.28, colW, 'rule', 0.75),
          text(
            `PlBody${i}`,
            [ix, py + 1.44, colW, ph - 1.54],
            pl.body,
            10.5,
            'slate',
            `pillars[${i}].body`,
          ),
        )
      })

      // Paired mint (#A5FFD2) & lavender (#DAD7FF) judgment panels below
      const pGap = 0.32
      const halfW = (bw - pGap) / 2
      push(
        shapeText(
          'MintPanel',
          [bx, by, halfW, bh],
          data.mintTakeaway,
          11.2,
          'navy',
          'mintPanel',
          'mintTakeaway',
          {
            bold: true,
            padX: 0.22,
            padY: 0.1,
          },
        ),
        shapeText(
          'LavPanel',
          [bx + halfW + pGap, by, halfW, bh],
          data.lavenderTakeaway,
          11.2,
          'navy',
          'lavTrack',
          'lavenderTakeaway',
          { bold: false, padX: 0.22, padY: 0.1 },
        ),
      )
    } else {
      // focus-panel (design.md PART B): left 1-column anchor + right 3-column pale-mint (#D2FFE9) focus container
      const leftW = 3.05
      const focusX = px + leftW + 0.32
      const focusW = pw - leftW - 0.32
      const lead = data.pillars[0]
      push(
        hRule('PlTop0', px, py, leftW, 'navy', 2.0),
        text(
          'PillarTag0',
          [px, py + 0.18, 0.34, 0.28],
          lead.tag,
          s.label,
          'cobalt',
          'pillars[0].tag',
          {
            bold: true,
          },
        ),
        text(
          'PlTitle0',
          [px + 0.4, py + 0.16, leftW - 0.4, 0.58],
          lead.title,
          13,
          'navy',
          'pillars[0].title',
          {
            bold: true,
          },
        ),
        text(
          'PlMet0',
          [px, py + 0.86, leftW, 0.42],
          lead.metric,
          s.kpiMed,
          'cobalt',
          'pillars[0].metric',
          {
            bold: true,
            roleName: 'numeral',
          },
        ),
        hRule('PlRule0', px, py + 1.38, leftW, 'rule', 0.75),
        text(
          'PlBody0',
          [px, py + 1.54, leftW, ph - 1.66],
          lead.body,
          11,
          'navy',
          'pillars[0].body',
        ),
        // Right 3-column pale-mint focus panel (aligned with left anchor column)
        box('FocusBg', [focusX, py - 0.12, focusW, ph + 0.18], 'mintTint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.1in',
        }),
      )
      const innerPad = 0.26
      const innerGap = 0.24
      const subW = (focusW - innerPad * 2 - innerGap * 2) / 3
      data.pillars.slice(1).forEach((pl, idx) => {
        const i = idx + 1
        const ix = focusX + innerPad + idx * (subW + innerGap)
        push(
          hRule(`PlTop${i}`, ix, py, subW, 'navy', 1.5),
          text(
            `PillarTag${i}`,
            [ix, py + 0.18, 0.34, 0.28],
            pl.tag,
            s.label,
            'cobalt',
            `pillars[${i}].tag`,
            {
              bold: true,
            },
          ),
          text(
            `PlTitle${i}`,
            [ix + 0.4, py + 0.16, subW - 0.4, 0.58],
            pl.title,
            12,
            'navy',
            `pillars[${i}].title`,
            {
              bold: true,
            },
          ),
          text(
            `PlMet${i}`,
            [ix, py + 0.86, subW, 0.42],
            pl.metric,
            s.kpiMed,
            'navy',
            `pillars[${i}].metric`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          hRule(`PlRule${i}`, ix, py + 1.38, subW, 'slate', 0.6),
          text(
            `PlBody${i}`,
            [ix, py + 1.54, subW, ph - 1.66],
            pl.body,
            10.5,
            'navy',
            `pillars[${i}].body`,
          ),
        )
      })
      const pGap = 0.32
      const halfW = (bw - pGap) / 2
      push(
        shapeText(
          'MintPanel',
          [bx, by, halfW, bh],
          data.mintTakeaway,
          11,
          'navy',
          'mintPanel',
          'mintTakeaway',
          {
            bold: true,
            padX: 0.2,
            padY: 0.08,
          },
        ),
        shapeText(
          'LavPanel',
          [bx + halfW + pGap, by, halfW, bh],
          data.lavenderTakeaway,
          11,
          'navy',
          'lavTrack',
          'lavenderTakeaway',
          { bold: false, padX: 0.2, padY: 0.08 },
        ),
      )
    }
  }

  // =========================================================================
  // 9. SCENARIO FAN + ASSUMPTIONS + SENSITIVITY TABLE (fan-left | fan-wide)
  // =========================================================================
  else if (role === 'scenario') {
    addBodyChrome()
    const [fx, fy, fw, fh] = regions.fan
    const [ax, ay, aw, ah] = regions.assumptions
    const [sx, sy, sw, sh] = regions.sensitivity

    push(
      text('FanHead', [fx, fy, fw, 0.31], data.fanHeading, s.subhead, 'navy', 'fanHeading', {
        bold: true,
      }),
    )

    const plotX = fx + 0.72
    const plotY = fy + 0.42
    const plotW = layoutId === 'fan-wide' ? fw - 4.15 : fw - 2.75
    const plotH = layoutId === 'fan-wide' ? fh - 1.08 : fh - 1.18
    const yMin = data.yMin
    const yMax = data.yMax
    const yPos = (v) => plotY + plotH - ((v - yMin) / (yMax - yMin)) * plotH

    for (let i = 0; i <= 3; i++) {
      const val = yMin + ((yMax - yMin) / 3) * i
      const gy = yPos(val)
      push(
        hRule(`FGrid${i}`, plotX, gy, plotW, 'rule', 0.5),
        text(
          `FY${i}`,
          [fx, gy - 0.13, 0.64, 0.26],
          Math.round(val).toLocaleString('en-US'),
          s.chart,
          'muted',
          'derived',
          {
            align: 'right',
          },
        ),
      )
    }
    push(hRule('FXAxis', plotX, plotY + plotH + 0.42, plotW, 'slate', 0.75))

    const x0 = plotX + 0.22
    const x1 = plotX + plotW - 0.22
    const yStart = yPos(data.startValue)
    const yUp = yPos(data.upside.value)
    const yBase = yPos(data.base.value)
    const yDown = yPos(data.downside.value)
    const mapV = (yVal) => Math.max(0, Math.min(1000, Math.round(((yVal - plotY) / plotH) * 1000)))

    push(
      {
        kind: 'freeform',
        name: 'FanBand',
        frame: [x0, plotY, x1 - x0, plotH],
        color: 'lavTrack',
        commands: [
          { type: 'move', x: 0, y: mapV(yStart) },
          { type: 'line', x: 1000, y: mapV(yUp) },
          { type: 'line', x: 1000, y: mapV(yDown) },
          { type: 'close' },
        ],
      },
      conn('LineUp', [x0, yStart], [x1, yUp], 'lavender', 2.0, { dash: 'dash' }),
      conn('LineBase', [x0, yStart], [x1, yBase], 'cobalt', 2.5),
      conn('LineDown', [x0, yStart], [x1, yDown], 'slate', 2.0, { dash: 'dash' }),
      box('DotStart', [x0 - 0.06, yStart - 0.06, 0.12, 0.12], 'navy', { shapeKind: 'oval' }),
      box('DotUp', [x1 - 0.06, yUp - 0.06, 0.12, 0.12], 'lavender', { shapeKind: 'oval' }),
      box('DotBase', [x1 - 0.06, yBase - 0.06, 0.12, 0.12], 'cobalt', { shapeKind: 'oval' }),
      box('DotDown', [x1 - 0.06, yDown - 0.06, 0.12, 0.12], 'slate', { shapeKind: 'oval' }),
      text(
        'LblStart',
        [plotX + 0.04, yStart + 0.12, 2.55, 0.26],
        data.startLabel,
        10.5,
        'navy',
        'startLabel',
        {
          bold: true,
        },
      ),
      text(
        'LblX0',
        [x0 - 0.36, plotY + plotH + 0.46, 0.72, 0.26],
        data.startYear,
        s.chart,
        'muted',
        'startYear',
        {
          align: 'center',
        },
      ),
      text(
        'LblX1',
        [x1 - 0.45, plotY + plotH + 0.46, 0.9, 0.26],
        data.endYear,
        s.chart,
        'muted',
        'endYear',
        {
          align: 'center',
        },
      ),
    )

    const lblW = layoutId === 'fan-wide' ? 3.25 : 2.15
    const endLabel = (base, cy, obj, col, pfx) => {
      if (layoutId === 'fan-wide') {
        push(
          richText(
            `${base}Line`,
            [x1 + 0.16, cy - 0.13, lblW, 0.28],
            [
              {
                runs: [
                  { text: `${obj.label} · `, sizePt: 10.5, color: col, bold: true },
                  { text: obj.cagr, sizePt: 10.5, color: col, bold: false },
                ],
              },
            ],
            [
              {
                path: `${pfx}.label`,
                text: obj.label,
                frame: [x1 + 0.16, cy - 0.13, lblW * 0.65, 0.28],
                sizePt: 10.5,
                bold: true,
                color: col,
              },
              {
                path: `${pfx}.cagr`,
                text: obj.cagr,
                frame: [x1 + 0.16 + lblW * 0.65, cy - 0.13, lblW * 0.35, 0.28],
                sizePt: 10.5,
                color: col,
              },
            ],
          ),
        )
      } else {
        push(
          text(
            `${base}A`,
            [x1 + 0.16, cy - 0.22, lblW, 0.26],
            obj.label,
            10.5,
            col,
            `${pfx}.label`,
            {
              bold: true,
            },
          ),
          text(`${base}B`, [x1 + 0.16, cy + 0.03, lblW, 0.26], obj.cagr, 10.5, col, `${pfx}.cagr`),
        )
      }
    }
    endLabel('LblUp', yUp, data.upside, 'lavText', 'upside')
    endLabel('LblBase', yBase, data.base, 'cobalt', 'base')
    endLabel('LblDown', yDown, data.downside, 'slate', 'downside')

    // Assumptions
    push(
      text(
        'AsmHead',
        [ax, ay, aw, 0.31],
        data.assumptionsHeading,
        s.subhead,
        'navy',
        'assumptionsHeading',
        {
          bold: true,
        },
      ),
      hRule('AsmTop', ax, ay + 0.34, aw, 'rule', 0.75),
    )
    const swatchCols = ['lavender', 'cobalt', 'slate']
    const asStep = layoutId === 'fan-wide' ? 0.52 : 0.94
    data.assumptions.forEach((as, i) => {
      const itemY = ay + 0.4 + i * asStep
      if (i > 0) push(hRule(`AsRule${i}`, ax, itemY - 0.04, aw, 'rule', 0.75))
      push(
        box(`AsDot${i}`, [ax, itemY + 0.06, 0.11, 0.11], swatchCols[i % 3]),
        text(
          `AsTit${i}`,
          [ax + 0.2, itemY, layoutId === 'fan-wide' ? 1.85 : aw - 0.2, 0.26],
          as.title,
          11,
          'navy',
          `assumptions[${i}].title`,
          { bold: true },
        ),
        text(
          `AsDet${i}`,
          layoutId === 'fan-wide'
            ? [ax + 2.1, itemY, aw - 2.1, 0.47]
            : [ax + 0.2, itemY + 0.27, aw - 0.2, 0.5],
          as.detail,
          10.5,
          'slate',
          `assumptions[${i}].detail`,
        ),
      )
    })
    push(
      text(
        'AsFoot',
        layoutId === 'fan-wide' ? [ax, ay + ah - 0.26, aw, 0.26] : [ax, ay + ah - 0.48, aw, 0.48],
        data.crossRef,
        s.meta,
        'muted',
        'crossRef',
      ),
    )

    // Native open sensitivity table
    const sCells = [
      data.sensitivityHeaders,
      ...data.sensitivityRows.map((r) => [r.test, r.change, r.impact]),
    ]
    const sColWidths =
      layoutId === 'fan-wide' ? [sw * 0.26, sw * 0.24, sw * 0.5] : [sw * 0.23, sw * 0.24, sw * 0.53]
    push({
      kind: 'table',
      name: 'SensTbl',
      frame: [sx, sy, sw, sh],
      cells: sCells,
      colWidths: sColWidths,
      headerH: 0.38,
    })
  }

  // =========================================================================
  // 10. RISK REGISTER + MINT DOWNGRADE BANNER + PROGRESS BARS (rule-top | rule-rail)
  // =========================================================================
  else if (role === 'risk') {
    addBodyChrome()
    const [bx, by, bw, bh] = regions.banner
    const [tx, ty, tw, th] = regions.table
    const [nx, ny, nw, nh] = regions.note

    if (layoutId === 'rule-top') {
      push(
        shapeText(
          'RuleBan',
          [bx, by, bw, bh],
          data.downgradeRule,
          11,
          'navy',
          'mintTint',
          'downgradeRule',
          {
            bold: true,
            padX: 0.2,
            padY: 0.05,
          },
        ),
      )
    } else {
      push(
        box('RuleBg', [bx, by, bw, bh], 'mintTint', {
          shapeKind: 'roundRect',
          cornerRadius: '0.1in',
        }),
        box('RuleDot', [bx + 0.2, by + 0.26, 0.11, 0.11], 'navy'),
        text(
          'RuleLbl',
          [bx + 0.4, by + 0.2, bw - 0.56, 0.26],
          'DOWNGRADE RULE',
          10.5,
          'navy',
          'structural',
          {
            bold: true,
          },
        ),
        hRule('RuleDiv', bx + 0.2, by + 0.54, bw - 0.4, 'navy', 1.2),
        text(
          'RuleBan',
          [bx + 0.2, by + 0.72, bw - 0.4, bh - 0.94],
          data.downgradeRule,
          11.5,
          'navy',
          'downgradeRule',
          {
            bold: true,
          },
        ),
      )
    }

    const headerH = 0.42
    const colRatios =
      layoutId === 'rule-rail' ? [0.22, 0.22, 0.26, 0.11, 0.19] : [0.2, 0.23, 0.28, 0.11, 0.18]
    const colWidths = colRatios.map((r) => tw * r)
    const cells = [
      data.headers,
      ...data.risks.map((r) => [
        `${r.name} · ${r.probability}`,
        r.impact,
        r.threshold,
        r.owner,
        '',
      ]),
    ]
    push({
      kind: 'table',
      name: 'RiskTbl',
      frame: [tx, ty, tw, th],
      cells,
      colWidths,
      headerH,
      boldCols: [0],
    })

    const progX = tx + colWidths.slice(0, 4).reduce((a, b) => a + b, 0) + 0.08
    const progW = Math.max(1.1, colWidths[4] - 0.16)
    const bodyH = (th - headerH) / data.risks.length
    data.risks.forEach((r, i) => {
      const ry = ty + headerH + i * bodyH
      push(
        text(
          `PrLbl${i}`,
          [progX, ry + 0.1, progW, 0.26],
          r.progressLabel,
          10.5,
          'slate',
          `risks[${i}].progressLabel`,
        ),
      )
      if (r.progressPct > 0) {
        const bw = Math.max(0.1, (r.progressPct / 100) * progW)
        push(
          box(`PrTrk${i}`, [progX, ry + 0.44, progW, 0.1], 'lavTrack'),
          box(`PrBar${i}`, [progX, ry + 0.44, bw, 0.1], 'mint'),
        )
      }
    })

    push(text('Note', [nx, ny, nw, nh], data.note, s.meta, 'muted', 'note'))
  }

  // =========================================================================
  // 11. FIELD / SECTOR DOSSIER WITH EDITABLE PICTURE PLATES (triptych-plates | feature-split)
  // =========================================================================
  else if (role === 'dossier') {
    addBodyChrome()
    const [gx, gy, gw, gh] = regions.gallery

    push(
      text(
        'DosHead',
        [gx, gy, gw, 0.31],
        data.exhibitHeading,
        s.subhead,
        'navy',
        'exhibitHeading',
        {
          bold: true,
        },
      ),
    )
    const topY = gy + 0.38
    const bodyH = gh - 0.38

    if (layoutId === 'triptych-plates') {
      const gap = 0.32
      const count = data.plates.length
      const cw = (gw - gap * (count - 1)) / count
      const plateH = 2.42
      data.plates.forEach((pl, i) => {
        const ix = gx + i * (cw + gap)
        push(
          outlookPlate(
            [ix, topY, cw, plateH],
            i + 1,
            preview,
            pl.motif ?? MOTIFS[i % MOTIFS.length],
            i % 2 === 1,
            Boolean(pl.emphasis),
          ),
          box(
            `PlDot${i}`,
            [ix, topY + plateH + 0.22, 0.11, 0.11],
            pl.emphasis ? 'mint' : 'lavender',
          ),
          text(
            `PlCode${i}`,
            [ix + 0.2, topY + plateH + 0.15, cw - 0.2, 0.26],
            pl.code,
            10.5,
            'muted',
            `plates[${i}].code`,
          ),
          text(
            `PlTitle${i}`,
            [ix, topY + plateH + 0.44, cw, 0.6],
            pl.title,
            13,
            'navy',
            `plates[${i}].title`,
            {
              bold: true,
            },
          ),
          text(
            `PlMet${i}`,
            [ix, topY + plateH + 1.06, cw, 0.28],
            pl.metric,
            11.5,
            'cobalt',
            `plates[${i}].metric`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          hRule(`PlRule${i}`, ix, topY + plateH + 1.4, cw, 'rule', 0.75),
          text(
            `PlCap${i}`,
            [ix, topY + plateH + 1.52, cw, bodyH - plateH - 1.54],
            pl.caption,
            10.5,
            'slate',
            `plates[${i}].caption`,
          ),
        )
      })
    } else {
      // feature-split: large left editable plate + right stacked case analyses
      const leftW = 6.25
      const rightX = gx + leftW + 0.42
      const rightW = gw - leftW - 0.42
      const lead = data.plates[0]
      const leadPlateH = 3.16
      push(
        outlookPlate(
          [gx, topY, leftW, leadPlateH],
          1,
          preview,
          lead.motif ?? 'storage',
          false,
          true,
        ),
        box('PlDot0', [gx, topY + leadPlateH + 0.22, 0.11, 0.11], 'mint'),
        text(
          'PlCode0',
          [gx + 0.2, topY + leadPlateH + 0.15, leftW - 0.2, 0.26],
          lead.code,
          10.5,
          'muted',
          'plates[0].code',
        ),
        text(
          'PlTitle0',
          [gx, topY + leadPlateH + 0.44, leftW, 0.34],
          lead.title,
          14,
          'navy',
          'plates[0].title',
          {
            bold: true,
          },
        ),
        text(
          'PlMet0',
          [gx, topY + leadPlateH + 0.8, leftW, 0.28],
          lead.metric,
          12,
          'cobalt',
          'plates[0].metric',
          {
            bold: true,
            roleName: 'numeral',
          },
        ),
        text(
          'PlCap0',
          [gx, topY + leadPlateH + 1.12, leftW, 0.56],
          lead.caption,
          10.5,
          'slate',
          'plates[0].caption',
        ),
      )

      const rest = data.plates.slice(1)
      const stepH = bodyH / rest.length
      rest.forEach((pl, idx) => {
        const i = idx + 1
        const itemY = topY + idx * stepH
        const thumbW = 2.05
        const thumbH = Math.min(1.85, stepH - 0.24)
        if (idx > 0) push(hRule(`PlDiv${i}`, rightX, itemY - 0.12, rightW, 'rule', 0.75))
        push(
          outlookPlate(
            [rightX, itemY, thumbW, thumbH],
            i + 1,
            preview,
            pl.motif ?? MOTIFS[i % MOTIFS.length],
            true,
            Boolean(pl.emphasis),
          ),
          text(
            `PlCode${i}`,
            [rightX + thumbW + 0.24, itemY, rightW - thumbW - 0.24, 0.26],
            pl.code,
            10.5,
            'muted',
            `plates[${i}].code`,
          ),
          text(
            `PlTitle${i}`,
            [rightX + thumbW + 0.24, itemY + 0.27, rightW - thumbW - 0.24, 0.56],
            pl.title,
            12.5,
            'navy',
            `plates[${i}].title`,
            {
              bold: true,
            },
          ),
          text(
            `PlMet${i}`,
            [rightX + thumbW + 0.24, itemY + 0.85, rightW - thumbW - 0.24, 0.26],
            pl.metric,
            11,
            'cobalt',
            `plates[${i}].metric`,
            {
              bold: true,
              roleName: 'numeral',
            },
          ),
          text(
            `PlCap${i}`,
            [rightX + thumbW + 0.24, itemY + 1.14, rightW - thumbW - 0.24, stepH - 1.34],
            pl.caption,
            10.5,
            'slate',
            `plates[${i}].caption`,
          ),
        )
      })
    }
  }

  // =========================================================================
  // 12. RESOLUTION TABLE + EXECUTION GATE TIMELINE + TRIGGER (gates-bottom | gates-right)
  // =========================================================================
  else if (role === 'resolution') {
    addBodyChrome()
    const [tx, ty, tw, th] = regions.table
    const [cx, cy, cw, ch] = regions.cadence
    const [gx, gy, gw, gh] = regions.trigger

    const headerH = 0.42
    const colRatios = layoutId === 'gates-right' ? [0.3, 0.12, 0.12, 0.46] : [0.26, 0.11, 0.1, 0.53]
    const colWidths = colRatios.map((r) => tw * r)
    const cells = [
      data.headers,
      ...data.rows.map((r) => [`${r.segment} · ${r.stance}`, r.weight, r.change, r.rationale]),
      [data.total.label, data.total.weight, data.total.change, data.total.rationale],
    ]
    const cellStyles = {}
    data.rows.forEach((r, idx) => {
      const ri = idx + 1
      const tone = r.tone === 'positive' ? 'green' : r.tone === 'negative' ? 'red' : 'navy'
      cellStyles[`${ri}:0`] = { bold: true, color: 'navy' }
      cellStyles[`${ri}:1`] = { bold: true, color: 'navy', align: 'right' }
      cellStyles[`${ri}:2`] = { bold: true, color: tone, align: 'right' }
    })
    const totIdx = data.rows.length + 1
    cellStyles[`${totIdx}:0`] = { bold: true, color: 'navy' }
    cellStyles[`${totIdx}:1`] = { bold: true, color: 'navy', align: 'right' }
    cellStyles[`${totIdx}:2`] = { bold: true, color: 'navy', align: 'right' }

    push({
      kind: 'table',
      name: 'AllocTbl',
      frame: [tx, ty, tw, th],
      cells,
      colWidths,
      headerH,
      rightCols: [1, 2],
      heavyAboveRows: [totIdx],
      cellStyles,
    })

    if (layoutId === 'gates-bottom') {
      push(
        text(
          'CadHead',
          [cx, cy, cw, 0.31],
          data.cadenceHeading,
          s.subhead,
          'navy',
          'cadenceHeading',
          {
            bold: true,
          },
        ),
      )
      const trackY = cy + 0.98
      const startX = cx + 0.45
      const endX = cx + cw - 0.85
      push(
        hRule('CadTrack', startX, trackY, endX - startX, 'slate', 2.0),
        box('StartSq', [startX - 0.08, trackY - 0.08, 0.16, 0.16], 'navy'),
        text(
          'StartLbl',
          [cx, trackY + 0.14, 2.35, 0.48],
          data.startCaption,
          10.5,
          'slate',
          'startCaption',
        ),
      )
      data.gates.forEach((g, i) => {
        const px = startX + (endX - startX) * g.pos
        const prevX = i === 0 ? startX : startX + (endX - startX) * data.gates[i - 1].pos
        const stLeft = i === 0 ? cx + 2.48 : prevX + 0.16
        const stW = Math.max(1.8, px - stLeft - 0.12)
        push(
          richText(
            `GateTop${i}`,
            [px - 1.05, trackY - 0.64, 2.1, 0.5],
            [
              {
                align: 'center',
                runs: [{ text: g.title, sizePt: 10.5, color: 'navy', bold: true }],
              },
              {
                align: 'center',
                runs: [{ text: g.detail, sizePt: 10.5, color: 'slate', bold: false }],
              },
            ],
            [
              {
                path: `gates[${i}].title`,
                text: g.title,
                frame: [px - 1.05, trackY - 0.64, 2.1, 0.25],
                sizePt: 10.5,
                bold: true,
                color: 'navy',
              },
              {
                path: `gates[${i}].detail`,
                text: g.detail,
                frame: [px - 1.05, trackY - 0.39, 2.1, 0.25],
                sizePt: 10.5,
                color: 'slate',
              },
            ],
            { align: 'center' },
          ),
          box(`GateSq${i}`, [px - 0.11, trackY - 0.11, 0.22, 0.22], 'mint', {
            line: 'navy',
            lineWidthPt: 1.5,
          }),
          text(
            `StageLbl${i}`,
            [stLeft, trackY + 0.18, stW, 0.3],
            g.stageLabel,
            10.5,
            'slate',
            `gates[${i}].stageLabel`,
            {
              align: 'center',
            },
          ),
        )
      })
    } else {
      // gates-right: vertical execution gate ladder
      push(
        vRule('CadDiv', cx - 0.24, cy, ch, 'rule', 0.75),
        text(
          'CadHead',
          [cx, cy, cw, 0.31],
          data.cadenceHeading,
          s.subhead,
          'navy',
          'cadenceHeading',
          {
            bold: true,
          },
        ),
        hRule('CadTop', cx, cy + 0.35, cw, 'navy', 1.5),
      )
      const railX = cx + 0.16
      const topNodeY = cy + 0.64
      const botNodeY = cy + ch - 0.56
      push(
        vRule('CadTrack', railX, topNodeY, botNodeY - topNodeY, 'slate', 2.0),
        box('StartSq', [railX - 0.08, topNodeY - 0.08, 0.16, 0.16], 'navy'),
        text(
          'StartLbl',
          [railX + 0.28, topNodeY - 0.12, cw - 0.44, 0.52],
          data.startCaption,
          10.5,
          'slate',
          'startCaption',
        ),
      )
      data.gates.forEach((g, i) => {
        const gyNode = topNodeY + (botNodeY - topNodeY) * g.pos
        push(
          box(`GateSq${i}`, [railX - 0.11, gyNode - 0.11, 0.22, 0.22], 'mint', {
            line: 'navy',
            lineWidthPt: 1.5,
          }),
          text(
            `GateTit${i}`,
            [railX + 0.28, gyNode - 0.28, cw - 0.44, 0.26],
            g.title,
            11,
            'navy',
            `gates[${i}].title`,
            {
              bold: true,
            },
          ),
          text(
            `GateDet${i}`,
            [railX + 0.28, gyNode - 0.01, cw - 0.44, 0.26],
            g.detail,
            10.5,
            'cobalt',
            `gates[${i}].detail`,
            {
              bold: true,
            },
          ),
          text(
            `StageLbl${i}`,
            [railX + 0.28, gyNode + 0.25, cw - 0.44, 0.34],
            g.stageLabel,
            10.5,
            'slate',
            `gates[${i}].stageLabel`,
          ),
        )
      })
    }

    push(
      hRule('TrigRule', gx, gy, gw, 'navy', 1.5),
      box('TrigDot', [gx, gy + 0.18, 0.11, 0.11], 'mint'),
      text(
        'TrigTxt',
        [gx + 0.22, gy + 0.1, gw - 0.22, gh - 0.1],
        data.triggerText,
        11,
        'navy',
        'triggerText',
        {
          bold: true,
        },
      ),
    )
  } else {
    throw Error('Unsupported Mint Outlook role: ' + role)
  }

  return comps
}
