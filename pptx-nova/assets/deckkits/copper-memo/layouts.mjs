import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Lightweight editable architectural vector plates in the copper-memo diagonal language.
// Zero bundled bitmaps; when meta.photoMode is "placeholder", a transparent pictureFill
// rectangle (S<n>_Picture<k>_Fill_<ratio>x1) sits above the vector art so authors can apply
// Shape Fill -> Picture directly in PowerPoint.
function architecturalPlate(
  frame,
  idx,
  preview,
  motif = 'siteA',
  mirror = false,
  emphasis = false,
) {
  let mat = 'blush'
  let layers = []
  let strokes = []
  if (motif === 'cover') {
    mat = 'blush'
    layers = [
      ['Slash', 'terracotta', 'path', [260, 0], [450, 0], [190, 1000], [0, 1000]],
      ['NavyBase', 'navy', 'rectangle', 0.34, 0.56, 0.56, 0.36],
      ['PaperTower', 'paper', 'rectangle', 0.42, 0.14, 0.36, 0.42],
      ['CopperBar', 'copper', 'rectangle', 0.18, 0.72, 0.44, 0.11],
      ['Rule1', 'rule', 'rectangle', 0.46, 0.24, 0.26, 0.005],
      ['Rule2', 'rule', 'rectangle', 0.46, 0.31, 0.2, 0.005],
      ['Rule3', 'rule', 'rectangle', 0.46, 0.38, 0.24, 0.005],
      ['Hub', 'slate', 'circle', 0.8, 0.26, 0.18],
    ]
    strokes = [['PaperTower', 'navy', 1.1]]
  } else {
    // Dossier site plates: quiet tone-on-tone elevations on the blush mat. Surfaces stay in the
    // mist / chevron / paper family with hairline steel strokes, so the band, metric and field
    // note keep reading priority. Copper appears only as one small retrofit mark when `emphasis`.
    mat = 'blush'
    // Retrofit mark: a thin copper roof strip on the equipment in scope.
    const mark = (u, v, w) =>
      emphasis ? [['RetrofitMark', 'copper', 'rectangle', u, v, w, 0.016]] : []
    const ground = [
      ['Ground', 'chevron', 'rectangle', 0, 0.78, 1, 0.22],
      ['GroundLine', 'steel', 'rectangle', 0, 0.78, 1, 0.006],
    ]
    if (motif === 'siteA') {
      // Substation yard: a row of liquid-cooled enclosures beside a lattice mast.
      layers = [
        ...ground,
        ['Encl1', 'mist', 'rectangle', 0.1, 0.44, 0.17, 0.34],
        ['Encl2', 'mist', 'rectangle', 0.29, 0.44, 0.17, 0.34],
        ['Encl3', 'mist', 'rectangle', 0.48, 0.44, 0.17, 0.34],
        ['Encl4', 'mist', 'rectangle', 0.67, 0.44, 0.17, 0.34],
        ['Mast', 'steel', 'rectangle', 0.9, 0.2, 0.012, 0.58],
        ['Arm1', 'steel', 'rectangle', 0.865, 0.28, 0.08, 0.008],
        ['Arm2', 'steel', 'rectangle', 0.875, 0.38, 0.06, 0.008],
        ...mark(0.1, 0.44, 0.17),
      ]
      strokes = [1, 2, 3, 4].map((n) => ['Encl' + n, 'steel', 0.75])
    } else if (motif === 'siteB') {
      // Harbor interconnect: container stacks on a quay, cable running out over the water.
      layers = [
        ['Water', 'mist', 'rectangle', 0, 0.7, 1, 0.3],
        ['Quay', 'chevron', 'rectangle', 0, 0.62, 0.64, 0.08],
        ['QuayLine', 'steel', 'rectangle', 0, 0.62, 0.64, 0.006],
        ['Stack1', 'paper', 'rectangle', 0.08, 0.4, 0.2, 0.22],
        ['Stack2', 'paper', 'rectangle', 0.3, 0.4, 0.2, 0.22],
        ['Mast', 'steel', 'rectangle', 0.6, 0.18, 0.012, 0.44],
        ['Arm1', 'steel', 'rectangle', 0.57, 0.26, 0.075, 0.008],
        ['Cable', 'steel', 'path', [606, 262], [1000, 560], [1000, 568], [606, 270]],
        ...mark(0.08, 0.4, 0.2),
      ]
      strokes = [
        ['Stack1', 'steel', 0.75],
        ['Stack2', 'steel', 0.75],
      ]
    } else {
      // Ridge peaking unit: a hill silhouette carrying one compact unit and its stack.
      layers = [
        [
          'RidgeFar',
          'mist',
          'path',
          [0, 720],
          [220, 500, 330, 330, 520, 360],
          [700, 390, 820, 520, 1000, 440],
          [1000, 1000],
          [0, 1000],
        ],
        [
          'RidgeNear',
          'chevron',
          'path',
          [0, 880],
          [300, 760, 560, 700, 1000, 820],
          [1000, 1000],
          [0, 1000],
        ],
        ['Unit', 'paper', 'rectangle', 0.43, 0.25, 0.16, 0.11],
        ['Stack', 'steel', 'rectangle', 0.51, 0.13, 0.014, 0.12],
        ...mark(0.43, 0.25, 0.16),
      ]
      strokes = [['Unit', 'steel', 0.75]]
    }
  }
  return {
    ...pictureSlot('plate' + idx, frame, mat, 'navy', layers, mirror, idx),
    strokes,
    kind: preview ? 'pictureFill' : 'art',
  }
}

const SEG_TONES = ['slate', 'steel', 'copper', 'navy']
const MOTIFS = ['siteA', 'siteB', 'siteC']

export function compose(design, role, regions, data, page, preview, layoutId) {
  const s = design.memo.typeScale
  const comps = []
  const push = (...items) => comps.push(...items)

  const box = (name, frame, color, opts = {}) => ({
    kind: 'box',
    name,
    frame,
    color,
    ...opts,
  })

  const freeform = (name, frame, color, commands, opts = {}) => ({
    kind: 'freeform',
    name,
    frame,
    color,
    commands,
    ...opts,
  })

  const hRule = (name, x, y, w, color = 'rule', pt = 0.85) => box(name, [x, y, w, pt / 72], color)
  const vRule = (name, x, y, h, color = 'rule', pt = 0.85) => box(name, [x, y, pt / 72, h], color)

  const conn = (name, begin, end, color = 'copper', widthPt = 1.25, opts = {}) => ({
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
    { fontRole = 'body', verticalAnchor = 'top', budgetW = null } = {},
  ) => {
    const style = {
      role: fontRole,
      sizePt,
      lineHeight: sizePt >= 23 ? 1.18 : 1.5,
      color,
      bold,
    }
    const fit = fitTextPlan(String(str), frame, style, path)
    return {
      ...fit,
      name,
      align,
      verticalAnchor,
      allocatedFrame: budgetW ? [frame[0], frame[1], budgetW, frame[3]] : fit.allocatedFrame,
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
      shapeKind = 'rectangle',
      align = 'center',
      padX = 0.08,
      verticalAnchor = 'middle',
      line = null,
      lineWidthPt = 1,
      budgetW = null,
    } = {},
  ) => {
    const style = {
      role: 'body',
      sizePt,
      lineHeight: sizePt >= 23 ? 1.18 : 1.5,
      color,
      bold,
    }
    const inner = [frame[0] + padX, frame[1], Math.max(0.16, frame[2] - padX * 2), frame[3]]
    const fit = fitTextPlan(String(str), inner, style, path)
    return {
      ...fit,
      kind: 'shapeText',
      name,
      frame: [...frame],
      allocatedFrame: [frame[0], frame[1], budgetW ?? frame[2], frame[3]],
      fill,
      shapeKind,
      align,
      padX,
      verticalAnchor,
      line,
      lineWidthPt,
    }
  }

  const band = (name, [x, y, w], label, path) =>
    shapeText(name, [x, y, w, 0.27], label, 'copper', s.label, 'white', true, path, {
      align: 'left',
      padX: 0.1,
    })

  // Shared left rail on every slide
  push(box('LeftRail', [0, 0, 0.18, 7.5], 'rail'))

  const bodyChrome = () => {
    const steps = data.nav.steps
    const cw = steps.length === 5 ? 1.62 : 1.88
    const gap = 0.08
    steps.forEach((step, i) => {
      const active = i === data.nav.active
      const cx = 0.58 + i * (cw + gap)
      push(
        shapeText(
          `Nav${i}`,
          [cx, 0.4, cw, 0.28],
          step,
          active ? 'navy' : 'chevron',
          s.label,
          active ? 'white' : 'navy',
          true,
          `nav.steps[${i}]`,
          { shapeKind: 'chevron', align: 'center', padX: 0.12 },
        ),
      )
    })
    push(
      text(
        'Title',
        [0.58, 0.78, 12.16, 0.42],
        data.title,
        s.title,
        'copper',
        true,
        'title',
        'left',
        {
          fontRole: 'display',
        },
      ),
      text(
        'Subtitle',
        [0.58, 1.24, 12.16, 0.26],
        data.subtitle,
        s.subtitle,
        'ink',
        false,
        'subtitle',
      ),
      hRule('FootRule', 0.58, 6.76, 12.16, 'rule', 0.85),
      text('Source', [0.58, 6.84, 8.6, 0.26], data.source, s.meta, 'muted', false, 'source'),
      text(
        'DocCode',
        [9.28, 6.84, 2.64, 0.26],
        data.docCode,
        s.meta,
        'muted',
        false,
        'docCode',
        'right',
      ),
      text(
        'PageNum',
        [11.98, 6.84, 0.76, 0.26],
        page,
        s.meta,
        'muted',
        false,
        'structural',
        'right',
      ),
    )
  }

  // ==========================================================================
  // 1. COVER SLIDE (slash-right | plate-right)
  // ==========================================================================
  if (role === 'cover') {
    const isPlate = layoutId === 'plate-right'
    if (!isPlate) {
      push(
        freeform('CoverRightPanel', [9.45, 0, 3.883, 7.5], 'blush', [
          { type: 'move', x: 260, y: 0 },
          { type: 'line', x: 1000, y: 0 },
          { type: 'line', x: 1000, y: 1000 },
          { type: 'line', x: 0, y: 1000 },
          { type: 'close' },
        ]),
        freeform('CoverSlash', [9.02, 0, 1.46, 7.5], 'terracotta', [
          { type: 'move', x: 640, y: 0 },
          { type: 'line', x: 1000, y: 0 },
          { type: 'line', x: 360, y: 1000 },
          { type: 'line', x: 0, y: 1000 },
          { type: 'close' },
        ]),
        text(
          'Eyebrow',
          [0.78, 0.52, 6.1, 0.26],
          data.eyebrow,
          s.label,
          'copperInk',
          true,
          'eyebrow',
        ),
        text(
          'ProjectTag',
          [7.1, 0.52, 2.4, 0.26],
          data.projectTag,
          s.label,
          'muted',
          false,
          'projectTag',
          'right',
        ),
        box('AccentRule', [0.78, 1.56, 1.05, 0.08], 'copper'),
        text('Sector', [0.78, 1.98, 7.8, 0.34], data.sector, 15, 'navy', true, 'sector'),
        text(
          'CoverTitle',
          [0.78, 2.48, 8.15, 1.72],
          data.title,
          s.cover,
          'navy',
          true,
          'title',
          'left',
          {
            fontRole: 'display',
          },
        ),
        text('CoverSub', [0.78, 4.34, 7.8, 0.44], data.subtitle, 13.5, 'muted', false, 'subtitle'),
        hRule('CoverDiv', 0.78, 5.14, 7.2, 'rule', 0.85),
        text('Stance', [0.78, 5.42, 6.8, 0.3], data.stance, 12, 'copperInk', true, 'stance'),
        text('Meta', [0.78, 5.84, 7.2, 0.28], data.metadata, s.body, 'muted', false, 'metadata'),
        text('CoverFoot', [0.78, 6.84, 7.4, 0.26], data.footer, s.meta, 'muted', false, 'footer'),
        text(
          'RightTopTag',
          [10.65, 1.24, 2.1, 0.26],
          data.rightTag,
          s.label,
          'navy',
          true,
          'rightTag',
          'right',
        ),
        text(
          'HeroLabel',
          [10.56, 5.52, 2.24, 0.26],
          data.heroLabel,
          s.label,
          'navy',
          false,
          'heroLabel',
        ),
        text(
          'HeroVal',
          [10.56, 5.84, 2.28, 0.58],
          data.heroValue,
          s.hero,
          'navy',
          true,
          'heroValue',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text(
          'CoverPage',
          [11.4, 6.84, 1.35, 0.26],
          page,
          s.meta,
          'navy',
          false,
          'structural',
          'right',
        ),
      )
    } else {
      const [ax, ay, aw, ah] = regions.accent
      push(
        architecturalPlate([ax, ay + 0.42, aw, ah - 0.82], 1, preview, 'cover', false),
        text(
          'Eyebrow',
          [0.78, 0.52, 5.2, 0.26],
          data.eyebrow,
          s.label,
          'copperInk',
          true,
          'eyebrow',
        ),
        text(
          'ProjectTag',
          [6.08, 0.52, 2.2, 0.26],
          data.projectTag,
          s.label,
          'muted',
          false,
          'projectTag',
          'right',
        ),
        text(
          'RightTopTag',
          [ax, ay, aw, 0.26],
          data.rightTag,
          s.label,
          'navy',
          true,
          'rightTag',
          'right',
        ),
        box('AccentRule', [0.78, 1.28, 1.05, 0.08], 'copper'),
        text('Sector', [0.78, 1.54, 7.4, 0.56], data.sector, 14, 'navy', true, 'sector'),
        text('CoverTitle', [0.78, 2.22, 7.5, 1.72], data.title, 38, 'navy', true, 'title', 'left', {
          fontRole: 'display',
        }),
        text('CoverSub', [0.78, 4.02, 7.4, 0.44], data.subtitle, 13.5, 'muted', false, 'subtitle'),
        hRule('CoverDiv', 0.78, 4.66, 7.4, 'rule', 0.85),
        box('HeroBox', [0.78, 4.86, 7.4, 1.08], 'blush'),
        text('Stance', [0.98, 4.98, 4.3, 0.28], data.stance, 11.5, 'copperInk', true, 'stance'),
        text('Meta', [0.98, 5.34, 4.3, 0.5], data.metadata, s.body, 'ink', false, 'metadata'),
        vRule('HeroBoxDiv', 5.44, 5.02, 0.7, 'rule', 0.85),
        text(
          'HeroLabel',
          [5.64, 5.0, 2.34, 0.25],
          data.heroLabel,
          s.label,
          'navy',
          false,
          'heroLabel',
        ),
        text(
          'HeroVal',
          [5.64, 5.28, 2.34, 0.48],
          data.heroValue,
          24,
          'navy',
          true,
          'heroValue',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text('CoverFoot', [0.78, 6.84, 9.6, 0.26], data.footer, s.meta, 'muted', false, 'footer'),
        text(
          'CoverPage',
          [11.4, 6.84, 1.34, 0.26],
          page,
          s.meta,
          'navy',
          false,
          'structural',
          'right',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 2. EXECUTIVE SUMMARY (rail-right | rail-left)
  // ==========================================================================
  if (role === 'summary') {
    bodyChrome()
    const [lx, ly, lw] = regions.ledger
    const [mx0, my0, mw] = regions.mix
    const [rx, ry, rw] = regions.rail
    const isLeft = layoutId === 'rail-left'
    const cW = [3.16, 3.04, 2.94]
    const cX = [lx, lx + 3.34, lx + 6.56]
    data.columnHeaders.forEach((h, ci) => {
      push(
        text(
          `ColHead${ci}`,
          [cX[ci], ly, cW[ci], 0.25],
          h,
          s.label,
          'muted',
          true,
          `columnHeaders[${ci}]`,
        ),
      )
      if (ci > 0) push(vRule(`ColRule${ci}`, cX[ci] - 0.1, ly + 0.3, 2.86, 'rule', 0.75))
    })
    const rowPitch = data.rows.length === 3 ? 0.94 : 0.76
    data.rows.forEach((r, ri) => {
      const y = ly + 0.3 + ri * rowPitch
      const h = rowPitch - 0.06
      push(
        text(
          `Cell_${ri}_0`,
          [cX[0], y, cW[0], h],
          r.finding,
          s.body,
          'ink',
          false,
          `rows[${ri}].finding`,
        ),
        text(
          `Cell_${ri}_1`,
          [cX[1], y, cW[1], h],
          r.implication,
          s.body,
          'ink',
          false,
          `rows[${ri}].implication`,
        ),
        text(
          `Cell_${ri}_2`,
          [cX[2], y, cW[2], h],
          r.response,
          s.body,
          'ink',
          false,
          `rows[${ri}].response`,
        ),
      )
    })
    push(
      text(
        'Conclusion',
        [lx, ly + 3.38, lw, 0.3],
        data.conclusion,
        11.5,
        'navy',
        true,
        'conclusion',
      ),
      band('MixBand', [mx0, my0 + 0.04, 2.55], data.mixTitle, 'mixTitle'),
    )
    const mixStep = mw / 3
    data.mix.forEach((m, mi) => {
      const x = mx0 + mi * mixStep
      if (mi > 0) push(vRule(`MixRule${mi}`, x - 0.14, my0 + 0.42, 0.72, 'rule', 0.75))
      push(
        text(
          `MixVal${mi}`,
          [x, my0 + 0.38, mixStep - 0.28, 0.42],
          m.value,
          s.kpi,
          m.emphasis ? 'copperInk' : 'navy',
          true,
          `mix[${mi}].value`,
          'left',
          { fontRole: 'numeral' },
        ),
        text(
          `MixDesc${mi}`,
          [x, my0 + 0.82, mixStep - 0.28, 0.48],
          m.label,
          s.body,
          'ink',
          false,
          `mix[${mi}].label`,
        ),
      )
    })
    // KPI Rail
    const ruleX = isLeft ? rx + rw + 0.22 : rx - 0.22
    push(
      vRule('RailRule', ruleX, ry - 0.02, 4.98, 'rule', 0.85),
      text(
        'RailHead',
        [rx, ry, rw, 0.25],
        data.rail.heading,
        s.label,
        'muted',
        true,
        'rail.heading',
      ),
      text(
        'RailVal',
        [rx, ry + 0.28, rw, 0.52],
        data.rail.heroValue,
        s.hero,
        'copper',
        true,
        'rail.heroValue',
        'left',
        {
          fontRole: 'numeral',
        },
      ),
      text(
        'RailMeta',
        [rx, ry + 0.84, rw, 0.72],
        data.rail.metaLines,
        s.body,
        'ink',
        false,
        'rail.metaLines',
      ),
      hRule('RailDiv', rx, ry + 1.6, rw - 0.04, 'rule', 0.75),
    )
    const stPitch = data.rail.statuses.length === 3 ? 0.74 : 0.62
    data.rail.statuses.forEach((st, si) => {
      const sy = ry + 1.76 + si * stPitch
      const col = st.tone === 'positive' ? 'green' : 'copperInk'
      push(
        box(`Dot${si}`, [rx + 0.02, sy + 0.05, 0.11, 0.11], col, { shapeKind: 'oval' }),
        text(
          `StLbl${si}`,
          [rx + 0.2, sy, rw - 0.2, 0.25],
          st.label,
          s.body,
          'ink',
          true,
          `rail.statuses[${si}].label`,
        ),
        text(
          `StVal${si}`,
          [rx + 0.2, sy + 0.24, rw - 0.2, 0.28],
          st.value,
          11.5,
          st.tone === 'positive' ? 'navy' : 'copperInk',
          true,
          `rail.statuses[${si}].value`,
        ),
      )
    })
    push(
      text(
        'RailNote',
        [rx, ry + 4.3, rw, 0.72],
        data.rail.note,
        s.meta,
        'muted',
        false,
        'rail.note',
      ),
    )
    return comps
  }

  // ==========================================================================
  // 3. SECTION DIVIDER (slash-right | rail-index)
  // ==========================================================================
  if (role === 'section') {
    const isRail = layoutId === 'rail-index'
    if (!isRail) {
      push(
        freeform('SecRight', [9.85, 0, 3.483, 7.5], 'blush', [
          { type: 'move', x: 260, y: 0 },
          { type: 'line', x: 1000, y: 0 },
          { type: 'line', x: 1000, y: 1000 },
          { type: 'line', x: 0, y: 1000 },
          { type: 'close' },
        ]),
        freeform('SecSlash', [9.45, 0, 1.4, 7.5], 'terracotta', [
          { type: 'move', x: 640, y: 0 },
          { type: 'line', x: 1000, y: 0 },
          { type: 'line', x: 360, y: 1000 },
          { type: 'line', x: 0, y: 1000 },
          { type: 'close' },
        ]),
        text(
          'SecKicker',
          [0.78, 0.6, 6.8, 0.26],
          data.kicker,
          s.label,
          'copperInk',
          true,
          'kicker',
        ),
        text(
          'SecNum',
          [0.78, 1.48, 2.4, 1.15],
          data.number,
          s.sectionNum,
          'copper',
          true,
          'number',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text(
          'SecTitle',
          [0.78, 2.66, 8.2, 1.28],
          data.title,
          s.sectionTitle,
          'navy',
          true,
          'title',
          'left',
          {
            fontRole: 'display',
          },
        ),
        box('SecRule', [0.78, 4.1, 1.15, 0.07], 'copper'),
      )
      data.questions.forEach((q, qi) => {
        const qy = 4.44 + qi * 0.68
        push(
          text(
            `SecQNum${qi}`,
            [0.78, qy, 0.45, 0.3],
            q.index,
            12,
            'copperInk',
            true,
            `questions[${qi}].index`,
          ),
          text(
            `SecQTxt${qi}`,
            [1.3, qy, 7.4, 0.5],
            q.text,
            11.5,
            'ink',
            false,
            `questions[${qi}].text`,
          ),
        )
        if (qi < data.questions.length - 1)
          push(hRule(`SecQRule${qi}`, 0.78, qy + 0.58, 7.8, 'rule', 0.75))
      })
      push(
        text('SecFoot', [0.78, 6.84, 7.8, 0.26], data.footer, s.meta, 'muted', false, 'footer'),
        text(
          'SecPage',
          [11.4, 6.84, 1.35, 0.26],
          page,
          s.meta,
          'navy',
          false,
          'structural',
          'right',
        ),
      )
    } else {
      const [hx, hy, hw, hh] = regions.hero
      const [qx, qy0, qw] = regions.questions
      push(
        box('SecNavyPanel', [hx, hy, hw, hh], 'navy'),
        text(
          'SecKicker',
          [hx + 0.32, hy + 0.32, hw - 0.64, 0.5],
          data.kicker,
          s.label,
          'blush',
          true,
          'kicker',
        ),
        text(
          'SecNum',
          [hx + 0.32, hy + 1.04, hw - 0.64, 1.15],
          data.number,
          s.sectionNum,
          'terracotta',
          true,
          'number',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        box('SecRule', [hx + 0.32, hy + 2.34, 0.95, 0.07], 'terracotta'),
        text(
          'SecTitle',
          [hx + 0.32, hy + 2.66, hw - 0.64, 2.2],
          data.title,
          30,
          'white',
          true,
          'title',
          'left',
          {
            fontRole: 'display',
          },
        ),
      )
      data.questions.forEach((q, qi) => {
        const qy = qy0 + qi * 1.24
        push(
          shapeText(
            `SecQNum${qi}`,
            [qx, qy + 0.06, 0.44, 0.44],
            q.index,
            'copper',
            11,
            'white',
            true,
            `questions[${qi}].index`,
            { shapeKind: 'oval', padX: 0.02 },
          ),
          text(
            `SecQTxt${qi}`,
            [qx + 0.62, qy + 0.04, qw - 0.62, 0.86],
            q.text,
            13,
            'navy',
            true,
            `questions[${qi}].text`,
          ),
        )
        if (qi < data.questions.length - 1)
          push(hRule(`SecQRule${qi}`, qx, qy + 1.04, qw, 'rule', 0.85))
      })
      push(
        text('SecFoot', [0.58, 6.84, 9.6, 0.26], data.footer, s.meta, 'muted', false, 'footer'),
        text(
          'SecPage',
          [11.4, 6.84, 1.35, 0.26],
          page,
          s.meta,
          'navy',
          false,
          'structural',
          'right',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 4. COMPOSITION (charts-left | charts-right)
  // ==========================================================================
  if (role === 'composition') {
    bodyChrome()
    const [cx, cy, cw] = regions.charts
    const [sx, sy, sw] = regions.split
    const [rx, ry, rw] = regions.rail
    const isRight = layoutId === 'charts-right'
    const donutW = 3.85
    const lineX = cx + 4.12
    const lineW = cw - 4.12

    push(
      band('BandLeft', [cx, cy, donutW], data.donutTitle, 'donutTitle'),
      {
        kind: 'chart',
        chartKind: 'doughnut',
        name: 'DonutChart',
        frame: [cx, cy + 0.34, donutW, 2.72],
        holeSize: 58,
        sliceColors: ['navy', 'steel', 'mist', 'copper'],
        data: {
          categories: data.donutSlices.map((sl) => sl.label),
          series: [{ name: data.donutSeriesName, values: data.donutSlices.map((sl) => sl.value) }],
        },
        path: 'donutSlices',
      },
      text(
        'DonutCenter',
        [cx + (donutW - 1.32) / 2, cy + 1.24, 1.32, 0.56],
        data.donutCenter,
        12,
        'navy',
        true,
        'donutCenter',
        'center',
        { verticalAnchor: 'middle' },
      ),
      text(
        'DonutCap',
        [cx, cy + 3.08, donutW, 0.48],
        data.donutCaption,
        s.meta,
        'muted',
        false,
        'donutCaption',
      ),
      band('BandMid', [lineX, cy, lineW], data.lineTitle, 'lineTitle'),
      {
        kind: 'chart',
        chartKind: 'line',
        name: 'LineChart',
        frame: [lineX, cy + 0.34, lineW, 2.72],
        seriesColors: ['copper'],
        yMin: data.lineYMin,
        yMax: data.lineYMax,
        data: {
          categories: data.linePoints.map((pt) => pt.label),
          series: [{ name: data.lineSeriesName, values: data.linePoints.map((pt) => pt.value) }],
        },
        path: 'linePoints',
      },
      text(
        'LineCap',
        [lineX, cy + 3.08, lineW, 0.48],
        data.lineCaption,
        s.meta,
        'muted',
        false,
        'lineCaption',
      ),
    )

    // Proportional 2-segment split bar
    const totalCount = data.splitBar.leftCount + data.splitBar.rightCount
    const shareL = Math.min(0.76, Math.max(0.24, data.splitBar.leftCount / totalCount))
    const wA = +(sw * shareL).toFixed(3)
    const wB = +(sw - wA).toFixed(3)
    push(
      band('BandSplit', [sx, sy, 3.65], data.splitBar.title, 'splitBar.title'),
      text(
        'SplitTerm',
        [sx + sw - 2.4, sy, 2.4, 0.28],
        data.splitBar.rightMetric,
        12,
        'navy',
        true,
        'splitBar.rightMetric',
        'right',
      ),
      shapeText(
        'SplitA',
        [sx, sy + 0.38, wA, 0.38],
        data.splitBar.leftLabel,
        'slate',
        s.body,
        'white',
        true,
        'splitBar.leftLabel',
        {
          align: 'left',
          padX: 0.12,
        },
      ),
      shapeText(
        'SplitB',
        [sx + wA, sy + 0.38, wB, 0.38],
        data.splitBar.rightLabel,
        'copper',
        s.body,
        'white',
        true,
        'splitBar.rightLabel',
        {
          align: 'left',
          padX: 0.1,
        },
      ),
      text(
        'SplitCap',
        [sx, sy + 0.84, sw, 0.32],
        data.splitBar.caption,
        s.meta,
        'muted',
        false,
        'splitBar.caption',
      ),
    )

    // Commentary rail + blush cross-ref box + copper pointer
    const divX = isRight ? rx + rw + 0.24 : rx - 0.24
    push(vRule('RailDiv', divX, ry, 4.92, 'rule', 0.85))
    data.kpis.forEach((k, ki) => {
      const ky = ry + ki * 1.54
      push(
        text(
          `KpiLbl${ki}`,
          [rx, ky, rw, 0.25],
          k.label,
          s.label,
          'navy',
          true,
          `kpis[${ki}].label`,
        ),
        text(
          `KpiVal${ki}`,
          [rx, ky + 0.26, rw, 0.42],
          k.value,
          18,
          'navy',
          true,
          `kpis[${ki}].value`,
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text(
          `KpiTxt${ki}`,
          [rx, ky + 0.7, rw, 0.72],
          k.detail,
          s.body,
          'ink',
          false,
          `kpis[${ki}].detail`,
        ),
      )
    })
    push(
      text('RailVerdict', [rx, ry + 2.98, rw, 0.72], data.verdict, 11, 'navy', true, 'verdict'),
      box('CrossRefBg', [rx, ry + 3.78, rw, 1.06], 'blush'),
      text(
        'CrossRefTxt',
        [rx + 0.14, ry + 3.86, rw - 0.28, 0.92],
        data.crossRef,
        s.body,
        'ink',
        false,
        'crossRef',
      ),
      conn(
        'CrossRefPtr',
        isRight ? [rx + rw, sy + 0.57] : [rx, sy + 0.57],
        isRight ? [sx, sy + 0.57] : [sx + sw + 0.01, sy + 0.57],
        'copper',
        1.4,
        { tailEnd: { type: 'triangle', width: 'small', length: 'small' } },
      ),
    )
    return comps
  }

  // ==========================================================================
  // 5. SEGMENT DIAGNOSTIC BOARD (matrix-top | economics-rail)
  // ==========================================================================
  if (role === 'segment') {
    bodyChrome()
    const [bx, by] = regions.board
    const [ux, uy, uw] = regions.unit
    const isRail = layoutId === 'economics-rail'

    const cW = isRail ? [1.52, 2.38, 1.24, 1.18, 0.92, 1.12] : [1.95, 3.7, 1.7, 1.65, 1.15, 1.32]
    const cX = [bx]
    for (let i = 0; i < 5; i++) cX.push(cX[i] + cW[i] + (isRail ? 0.03 : 0.14))

    data.columnHeaders.forEach((h, hi) => {
      push(
        text(
          `SH${hi}`,
          [cX[hi], by, cW[hi], 0.25],
          h,
          s.label,
          'muted',
          true,
          `columnHeaders[${hi}]`,
        ),
      )
    })
    const rowPitch = isRail
      ? data.segments.length === 4
        ? 0.88
        : 1.06
      : data.segments.length === 4
        ? 0.62
        : 0.8
    const boardRowsH = data.segments.length * rowPitch
    push(
      vRule('SV1', cX[2] - (isRail ? 0.04 : 0.14), by + 0.26, boardRowsH, 'rule', 0.75),
      vRule('SV2', cX[4] - (isRail ? 0.04 : 0.1), by + 0.26, boardRowsH, 'rule', 0.75),
    )

    const maxRev = Math.max(...data.segments.map((sg) => sg.revenue)) * 1.08
    const maxGross = Math.max(45, ...data.segments.map((sg) => sg.grossPct)) * 1.15
    const revTrackW = isRail ? 2.24 : 3.6
    const grossTrackW = isRail ? 0.68 : 1.05
    const upTrackW = isRail ? 1.04 : 1.38

    data.segments.forEach((sg, i) => {
      const ry = by + 0.36 + i * rowPitch
      const col = SEG_TONES[i % SEG_TONES.length]
      const revW = Math.max(0.28, +(revTrackW * (sg.revenue / maxRev)).toFixed(3))
      const isLightBar = col === 'steel'
      const grossCol = sg.grossEmphasis ? 'copper' : 'mist'
      const dsoCol = sg.alert ? 'copperInk' : 'ink'
      const actCol = sg.actionTone === 'positive' ? 'green' : 'copperInk'
      const gw = Math.max(0.16, +(grossTrackW * (sg.grossPct / maxGross)).toFixed(3))
      push(
        text(
          `SegName${i}`,
          [cX[0], ry + 0.06, cW[0], 0.3],
          sg.name,
          11,
          'ink',
          true,
          `segments[${i}].name`,
        ),
        box(`RevBar${i}`, [cX[1], ry + 0.04, revW, 0.32], col),
        isLightBar || revW < 0.72
          ? text(
              `RevVal${i}`,
              [cX[1] + revW + 0.06, ry + 0.07, 0.7, 0.26],
              sg.revenueLabel,
              10.5,
              'navy',
              true,
              `segments[${i}].revenueLabel`,
            )
          : text(
              `RevVal${i}`,
              [cX[1] + revW - 0.64, ry + 0.07, 0.56, 0.26],
              sg.revenueLabel,
              10.5,
              'white',
              true,
              `segments[${i}].revenueLabel`,
              'right',
            ),
        box(`GrossBar${i}`, [cX[2], ry + 0.12, gw, 0.16], grossCol),
        text(
          `GrossVal${i}`,
          [cX[2] + gw + 0.06, ry + 0.07, 0.62, 0.26],
          `${sg.grossPct}%`,
          10.5,
          sg.grossEmphasis ? 'copperInk' : 'ink',
          true,
          'derived',
        ),
        text(
          `UpVal${i}`,
          [cX[3], ry - 0.07, 0.72, 0.25],
          `${sg.retentionPct}%`,
          s.body,
          'ink',
          true,
          'derived',
        ),
        box(`UpTrack${i}`, [cX[3], ry + 0.2, upTrackW, 0.11], 'chevron'),
        box(
          `UpFill${i}`,
          [cX[3], ry + 0.2, +(upTrackW * (sg.retentionPct / 100)).toFixed(3), 0.11],
          'steel',
        ),
        text(
          `Dso${i}`,
          [cX[4], ry + 0.07, cW[4], 0.26],
          sg.cycleLabel,
          10.5,
          dsoCol,
          sg.alert,
          `segments[${i}].cycleLabel`,
        ),
        text(
          `Act${i}`,
          [cX[5], ry + 0.07, cW[5], 0.28],
          sg.actionLabel,
          s.label,
          actCol,
          true,
          `segments[${i}].actionLabel`,
        ),
      )
    })

    const axisY = by + 0.38 + boardRowsH + 0.06
    push(hRule('RevAxis', cX[1], axisY, revTrackW, 'muted', 0.85))
    const axisStep = Math.ceil(maxRev / 3 / 10) * 10 || 10
    for (let t = 0; t <= 3; t++) {
      const val = t * axisStep
      if (val > maxRev * 1.05) continue
      const txX = cX[1] + Math.min(1, val / maxRev) * revTrackW - 0.2
      push(
        text(
          `RevTick${t}`,
          [txX, axisY + 0.06, 0.48, 0.25],
          String(val),
          s.meta,
          'muted',
          false,
          'derived',
          'center',
        ),
      )
    }

    const unit = data.unitEconomics
    const costShare = unit.costPct / 100
    if (!isRail) {
      push(
        box('SegNoteBg', [6.88, 4.38, 5.86, 0.68], 'blush'),
        text('SegNoteTxt', [7.04, 4.48, 5.54, 0.5], data.callout, s.body, 'ink', false, 'callout'),
        conn('SegArrow', [6.88, 4.48], [5.15, 3.16], 'copper', 1.35, {
          tailEnd: { type: 'triangle', width: 'small', length: 'small' },
        }),
        band('BandUnit', [ux, uy, 4.95], unit.title, 'unitEconomics.title'),
        text(
          'UnitHero',
          [ux, uy + 0.4, 2.08, 0.38],
          unit.heroValue,
          16,
          'navy',
          true,
          'unitEconomics.heroValue',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text(
          'UnitSub',
          [ux, uy + 0.8, 2.08, 0.26],
          unit.heroCaption,
          s.meta,
          'muted',
          false,
          'unitEconomics.heroCaption',
        ),
      )
      const unitW = 4.45
      const costW = +(unitW * costShare).toFixed(3)
      const gpW = +(unitW - costW).toFixed(3)
      push(
        box('UnitCost', [ux + 2.26, uy + 0.44, costW, 0.36], 'steel'),
        box('UnitGp', [ux + 2.26 + costW, uy + 0.44, gpW, 0.36], 'copper'),
        text(
          'UnitCostLbl',
          [ux + 2.26, uy + 0.86, costW, 0.26],
          unit.costLabel,
          s.body,
          'ink',
          false,
          'unitEconomics.costLabel',
          'center',
        ),
        text(
          'UnitGpLbl',
          [ux + 2.26 + costW - 0.1, uy + 0.86, Math.max(1.2, gpW + 0.2), 0.26],
          unit.marginLabel,
          s.body,
          'copperInk',
          true,
          'unitEconomics.marginLabel',
          'center',
        ),
        text(
          'UnitMargin',
          [ux + 7.84, uy + 0.42, 4.32, 0.34],
          unit.summaryHeadline,
          14,
          'navy',
          true,
          'unitEconomics.summaryHeadline',
        ),
        text(
          'UnitRecon',
          [ux + 7.84, uy + 0.8, 4.32, 0.48],
          unit.reconciliation,
          s.meta,
          'muted',
          false,
          'unitEconomics.reconciliation',
        ),
      )
    } else {
      push(
        vRule('RailDiv', ux - 0.18, uy, 4.9, 'rule', 0.85),
        shapeText(
          'BandUnit',
          [ux, uy, uw, 0.48],
          unit.title,
          'copper',
          s.label,
          'white',
          true,
          'unitEconomics.title',
          { align: 'left', padX: 0.1 },
        ),
        text(
          'UnitHero',
          [ux, uy + 0.56, uw, 0.42],
          unit.heroValue,
          18,
          'navy',
          true,
          'unitEconomics.heroValue',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
        text(
          'UnitSub',
          [ux, uy + 0.98, uw, 0.26],
          unit.heroCaption,
          s.meta,
          'muted',
          false,
          'unitEconomics.heroCaption',
        ),
      )
      const costW = +(uw * costShare).toFixed(3)
      const gpW = +(uw - costW).toFixed(3)
      push(
        box('UnitCost', [ux, uy + 1.32, costW, 0.34], 'steel'),
        box('UnitGp', [ux + costW, uy + 1.32, gpW, 0.34], 'copper'),
        text(
          'UnitCostLbl',
          [ux, uy + 1.72, uw, 0.26],
          unit.costLabel,
          s.body,
          'ink',
          false,
          'unitEconomics.costLabel',
        ),
        text(
          'UnitGpLbl',
          [ux, uy + 1.98, uw, 0.26],
          unit.marginLabel,
          s.body,
          'copperInk',
          true,
          'unitEconomics.marginLabel',
        ),
        hRule('UnitDiv', ux, uy + 2.28, uw, 'rule', 0.75),
        text(
          'UnitMargin',
          [ux, uy + 2.38, uw, 0.58],
          unit.summaryHeadline,
          13,
          'navy',
          true,
          'unitEconomics.summaryHeadline',
        ),
        text(
          'UnitRecon',
          [ux, uy + 2.98, uw, 0.62],
          unit.reconciliation,
          s.meta,
          'muted',
          false,
          'unitEconomics.reconciliation',
        ),
        box('SegNoteBg', [ux, uy + 3.68, uw, 1.24], 'blush'),
        text(
          'SegNoteTxt',
          [ux + 0.14, uy + 3.78, uw - 0.28, 1.06],
          data.callout,
          s.body,
          'ink',
          false,
          'callout',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 6. HISTORICAL TREND + CASH BRIDGE WATERFALL (stack-left | bridge-top)
  // ==========================================================================
  if (role === 'bridge') {
    bodyChrome()
    const [tx0, ty0, tw0, th0] = regions.trend
    const [px0, py0, pw0, ph0] = regions.progression
    const [bx0, by0, bw0] = regions.bridge
    const [nx0, ny0, nw0] = regions.notes

    // Native 2-series trend column chart
    push(
      band('BandTrend', [tx0, ty0, Math.min(tw0, 4.95)], data.trend.title, 'trend.title'),
      {
        kind: 'chart',
        chartKind: 'column',
        name: 'TrendCol',
        frame: [tx0, ty0 + 0.32, tw0, th0 - 0.32],
        seriesColors: ['navy', 'copper'],
        showLegend: true,
        gapWidth: 75,
        data: {
          categories: data.trend.categories,
          series: data.trend.series.map((sr) => ({ name: sr.name, values: sr.values })),
        },
        path: 'trend.series',
      },
      vRule('TrendDiv', px0 - 0.26, py0, ph0, 'rule', 0.85),
      text(
        'Prog1Lbl',
        [px0, py0, pw0, 0.25],
        data.progression.firstLabel,
        s.label,
        'muted',
        true,
        'progression.firstLabel',
      ),
      text(
        'Prog1Val',
        [px0, py0 + 0.25, pw0, 0.4],
        data.progression.firstValue,
        17,
        'copperInk',
        true,
        'progression.firstValue',
        'left',
        {
          fontRole: 'numeral',
        },
      ),
      text(
        'Prog2Lbl',
        [px0, py0 + 0.68, pw0, 0.25],
        data.progression.secondLabel,
        s.label,
        'muted',
        true,
        'progression.secondLabel',
      ),
      text(
        'Prog2Val',
        [px0, py0 + 0.94, pw0, 0.4],
        data.progression.secondValue,
        17,
        'navy',
        true,
        'progression.secondValue',
        'left',
        {
          fontRole: 'numeral',
        },
      ),
      text(
        'ProgSum',
        [px0, py0 + 1.4, pw0, 0.52],
        data.progression.summary,
        11,
        'navy',
        true,
        'progression.summary',
      ),
      text(
        'ProgFoot',
        [px0, py0 + 1.96, pw0, 0.48],
        data.progression.note,
        s.meta,
        'muted',
        false,
        'progression.note',
      ),
    )

    // Data-derived waterfall bridge
    push(band('BandBridge', [bx0, by0, Math.min(bw0, 5.25)], data.bridge.title, 'bridge.title'))
    const items = data.bridge.items
    const startX = bx0 + 0.24
    const usableW = bw0 - 0.32
    const slotW = usableW / items.length
    const barW = Math.min(0.68, slotW * 0.66)
    const bTopY = by0 + 0.44
    const bBaseY = by0 + 1.78
    const bH = bBaseY - bTopY
    const peakV = Math.max(1, ...items.map((it) => Math.abs(it.value))) * 1.14

    push(hRule('BrAxis', startX - 0.14, bBaseY, usableW + 0.14, 'muted', 0.85))
    let running = 0
    items.forEach((it, i) => {
      const cx = startX + i * slotW
      const yOf = (v) => bBaseY - (Math.max(0, v) / peakV) * bH
      let topV
      let botV
      if (it.kind === 'total') {
        topV = it.value
        botV = 0
        running = it.value
      } else {
        topV = running
        botV = running + it.value
        running = botV
      }
      const ry = yOf(Math.max(topV, botV))
      const rh = Math.max(0.12, Math.abs(yOf(topV) - yOf(botV)))
      const col = it.kind === 'total' ? 'copper' : 'slate'
      const valStr = Number.isInteger(it.value) ? String(it.value) : it.value.toFixed(1)
      push(
        box(`BrBar${i}`, [cx, ry, barW, rh], col),
        text(
          `BrVal${i}`,
          [cx - 0.1, Math.max(by0 + 0.28, ry - 0.26), barW + 0.2, 0.25],
          valStr,
          s.meta,
          it.kind === 'total' ? 'navy' : 'slate',
          true,
          'derived',
          'center',
        ),
        text(
          `BrLbl${i}`,
          [cx - 0.14, bBaseY + 0.04, barW + 0.28, 0.36],
          it.label,
          s.meta,
          'ink',
          false,
          `bridge.items[${i}].label`,
          'center',
        ),
      )
      if (i < items.length - 1) {
        push(hRule(`BrConn${i}`, cx + barW, yOf(running), slotW - barW, 'muted', 0.75))
      }
    })
    push(
      text(
        'BrRecon',
        [bx0, bBaseY + 0.44, bw0, 0.25],
        data.bridge.reconciliation,
        s.meta,
        'ink',
        true,
        'bridge.reconciliation',
        'center',
      ),
    )

    data.bridge.notes.forEach((n, ni) => {
      const ny = ny0 + ni * 0.34
      push(
        box(`BrSq${ni}`, [nx0, ny + 0.06, 0.1, 0.1], 'slate'),
        text(
          `BrNt${ni}`,
          [nx0 + 0.18, ny, nw0 - 0.18, 0.28],
          n,
          s.body,
          'ink',
          false,
          `bridge.notes[${ni}]`,
        ),
      )
    })
    push(
      text(
        'BrTake',
        [nx0, ny0 + 1.44, nw0, 0.28],
        data.bridge.takeaway,
        12,
        'navy',
        true,
        'bridge.takeaway',
      ),
      text(
        'BrKey',
        [nx0, ny0 + 1.74, nw0, 0.25],
        data.bridge.legendKey,
        s.meta,
        'muted',
        false,
        'bridge.legendKey',
      ),
    )
    return comps
  }

  // ==========================================================================
  // 7. RISK & CONDITION REGISTER TABLE (table-full | table-split)
  // ==========================================================================
  if (role === 'risk') {
    bodyChrome()
    const [tx0, ty0, tw0, th0] = regions.table
    const [sx, sy, sw, sh] = regions.synthesis
    const isSplit = layoutId === 'table-split'

    const headH = 0.5
    const rowH = (th0 - headH) / data.rows.length
    let rowCursor = 0
    data.groups.forEach((g, gi) => {
      const gy = ty0 + headH + rowCursor * rowH + 0.04
      const gh = g.rowCount * rowH - 0.08
      const barCol = g.tone === 'navy' ? 'navy' : g.tone === 'copper' ? 'copper' : 'steel'
      push(
        box(`CatBar${gi}`, [tx0 - 0.14, gy, 0.08, gh], barCol),
        text(
          `CatLbl${gi}`,
          [0.42, gy + gh / 2 - 0.14, 0.66, 0.28],
          g.label,
          s.meta,
          barCol === 'steel' ? 'slate' : barCol,
          true,
          `groups[${gi}].label`,
          'right',
          {
            verticalAnchor: 'middle',
          },
        ),
      )
      rowCursor += g.rowCount
    })

    const colWidths = isSplit
      ? [1.56, 1.42, 1.66, 1.66, 0.88, 1.0]
      : [2.04, 1.96, 2.38, 2.48, 1.22, 1.38]
    const cells = [
      data.headers,
      ...data.rows.map((r) => [r.gap, r.evidence, r.impact, r.condition, r.owner, r.status]),
    ]
    const cellStyles = {}
    data.rows.forEach((r, ri) => {
      const isAlert = r.statusTone === 'alert'
      cellStyles[`${ri + 1}:5`] = {
        fill: isAlert ? 'blush' : 'chevron',
        color: isAlert ? 'copperInk' : 'navy',
        bold: true,
        align: 'center',
      }
    })
    push({
      kind: 'table',
      name: 'RiskTable',
      frame: [tx0, ty0, tw0, th0],
      cells,
      colWidths,
      headerH: headH,
      cellSizePt: s.table,
      boldCols: [0],
      cellStyles,
      path: 'rows',
    })

    if (isSplit) {
      push(
        box('SynthBg', [sx, sy, sw, sh], 'blush'),
        text(
          'SynthHead',
          [sx + 0.18, sy + 0.22, sw - 0.36, 0.26],
          data.synthesisTitle,
          s.label,
          'copperInk',
          true,
          'synthesisTitle',
        ),
        hRule('SynthDiv', sx + 0.18, sy + 0.54, sw - 0.36, 'copper', 1.1),
        text(
          'RiskSynth',
          [sx + 0.18, sy + 0.72, sw - 0.36, sh - 0.92],
          data.synthesis,
          11,
          'navy',
          true,
          'synthesis',
        ),
      )
    } else {
      push(
        shapeText(
          'SynthHead',
          [sx, sy + 0.02, 1.58, 0.28],
          data.synthesisTitle,
          'blush',
          s.meta,
          'copperInk',
          true,
          'synthesisTitle',
          { padX: 0.06 },
        ),
        text(
          'RiskSynth',
          [sx + 1.72, sy, sw - 1.72, sh],
          data.synthesis,
          10.5,
          'navy',
          true,
          'synthesis',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 8. VALUATION TRIANGULATION (stack-classic | matrix-left)
  // ==========================================================================
  if (role === 'valuation') {
    bodyChrome()
    const [rgX, rgY, rgW] = regions.range
    const [scX, scY, scW] = regions.scenarios
    const [snX, snY, snW] = regions.sensitivity
    const [asX, asY, asW, asH] = regions.assumptions
    const isMatrixLeft = layoutId === 'matrix-left'
    const rg = data.range

    // Football-field range strip
    push(
      band('BandComps', [rgX, rgY, Math.min(rgW, 3.85)], rg.title, 'range.title'),
      text(
        'CompsFormula',
        isMatrixLeft ? [rgX, rgY + 0.34, rgW, 0.25] : [rgX + rgW - 4.94, rgY, 4.94, 0.26],
        rg.formula,
        s.meta,
        'muted',
        false,
        'range.formula',
        isMatrixLeft ? 'left' : 'right',
      ),
    )
    const axX = isMatrixLeft ? rgX + 0.56 : rgX + 1.07
    const axW = isMatrixLeft ? rgW - 1.12 : 8.95
    const barY = isMatrixLeft ? rgY + 1.16 : rgY + 0.82
    const mapX = (v) => +(axX + ((v - rg.axisMin) / (rg.axisMax - rg.axisMin)) * axW).toFixed(3)
    const bx0 = mapX(rg.low)
    const bx1 = mapX(rg.high)
    const recX = mapX(rg.recommended)
    const askX = mapX(rg.ask)
    push(
      box('RangeBar', [bx0, barY, Math.max(0.2, bx1 - bx0), 0.32], 'chevron', {
        line: 'navy',
        lineWidthPt: 1.0,
      }),
      text(
        'RangeMin',
        [bx0 - 0.62, barY + 0.04, 0.56, 0.25],
        rg.lowLabel,
        s.body,
        'navy',
        true,
        'range.lowLabel',
        'right',
      ),
      text(
        'RangeMax',
        [bx1 + 0.06, barY + 0.04, 0.56, 0.25],
        rg.highLabel,
        s.body,
        'navy',
        true,
        'range.highLabel',
        'left',
      ),
      box('RecDiam', [recX - 0.11, barY + 0.05, 0.22, 0.22], 'copper', { shapeKind: 'diamond' }),
      box('AskDiam', [askX - 0.11, barY + 0.05, 0.22, 0.22], 'navy', { shapeKind: 'diamond' }),
      text(
        'AskLbl',
        [Math.max(rgX, Math.min(rgX + rgW - 2.4, askX - 1.2)), barY - 0.5, 2.4, 0.48],
        rg.askLabel,
        s.meta,
        'navy',
        true,
        'range.askLabel',
        'center',
      ),
      hRule('ValAxis', axX, barY + 0.42, axW, 'muted', 0.85),
    )
    const tickCount = 4
    for (let ti = 0; ti <= tickCount; ti++) {
      const tv = Math.round(rg.axisMin + ((rg.axisMax - rg.axisMin) * ti) / tickCount)
      const txPos = mapX(tv)
      push(
        vRule(`ValTick${ti}`, txPos, barY + 0.36, 0.12, 'muted', 0.85),
        text(
          `ValTkLbl${ti}`,
          [txPos - 0.28, barY + 0.48, 0.56, 0.25],
          String(tv),
          s.meta,
          'muted',
          false,
          'derived',
          'center',
        ),
      )
    }
    push(
      text(
        'RecLbl',
        [Math.max(rgX, Math.min(rgX + rgW - 3.4, recX - 1.7)), barY + 0.72, 3.4, 0.26],
        rg.recommendedLabel,
        s.body,
        'copperInk',
        true,
        'range.recommendedLabel',
        'center',
      ),
    )

    // 3-point scenario probability track
    push(band('BandDcf', [scX, scY, Math.min(scW, 3.85)], data.scenariosTitle, 'scenariosTitle'))
    const lineY = scY + (isMatrixLeft ? 0.72 : 0.54)
    const trX = isMatrixLeft ? scX + 0.22 : scX + 1.07
    const trW = isMatrixLeft ? scW - 0.44 : 8.95
    push(hRule('ScenLine', trX, lineY, trW, 'rule', 1.25))
    const dotXs = [trX + trW * 0.17, trX + trW * 0.5, trX + trW * 0.83]
    data.scenarios.forEach((sc, si) => {
      const dx = dotXs[si]
      const scFit = text(
        `ScLbl${si}`,
        [dx - (isMatrixLeft ? 0.92 : 1.05), lineY + 0.16, isMatrixLeft ? 1.84 : 2.1, 0.34],
        `${sc.label} ${sc.valueText} · ${sc.probability}%`,
        s.body,
        sc.focus ? 'navy' : 'ink',
        sc.focus,
        `scenarios[${si}].label`,
        'center',
      )
      scFit.paths = [`scenarios[${si}].label`, `scenarios[${si}].valueText`]
      push(
        box(`ScDot${si}`, [dx - 0.09, lineY - 0.09, 0.18, 0.18], sc.focus ? 'navy' : 'steel', {
          shapeKind: 'oval',
        }),
        scFit,
      )
    })
    if (isMatrixLeft) {
      push(
        hRule('ProbDiv', scX, lineY + 0.72, scW, 'rule', 0.75),
        text(
          'ProbLbl',
          [scX, lineY + 0.88, 3.0, 0.26],
          data.weightedLabel,
          s.meta,
          'muted',
          false,
          'weightedLabel',
        ),
        text(
          'ProbVal',
          [scX + 3.1, lineY + 0.82, scW - 3.1, 0.38],
          data.weightedValue,
          16,
          'navy',
          true,
          'weightedValue',
          'right',
          {
            fontRole: 'numeral',
          },
        ),
      )
    } else {
      push(
        text(
          'ProbLbl',
          [scX + scW - 1.84, scY + 0.29, 1.84, 0.25],
          data.weightedLabel,
          s.meta,
          'muted',
          false,
          'weightedLabel',
        ),
        text(
          'ProbVal',
          [scX + scW - 1.84, scY + 0.56, 1.84, 0.38],
          data.weightedValue,
          16,
          'navy',
          true,
          'weightedValue',
          'left',
          {
            fontRole: 'numeral',
          },
        ),
      )
    }

    // Native sensitivity table
    const sn = data.sensitivity
    const tblW = snW
    const c0 = +(tblW * 0.31).toFixed(3)
    const cRest = +((tblW - c0) / 3).toFixed(3)
    const cells = [
      [sn.cornerHeader, ...sn.colHeaders],
      ...sn.rows.map((r) => [r.label, ...r.values]),
    ]
    const cellStyles = {}
    for (let r = 0; r < cells.length; r++) {
      for (let col = 0; col < cells[0].length; col++) {
        const isColHead = r === 0 && col > 0
        const isRowHead = col === 0
        const isBase = r === sn.baseRow + 1 && col === sn.baseCol + 1
        cellStyles[`${r}:${col}`] = {
          fill: isColHead ? 'navy' : isRowHead ? 'chevron' : isBase ? 'blush' : 'paper',
          color: isColHead ? 'white' : isBase ? 'copperInk' : 'navy',
          bold: isColHead || isRowHead || isBase,
          align: 'center',
        }
      }
    }
    const tblH = isMatrixLeft ? 1.62 : 1.46
    push(
      band('BandSens', [snX, snY, Math.min(snW, 4.7)], sn.title, 'sensitivity.title'),
      {
        kind: 'table',
        name: 'SensTable',
        frame: [snX, snY + 0.36, tblW, tblH],
        cells,
        colWidths: [c0, cRest, cRest, cRest],
        headerH: 0.38,
        cellSizePt: s.table,
        centerCols: [0, 1, 2, 3],
        cellStyles,
        path: 'sensitivity.rows',
      },
      text(
        'SensNote',
        [snX, snY + 0.36 + tblH + 0.08, snW, 0.25],
        sn.footnote,
        s.meta,
        'muted',
        false,
        'sensitivity.footnote',
      ),
    )

    // Blush assumptions box
    push(
      box('AssumpBg', [asX, asY, asW, asH], 'blush'),
      text(
        'AssumpHead',
        [asX + 0.18, asY + 0.12, asW - 0.36, 0.25],
        data.assumptionsTitle,
        s.label,
        'navy',
        true,
        'assumptionsTitle',
      ),
      text(
        'AssumpTxt',
        [asX + 0.18, asY + 0.4, asW - 0.36, asH - 0.5],
        data.assumptions.join('\n'),
        s.body,
        'ink',
        false,
        'assumptions',
      ),
    )
    return comps
  }

  // ==========================================================================
  // 9. BENCHMARK: NATIVE 2-SERIES COLUMN + NATIVE COMPS TABLE (chart-left | chart-top)
  // ==========================================================================
  if (role === 'benchmark') {
    bodyChrome()
    const [cx, cy, cw, ch] = regions.chart
    const [tx0, ty0, tw0, th0] = regions.table
    const [nx, ny, nw, nh] = regions.note
    const isTop = layoutId === 'chart-top'

    push(band('BandBmChart', [cx, cy, Math.min(cw, 5.65)], data.chart.title, 'chart.title'), {
      kind: 'chart',
      chartKind: 'column',
      name: 'BmChart',
      frame: [cx, cy + 0.36, cw, isTop ? ch - 0.36 : 3.65],
      seriesColors: ['copper', 'navy'],
      showLegend: true,
      gapWidth: 70,
      data: {
        categories: data.chart.categories,
        series: data.chart.series.map((sr) => ({ name: sr.name, values: sr.values })),
      },
      path: 'chart.series',
    })
    if (!isTop) {
      push(
        text(
          'BmChartNote',
          [cx, cy + 4.1, cw, 0.48],
          data.chart.caption,
          s.meta,
          'muted',
          false,
          'chart.caption',
        ),
      )
    }

    const colWidths = isTop ? [4.36, 2.6, 2.6, 2.6] : [2.46, 1.32, 1.32, 1.08]
    const cells = [
      data.tableHeaders,
      ...data.peers.map((p) => [p.name, p.metric1, p.metric2, p.metric3]),
    ]
    const cellStyles = {}
    data.peers.forEach((p, pi) => {
      if (p.focus) {
        for (let c = 0; c < 4; c++) {
          cellStyles[`${pi + 1}:${c}`] = {
            fill: 'blush',
            color: 'copperInk',
            bold: true,
            align: c === 0 ? 'left' : 'right',
          }
        }
      }
    })
    push(
      band('BandBmTbl', [tx0, ty0, Math.min(tw0, 6.18)], data.tableTitle, 'tableTitle'),
      {
        kind: 'table',
        name: 'BmTable',
        frame: [tx0, ty0 + 0.36, tw0, th0 - 0.36],
        cells,
        colWidths,
        headerH: 0.44,
        cellSizePt: s.table,
        rightCols: [1, 2, 3],
        cellStyles,
        path: 'peers',
      },
      box('BmNoteBg', [nx, ny, nw, nh], 'blush'),
      text(
        'BmNoteHead',
        [nx + 0.18, ny + 0.12, nw - 0.36, 0.25],
        data.noteTitle,
        s.label,
        'copperInk',
        true,
        'noteTitle',
      ),
      text(
        'BmNoteTxt',
        [nx + 0.18, ny + 0.4, nw - 0.36, isTop ? nh - 1.14 : nh - 0.5],
        data.noteBody,
        s.body,
        'ink',
        false,
        'noteBody',
      ),
    )
    if (isTop) {
      push(
        text(
          'BmChartNote',
          [nx + 0.18, ny + nh - 0.72, nw - 0.36, 0.68],
          data.chart.caption,
          s.meta,
          'muted',
          false,
          'chart.caption',
        ),
      )
    }
    return comps
  }

  // ==========================================================================
  // 10. PROPOSITION LIST: DEEP-NAVY PILLAR + COPPER CIRCLES (pillar-left | pillar-right)
  // ==========================================================================
  if (role === 'proposition') {
    bodyChrome()
    const [px, py, pw, ph] = regions.pillar
    const [ix, itemY, iw, ih] = regions.items

    push(
      box('PillarBg', [px, py, pw, ph], 'navy'),
      text(
        'PillarTag',
        [px + 0.24, py + 0.24, pw - 0.48, 0.25],
        data.pillar.tag,
        s.label,
        'blush',
        true,
        'pillar.tag',
      ),
      box('PillarRule', [px + 0.24, py + 0.56, 0.72, 0.05], 'terracotta'),
      text(
        'PillarHead',
        [px + 0.24, py + 0.78, pw - 0.48, 1.15],
        data.pillar.heading,
        18,
        'white',
        true,
        'pillar.heading',
        'left',
        {
          fontRole: 'display',
        },
      ),
      text(
        'PillarBody',
        [px + 0.24, py + 2.04, pw - 0.48, 1.32],
        data.pillar.body,
        s.body,
        'blush',
        false,
        'pillar.body',
      ),
      hRule('PillarDiv', px + 0.24, py + 3.54, pw - 0.48, 'slate', 0.85),
      text(
        'PillarMetricLbl',
        [px + 0.24, py + 3.7, pw - 0.48, 0.25],
        data.pillar.metricLabel,
        s.meta,
        'blush',
        false,
        'pillar.metricLabel',
      ),
      text(
        'PillarMetricVal',
        [px + 0.24, py + 3.96, pw - 0.48, 0.46],
        data.pillar.metricValue,
        24,
        'white',
        true,
        'pillar.metricValue',
        'left',
        {
          fontRole: 'numeral',
        },
      ),
      text(
        'PillarMetricSub',
        [px + 0.24, py + 4.44, pw - 0.48, 0.28],
        data.pillar.metricCaption,
        s.meta,
        'blush',
        false,
        'pillar.metricCaption',
      ),
    )

    const step = ih / data.items.length
    data.items.forEach((it, idx) => {
      const y = itemY + idx * step
      const numStr = it.index ?? String(idx + 1).padStart(2, '0')
      push(
        shapeText(
          `PropNum${idx}`,
          [ix, y + 0.12, 0.44, 0.44],
          numStr,
          'copper',
          11,
          'white',
          true,
          it.index ? `items[${idx}].index` : 'structural',
          {
            shapeKind: 'oval',
            padX: 0.02,
          },
        ),
        text(
          `PropHead${idx}`,
          [ix + 0.6, y + 0.04, iw - 2.26, 0.28],
          it.heading,
          12,
          'navy',
          true,
          `items[${idx}].heading`,
        ),
        text(
          `PropDesc${idx}`,
          [ix + 0.6, y + 0.34, iw - 2.26, Math.max(0.46, step - 0.46)],
          it.detail,
          s.body,
          'ink',
          false,
          `items[${idx}].detail`,
        ),
        shapeText(
          `PropTag${idx}`,
          [ix + iw - 1.5, y + 0.16, 1.5, 0.28],
          it.tag,
          'blush',
          s.meta,
          'copperInk',
          true,
          `items[${idx}].tag`,
          {
            padX: 0.06,
          },
        ),
      )
      if (idx < data.items.length - 1)
        push(hRule(`PropRule${idx}`, ix, y + step - 0.1, iw, 'rule', 0.75))
    })
    return comps
  }

  // ==========================================================================
  // 11. FIELD ASSET DOSSIER WITH EDITABLE pictureFill PLATES (triptych-plates | feature-split)
  // ==========================================================================
  if (role === 'dossier') {
    bodyChrome()
    const [gx, gy, gw, gh] = regions.gallery
    const isSplit = layoutId === 'feature-split'
    const count = data.plates.length

    if (!isSplit) {
      const gap = 0.26
      const cw = (gw - gap * (count - 1)) / count
      data.plates.forEach((pl, i) => {
        const cx = gx + i * (cw + gap)
        push(
          band(`DosBand${i}`, [cx, gy, cw], pl.bandTitle, `plates[${i}].bandTitle`),
          architecturalPlate(
            [cx, gy + 0.34, cw, 2.74],
            i + 1,
            preview,
            MOTIFS[i % MOTIFS.length],
            false,
            pl.emphasis,
          ),
          text(
            `DosMetric${i}`,
            [cx, gy + 3.22, cw, 0.3],
            pl.metric,
            12,
            pl.emphasis ? 'copperInk' : 'navy',
            true,
            `plates[${i}].metric`,
          ),
          hRule(`DosRule${i}`, cx, gy + 3.56, cw, 'rule', 0.75),
          text(
            `DosDesc${i}`,
            [cx, gy + 3.66, cw, 1.1],
            pl.detail,
            s.body,
            'ink',
            false,
            `plates[${i}].detail`,
          ),
        )
      })
    } else {
      const leadW = 6.08
      const sideX = gx + leadW + 0.32
      const sideW = gw - leadW - 0.32
      const lead = data.plates[0]
      push(
        band('DosBand0', [gx, gy, leadW], lead.bandTitle, 'plates[0].bandTitle'),
        architecturalPlate(
          [gx, gy + 0.34, leadW, 3.16],
          1,
          preview,
          MOTIFS[0],
          false,
          lead.emphasis,
        ),
        text(
          'DosMetric0',
          [gx, gy + 3.62, leadW, 0.3],
          lead.metric,
          12.5,
          lead.emphasis ? 'copperInk' : 'navy',
          true,
          'plates[0].metric',
        ),
        hRule('DosRule0', gx, gy + 3.96, leadW, 'rule', 0.75),
        text(
          'DosDesc0',
          [gx, gy + 4.06, leadW, 0.74],
          lead.detail,
          s.body,
          'ink',
          false,
          'plates[0].detail',
        ),
      )
      const rest = data.plates.slice(1)
      const slotH = (gh - (rest.length - 1) * 0.24) / rest.length
      rest.forEach((pl, ri) => {
        const i = ri + 1
        const sy = gy + ri * (slotH + 0.24)
        const pW = 2.48
        const tX = sideX + pW + 0.22
        const tW = sideW - pW - 0.22
        push(
          band(`DosBand${i}`, [sideX, sy, sideW], pl.bandTitle, `plates[${i}].bandTitle`),
          architecturalPlate(
            [sideX, sy + 0.34, pW, slotH - 0.4],
            i + 1,
            preview,
            MOTIFS[i % MOTIFS.length],
            false,
            pl.emphasis,
          ),
          text(
            `DosMetric${i}`,
            [tX, sy + 0.38, tW, 0.36],
            pl.metric,
            11.5,
            pl.emphasis ? 'copperInk' : 'navy',
            true,
            `plates[${i}].metric`,
          ),
          hRule(`DosRule${i}`, tX, sy + 0.8, tW, 'rule', 0.75),
          text(
            `DosDesc${i}`,
            [tX, sy + 0.9, tW, Math.max(0.76, slotH - 0.96)],
            pl.detail,
            s.body,
            'ink',
            false,
            `plates[${i}].detail`,
          ),
        )
      })
    }
    return comps
  }

  // ==========================================================================
  // 12. APPROVAL GOVERNANCE CHECKLIST + TIMELINE (timeline-bottom | timeline-rail)
  // ==========================================================================
  if (role === 'approval') {
    bodyChrome()
    const [gx, gy0, gw] = regions.groups
    const [tx, ty, tw, th] = regions.timeline
    const isRail = layoutId === 'timeline-rail'

    const stX = isRail ? gx + 5.76 : 9.52
    const dueX = isRail ? gx + 6.92 : 10.72
    const ownX = isRail ? gx + 7.82 : 11.68
    const txtW = stX - gx - 0.32
    const stW = 1.12
    const dunitW = 0.86
    const ownW = isRail ? gw - 7.82 : 1.06

    push(
      text(
        'ApH0',
        [stX, gy0 - 0.02, stW, 0.25],
        data.columnHeaders[0],
        s.meta,
        'muted',
        true,
        'columnHeaders[0]',
      ),
      text(
        'ApH1',
        [dueX, gy0 - 0.02, dunitW, 0.25],
        data.columnHeaders[1],
        s.meta,
        'muted',
        true,
        'columnHeaders[1]',
      ),
      text(
        'ApH2',
        [ownX, gy0 - 0.02, ownW, 0.25],
        data.columnHeaders[2],
        s.meta,
        'muted',
        true,
        'columnHeaders[2]',
      ),
      vRule('ApV0', stX - 0.1, gy0 + 0.22, isRail ? 4.8 : 3.84, 'rule', 0.75),
      vRule('ApV1', ownX - 0.1, gy0 + 0.22, isRail ? 4.8 : 3.84, 'rule', 0.75),
    )

    const totalRows = data.groups.reduce((acc, g) => acc + g.rows.length, 0)
    const rowPitch = isRail ? Math.min(0.4, 3.8 / Math.max(1, totalRows)) : 0.285
    let curY = gy0 + 0.22
    data.groups.forEach((g, gi) => {
      const gh = 0.26 + g.rows.length * rowPitch
      const barCol = g.tone === 'navy' ? 'navy' : g.tone === 'copper' ? 'copper' : 'steel'
      const titleCol = g.tone === 'copper' ? 'copperInk' : 'navy'
      const titleW = txtW - 0.1
      push(
        box(`GrpBar${gi}`, [gx, curY, 0.08, gh - 0.05], barCol),
        text(
          `GrpTitle${gi}`,
          [gx + 0.2, curY, titleW, 0.25],
          g.title,
          s.label,
          titleCol,
          true,
          `groups[${gi}].title`,
        ),
      )
      g.rows.forEach((r, ri) => {
        const ry = curY + 0.26 + ri * rowPitch
        const stCol =
          r.statusTone === 'positive'
            ? 'green'
            : r.statusTone === 'alert'
              ? 'copperInk'
              : r.statusTone === 'navy'
                ? 'navy'
                : 'muted'
        push(
          text(
            `ApTxt_${gi}_${ri}`,
            [gx + 0.2, ry, txtW, rowPitch - 0.03],
            r.text,
            s.body,
            'ink',
            false,
            `groups[${gi}].rows[${ri}].text`,
          ),
          text(
            `ApSt_${gi}_${ri}`,
            [stX, ry, stW, 0.25],
            r.state,
            s.meta,
            stCol,
            r.state !== '—',
            `groups[${gi}].rows[${ri}].state`,
          ),
          text(
            `ApDue_${gi}_${ri}`,
            [dueX, ry, dunitW, 0.25],
            r.due,
            s.meta,
            'navy',
            r.due !== '—',
            `groups[${gi}].rows[${ri}].due`,
          ),
          text(
            `ApOwn_${gi}_${ri}`,
            [ownX, ry, ownW, 0.25],
            r.owner,
            s.meta,
            'muted',
            false,
            `groups[${gi}].rows[${ri}].owner`,
          ),
        )
        if (ri < g.rows.length - 1)
          push(hRule(`ApR_${gi}_${ri}`, gx + 0.2, ry + rowPitch - 0.03, txtW, 'rule', 0.6))
      })
      curY += gh + (isRail ? 0.16 : 0.1)
    })

    if (!isRail) {
      push(
        text(
          'TlHead',
          [tx, ty, 6.8, 0.25],
          data.timelineTitle,
          s.label,
          'navy',
          true,
          'timelineTitle',
        ),
        hRule('TlAxis', tx + 0.2, ty + 0.56, tw - 0.4, 'muted', 1.25),
      )
      const count = data.milestones.length
      data.milestones.forEach((m, mi) => {
        const mx = tx + 1.45 + ((tw - 2.9) * mi) / Math.max(1, count - 1)
        const isLast = mi === count - 1
        push(
          text(
            `TlDt${mi}`,
            [mx - 0.85, ty + 0.26, 1.7, 0.25],
            m.date,
            s.body,
            'navy',
            true,
            `milestones[${mi}].date`,
            'center',
          ),
          box(`TlNode${mi}`, [mx - 0.09, ty + 0.47, 0.18, 0.18], 'copper', {
            shapeKind: isLast ? 'diamond' : 'oval',
          }),
          text(
            `TlDs${mi}`,
            [mx - 1.15, ty + 0.7, 2.3, 0.25],
            m.label,
            s.meta,
            'muted',
            false,
            `milestones[${mi}].label`,
            'center',
          ),
        )
      })
    } else {
      push(
        box('TlRailBg', [tx, ty, tw, th], 'blush'),
        text(
          'TlHead',
          [tx + 0.18, ty + 0.16, tw - 0.36, 0.48],
          data.timelineTitle,
          s.label,
          'copperInk',
          true,
          'timelineTitle',
        ),
        vRule('TlVAxis', tx + 0.36, ty + 0.82, th - 1.2, 'muted', 1.25),
      )
      const count = data.milestones.length
      const mStep = (th - 1.26) / Math.max(1, count - 1)
      data.milestones.forEach((m, mi) => {
        const my = ty + 0.86 + mi * mStep
        const isLast = mi === count - 1
        push(
          box(`TlNode${mi}`, [tx + 0.27, my - 0.09, 0.18, 0.18], 'copper', {
            shapeKind: isLast ? 'diamond' : 'oval',
          }),
          text(
            `TlDt${mi}`,
            [tx + 0.56, my - 0.18, tw - 0.74, 0.26],
            m.date,
            11,
            'navy',
            true,
            `milestones[${mi}].date`,
          ),
          text(
            `TlDs${mi}`,
            [tx + 0.56, my + 0.08, tw - 0.74, 0.46],
            m.label,
            s.meta,
            'ink',
            false,
            `milestones[${mi}].label`,
          ),
        )
      })
    }
    return comps
  }

  throw Error('Unknown Copper Memo role: ' + role)
}
