import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Lightweight editable architectural/infrastructure plates in the cerulean-note line-art language.
// Zero bundled bitmaps; when meta.photoMode is "placeholder", a transparent pictureFill rectangle
// (S<n>_Picture<k>_Fill_<ratio>x1) sits above the quiet ice-tint vector elevation so authors can
// apply Shape Fill -> Picture directly in PowerPoint. Ground/water bands use freeform polygons to
// avoid static card-imbalance false positives.
function ceruleanPlate(frame, idx, preview, motif = 'cold', mirror = false, emphasis = false) {
  let layers = []
  let strokes = []
  const mark = (u, v, w) =>
    emphasis ? [['FocusBar', 'cerulean', 'rectangle', u, v, w, 0.018]] : []

  if (motif === 'cover') {
    layers = [
      ['Sea', 'tint', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      ['Band', 'ceruleanDk', 'path', [0, 620], [580, 620], [580, 740], [0, 740]],
      ['TowerA', 'paper', 'rectangle', 0.14, 0.24, 0.26, 0.38],
      ['TowerB', 'paper', 'rectangle', 0.46, 0.34, 0.24, 0.28],
      ['Mast', 'navy', 'rectangle', 0.8, 0.14, 0.016, 0.6],
      ['Boom', 'navy', 'rectangle', 0.62, 0.22, 0.3, 0.014],
      ['Accent', 'cerulean', 'rectangle', 0.14, 0.24, 0.26, 0.022],
      ['Rule1', 'rule', 'rectangle', 0.18, 0.34, 0.18, 0.006],
      ['Rule2', 'rule', 'rectangle', 0.18, 0.42, 0.14, 0.006],
      ['Rule3', 'rule', 'rectangle', 0.5, 0.44, 0.16, 0.006],
    ]
    strokes = [
      ['TowerA', 'slateBar', 0.85],
      ['TowerB', 'slateBar', 0.85],
    ]
  } else if (motif === 'cold') {
    layers = [
      ['Ridge', 'tint', 'path', [0, 565], [280, 465, 640, 495, 1000, 575], [1000, 740], [0, 740]],
      ['Sun', 'paper', 'circle', 0.8, 0.26, 0.22],
      ['Ground', 'tint', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      ['Apron', 'rule', 'path', [0, 845], [340, 815, 680, 870, 1000, 830], [1000, 1000], [0, 1000]],
      ['Header', 'rule', 'rectangle', 0.09, 0.372, 0.82, 0.02],
      ['Riser1', 'rule', 'rectangle', 0.17, 0.392, 0.014, 0.048],
      ['Riser2', 'rule', 'rectangle', 0.385, 0.392, 0.014, 0.048],
      ['Riser3', 'rule', 'rectangle', 0.6, 0.392, 0.014, 0.048],
      ['Riser4', 'rule', 'rectangle', 0.815, 0.392, 0.014, 0.048],
      ['Bay1', 'paper', 'path', [90, 440], [265, 440], [265, 740], [90, 740]],
      ['Bay2', 'paper', 'path', [305, 440], [480, 440], [480, 740], [305, 740]],
      ['Bay3', 'paper', 'path', [520, 440], [695, 440], [695, 740], [520, 740]],
      ['Bay4', 'paper', 'path', [735, 440], [910, 440], [910, 740], [735, 740]],
      ['Vent1', 'ice', 'rectangle', 0.12, 0.54, 0.115, 0.046],
      ['Vent2', 'ice', 'rectangle', 0.335, 0.54, 0.115, 0.046],
      ['Vent3', 'ice', 'rectangle', 0.55, 0.54, 0.115, 0.046],
      ['Vent4', 'ice', 'rectangle', 0.765, 0.54, 0.115, 0.046],
      ['Plinth', 'ceruleanDk', 'rectangle', 0.09, 0.726, 0.82, 0.014],
      ...mark(0.09, 0.44, 0.175),
    ]
    strokes = [1, 2, 3, 4].map((n) => ['Bay' + n, 'slateBar', 0.85])
  } else if (motif === 'pier') {
    layers = [
      [
        'Headland',
        'tint',
        'path',
        [0, 575],
        [320, 480, 680, 460, 1000, 560],
        [1000, 740],
        [0, 740],
      ],
      ['Sun', 'paper', 'circle', 0.22, 0.26, 0.21],
      ['Water', 'tint', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      [
        'WaveSweep',
        'rule',
        'path',
        [0, 835],
        [300, 805, 660, 865, 1000, 825],
        [1000, 1000],
        [0, 1000],
      ],
      ['MastL', 'slateBar', 'rectangle', 0.695, 0.3, 0.015, 0.44],
      ['MastR', 'slateBar', 'rectangle', 0.845, 0.3, 0.015, 0.44],
      ['GantryStrut', 'rule', 'rectangle', 0.695, 0.47, 0.165, 0.018],
      ['GantryApex', 'slateBar', 'rectangle', 0.77, 0.175, 0.015, 0.125],
      ['StayL', 'slateBar', 'path', [777, 178], [568, 302], [580, 302], [777, 189]],
      ['StayR', 'slateBar', 'path', [777, 178], [906, 302], [894, 302], [777, 189]],
      ['Boom', 'slate', 'rectangle', 0.54, 0.3, 0.38, 0.024],
      ['Trolley', 'slate', 'rectangle', 0.568, 0.324, 0.036, 0.02],
      ['Depot', 'paper', 'rectangle', 0.08, 0.44, 0.35, 0.3],
      ['DepotCap', 'rule', 'rectangle', 0.08, 0.44, 0.35, 0.032],
      ['DepotBay1', 'ice', 'rectangle', 0.115, 0.55, 0.115, 0.18],
      ['DepotBay2', 'ice', 'rectangle', 0.28, 0.55, 0.115, 0.18],
      ['ReelBase', 'paper', 'rectangle', 0.47, 0.57, 0.16, 0.17],
      ['ReelTop', 'tint', 'rectangle', 0.47, 0.465, 0.16, 0.095],
      ['Quay', 'ceruleanDk', 'rectangle', 0.08, 0.726, 0.82, 0.014],
      ...mark(0.08, 0.44, 0.35),
    ]
    strokes = [
      ['Depot', 'slateBar', 0.85],
      ['ReelBase', 'slateBar', 0.85],
      ['ReelTop', 'slateBar', 0.85],
    ]
  } else {
    layers = [
      ['Coast', 'tint', 'path', [0, 580], [300, 485, 660, 465, 1000, 560], [1000, 740], [0, 740]],
      ['Sun', 'paper', 'circle', 0.54, 0.24, 0.21],
      ['Pad', 'tint', 'path', [0, 740], [1000, 740], [1000, 1000], [0, 1000]],
      [
        'YardSweep',
        'rule',
        'path',
        [0, 840],
        [320, 810, 680, 865, 1000, 825],
        [1000, 1000],
        [0, 1000],
      ],
      ['PortalL', 'slate', 'rectangle', 0.745, 0.26, 0.014, 0.48],
      ['PortalR', 'slate', 'rectangle', 0.875, 0.26, 0.014, 0.48],
      ['BusTop', 'slateBar', 'rectangle', 0.725, 0.31, 0.184, 0.016],
      ['BusMid', 'rule', 'rectangle', 0.745, 0.45, 0.144, 0.016],
      ['Ins1', 'cerulean', 'circle', 0.77, 0.302, 0.028],
      ['Ins2', 'cerulean', 'circle', 0.817, 0.302, 0.028],
      ['Ins3', 'cerulean', 'circle', 0.864, 0.302, 0.028],
      ['Sub1', 'paper', 'rectangle', 0.09, 0.44, 0.34, 0.3],
      ['Sub1Cap', 'rule', 'rectangle', 0.09, 0.44, 0.34, 0.032],
      ['Sub1Louv1', 'ice', 'rectangle', 0.13, 0.525, 0.26, 0.042],
      ['Sub1Louv2', 'ice', 'rectangle', 0.13, 0.605, 0.26, 0.042],
      ['Sub2', 'paper', 'rectangle', 0.47, 0.515, 0.22, 0.225],
      ['Sub2Core', 'tint', 'rectangle', 0.505, 0.57, 0.15, 0.105],
      ['Plinth', 'ceruleanDk', 'rectangle', 0.09, 0.726, 0.82, 0.014],
      ...mark(0.09, 0.44, 0.34),
    ]
    strokes = [
      ['Sub1', 'slateBar', 0.85],
      ['Sub2', 'slateBar', 0.85],
    ]
  }

  return {
    ...pictureSlot('plate' + idx, frame, 'ice', 'navy', layers, mirror, idx),
    strokes: [['Mat', 'rule', 0.75], ...strokes],
    kind: preview ? 'pictureFill' : 'art',
  }
}

const MOTIFS = ['cold', 'pier', 'grid']
const MARGIN_X = 0.6
const CONTENT_W = 12.133
const TOP_RULE_Y = 0.66
const FOOT_Y = 7.02

export function compose(design, role, regions, data, page, preview, layoutId) {
  const s = design.note.typeScale
  const comps = []
  const push = (...items) => comps.push(...items)

  const box = (name, frame, color, opts = {}) => ({
    kind: 'box',
    name,
    frame,
    color,
    ...opts,
  })

  const hRule = (name, x, y, w, color = 'rule', pt = design.note.rulePt) =>
    box(name, [x, y, w, pt / 72], color)

  const vRule = (name, x, y, h, color = 'rule', pt = design.note.rulePt) =>
    box(name, [x, y, pt / 72, h], color)

  const conn = (name, begin, end, color = 'cerulean', widthPt = 1.15, opts = {}) => ({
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
      padX = 0.14,
      padY = 0.06,
      shapeKind = 'rectangle',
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
    }
  }

  const runningText = `${data.runningHeader || 'CERULEAN NOTE | RESEARCH MEMO'} | ${page}`
  push(
    text(
      'Running',
      [MARGIN_X + 3.2, 0.4, CONTENT_W - 3.2, 0.26],
      runningText,
      s.meta,
      'slate',
      data.runningHeader ? 'runningHeader' : 'structural',
      {
        align: 'right',
        maxLines: 1,
      },
    ),
    hRule('TopRule', MARGIN_X, TOP_RULE_Y, CONTENT_W, 'rule', 0.75),
  )

  if (data.footnote) {
    push(
      text(
        'Foot',
        [MARGIN_X, FOOT_Y, CONTENT_W, 0.26],
        data.footnote,
        s.meta,
        'slate',
        'footnote',
        {
          maxLines: 1,
        },
      ),
    )
  }

  const addBodyHeader = () => {
    push(
      text('Title', [MARGIN_X, 0.74, CONTENT_W, 0.44], data.title, s.title, 'plum', 'title', {
        bold: true,
        roleName: 'display',
        maxLines: 1,
      }),
      text('Scope', [MARGIN_X, 1.2, CONTENT_W, 0.26], data.scope, s.body, 'slate', 'scope', {
        maxLines: 1,
      }),
    )
  }

  // =========================================================================
  // 1. COVER (memo-index | plate-right)
  // =========================================================================
  if (role === 'cover') {
    const [cx, cy, cw] = regions.copy
    const [ax, ay, aw, ah] = regions.agenda
    const [mx, my, mw, mh] = regions.metric

    if (layoutId === 'plate-right') {
      push(
        text('Eyebrow', [cx, cy, cw, 0.3], data.eyebrow, 11.5, 'plum', 'eyebrow', {
          bold: true,
          maxLines: 1,
        }),
        hRule('EyebrowBar', cx, cy + 0.35, 0.56, 'plum', 2.2),
        text('CoverTitle', [cx, cy + 0.56, cw, 1.18], data.title, 34, 'plum', 'title', {
          bold: true,
          roleName: 'display',
          maxLines: 2,
        }),
        text('CoverSub', [cx, cy + 1.8, cw, 0.62], data.subtitle, 13.5, 'navy', 'subtitle', {
          maxLines: 2,
        }),
        text('CoverWin', [cx, cy + 2.46, cw, 0.48], data.window, s.body, 'slate', 'window', {
          maxLines: 2,
        }),
        hRule('AgendaRule', ax, ay, aw, 'rule', 0.85),
      )
      const cols = Math.min(4, Math.ceil(data.agenda.length / 2))
      const stepW = aw / cols
      data.agenda.forEach((lbl, i) => {
        const col = i % cols
        const row = Math.floor(i / cols)
        const sx = ax + col * stepW
        const sy = ay + 0.16 + row * 0.36
        push(
          box(`AgDot${i}`, [sx, sy + 0.08, 0.09, 0.09], 'cerulean'),
          text(`AgTxt${i}`, [sx + 0.15, sy, stepW - 0.2, 0.26], lbl, 11, 'navy', `agenda[${i}]`, {
            bold: true,
            maxLines: 1,
          }),
        )
      })
      push(
        hRule('MetricRule', ax, ay + ah + 0.04, aw, 'rule', 0.85),
        text(
          'MetricLbl',
          [ax, ay + ah + 0.16, aw, 0.26],
          data.metricLabel,
          s.body,
          'slate',
          'metricLabel',
          {
            maxLines: 1,
          },
        ),
        text(
          'MetricVal',
          [ax, ay + ah + 0.42, 2.75, 0.58],
          data.metricValue,
          30,
          'cobalt',
          'metricValue',
          {
            bold: true,
            roleName: 'numeral',
            maxLines: 1,
          },
        ),
        text(
          'MetricUnit',
          [ax + 2.82, ay + ah + 0.52, aw - 2.82, 0.48],
          data.metricUnit,
          s.body,
          'slate',
          'metricUnit',
          {
            maxLines: 2,
          },
        ),
        hRule('MetaTop', ax, 6.22, aw, 'rule', 0.85),
        text('MetaLine', [ax, 6.34, aw, 0.48], data.metaLine, s.body, 'navy', 'metaLine', {
          maxLines: 2,
        }),
        ceruleanPlate([mx, my, mw, mh], 1, preview, 'cover', false, true),
      )
    } else {
      push(
        text('Eyebrow', [cx, cy + 0.06, cw, 0.3], data.eyebrow, 11.5, 'plum', 'eyebrow', {
          bold: true,
          maxLines: 1,
        }),
        hRule('EyebrowBar', cx, cy + 0.42, 0.56, 'plum', 2.2),
        text('CoverTitle', [cx, cy + 0.72, cw, 0.76], data.title, s.cover, 'plum', 'title', {
          bold: true,
          roleName: 'display',
          maxLines: 1,
        }),
        text('CoverSub', [cx, cy + 1.62, cw, 0.36], data.subtitle, 14, 'navy', 'subtitle', {
          maxLines: 1,
        }),
        text('CoverWin', [cx, cy + 2.08, cw, 0.28], data.window, s.body, 'slate', 'window', {
          maxLines: 1,
        }),
        hRule('AgendaRule', ax, ay, aw, 'rule', 0.85),
      )
      const stepW = aw / data.agenda.length
      data.agenda.forEach((lbl, i) => {
        const sx = ax + i * stepW
        push(
          box(`AgDot${i}`, [sx, ay + 0.29, 0.1, 0.1], 'cerulean'),
          text(
            `AgTxt${i}`,
            [sx + 0.16, ay + 0.21, stepW - 0.2, 0.28],
            lbl,
            11.5,
            'navy',
            `agenda[${i}]`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
        )
      })
      push(
        text('MetricLbl', [mx, my, 6.0, 0.26], data.metricLabel, s.body, 'slate', 'metricLabel', {
          maxLines: 1,
        }),
        text(
          'MetricVal',
          [mx, my + 0.3, 3.05, 0.62],
          data.metricValue,
          s.hero,
          'cobalt',
          'metricValue',
          {
            bold: true,
            roleName: 'numeral',
            maxLines: 1,
          },
        ),
        text(
          'MetricUnit',
          [mx + 3.12, my + 0.54, mw - 3.12, 0.28],
          data.metricUnit,
          s.body,
          'slate',
          'metricUnit',
          {
            maxLines: 1,
          },
        ),
        hRule('MetaTop', mx, my + 1.12, mw, 'rule', 0.85),
        text('MetaLine', [mx, my + 1.28, mw, 0.28], data.metaLine, s.body, 'navy', 'metaLine', {
          maxLines: 1,
        }),
        hRule('MetaBot', mx, my + 1.76, mw, 'rule', 0.85),
      )
    }
  }

  // =========================================================================
  // 2. SECTION OPENER (sidebar-right | open-split)
  // =========================================================================
  else if (role === 'section') {
    const [hx, hy, hw] = regions.hero
    const [qx, qy, qw, qh] = regions.questions
    const [sx, sy, sw, sh] = regions.sidebar

    const secTitlePt = layoutId === 'open-split' ? 27 : s.sectionTitle
    const secTitleH = layoutId === 'open-split' ? 1.48 : 1.14
    push(
      hRule('SecBar', hx, hy, 0.72, 'rule', 2.0),
      text(
        'SecNum',
        [hx, hy + 0.18, 2.2, 1.06],
        data.sectionNumber,
        s.sectionNum,
        'plum',
        'sectionNumber',
        {
          bold: true,
          roleName: 'display',
          maxLines: 1,
        },
      ),
      text('SecTitle', [hx, hy + 1.32, hw, secTitleH], data.title, secTitlePt, 'plum', 'title', {
        bold: true,
        roleName: 'display',
        maxLines: layoutId === 'open-split' ? 3 : 2,
      }),
      text(
        'SecDesc',
        [hx, hy + 1.38 + secTitleH, hw, layoutId === 'open-split' ? 1.02 : 0.72],
        data.summary,
        12,
        'navy',
        'summary',
        {
          maxLines: 3,
        },
      ),
    )

    push(
      hRule('SecQRule', qx, qy, qw, 'rule', 0.85),
      text(
        'SecQLbl',
        [qx, qy + 0.14, qw, 0.26],
        data.questionsHeading,
        s.label,
        'plumSub',
        'questionsHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    const qStep = Math.min(0.68, (qh - 0.5) / data.questions.length)
    data.questions.forEach((q, i) => {
      const y = qy + 0.5 + i * qStep
      push(
        text(`SecQTag${i}`, [qx, y, 0.46, 0.28], q.tag, 11, 'ceruleanText', `questions[${i}].tag`, {
          bold: true,
          maxLines: 1,
        }),
        text(
          `SecQTxt${i}`,
          [qx + 0.54, y, qw - 0.54, qStep - 0.08],
          q.text,
          11,
          'navy',
          `questions[${i}].text`,
          {
            maxLines: 2,
          },
        ),
      )
    })

    if (layoutId === 'sidebar-right') {
      push(
        box('SideBg', [sx, sy, sw, sh], 'navy'),
        hRule('SideAccent', sx + 0.34, sy + 0.36, 0.55, 'cerulean', 2.4),
        text(
          'SideHdr',
          [sx + 0.34, sy + 0.54, sw - 0.68, 0.28],
          data.sidebarHeading,
          11,
          'ice',
          'sidebarHeading',
          {
            bold: true,
            maxLines: 1,
          },
        ),
      )
      const nStep = (sh - 1.1) / data.scopeNotes.length
      data.scopeNotes.forEach((note, i) => {
        const ny = sy + 1.02 + i * nStep
        push(
          hRule(`SideR${i}`, sx + 0.34, ny - 0.08, sw - 0.68, 'ceruleanDk', 0.75),
          text(
            `SideK${i}`,
            [sx + 0.34, ny, sw - 0.68, 0.26],
            note.label,
            s.body,
            'ice',
            `scopeNotes[${i}].label`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `SideV${i}`,
            [sx + 0.34, ny + 0.28, sw - 0.68, nStep - 0.4],
            note.detail,
            s.body,
            'paper',
            `scopeNotes[${i}].detail`,
            {
              maxLines: 3,
            },
          ),
        )
      })
    } else {
      push(
        hRule('SideTop', sx, sy, sw, 'cerulean', 1.2),
        text(
          'SideHdr',
          [sx, sy + 0.14, sw, 0.26],
          data.sidebarHeading,
          s.label,
          'plumSub',
          'sidebarHeading',
          {
            bold: true,
            maxLines: 1,
          },
        ),
      )
      const cols = 2
      const cw = (sw - 0.32) / cols
      data.scopeNotes.forEach((note, i) => {
        const col = i % cols
        const row = Math.floor(i / cols)
        const nx = sx + col * (cw + 0.32)
        const ny = sy + 0.48 + row * 1.08
        push(
          text(
            `SideK${i}`,
            [nx, ny, cw, 0.26],
            note.label,
            s.body,
            'ceruleanText',
            `scopeNotes[${i}].label`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `SideV${i}`,
            [nx, ny + 0.27, cw, 0.72],
            note.detail,
            s.body,
            'navy',
            `scopeNotes[${i}].detail`,
            {
              maxLines: 3,
            },
          ),
        )
      })
    }
  }

  // =========================================================================
  // 3. CORE THESIS (evidence-left | evidence-right)
  // =========================================================================
  else if (role === 'thesis') {
    addBodyHeader()
    const [ex, ey, ew] = regions.evidence
    const [tx, ty, tw] = regions.theses

    // Exhibit 01: Native Column Chart
    push(
      text('Ex1Lbl', [ex, ey, ew, 0.26], data.chart.heading, s.label, 'plumSub', 'chart.heading', {
        bold: true,
        maxLines: 1,
      }),
      {
        kind: 'chart',
        chartKind: 'column',
        name: 'Ex1Chart',
        frame: [ex, ey + 0.28, ew, 1.46],
        data: {
          categories: data.chart.categories,
          series: [{ name: data.chart.seriesName, values: data.chart.values }],
        },
        seriesColors: ['cerulean'],
        gapWidth: 110,
      },
    )

    // Exhibit 02: Payback vs Hurdle horizontal bars
    const pbTop = ey + 1.88
    push(
      text(
        'Ex2Lbl',
        [ex, pbTop, ew, 0.26],
        data.paybackHeading,
        s.label,
        'plumSub',
        'paybackHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    const pbMax = Math.max(...data.paybackBars.map((b) => b.value))
    const barX = ex + 1.48
    const barMaxW = ew - 2.3
    data.paybackBars.forEach((row, i) => {
      const ry = pbTop + 0.3 + i * 0.36
      const bw = Math.max(0.18, (row.value / pbMax) * barMaxW)
      push(
        text(
          `Ex2L${i}`,
          [ex, ry, 1.42, 0.28],
          row.label,
          s.body,
          'navy',
          `paybackBars[${i}].label`,
          {
            verticalAnchor: 'middle',
            maxLines: 1,
          },
        ),
        box(`Ex2B${i}`, [barX, ry + 0.04, bw, 0.2], row.highlight ? 'cerulean' : 'slateBar'),
        text(
          `Ex2V${i}`,
          [barX + bw + 0.08, ry, 0.72, 0.28],
          row.valueText,
          s.body,
          'navy',
          `paybackBars[${i}].valueText`,
          {
            bold: true,
            verticalAnchor: 'middle',
            maxLines: 1,
          },
        ),
      )
    })

    // Exhibit 03: Margin horizontal bars
    const mgTop = pbTop + 0.3 + data.paybackBars.length * 0.36 + 0.16
    push(
      text(
        'Ex3Lbl',
        [ex, mgTop, ew, 0.26],
        data.marginHeading,
        s.label,
        'plumSub',
        'marginHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    const mgMax = Math.max(...data.marginBars.map((b) => b.value)) * 1.12
    data.marginBars.forEach((row, i) => {
      const ry = mgTop + 0.3 + i * 0.35
      const bw = Math.max(0.18, (row.value / mgMax) * barMaxW)
      push(
        text(
          `Ex3L${i}`,
          [ex, ry, 1.42, 0.28],
          row.label,
          s.body,
          'navy',
          `marginBars[${i}].label`,
          {
            verticalAnchor: 'middle',
            maxLines: 1,
          },
        ),
        box(`Ex3B${i}`, [barX, ry + 0.04, bw, 0.2], row.highlight ? 'cerulean' : 'slateBar'),
        text(
          `Ex3V${i}`,
          [barX + bw + 0.08, ry, 0.72, 0.28],
          row.valueText,
          s.body,
          'navy',
          `marginBars[${i}].valueText`,
          {
            bold: true,
            verticalAnchor: 'middle',
            maxLines: 1,
          },
        ),
      )
    })

    // Numbered Theses 1 / 2 / 3
    const thStep = data.theses.length === 2 ? 1.85 : 1.42
    data.theses.forEach((th, i) => {
      const y = ty + 0.08 + i * thStep
      push(
        hRule(`ThR${i}`, tx, y, 0.36, 'rule', 1.8),
        text(
          `ThN${i}`,
          [tx, y + 0.1, 0.56, 0.58],
          th.number,
          s.kpi,
          'plum',
          `theses[${i}].number`,
          {
            roleName: 'numeral',
            maxLines: 1,
          },
        ),
        text(
          `ThH${i}`,
          [tx + 0.66, y + 0.06, tw - 0.66, 0.3],
          th.heading,
          12.5,
          'plum',
          `theses[${i}].heading`,
          {
            bold: true,
            maxLines: 1,
          },
        ),
        text(
          `ThB${i}`,
          [tx + 0.66, y + 0.4, tw - 0.66, thStep - 0.5],
          th.body,
          s.body,
          'navy',
          `theses[${i}].body`,
          {
            maxLines: 3,
          },
        ),
      )
    })

    push(
      text('ThVerdict', [tx, ty + 4.5, tw, 0.72], data.verdict, 12.5, 'plum', 'verdict', {
        bold: true,
        maxLines: 2,
      }),
    )
  }

  // =========================================================================
  // 4. VALUE POOL MATRIX + INLINE PROPORTIONAL BARS (bars-inline | summary-rail)
  // =========================================================================
  else if (role === 'matrix') {
    addBodyHeader()
    const [tx, ty, tw, th] = regions.table
    const [totX, totY, totW, totH] = regions.total
    const [sx, sy, sw, sh] = regions.synthesis

    push(
      text(
        'Ex4Lbl',
        [tx, ty, tw, 0.26],
        data.exhibitHeading,
        s.label,
        'plumSub',
        'exhibitHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )

    const tblY = ty + 0.3
    const tblH = th - 0.3
    const headerH = 0.5
    const colRatios =
      layoutId === 'summary-rail'
        ? [0.22, 0.13, 0.1, 0.11, 0.12, 0.32]
        : [0.2, 0.13, 0.09, 0.11, 0.13, 0.34]
    const colWidths = colRatios.map((r) => Number((tw * r).toFixed(3)))
    const cells = [
      data.headers,
      ...data.rows.map((r) => [r.segment, r.col1, r.col2, r.col3, r.col4, r.barLabel]),
    ]
    const cellStyles = {}
    data.rows.forEach((r, idx) => {
      const ri = idx + 1
      if (r.highlight) {
        cellStyles[`${ri}:2`] = { bold: true, color: 'plum' }
        cellStyles[`${ri}:5`] = { bold: true, color: 'navy', align: 'left' }
      } else {
        cellStyles[`${ri}:5`] = { color: 'navy', align: 'left' }
      }
    })
    push({
      kind: 'table',
      name: 'Ex4Tbl',
      frame: [tx, tblY, tw, tblH],
      cells,
      colWidths,
      headerH,
      rightCols: [1, 2, 3, 4],
      boldCols: [0],
      cellStyles,
    })

    // Aligned inline proportional bars inside rightmost track
    const barTrackX = tx + colWidths.slice(0, 5).reduce((a, b) => a + b, 0) + 0.68
    const barMaxW = Math.max(1.2, colWidths[5] - 0.88)
    const bodyH = (tblH - headerH) / data.rows.length
    data.rows.forEach((r, i) => {
      const bw = Math.max(0.08, (r.barValue / data.barMax) * barMaxW)
      const cy = tblY + headerH + i * bodyH + bodyH / 2 - 0.08
      push(box(`Ex4Bar${i}`, [barTrackX, cy, bw, 0.16], r.highlight ? 'cerulean' : 'slateBar'))
    })

    push(
      shapeText(
        'Ex4Total',
        [totX, totY, totW, totH],
        data.totalSummary,
        11,
        'navy',
        'ice',
        'totalSummary',
        {
          bold: true,
          align: 'left',
          padX: 0.14,
          maxLines: 1,
        },
      ),
    )

    if (layoutId === 'summary-rail') {
      push(
        hRule('SynthRule', sx, sy + 0.3, sw, 'plum', 1.5),
        text('SynthLbl', [sx, sy, sw, 0.26], 'SYNTHESIS', s.label, 'plumSub', 'structural', {
          bold: true,
          maxLines: 1,
        }),
        text('Ex4Synth', [sx, sy + 0.48, sw, sh - 0.6], data.synthesis, 13, 'plum', 'synthesis', {
          maxLines: 8,
        }),
      )
    } else {
      push(
        text('Ex4Synth', [sx, sy, sw, sh], data.synthesis, 13, 'plum', 'synthesis', {
          maxLines: 2,
        }),
      )
    }
  }

  // =========================================================================
  // 5. WATERFALL BRIDGE + SCENARIO CHART (side-by-side | bridge-wide)
  // =========================================================================
  else if (role === 'bridge') {
    addBodyHeader()
    const [wx, wy, ww, wh] = regions.waterfall
    const [sx, sy, sw, sh] = regions.scenarios
    const [ax, ay, aw, ah] = regions.assumptions
    const [bx, by, bw, bh] = regions.boundary

    // Waterfall Bridge (reconciled data-derived native shapes)
    push(
      text(
        'Ex5Lbl',
        [wx, wy, ww, 0.26],
        data.waterfall.heading,
        s.label,
        'plumSub',
        'waterfall.heading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    const wfX = wx + 0.54
    const wfY = wy + 0.38
    const wfW = ww - 0.62
    const wfH = wh - 0.86

    // Compute running waterfall bars
    let running = 0
    const bars = data.waterfall.items.map((it, idx) => {
      let top, bot
      if (idx === 0) {
        top = it.value
        bot = 0
        running = it.value
      } else if (it.kind === 'total') {
        top = Math.max(0, it.value)
        bot = Math.min(0, it.value)
        running = it.value
      } else {
        const prev = running
        running += it.value
        top = Math.max(prev, running)
        bot = Math.min(prev, running)
      }
      return { ...it, top, bot, endLevel: running }
    })
    const maxV = Math.max(...bars.map((b) => b.top)) * 1.12
    const minV = Math.min(0, ...bars.map((b) => b.bot))
    const span = Math.max(1, maxV - minV)
    const yFor = (v) => wfY + wfH - ((v - minV) / span) * wfH
    const step = span / 4
    for (let ti = 0; ti <= 4; ti++) {
      const tv = Math.round(minV + step * ti)
      const ty = yFor(tv)
      push(
        hRule(`WfG${ti}`, wfX, ty, wfW, 'rule', tv === 0 ? 1.0 : 0.5),
        text(
          `WfY${ti}`,
          [wx - 0.02, ty - 0.13, 0.52, 0.26],
          tv.toLocaleString(),
          s.body,
          'slate',
          'derived',
          {
            align: 'right',
            verticalAnchor: 'middle',
            maxLines: 1,
          },
        ),
      )
    }

    const slotW = wfW / bars.length
    const barW = slotW * 0.58
    bars.forEach((it, i) => {
      const bxPos = wfX + i * slotW + (slotW - barW) / 2
      const yTop = yFor(it.top)
      const yBot = yFor(it.bot)
      const hBar = Math.max(0.08, yBot - yTop)
      const fill = it.kind === 'total' ? 'ceruleanDk' : it.value < 0 ? 'navy' : 'cerulean'
      const valStr = it.value.toLocaleString()
      if (hBar >= 0.36 && barW >= 0.68 && fill !== 'cerulean') {
        push(
          shapeText(
            `WfB${i}`,
            [bxPos, yTop, barW, hBar],
            valStr,
            s.body,
            'paper',
            fill,
            'derived',
            {
              bold: true,
              align: 'center',
              padX: 0.02,
              padY: 0.02,
              maxLines: 1,
            },
          ),
        )
      } else {
        push(
          box(`WfB${i}`, [bxPos, yTop, barW, hBar], fill),
          text(
            `WfV${i}`,
            [bxPos - 0.14, Math.max(wfY - 0.22, yTop - 0.27), barW + 0.28, 0.25],
            valStr,
            s.body,
            'navy',
            'derived',
            {
              bold: true,
              align: 'center',
              maxLines: 1,
            },
          ),
        )
      }
      if (i < bars.length - 1) {
        const connY = yFor(it.endLevel)
        const nextBx = wfX + (i + 1) * slotW + (slotW - barW) / 2
        push(hRule(`WfC${i}`, bxPos + barW, connY, nextBx - (bxPos + barW), 'slate', 0.75))
      }
      push(
        text(
          `WfXL${i}`,
          [wfX + i * slotW, wfY + wfH + 0.08, slotW, 0.3],
          it.label,
          s.body,
          'navy',
          `waterfall.items[${i}].label`,
          {
            align: 'center',
            maxLines: 1,
          },
        ),
      )
    })

    // Scenarios Native Column Chart
    push(
      text(
        'Ex6Lbl',
        [sx, sy, sw, 0.26],
        data.scenarios.heading,
        s.label,
        'plumSub',
        'scenarios.heading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
      {
        kind: 'chart',
        chartKind: 'column',
        name: 'Ex6Chart',
        frame: [sx, sy + 0.28, sw, sh - 0.64],
        data: {
          categories: data.scenarios.items.map((it) => it.label),
          series: [
            { name: data.scenarios.seriesName, values: data.scenarios.items.map((it) => it.value) },
          ],
        },
        seriesColors: ['cerulean'],
        gapWidth: 95,
      },
      text(
        'Ex6Note',
        [sx, sy + sh - 0.3, sw, 0.28],
        data.scenarios.hurdleNote,
        s.body,
        'plum',
        'scenarios.hurdleNote',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )

    // Crisp Bordered Assumptions & Boundary boxes
    push(
      shapeText(
        'AssumpBox',
        [ax, ay, aw, ah],
        data.assumptions,
        s.body,
        'navy',
        'paper',
        'assumptions',
        {
          align: 'left',
          line: 'cerulean',
          lineWidthPt: 1.1,
          padX: 0.16,
          padY: 0.1,
        },
      ),
      shapeText('BoundBox', [bx, by, bw, bh], data.boundary, s.body, 'navy', 'paper', 'boundary', {
        align: 'left',
        line: 'navy',
        lineWidthPt: 1.1,
        padX: 0.16,
        padY: 0.1,
      }),
    )
  }

  // =========================================================================
  // 6. POSITIONING SCATTER + 4-METRIC EVIDENCE STRIP (scatter-top | scatter-left)
  // =========================================================================
  else if (role === 'positioning') {
    addBodyHeader()
    const [sx, sy, sw, sh] = regions.scatter
    const [stX, stY, stW, stH] = regions.strip
    const [tkX, tkY, tkW, tkH] = regions.takeaway

    push(
      text(
        'Ex7Lbl',
        [sx, sy, sw, 0.26],
        data.scatterHeading,
        s.label,
        'plumSub',
        'scatterHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )

    const isTop = layoutId === 'scatter-top'
    const px = sx + 0.56
    const py = sy + 0.44
    const pw = isTop ? sw - 3.65 : sw - 0.72
    const ph = isTop ? sh - 0.84 : sh - 1.64
    const { xMin, xMax, thresholdX, yMin, yMax, thresholdY, xSuffix, ySuffix } = data.axis
    const mapX = (v) => px + ((v - xMin) / (xMax - xMin)) * pw
    const mapY = (v) => py + ph - ((v - yMin) / (yMax - yMin)) * ph
    const qx = mapX(thresholdX)
    const qy = mapY(thresholdY)

    push(box('ScQuad', [qx, py, px + pw - qx, qy - py], 'ice'))
    for (let i = 0; i <= 3; i++) {
      const yv = yMin + ((yMax - yMin) * i) / 3
      const gy = mapY(yv)
      const yTxt = (Number.isInteger(yv) ? String(yv) : yv.toFixed(1)) + (ySuffix || '')
      push(
        hRule(`ScHG${i}`, px, gy, pw, 'rule', i === 0 ? 0.9 : 0.5),
        text(`ScYL${i}`, [sx, gy - 0.12, 0.48, 0.25], yTxt, s.body, 'slate', 'derived', {
          align: 'right',
          verticalAnchor: 'middle',
          maxLines: 1,
        }),
      )
    }
    for (let i = 0; i <= 4; i++) {
      const xv = xMin + ((xMax - xMin) * i) / 4
      const gx = mapX(xv)
      const xTxt = (Number.isInteger(xv) ? String(xv) : xv.toFixed(1)) + (xSuffix || '')
      push(
        text(
          `ScXL${i}`,
          [gx - 0.22 + (i === 0 ? 0.14 : 0), py + ph + 0.1, 0.52, 0.25],
          xTxt,
          s.body,
          'slate',
          'derived',
          {
            align: 'center',
            maxLines: 1,
          },
        ),
      )
    }
    const qNoteH = isTop ? 0.25 : 0.48
    push(
      conn('ScThV', [qx, py], [qx, py + ph], 'cerulean', 1.2, { dash: 'dash' }),
      conn('ScThH', [px, qy], [px + pw, qy], 'cerulean', 1.2, { dash: 'dash' }),
      text(
        'ScQNote',
        [
          Math.max(qx + 0.06, px + pw - 2.38),
          qy - qNoteH - 0.03,
          Math.min(2.34, px + pw - qx - 0.08),
          qNoteH,
        ],
        data.quadrantLabel,
        s.body,
        'plum',
        'quadrantLabel',
        {
          bold: true,
          align: 'right',
          maxLines: isTop ? 1 : 2,
        },
      ),
    )

    data.entities.forEach((pt, i) => {
      const cx = mapX(pt.x)
      const cy = mapY(pt.y)
      const d = pt.highlight ? 0.21 : 0.17
      const lblW = isTop ? 1.24 : 1.02
      const putLeft = cx + lblW + 0.16 > px + pw
      const lblX = putLeft ? Math.max(px + 0.04, cx - lblW - 0.14) : cx + 0.15
      const lblY = cy - 0.12
      const valFmt = Number.isInteger(pt.y) ? String(pt.y) : pt.y.toFixed(1)
      push(
        box(`ScPt${i}`, [cx - d / 2, cy - d / 2, d, d], pt.highlight ? 'cerulean' : 'slateBar', {
          shapeKind: 'oval',
        }),
        text(
          `ScPtL${i}`,
          [lblX, lblY, lblW, 0.25],
          `${pt.id} · ${valFmt}${ySuffix || ''}`,
          s.body,
          'navy',
          `entities[${i}].id`,
          {
            bold: Boolean(pt.highlight),
            align: putLeft ? 'right' : 'left',
            maxLines: 1,
          },
        ),
      )
    })

    // Legend (right rail in scatter-top; bottom strip in scatter-left)
    const lgItems = data.entities.filter((e) => e.legend)
    if (isTop) {
      const lgX = px + pw + 0.42
      const lgW = sx + sw - lgX
      lgItems.forEach((e, i) => {
        const ly = py + 0.14 + i * 0.4
        push(
          box(`LgD${i}`, [lgX, ly + 0.06, 0.14, 0.14], e.highlight ? 'cerulean' : 'slateBar', {
            shapeKind: 'oval',
          }),
          text(
            `LgT${i}`,
            [lgX + 0.22, ly, lgW - 0.22, 0.26],
            e.legend,
            s.body,
            'navy',
            `entities[${data.entities.indexOf(e)}].legend`,
            {
              bold: i === 0,
              maxLines: 1,
            },
          ),
        )
      })
      const thY = py + 0.14 + lgItems.length * 0.4 + 0.1
      push(
        conn('LgTh', [lgX, thY + 0.12], [lgX + 0.34, thY + 0.12], 'cerulean', 1.2, {
          dash: 'dash',
        }),
        text(
          'LgThT',
          [lgX + 0.42, thY, lgW - 0.42, 0.26],
          data.thresholdLegend,
          s.body,
          'slate',
          'thresholdLegend',
          {
            maxLines: 1,
          },
        ),
      )
    } else {
      const lgY = py + ph + 0.38
      lgItems.forEach((e, i) => {
        const col = i % 2
        const row = Math.floor(i / 2)
        const lx = sx + col * (sw / 2)
        const ly = lgY + row * 0.28
        push(
          box(`LgD${i}`, [lx, ly + 0.06, 0.12, 0.12], e.highlight ? 'cerulean' : 'slateBar', {
            shapeKind: 'oval',
          }),
          text(
            `LgT${i}`,
            [lx + 0.18, ly, sw / 2 - 0.24, 0.25],
            e.legend,
            s.body,
            'navy',
            `entities[${data.entities.indexOf(e)}].legend`,
            {
              bold: i === 0,
              maxLines: 1,
            },
          ),
        )
      })
      push(
        text(
          'LgThT',
          [sx, lgY + 0.58, sw, 0.25],
          data.thresholdLegend,
          s.body,
          'slate',
          'thresholdLegend',
          {
            maxLines: 1,
          },
        ),
      )
    }

    // 4-Metric Evidence Strip (4-across in scatter-top; 2x2 grid in scatter-left)
    push(
      text(
        'Ex8Lbl',
        [stX, stY, stW, isTop ? 0.26 : 0.48],
        data.stripHeading,
        s.label,
        'plumSub',
        'stripHeading',
        {
          bold: true,
          maxLines: isTop ? 1 : 2,
        },
      ),
    )
    const nEnt = data.entities.length
    if (isTop) {
      const colW = (stW - 0.66) / 4
      data.metrics.forEach((st, ci) => {
        const cx = stX + ci * (colW + 0.22)
        if (ci > 0) push(vRule(`StSep${ci}`, cx - 0.11, stY + 0.32, stH - 0.4, 'rule', 0.65))
        push(
          text(
            `StT${ci}`,
            [cx, stY + 0.32, colW, 0.26],
            st.title,
            s.body,
            'navy',
            `metrics[${ci}].title`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
        )
        const baseY = stY + stH - 0.32
        const maxH = 0.72
        const bw = 0.27
        const gap = (colW - nEnt * bw) / (nEnt + 1)
        data.entities.forEach((ent, bi) => {
          const v = st.values[bi]
          const bh = Math.max(0.12, (v / st.max) * maxH)
          const bxPos = cx + gap + bi * (bw + gap)
          push(
            box(`StB${ci}_${bi}`, [bxPos, baseY - bh, bw, bh], ent.highlight ? 'cerulean' : 'rule'),
            text(
              `StV${ci}_${bi}`,
              [bxPos - 0.11, baseY - bh - 0.25, bw + 0.22, 0.25],
              Number.isInteger(v) ? String(v) : v.toFixed(1),
              s.body,
              'navy',
              'derived',
              {
                bold: Boolean(ent.highlight),
                align: 'center',
                maxLines: 1,
              },
            ),
            text(
              `StX${ci}_${bi}`,
              [bxPos - 0.05, baseY + 0.03, bw + 0.1, 0.25],
              ent.id,
              s.body,
              'slate',
              'derived',
              {
                align: 'center',
                maxLines: 1,
              },
            ),
          )
        })
      })
    } else {
      const colW = (stW - 0.34) / 2
      const rowH = (stH - 0.68) / 2
      data.metrics.forEach((st, ci) => {
        const col = ci % 2
        const row = Math.floor(ci / 2)
        const cx = stX + col * (colW + 0.34)
        const cy = stY + 0.56 + row * (rowH + 0.12)
        push(
          hRule(`StTop${ci}`, cx, cy, colW, 'rule', 0.75),
          text(
            `StT${ci}`,
            [cx, cy + 0.08, colW, 0.26],
            st.title,
            s.body,
            'navy',
            `metrics[${ci}].title`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
        )
        const baseY = cy + rowH - 0.34
        const maxH = rowH - 1.05
        const bw = 0.26
        const gap = (colW - nEnt * bw) / (nEnt + 1)
        data.entities.forEach((ent, bi) => {
          const v = st.values[bi]
          const bh = Math.max(0.14, (v / st.max) * maxH)
          const bxPos = cx + gap + bi * (bw + gap)
          push(
            box(`StB${ci}_${bi}`, [bxPos, baseY - bh, bw, bh], ent.highlight ? 'cerulean' : 'rule'),
            text(
              `StV${ci}_${bi}`,
              [bxPos - 0.11, baseY - bh - 0.25, bw + 0.22, 0.25],
              Number.isInteger(v) ? String(v) : v.toFixed(1),
              s.body,
              'navy',
              'derived',
              {
                bold: Boolean(ent.highlight),
                align: 'center',
                maxLines: 1,
              },
            ),
            text(
              `StX${ci}_${bi}`,
              [bxPos - 0.05, baseY + 0.03, bw + 0.1, 0.25],
              ent.id,
              s.body,
              'slate',
              'derived',
              {
                align: 'center',
                maxLines: 1,
              },
            ),
          )
        })
      })
    }

    push(
      text('Ex8Take', [tkX, tkY, tkW, tkH], data.takeaway, 12, 'plum', 'takeaway', {
        maxLines: isTop ? 1 : 2,
      }),
    )
  }

  // =========================================================================
  // 7. CATALYST TIMELINE (timeline-horizontal | timeline-rail)
  // =========================================================================
  else if (role === 'catalyst') {
    addBodyHeader()
    const [tx, ty, tw, th] = regions.timeline
    const [sqX, sqY, sqW, sqH] = regions.sequence
    const [prX, prY, prW, prH] = regions.precondition

    push(
      text(
        'Ex9Lbl',
        [tx, ty, tw, 0.26],
        data.exhibitHeading,
        s.label,
        'plumSub',
        'exhibitHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )

    if (layoutId === 'timeline-horizontal') {
      const axisY = ty + 1.62
      push(hRule('CatAxis', tx + 0.38, axisY, tw - 0.76, 'rule', 1.25))
      const n = data.catalysts.length
      const cW = (tw - 0.24 * (n - 1)) / n
      data.catalysts.forEach((cat, i) => {
        const cx = tx + i * (cW + 0.24)
        const midX = cx + cW / 2
        push(
          text(
            `CatQ${i}`,
            [cx, ty + 0.4, cW, 0.26],
            cat.quarter,
            11,
            'navy',
            `catalysts[${i}].quarter`,
            {
              bold: true,
              align: 'center',
              maxLines: 1,
            },
          ),
          text(
            `CatT${i}`,
            [cx, ty + 0.7, cW, 0.34],
            cat.title,
            13.5,
            'navy',
            `catalysts[${i}].title`,
            {
              bold: true,
              align: 'center',
              maxLines: 1,
            },
          ),
          text(
            `CatSub${i}`,
            [cx, ty + 1.06, cW, 0.26],
            cat.tag,
            s.body,
            'ceruleanText',
            `catalysts[${i}].tag`,
            {
              bold: true,
              align: 'center',
              maxLines: 1,
            },
          ),
          box(`CatDia${i}`, [midX - 0.11, axisY - 0.11, 0.22, 0.22], 'cerulean', {
            shapeKind: 'diamond',
          }),
          text(
            `CatD${i}`,
            [cx + 0.08, axisY + 0.26, cW - 0.16, 0.7],
            cat.description,
            s.body,
            'navy',
            `catalysts[${i}].description`,
            {
              align: 'center',
              maxLines: 3,
            },
          ),
          text(
            `CatML${i}`,
            [cx, axisY + 1.0, cW, 0.26],
            cat.metricLabel,
            s.body,
            'slate',
            `catalysts[${i}].metricLabel`,
            {
              align: 'center',
              maxLines: 1,
            },
          ),
          text(
            `CatB${i}`,
            [cx + 0.12, axisY + 1.3, cW / 2 - 0.32, 0.34],
            cat.before,
            13.5,
            'navy',
            `catalysts[${i}].before`,
            {
              align: 'right',
              maxLines: 1,
            },
          ),
          text(
            `CatArr${i}`,
            [midX - 0.18, axisY + 1.31, 0.36, 0.3],
            '→',
            12.5,
            'slate',
            'structural',
            {
              align: 'center',
              maxLines: 1,
            },
          ),
          text(
            `CatA${i}`,
            [midX + 0.2, axisY + 1.3, cW / 2 - 0.32, 0.34],
            cat.after,
            14,
            'plum',
            `catalysts[${i}].after`,
            {
              bold: true,
              align: 'left',
              maxLines: 1,
            },
          ),
        )
      })
    } else {
      const axisX = tx + 1.38
      const startY = ty + 0.44
      const rowH = (th - 0.56) / data.catalysts.length
      push(vRule('CatAxisV', axisX, startY + 0.22, th - 0.96, 'rule', 1.25))
      data.catalysts.forEach((cat, i) => {
        const ry = startY + i * rowH
        push(
          text(
            `CatQ${i}`,
            [tx, ry + 0.06, 1.12, 0.28],
            cat.quarter,
            11,
            'navy',
            `catalysts[${i}].quarter`,
            {
              bold: true,
              align: 'right',
              maxLines: 1,
            },
          ),
          text(
            `CatSub${i}`,
            [tx, ry + 0.36, 1.12, 0.48],
            cat.tag,
            s.body,
            'ceruleanText',
            `catalysts[${i}].tag`,
            {
              bold: true,
              align: 'right',
              maxLines: 2,
            },
          ),
          box(`CatDia${i}`, [axisX - 0.1, ry + 0.12, 0.2, 0.2], 'cerulean', {
            shapeKind: 'diamond',
          }),
          text(
            `CatT${i}`,
            [axisX + 0.28, ry + 0.04, tw - 1.7, 0.3],
            cat.title,
            13,
            'navy',
            `catalysts[${i}].title`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `CatD${i}`,
            [axisX + 0.28, ry + 0.36, tw - 1.7, 0.48],
            cat.description,
            s.body,
            'navy',
            `catalysts[${i}].description`,
            {
              maxLines: 2,
            },
          ),
          text(
            `CatML${i}`,
            [axisX + 0.28, ry + 0.88, 2.35, 0.26],
            cat.metricLabel,
            s.body,
            'slate',
            `catalysts[${i}].metricLabel`,
            {
              maxLines: 1,
            },
          ),
          text(
            `CatB${i}`,
            [axisX + 2.7, ry + 0.86, 1.0, 0.31],
            cat.before,
            12.5,
            'navy',
            `catalysts[${i}].before`,
            {
              align: 'right',
              maxLines: 1,
            },
          ),
          text(`CatArr${i}`, [axisX + 3.74, ry + 0.86, 0.34, 0.3], '→', 12, 'slate', 'structural', {
            align: 'center',
            maxLines: 1,
          }),
          text(
            `CatA${i}`,
            [axisX + 4.12, ry + 0.86, 1.25, 0.32],
            cat.after,
            13,
            'plum',
            `catalysts[${i}].after`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
        )
      })
    }

    push(
      text('CatSeq', [sqX, sqY, sqW, sqH], data.sequenceNote, 12.5, 'plum', 'sequenceNote', {
        maxLines: layoutId === 'timeline-horizontal' ? 1 : 4,
      }),
      shapeText(
        'PreBox',
        [prX, prY, prW, prH],
        data.precondition,
        s.body,
        'navy',
        'paper',
        'precondition',
        {
          align: 'left',
          line: 'navy',
          lineWidthPt: 1.0,
          padX: 0.16,
          padY: 0.08,
        },
      ),
    )
  }

  // =========================================================================
  // 8. RISK MAP + RED-LINE BOX + NATIVE RISK TABLE (map-top | table-left)
  // =========================================================================
  else if (role === 'risk') {
    addBodyHeader()
    const [mx, my, mw, mh] = regions.map
    const [rx, ry, rw, rh] = regions.redlines
    const [tx, ty, tw, th] = regions.table

    const isTableLeft = layoutId === 'table-left'
    // Probability × Impact Risk Map
    push(
      text(
        'Ex10Lbl',
        [mx, my, mw, isTableLeft ? 0.48 : 0.25],
        data.mapHeading,
        s.label,
        'plumSub',
        'mapHeading',
        {
          bold: true,
          maxLines: isTableLeft ? 2 : 1,
        },
      ),
    )
    const px = mx + 0.48
    const py = my + (isTableLeft ? 0.76 : 0.54)
    const pw = mw - 0.62
    const ph = mh - (isTableLeft ? 1.12 : 0.9)
    const { xMin, xMax, thresholdX, yMin, yMax, thresholdY } = data.axis
    const mapX = (v) => px + ((v - xMin) / (xMax - xMin)) * pw
    const mapY = (v) => py + ph - ((v - yMin) / (yMax - yMin)) * ph
    const cutX = mapX(thresholdX)
    const cutY = mapY(thresholdY)

    push(box('RkQuad', [cutX, py, px + pw - cutX, cutY - py], 'ice'))
    for (let i = 0; i <= 3; i++) {
      const yv = Math.round(yMin + ((yMax - yMin) * i) / 3)
      const gy = mapY(yv)
      push(
        hRule(`RkHG${i}`, px, gy, pw, 'rule', i === 0 ? 0.85 : 0.5),
        text(`RkYL${i}`, [mx, gy - 0.12, 0.42, 0.25], String(yv), s.body, 'slate', 'derived', {
          align: 'right',
          verticalAnchor: 'middle',
          maxLines: 1,
        }),
      )
    }
    const xTicks = 5
    for (let i = 0; i <= xTicks; i++) {
      const xv = Math.round(xMin + ((xMax - xMin) * i) / xTicks)
      const gx = mapX(xv)
      push(
        text(
          `RkXL${i}`,
          [gx - 0.2 + (i === 0 ? 0.14 : 0), py + ph + 0.1, 0.46, 0.25],
          `${xv}%`,
          s.body,
          'slate',
          'derived',
          {
            align: 'center',
            maxLines: 1,
          },
        ),
      )
    }
    push(
      conn('RkCutV', [cutX, py], [cutX, py + ph], 'rule', 1.0, { dash: 'dash' }),
      conn('RkCutH', [px, cutY], [px + pw, cutY], 'rule', 1.0, { dash: 'dash' }),
      text(
        'RkQTag',
        [cutX, py - 0.25, px + pw - cutX, 0.25],
        data.quadrantLabel,
        s.body,
        'plum',
        'quadrantLabel',
        {
          bold: true,
          align: 'right',
          maxLines: 1,
        },
      ),
    )

    // Collision-safe label placement with crisp air outside dot radius (0.10in)
    data.risks.forEach((rk, i) => {
      const cx = mapX(rk.probability)
      const cy = mapY(rk.impact)
      const d = rk.highlight ? 0.19 : 0.16
      const lblW = 0.96
      let lx = cx + 0.15
      let ly = cy - 0.12
      let align = 'left'
      if (isTableLeft && rk.highlight && i === 0) {
        lx = Math.min(px + pw - lblW, cx - lblW / 2)
        ly = cy + d / 2 + 0.04
        align = 'center'
      } else if (rk.highlight && i === 1) {
        lx = Math.max(px + 0.04, cx - lblW - 0.16)
        align = 'right'
      } else if (lx + lblW > px + pw + 0.28) {
        lx = Math.max(px + 0.04, cx - lblW - 0.16)
        align = 'right'
      }
      push(
        box(`RkPt${i}`, [cx - d / 2, cy - d / 2, d, d], rk.highlight ? 'cerulean' : 'slateBar', {
          shapeKind: 'oval',
        }),
        text(
          `RkPtL${i}`,
          [lx, ly, lblW, 0.25],
          rk.shortLabel,
          s.body,
          'navy',
          `risks[${i}].shortLabel`,
          {
            bold: Boolean(rk.highlight),
            align,
            maxLines: 1,
          },
        ),
      )
    })

    // Crisp Navy-Bordered Red-Lines Box (single multi-paragraph shapeText avoids overlap & card imbalance!)
    const redBody = [
      data.redlines.heading,
      ...data.redlines.bullets.map((b) => `· ${b}`),
      data.redlines.verdict,
    ].join('\n')
    push(
      box('RedBox', [rx, ry, rw, rh], 'paper', { line: 'navy', lineWidthPt: 1.0 }),
      text(
        'RedHdr',
        [rx + 0.18, ry + 0.12, rw - 0.36, 0.28],
        data.redlines.heading,
        12,
        'navy',
        'redlines.heading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    const vH = isTableLeft ? 0.72 : 0.56
    const bH = (rh - 0.52 - vH) / data.redlines.bullets.length
    data.redlines.bullets.forEach((b, i) => {
      push(
        text(
          `RedB${i}`,
          [rx + 0.18, ry + 0.44 + i * bH, rw - 0.36, bH - 0.04],
          `· ${b}`,
          s.body,
          'navy',
          `redlines.bullets[${i}]`,
          {
            maxLines: isTableLeft ? 3 : 2,
          },
        ),
      )
    })
    push(
      text(
        'RedV',
        [rx + 0.18, ry + rh - vH - 0.08, rw - 0.36, vH],
        data.redlines.verdict,
        s.body,
        'plum',
        'redlines.verdict',
        {
          bold: true,
          maxLines: isTableLeft ? 3 : 2,
        },
      ),
    )
    void redBody

    // Native Risk -> Threshold -> Direction -> Mitigation Table
    push(
      text('Ex11Lbl', [tx, ty, tw, 0.25], data.tableHeading, s.label, 'plumSub', 'tableHeading', {
        bold: true,
        maxLines: 1,
      }),
    )
    const colRatios =
      layoutId === 'table-left' ? [0.22, 0.15, 0.31, 0.07, 0.25] : [0.19, 0.13, 0.35, 0.06, 0.27]
    const colWidths = colRatios.map((r) => Number((tw * r).toFixed(3)))
    const rCells = [
      data.tableHeaders,
      ...data.risks.map((rk) => [
        rk.name,
        rk.probImpactText,
        rk.threshold,
        rk.direction === 'up' ? '▲' : '▼',
        rk.mitigation,
      ]),
    ]
    push({
      kind: 'table',
      name: 'Ex11Tbl',
      frame: [tx, ty + 0.28, tw, th - 0.28],
      cells: rCells,
      colWidths,
      headerH: 0.44,
      centerCols: [1, 3],
      boldCols: [0],
    })
  }

  // =========================================================================
  // 9. POSITIVE / NEGATIVE TRADE-OFF LIST + PULL QUOTE (columns-paired | quote-rail)
  // =========================================================================
  else if (role === 'tradeoff') {
    addBodyHeader()
    const [px, py, pw, ph] = regions.positive
    const [nx, ny, nw, nh] = regions.negative
    const [qx, qy, qw, qh] = regions.quote

    push(
      text('TrPosHdr', [px, py, pw, 0.28], data.positiveHeading, 11, 'green', 'positiveHeading', {
        bold: true,
        maxLines: 1,
      }),
      hRule('TrPosR', px, py + 0.31, pw, 'green', 1.2),
    )
    const pStep = (ph - 0.36) / data.positive.length
    const isRail = layoutId === 'quote-rail'
    data.positive.forEach((it, i) => {
      const rowY = py + 0.36 + i * pStep
      push(
        text(`PosTri${i}`, [px, rowY + 0.01, 0.26, 0.27], '▲', 11.5, 'green', 'structural', {
          bold: true,
          maxLines: 1,
        }),
        text(
          `PosH${i}`,
          [px + 0.32, rowY, pw - 0.32, isRail ? 0.26 : 0.28],
          it.heading,
          isRail ? 11 : 11.5,
          'navy',
          `positive[${i}].heading`,
          {
            bold: true,
            maxLines: 1,
          },
        ),
        text(
          `PosB${i}`,
          [
            px + 0.32,
            rowY + (isRail ? 0.26 : 0.28),
            pw - 0.32,
            Math.max(0.47, pStep - (isRail ? 0.29 : 0.32)),
          ],
          it.detail,
          s.body,
          'slate',
          `positive[${i}].detail`,
          {
            maxLines: 2,
          },
        ),
      )
    })

    if (layoutId === 'columns-paired') {
      push(vRule('TrMid', px + pw + 0.31, py + 0.04, ph - 0.08, 'rule', 0.75))
    }

    push(
      text('TrNegHdr', [nx, ny, nw, 0.28], data.negativeHeading, 11, 'red', 'negativeHeading', {
        bold: true,
        maxLines: 1,
      }),
      hRule('TrNegR', nx, ny + 0.31, nw, 'red', 1.2),
    )
    const nStep = (nh - 0.36) / data.negative.length
    data.negative.forEach((it, i) => {
      const rowY = ny + 0.36 + i * nStep
      push(
        text(`NegTri${i}`, [nx, rowY + 0.01, 0.26, 0.27], '▼', 11.5, 'red', 'structural', {
          bold: true,
          maxLines: 1,
        }),
        text(
          `NegH${i}`,
          [nx + 0.32, rowY, nw - 0.32, isRail ? 0.26 : 0.28],
          it.heading,
          isRail ? 11 : 11.5,
          'navy',
          `negative[${i}].heading`,
          {
            bold: true,
            maxLines: 1,
          },
        ),
        text(
          `NegB${i}`,
          [
            nx + 0.32,
            rowY + (isRail ? 0.26 : 0.28),
            nw - 0.32,
            Math.max(0.47, nStep - (isRail ? 0.29 : 0.32)),
          ],
          it.detail,
          s.body,
          'slate',
          `negative[${i}].detail`,
          {
            maxLines: 2,
          },
        ),
      )
    })

    if (layoutId === 'quote-rail') {
      push(
        vRule('TrQRule', qx - 0.22, qy + 0.04, qh - 0.08, 'rule', 0.85),
        hRule('TrQBar', qx, qy + 0.04, 0.56, 'plum', 2.0),
        text(
          'PullQuote',
          [qx, qy + 0.28, qw, qh - 0.4],
          data.pullQuote,
          s.pull,
          'plum',
          'pullQuote',
          {
            maxLines: 8,
          },
        ),
      )
    } else {
      push(
        hRule('PullTop', qx, qy, qw, 'rule', 0.85),
        text(
          'PullQuote',
          [qx, qy + 0.16, qw, qh - 0.2],
          data.pullQuote,
          s.pull,
          'plum',
          'pullQuote',
          {
            maxLines: 3,
          },
        ),
      )
    }
  }

  // =========================================================================
  // 10. SERIALIZED Q&A + NATIVE DUAL-SERIES LINE CHART (chart-right | chart-left)
  // =========================================================================
  else if (role === 'qa') {
    const [ax, ay, aw, ah] = regions.answers
    const [qx, qy, qw, qh] = regions.quote
    const [cx, cy, cw, ch] = regions.chart

    // Solid Orange Dot + Question Code + Plum Question Header (design.md signature!)
    push(
      box('QaDot', [MARGIN_X, 0.8, 0.22, 0.22], 'orangeDot', { shapeKind: 'oval' }),
      text(
        'QaCode',
        [MARGIN_X + 0.32, 0.78, 4.5, 0.26],
        data.questionCode,
        11,
        'plumSub',
        'questionCode',
        {
          bold: true,
          maxLines: 1,
        },
      ),
      text('QaTitle', [MARGIN_X, 1.1, CONTENT_W, 0.44], data.title, s.title, 'plum', 'title', {
        bold: true,
        roleName: 'display',
        maxLines: 1,
      }),
      text('QaScope', [MARGIN_X, 1.56, CONTENT_W, 0.26], data.scope, s.body, 'slate', 'scope', {
        maxLines: 1,
      }),
    )

    const aStep = ah / data.answers.length
    data.answers.forEach((ans, i) => {
      const y = ay + i * aStep
      push(
        text(`QaH${i}`, [ax, y, aw, 0.3], ans.heading, 12.5, 'navy', `answers[${i}].heading`, {
          bold: true,
          maxLines: 1,
        }),
        text(
          `QaB${i}`,
          [ax, y + 0.34, aw, aStep - 0.42],
          ans.body,
          s.body,
          'navy',
          `answers[${i}].body`,
          {
            maxLines: 4,
          },
        ),
      )
    })

    push(
      hRule('QaPullRule', qx, qy, qw, 'rule', 0.85),
      text('QaPull', [qx, qy + 0.16, qw, qh - 0.2], data.pullQuote, s.pull, 'plum', 'pullQuote', {
        maxLines: 4,
      }),
    )

    push(
      text(
        'QaChartLbl',
        [cx, cy, cw, 0.26],
        data.chart.heading,
        s.label,
        'plumSub',
        'chart.heading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
      {
        kind: 'chart',
        chartKind: 'line',
        name: 'QaLine',
        frame: [cx, cy + 0.32, cw, ch - 0.34],
        data: {
          categories: data.chart.categories,
          series: data.chart.series.map((sr) => ({ name: sr.name, values: sr.values })),
        },
        seriesColors: ['cerulean', 'slateBar'],
        markerColors: ['ceruleanDk', 'slateBar'],
      },
    )
  }

  // =========================================================================
  // 11. ASSET DOSSIER WITH QUIET ARTISTIC PICTUREFILL PLATES (triptych-plates | feature-split)
  // =========================================================================
  else if (role === 'dossier') {
    addBodyHeader()
    const [gx, gy, gw, gh] = regions.gallery
    push(
      text(
        'Ex13Lbl',
        [gx, gy, gw, 0.26],
        data.exhibitHeading,
        s.label,
        'plumSub',
        'exhibitHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )

    const topY = gy + 0.34
    const bodyH = gh - 0.34
    const n = data.plates.length

    if (layoutId === 'triptych-plates') {
      const gap = 0.28
      const w = (gw - gap * (n - 1)) / n
      const ph = 2.6
      data.plates.forEach((pl, i) => {
        const x = gx + i * (w + gap)
        push(
          ceruleanPlate(
            [x, topY, w, ph],
            i + 1,
            preview,
            pl.motif ?? MOTIFS[i % MOTIFS.length],
            false,
            Boolean(pl.emphasis),
          ),
          text(
            `DosCode${i}`,
            [x, topY + ph + 0.16, w, 0.26],
            pl.code,
            s.body,
            pl.emphasis ? 'ceruleanText' : 'slate',
            `plates[${i}].code`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `DosTit${i}`,
            [x, topY + ph + 0.44, w, 0.32],
            pl.title,
            13,
            'plum',
            `plates[${i}].title`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `DosMet${i}`,
            [x, topY + ph + 0.8, w, 0.29],
            pl.metric,
            11.5,
            'navy',
            `plates[${i}].metric`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          hRule(`DosR${i}`, x, topY + ph + 1.14, w, 'rule', 0.75),
          text(
            `DosDesc${i}`,
            [x, topY + ph + 1.24, w, bodyH - ph - 1.28],
            pl.caption,
            s.body,
            'navy',
            `plates[${i}].caption`,
            {
              maxLines: 3,
            },
          ),
        )
      })
    } else {
      // feature-split: left wide lead plate + right stacked companion plates
      const leadW = gw * 0.52
      const sideX = gx + leadW + 0.34
      const sideW = gw - leadW - 0.34
      const lead = data.plates[0]
      const leadPh = 3.05
      push(
        ceruleanPlate(
          [gx, topY, leadW, leadPh],
          1,
          preview,
          lead.motif ?? 'cold',
          false,
          Boolean(lead.emphasis),
        ),
        text(
          'DosCode0',
          [gx, topY + leadPh + 0.14, leadW, 0.26],
          lead.code,
          s.body,
          lead.emphasis ? 'ceruleanText' : 'slate',
          'plates[0].code',
          {
            bold: true,
            maxLines: 1,
          },
        ),
        text(
          'DosTit0',
          [gx, topY + leadPh + 0.42, leadW, 0.32],
          lead.title,
          13.5,
          'plum',
          'plates[0].title',
          {
            bold: true,
            maxLines: 1,
          },
        ),
        text(
          'DosMet0',
          [gx, topY + leadPh + 0.76, leadW, 0.28],
          lead.metric,
          11.5,
          'navy',
          'plates[0].metric',
          {
            bold: true,
            maxLines: 1,
          },
        ),
        hRule('DosR0', gx, topY + leadPh + 1.1, leadW, 'rule', 0.75),
        text(
          'DosDesc0',
          [gx, topY + leadPh + 1.18, leadW, bodyH - leadPh - 1.22],
          lead.caption,
          s.body,
          'navy',
          'plates[0].caption',
          {
            maxLines: 2,
          },
        ),
      )
      const rest = data.plates.slice(1)
      const rowH = (bodyH - 0.24 * (rest.length - 1)) / rest.length
      rest.forEach((pl, ri) => {
        const i = ri + 1
        const ry = topY + ri * (rowH + 0.24)
        const pw = sideW * 0.44
        const txPos = sideX + pw + 0.22
        const tw = sideW - pw - 0.22
        push(
          ceruleanPlate(
            [sideX, ry, pw, rowH],
            i + 1,
            preview,
            pl.motif ?? MOTIFS[i % MOTIFS.length],
            false,
            Boolean(pl.emphasis),
          ),
          text(
            `DosCode${i}`,
            [txPos, ry, tw, 0.26],
            pl.code,
            s.body,
            pl.emphasis ? 'ceruleanText' : 'slate',
            `plates[${i}].code`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `DosTit${i}`,
            [txPos, ry + 0.27, tw, 0.56],
            pl.title,
            12.5,
            'plum',
            `plates[${i}].title`,
            {
              bold: true,
              maxLines: 2,
            },
          ),
          text(
            `DosMet${i}`,
            [txPos, ry + 0.85, tw, 0.28],
            pl.metric,
            11,
            'navy',
            `plates[${i}].metric`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          hRule(`DosR${i}`, txPos, ry + 1.16, tw, 'rule', 0.75),
          text(
            `DosDesc${i}`,
            [txPos, ry + 1.23, tw, rowH - 1.25],
            pl.caption,
            s.body,
            'navy',
            `plates[${i}].caption`,
            {
              maxLines: 4,
            },
          ),
        )
      })
    }
  }

  // =========================================================================
  // 12. ALLOCATION DECISION TABLE + QUARTERLY REVIEWS (reviews-right | reviews-bottom)
  // =========================================================================
  else if (role === 'decision') {
    addBodyHeader()
    const [tx, ty, tw, th] = regions.table
    const [rx, ry, rw, rh] = regions.reviews
    const [ax, ay, aw, ah] = regions.action

    push(
      text('Ex14Lbl', [tx, ty, tw, 0.26], data.tableHeading, s.label, 'plumSub', 'tableHeading', {
        bold: true,
        maxLines: 1,
      }),
    )
    const colRatios =
      layoutId === 'reviews-bottom'
        ? [0.16, 0.12, 0.37, 0.24, 0.11]
        : [0.18, 0.16, 0.33, 0.22, 0.11]
    const colWidths = colRatios.map((r) => Number((tw * r).toFixed(3)))
    const cells = [
      data.tableHeaders,
      ...data.rows.map((r) => [r.segment, r.allocation, r.threshold, r.reading, r.status]),
    ]
    const cellStyles = {}
    data.rows.forEach((r, idx) => {
      const ri = idx + 1
      const allocColor = r.tone === 'plum' ? 'plum' : r.tone === 'slate' ? 'slate' : 'navy'
      const statColor =
        r.statusTone === 'green' ? 'green' : r.statusTone === 'plum' ? 'plum' : 'slate'
      cellStyles[`${ri}:1`] = { bold: r.tone === 'plum', color: allocColor, align: 'center' }
      cellStyles[`${ri}:4`] = { bold: true, color: statColor, align: 'center' }
    })
    push({
      kind: 'table',
      name: 'Ex14Tbl',
      frame: [tx, ty + 0.28, tw, th - 0.28],
      cells,
      colWidths,
      headerH: 0.46,
      centerCols: [1, 4],
      boldCols: [0],
      cellStyles,
    })

    // Numbered Quarterly Reviews (RevNum{i} supports optional semanticIcons replacement!)
    push(
      text(
        'Ex15Lbl',
        [rx, ry, rw, 0.26],
        data.reviewsHeading,
        s.label,
        'plumSub',
        'reviewsHeading',
        {
          bold: true,
          maxLines: 1,
        },
      ),
    )
    if (layoutId === 'reviews-right') {
      const rStep = (rh - 0.34) / data.reviews.length
      data.reviews.forEach((rv, i) => {
        const y = ry + 0.34 + i * rStep
        push(
          hRule(`RevR${i}`, rx, y, rw, 'rule', 0.85),
          text(
            `RevNum${i}`,
            [rx, y + 0.1, 0.42, 0.28],
            rv.number,
            11.5,
            'plum',
            `reviews[${i}].number`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `RevQ${i}`,
            [rx + 0.46, y + 0.1, rw - 0.46, 0.28],
            rv.quarter,
            11.5,
            'navy',
            `reviews[${i}].quarter`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `RevT${i}`,
            [rx, y + 0.4, rw, rStep - 0.48],
            rv.task,
            s.body,
            'navy',
            `reviews[${i}].task`,
            {
              maxLines: 2,
            },
          ),
        )
      })
    } else {
      const n = data.reviews.length
      const cw = (rw - 0.24 * (n - 1)) / n
      data.reviews.forEach((rv, i) => {
        const x = rx + i * (cw + 0.24)
        push(
          hRule(`RevR${i}`, x, ry + 0.32, cw, 'rule', 0.85),
          text(
            `RevNum${i}`,
            [x, ry + 0.4, 0.42, 0.28],
            rv.number,
            11.5,
            'plum',
            `reviews[${i}].number`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `RevQ${i}`,
            [x + 0.44, ry + 0.4, cw - 0.44, 0.28],
            rv.quarter,
            11.5,
            'navy',
            `reviews[${i}].quarter`,
            {
              bold: true,
              maxLines: 1,
            },
          ),
          text(
            `RevT${i}`,
            [x, ry + 0.7, cw, rh - 0.74],
            rv.task,
            s.body,
            'navy',
            `reviews[${i}].task`,
            {
              maxLines: 2,
            },
          ),
        )
      })
    }

    push(
      text('DecAction', [ax, ay, aw, ah], data.actionRule, 12, 'plum', 'actionRule', {
        bold: true,
        maxLines: 2,
      }),
    )
  }

  return comps
}
