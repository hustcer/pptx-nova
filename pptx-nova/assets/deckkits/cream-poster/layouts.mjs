import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Hard-edged cream-collage cut-paper native picture plates.
// Zero bitmaps; transparent pictureFill rectangle sits above vector art so authors
// can apply Shape Fill -> Picture directly in PowerPoint.
function collagePlate(frame, idx, preview, variant = 'cover', mirror = false) {
  let mat = 'creamTint'
  let layers
  if (variant === 'cover') {
    mat = 'paper'
    layers = [
      [
        'CobaltBody',
        'cobalt',
        'path',
        [40, 320],
        [280, 95],
        [510, 235],
        [750, 95],
        [965, 295],
        [965, 920],
        [210, 920],
        [340, 620],
        [120, 520],
      ],
      [
        'CutTop',
        'paper',
        'path',
        [185, 295],
        [335, 205],
        [505, 278],
        [685, 212],
        [875, 285],
        [875, 315],
        [185, 315],
      ],
      [
        'CutMid',
        'paper',
        'path',
        [155, 510],
        [355, 458],
        [515, 508],
        [705, 452],
        [888, 498],
        [888, 535],
        [155, 535],
      ],
      [
        'VermChevron',
        'vermilion',
        'path',
        [400, 775],
        [520, 625],
        [610, 710],
        [705, 640],
        [805, 770],
        [705, 730],
        [610, 820],
        [520, 730],
      ],
      ['PinkCorner', 'pink', 'path', [845, 0], [1000, 0], [1000, 165], [905, 165]],
      [
        'InkPeakTop',
        'ink',
        'path',
        [220, 128],
        [310, 52],
        [395, 116],
        [480, 52],
        [565, 126],
        [548, 142],
        [480, 82],
        [395, 142],
        [310, 82],
        [238, 142],
      ],
    ]
  } else {
    // Casebook evidence plates: small cut-paper scenes on the cream tint. Large masses use the
    // quiet `rule` tan, ink appears only as hairlines, cobalt as one thin band or a few narrow
    // strips and vermilion as a single small focal mark, so the case title and metric lead.
    const ground = [
      ['Ground', 'rule', 'path', [0, 820], [1000, 820], [1000, 1000], [0, 1000]],
      ['GroundLine', 'ink', 'rectangle', 0, 0.82, 1, 0.008],
    ]
    if (variant === 'kiln') {
      // Kiln yard: two beehive kilns with chimneys beside the dock water.
      layers = [
        ['Water', 'cobalt', 'rectangle', 0, 0.7, 1, 0.12],
        ...ground,
        ['Chimney1', 'ink', 'rectangle', 0.4, 0.14, 0.012, 0.3],
        ['Chimney2', 'ink', 'rectangle', 0.67, 0.3, 0.012, 0.22],
        [
          'KilnBig',
          'rule',
          'path',
          [170, 820],
          [170, 520],
          [170, 330, 470, 330, 470, 520],
          [470, 820],
        ],
        [
          'KilnSmall',
          'rule',
          'path',
          [540, 820],
          [540, 600],
          [540, 470, 740, 470, 740, 600],
          [740, 820],
        ],
        [
          'Firebox',
          'vermilion',
          'path',
          [250, 820],
          [250, 650],
          [250, 580, 390, 580, 390, 650],
          [390, 820],
        ],
      ]
    } else if (variant === 'loom') {
      // Dye shed: indigo cloth lengths hanging from a drying rail.
      layers = [
        ...ground,
        ['PostL', 'ink', 'rectangle', 0.08, 0.18, 0.012, 0.64],
        ['PostR', 'ink', 'rectangle', 0.9, 0.18, 0.012, 0.64],
        ['Rail', 'ink', 'rectangle', 0.08, 0.18, 0.832, 0.012],
        ['Cloth1', 'cobalt', 'rectangle', 0.16, 0.2, 0.1, 0.5],
        ['Cloth2', 'rule', 'rectangle', 0.32, 0.2, 0.1, 0.36],
        ['Cloth3', 'cobalt', 'rectangle', 0.48, 0.2, 0.1, 0.58],
        ['Cloth4', 'rule', 'rectangle', 0.64, 0.2, 0.1, 0.44],
        ['Cloth5', 'vermilion', 'rectangle', 0.8, 0.2, 0.06, 0.26],
      ]
    } else {
      // Waterfront stage: timber deck on piles under a thin roof slab.
      layers = [
        ['Water', 'cobalt', 'rectangle', 0, 0.76, 1, 0.08],
        ['Piles1', 'ink', 'rectangle', 0.27, 0.7, 0.008, 0.26],
        ['Piles2', 'ink', 'rectangle', 0.43, 0.7, 0.008, 0.26],
        ['Piles3', 'ink', 'rectangle', 0.59, 0.7, 0.008, 0.26],
        ['Piles4', 'ink', 'rectangle', 0.75, 0.7, 0.008, 0.26],
        ['Backdrop', 'paper', 'rectangle', 0.26, 0.28, 0.48, 0.3],
        ['Deck', 'rule', 'rectangle', 0.2, 0.58, 0.6, 0.12],
        ['DeckLine', 'ink', 'rectangle', 0.2, 0.58, 0.6, 0.01],
        ['PostL', 'ink', 'rectangle', 0.22, 0.24, 0.012, 0.34],
        ['PostR', 'ink', 'rectangle', 0.768, 0.24, 0.012, 0.34],
        ['Roof', 'ink', 'rectangle', 0.18, 0.22, 0.64, 0.03],
        ['Pendant', 'vermilion', 'rectangle', 0.47, 0.36, 0.06, 0.14],
      ]
    }
  }
  return {
    ...pictureSlot('collage' + idx, frame, mat, 'ink', layers, mirror, idx),
    kind: preview ? 'pictureFill' : 'art',
  }
}

const TONE_FILL = {
  vermilion: 'vermilionBlock',
  cobalt: 'cobalt',
  ink: 'ink',
}

const TONE_GRAPHIC = {
  vermilion: 'vermilion',
  cobalt: 'cobalt',
  ink: 'ink',
}

const TONE_INK = {
  vermilion: 'vermilionInk',
  cobalt: 'cobalt',
  ink: 'ink',
  muted: 'muted',
}

export function compose(design, role, r, d, page, preview, layoutId) {
  const scale = design.poster.typeScale
  const cs = []
  const ruleH = design.poster.rulePt / 72

  const box = (name, frame, color, extra = {}) =>
    cs.push({ kind: 'box', name, frame, color, ...extra })

  const rule = (name, x, y, w, color = 'rule', h = ruleH) => box(name, [x, y, w, h], color)

  const accentBar = (name, x, y, w = 1.05, color = 'vermilion', h = 0.048) =>
    box(name, [x, y, w, h], color)

  const poly = (name, frame, points, color) =>
    cs.push({ kind: 'freeform', name, frame, points, color })

  const read = (key) =>
    key
      .replace(/\[(\d+)\]/g, '.$1')
      .split('.')
      .reduce((a, k) => a[k], d)

  const tx = (
    name,
    frame,
    key,
    size = scale.body,
    bold = false,
    color = 'ink',
    face = 'body',
    align = 'left',
    literal,
    vAlign = 'top',
  ) => {
    const value = literal ?? read(key)
    if (/\r|^\s*\n|\n\s*\n|\n\s*$/.test(value))
      throw Error(key + ': use nonempty lines separated by LF')
    const t = fitTextPlan(
      value,
      frame,
      { sizePt: size, role: face, color, bold, lineHeight: 1.06 },
      key,
    )
    if (size < 22 && vAlign === 'top')
      t.frame[3] = Math.min(frame[3], Math.max(t.requiredHeight, 0.24))
    cs.push({ ...t, name, align, verticalAnchor: vAlign })
    return cs[cs.length - 1]
  }

  const richTx = (
    name,
    frame,
    key,
    runs,
    size = scale.body,
    color = 'ink',
    align = 'left',
    vAlign = 'top',
  ) => {
    const fullText = runs.map((rn) => rn.text).join('')
    if (/\r|^\s*\n|\n\s*\n|\n\s*$/.test(fullText))
      throw Error(key + ': use nonempty lines separated by LF')
    const maxPt = Math.max(size, ...runs.map((rn) => rn.sizePt ?? size))
    // Compute actual mixed-size line advance in inches so small units beside large numerals
    // are not falsely measured at the numeral font size.
    const availW = Math.max(0.2, frame[2] - 0.04)
    let lines = 1
    let usedIn = 0
    for (const rn of runs) {
      const pt = rn.sizePt ?? size
      const mult = rn.bold ? 1.08 : 1
      const parts = String(rn.text).split('\n')
      parts.forEach((part, pi) => {
        if (pi > 0) {
          lines++
          usedIn = 0
        }
        for (const tok of part.split(/(\s+)/u)) {
          if (!tok) continue
          const tokW =
            ([...tok].reduce((n, ch) => n + (ch.codePointAt(0) > 255 ? 1.08 : 0.62), 0) *
              pt *
              mult) /
            72
          if (usedIn > 0 && usedIn + tokW > availW) {
            lines++
            usedIn = 0
          }
          usedIn += tokW
        }
      })
    }
    const requiredHeight = (lines * maxPt * (maxPt >= 23 ? 1.18 : 1.5)) / 72 + 0.025
    if (requiredHeight > frame[3] + 0.002)
      throw Error(
        `${key}: ${lines} lines exceed ${frame[3].toFixed(2)}in; select a legal layout, reorganize or split`,
      )
    cs.push({
      kind: 'richText',
      name,
      text: fullText,
      runs,
      align,
      verticalAnchor: vAlign,
      path: key,
      paths: [key],
      style: {
        sizePt: maxPt,
        role: 'body',
        color,
        bold: runs.some((rn) => rn.bold),
        lineHeight: 1.06,
      },
      estimatedLines: lines,
      requiredHeight,
      allocatedFrame: [...frame],
      frame: [frame[0], frame[1], frame[2], Math.min(frame[3], Math.max(requiredHeight, frame[3]))],
    })
    return cs[cs.length - 1]
  }

  const shapeText = (
    name,
    frame,
    key,
    size,
    color,
    bold,
    fill,
    line,
    align = 'center',
    shapeKind = 'rectangle',
    literal,
    padX = 0.08,
    lineWidthPt = 1.5,
  ) => {
    const value = literal ?? read(key)
    if (/\r|\n/.test(value)) throw Error(key + ': single line required')
    const t = fitTextPlan(
      value,
      [frame[0], frame[1], Math.max(0.24, frame[2] - padX * 2), frame[3]],
      { sizePt: size, role: 'body', color, bold, lineHeight: 1.04 },
      key,
    )
    cs.push({
      ...t,
      kind: 'shapeText',
      name,
      shapeKind,
      frame,
      allocatedFrame: frame,
      fill,
      line,
      lineWidthPt,
      align,
      padX,
    })
    return cs[cs.length - 1]
  }

  const pageNum = (dark = false) =>
    tx(
      'PageNum',
      [11.72, 6.84, 0.93, 0.26],
      'structural',
      scale.meta,
      false,
      dark ? 'darkMuted' : 'muted',
      'body',
      'right',
      page,
    )

  const header = (dark = false) => {
    tx(
      'Title',
      [0.68, 0.56, 11.97, 0.54],
      'title',
      scale.title,
      true,
      dark ? 'white' : 'ink',
      'display',
    )
    tx(
      'Subtitle',
      [0.68, 1.14, 11.97, 0.44],
      'subtitle',
      scale.subtitle,
      false,
      dark ? 'darkMuted' : 'muted',
    )
  }

  const darkBand = (frame, key = 'takeaway', align = 'center') =>
    shapeText(
      'DarkBand',
      frame,
      key,
      12,
      'white',
      false,
      'ink',
      null,
      align,
      'rectangle',
      undefined,
      0.22,
    )

  // --- ROLE 1: COVER ---
  if (role === 'cover') {
    const rightArt = layoutId === 'collage-right'
    const orgComp = richTx(
      'OrgHeader',
      [0.68, 0.48, 8.6, 0.34],
      'organizer',
      [
        { text: d.organizer, bold: true, color: 'ink', sizePt: 13.5 },
        { text: '  |  ' + d.venue, bold: false, color: 'muted', sizePt: 13.5 },
      ],
      13.5,
      'ink',
    )
    orgComp.bindings = [
      fitTextPlan(
        d.organizer,
        [0.68, 0.48, 3.6, 0.34],
        { sizePt: 13.5, role: 'body', color: 'ink', bold: true, lineHeight: 1.06 },
        'organizer',
      ),
      fitTextPlan(
        d.venue,
        [4.28, 0.48, 5.0, 0.34],
        { sizePt: 13.5, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
        'venue',
      ),
    ]
    accentBar('OrgUnderline', 0.68, 0.86, 1.92, 'cobalt', 0.045)
    shapeText(
      'DateBadge',
      [10.82, 0.46, 1.83, 0.48],
      'dateBadge',
      13.5,
      'ink',
      true,
      'chartreuse',
      null,
      'center',
      'rectangle',
      undefined,
      0.08,
    )

    const [tx0, ty0, tw0] = r.title
    const stripX = Math.max(0.32, tx0 - 0.28)
    const stripW = Math.min(13.0 - stripX, tw0 + 0.16)
    poly(
      'TitleStrip',
      [stripX, ty0 + 1.04, stripW, 1.38],
      [
        [0, 140],
        [955, 0],
        [1000, 860],
        [40, 1000],
      ],
      'vermilion',
    )
    tx('TitleLine1', [tx0, ty0, tw0, 0.96], 'titleLine1', scale.cover, true, 'ink', 'display')
    tx(
      'TitleLine2',
      [tx0, ty0 + 1.18, tw0, 0.98],
      'titleLine2',
      scale.cover,
      true,
      'ink',
      'display',
    )
    tx('CoverSubtitle', [tx0, ty0 + 2.74, tw0 - 0.2, 0.78], 'subtitle', 14, false, 'ink')
    accentBar('CoverRule', tx0, ty0 + 3.64, 1.15, 'vermilion', 0.05)

    const statRuns = []
    d.stats.forEach((st, i) => {
      if (i > 0) statRuns.push({ text: '  |  ', bold: false, color: 'muted', sizePt: 12 })
      statRuns.push({ text: st.value, bold: true, color: 'vermilionInk', sizePt: 16.5 })
      statRuns.push({ text: ' ' + st.label, bold: false, color: 'muted', sizePt: 12 })
    })
    const stComp = richTx(
      'CoverStats',
      [tx0, ty0 + 3.86, tw0, 0.44],
      'stats',
      statRuns,
      16.5,
      'ink',
    )
    stComp.bindings = d.stats.flatMap((st, i) => [
      fitTextPlan(
        st.value,
        [tx0, ty0 + 3.86, 1.1, 0.4],
        { sizePt: 16.5, role: 'numeral', color: 'vermilionInk', bold: true, lineHeight: 1.06 },
        `stats[${i}].value`,
      ),
      fitTextPlan(
        st.label,
        [tx0, ty0 + 3.86, 1.5, 0.4],
        { sizePt: 12, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
        `stats[${i}].label`,
      ),
    ])

    cs.push(collagePlate(r.collage, 1, preview, 'cover', !rightArt))
    if (d.motto) {
      const [cx, cy, cw, ch] = r.collage
      tx(
        'CoverArtMotto',
        [cx + cw * 0.12, cy + ch * 0.365, cw * 0.76, 0.38],
        'motto',
        14.5,
        true,
        'white',
        'display',
        'center',
      )
    }

    rule('FooterRule', 0.68, 6.4, 11.97, 'rule', 0.014)
    tx('Presenter', [0.68, 6.62, 8.2, 0.28], 'presenter', scale.meta, false, 'muted')
    pageNum(false)
  }

  // --- ROLE 2: GAP EVIDENCE + NATIVE MINI COLUMN CHART ---
  if (role === 'gap') {
    header(false)
    const [bx, by, bw] = r.bars
    tx('LeftEyebrow', [bx, by, bw, 0.28], 'leftEyebrow', scale.label, false, 'muted')
    const heroComp = richTx(
      'HeroStat',
      [bx, by + 0.3, bw, 0.86],
      'heroValue',
      [
        { text: d.heroValue, bold: false, color: 'ink', sizePt: scale.hero, role: 'numeral' },
        { text: '  ' + d.heroUnit, bold: false, color: 'muted', sizePt: 14.5 },
      ],
      scale.hero,
      'ink',
    )
    heroComp.bindings = [
      fitTextPlan(
        d.heroValue,
        [bx, by + 0.3, 3.2, 0.86],
        { sizePt: scale.hero, role: 'numeral', color: 'ink', bold: false, lineHeight: 1.06 },
        'heroValue',
      ),
      fitTextPlan(
        d.heroUnit,
        [bx + 3.2, by + 0.3, 2.8, 0.5],
        { sizePt: 14.5, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
        'heroUnit',
      ),
    ]

    const barH = 0.56
    d.bars.forEach((b, i) => {
      const y = by + 1.26 + i * 0.78
      const fillW = Number(Math.max(0.45, bw * (b.pct / 100)).toFixed(3))
      box(`Bar${i}Track`, [bx, y, bw, barH], null, {
        line: i === 0 ? 'ink' : 'muted',
        lineWidthPt: i === 0 ? 1.25 : 1.0,
        dash: i === 1,
      })
      box(`Bar${i}Fill`, [bx, y, fillW, barH], i === 0 ? 'vermilion' : 'cobalt')
      const pctStr = `${b.pct}%`
      const textRight = bw - fillW > 2.35
      const lx = textRight ? bx + fillW + 0.14 : bx + 0.14
      const lw = textRight ? bw - fillW - 0.22 : Math.max(1.2, fillW - 0.24)
      const txtCol = textRight ? 'ink' : 'white'
      const pctCol = textRight ? (i === 0 ? 'vermilionInk' : 'cobalt') : 'white'
      const lblComp = richTx(
        `Bar${i}Label`,
        [lx, y, lw, barH],
        `bars[${i}].label`,
        [
          { text: b.label + ': ', color: txtCol, sizePt: 11.5 },
          { text: pctStr, color: pctCol, bold: true, sizePt: 11.5 },
          { text: ' ' + b.note, color: textRight ? 'muted' : 'white', sizePt: 11.5 },
        ],
        11.5,
        txtCol,
        'left',
        'middle',
      )
      lblComp.bindings = [
        fitTextPlan(
          `${b.label}: ${pctStr} ${b.note}`,
          [lx, y, lw, barH],
          { sizePt: 11.5, role: 'body', color: txtCol, bold: false, lineHeight: 1.06 },
          `bars[${i}].label`,
        ),
        fitTextPlan(
          b.note,
          [lx, y, lw * 0.45, barH],
          { sizePt: 11.5, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
          `bars[${i}].note`,
        ),
      ]
    })

    const gapComp = richTx(
      'GapCallout',
      [bx, by + 2.84, bw, 0.54],
      'gapHighlight',
      [
        { text: d.gapHighlight, color: 'vermilionInk', bold: true, sizePt: 12 },
        { text: ' — ' + d.gapNote, color: 'muted', sizePt: 11.5 },
      ],
      12,
      'ink',
    )
    gapComp.bindings = [
      fitTextPlan(
        d.gapHighlight,
        [bx, by + 2.84, 3.2, 0.54],
        { sizePt: 12, role: 'body', color: 'vermilionInk', bold: true, lineHeight: 1.06 },
        'gapHighlight',
      ),
      fitTextPlan(
        d.gapNote,
        [bx + 3.2, by + 2.84, bw - 3.2, 0.54],
        { sizePt: 11.5, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
        'gapNote',
      ),
    ]
    accentBar('GapRule', bx, by + 3.42, 1.15, 'vermilion', 0.045)

    const [cx, cy, cw] = r.chart
    const chartAlign = layoutId === 'bars-left' ? 'right' : 'left'
    tx(
      'RightEyebrow',
      [cx, cy, cw, 0.28],
      'chartEyebrow',
      scale.label,
      false,
      'muted',
      'body',
      chartAlign,
    )
    const ptColors = d.points.map((_, i) => (i === d.points.length - 1 ? 'vermilion' : 'ink'))
    cs.push({
      kind: 'chart',
      name: 'MiniColChart',
      frame: [cx, cy + 0.56, cw, 2.62],
      chart: 'column',
      pointColors: ptColors,
      valueSuffix: '',
      data: {
        categories: d.points.map((pt) => pt.label),
        series: [{ name: d.seriesName, values: d.points.map((pt) => pt.value) }],
      },
    })
    tx(
      'MiniCaption',
      [cx, cy + 3.24, cw, 0.28],
      'chartCaption',
      scale.label,
      false,
      'muted',
      'body',
      chartAlign,
    )

    darkBand(r.band, 'takeaway')
    tx('Source', [0.68, 6.84, 10.6, 0.26], 'source', scale.meta, false, 'muted')
    pageNum(false)
  }

  // --- ROLE 3: SOLID HARD-EDGED COLOR BLOCKS ---
  if (role === 'blocks') {
    header(false)
    const defaultTones = ['vermilion', 'cobalt', 'ink', 'vermilion']
    const [gx, gy, gw, gh] = r.blocks
    if (layoutId === 'four-up') {
      const n = d.blocks.length
      const gap = 0.2
      const bw = Number(((gw - gap * (n - 1)) / n).toFixed(3))
      d.blocks.forEach((b, i) => {
        const x = gx + i * (bw + gap)
        const fill = TONE_FILL[b.tone ?? defaultTones[i % defaultTones.length]]
        box('Block' + i, [x, gy, bw, gh], fill)
        const numComp = richTx(
          'BlockNum' + i,
          [x + 0.24, gy + 0.34, bw - 0.48, 0.78],
          `blocks[${i}].value`,
          [
            { text: b.value, sizePt: 40, color: 'white', bold: false, role: 'numeral' },
            { text: ' ' + b.unit, sizePt: 13, color: 'white', bold: false },
          ],
          40,
          'white',
        )
        numComp.bindings = [
          fitTextPlan(
            b.value,
            [x + 0.24, gy + 0.34, bw - 1.1, 0.78],
            { sizePt: 40, role: 'numeral', color: 'white', bold: false, lineHeight: 1.06 },
            `blocks[${i}].value`,
          ),
          fitTextPlan(
            b.unit,
            [x + 0.24, gy + 0.34, bw - 1.2, 0.4],
            { sizePt: 13, role: 'body', color: 'white', bold: false, lineHeight: 1.06 },
            `blocks[${i}].unit`,
          ),
        ]
        tx(
          'BlockTitle' + i,
          [x + 0.24, gy + 1.24, bw - 0.48, 0.4],
          `blocks[${i}].title`,
          scale.subhead,
          true,
          'white',
          'display',
        )
        tx(
          'BlockDesc' + i,
          [x + 0.24, gy + 1.72, bw - 0.48, 1.22],
          `blocks[${i}].body`,
          scale.body,
          false,
          'white',
        )
        tx(
          'BlockTag' + i,
          [x + 0.24, gy + gh - 0.46, bw - 0.48, 0.28],
          `blocks[${i}].tag`,
          scale.label,
          true,
          'white',
        )
      })
      darkBand(r.band, 'takeaway')
    } else {
      // staggered-grid: 2x2 solid color mosaic left + tall dark synthesis column right
      const cols = 2
      const rows = Math.ceil(d.blocks.length / 2)
      const gap = 0.18
      const bw = Number(((gw - gap) / cols).toFixed(3))
      const bh = Number(((gh - gap * (rows - 1)) / rows).toFixed(3))
      d.blocks.forEach((b, i) => {
        const col = i % 2
        const row = Math.floor(i / 2)
        const spanFull = d.blocks.length === 3 && i === 2
        const x = gx + col * (bw + gap)
        const y = gy + row * (bh + gap)
        const w = spanFull ? gw : bw
        const fill = TONE_FILL[b.tone ?? defaultTones[i % defaultTones.length]]
        box('Block' + i, [x, y, w, bh], fill)
        const numComp = richTx(
          'BlockNum' + i,
          [x + 0.22, y + 0.14, w - 0.44, 0.58],
          `blocks[${i}].value`,
          [
            { text: b.value, sizePt: 30, color: 'white', bold: false, role: 'numeral' },
            { text: ' ' + b.unit, sizePt: 12, color: 'white', bold: false },
          ],
          30,
          'white',
        )
        numComp.bindings = [
          fitTextPlan(
            b.value,
            [x + 0.22, y + 0.14, w - 1.0, 0.58],
            { sizePt: 30, role: 'numeral', color: 'white', bold: false, lineHeight: 1.06 },
            `blocks[${i}].value`,
          ),
          fitTextPlan(
            b.unit,
            [x + 0.22, y + 0.14, w - 1.0, 0.36],
            { sizePt: 12, role: 'body', color: 'white', bold: false, lineHeight: 1.06 },
            `blocks[${i}].unit`,
          ),
        ]
        tx(
          'BlockTitle' + i,
          [x + 0.22, y + 0.72, w - 0.44, 0.36],
          `blocks[${i}].title`,
          14.5,
          true,
          'white',
          'display',
        )
        tx(
          'BlockDesc' + i,
          [x + 0.22, y + 1.08, w - 0.44, bh - 1.42],
          `blocks[${i}].body`,
          11,
          false,
          'white',
        )
        tx(
          'BlockTag' + i,
          [x + 0.22, y + bh - 0.32, w - 0.44, 0.26],
          `blocks[${i}].tag`,
          scale.meta,
          true,
          'white',
        )
      })
      const [rx, ry, rw, rh] = r.band
      box('DarkBandPanel', [rx, ry, rw, rh], 'ink')
      accentBar('DarkBandRule', rx + 0.26, ry + 0.34, 0.9, 'vermilion', 0.05)
      tx('DarkBand', [rx + 0.26, ry + 0.62, rw - 0.52, rh - 1.0], 'takeaway', 14, false, 'white')
    }
    pageNum(false)
  }

  // --- ROLE 4: THREE-PATH COBALT PANELS ---
  if (role === 'pathway') {
    header(false)
    const [px, py, pw, ph] = r.panels
    const n = d.pathways.length
    if (layoutId === 'cobalt-columns') {
      const gap = 0.22
      const cw = Number(((pw - gap * (n - 1)) / n).toFixed(3))
      d.pathways.forEach((_, i) => {
        const x = px + i * (cw + gap)
        box('PathPanel' + i, [x, py, cw, ph], 'cobalt')
        tx(
          'PathNum' + i,
          [x + 0.28, py + 0.26, 1.5, 0.82],
          `pathways[${i}].num`,
          48,
          true,
          'paper',
          'numeral',
        )
        tx(
          'PathTitle' + i,
          [x + 0.28, py + 1.24, cw - 0.56, 0.44],
          `pathways[${i}].title`,
          16,
          true,
          'white',
          'display',
        )
        box('PathRule' + i, [x + 0.28, py + 1.76, cw - 0.56, 0.016], 'paper')
        tx(
          'PathLine1_' + i,
          [x + 0.28, py + 1.98, cw - 0.56, 0.92],
          `pathways[${i}].body1`,
          scale.body,
          false,
          'white',
        )
        tx(
          'PathLine2_' + i,
          [x + 0.28, py + 3.0, cw - 0.56, 0.92],
          `pathways[${i}].body2`,
          scale.body,
          false,
          'paper',
        )
        tx(
          'PathMeta' + i,
          [x + 0.28, py + ph - 0.46, cw - 0.56, 0.28],
          `pathways[${i}].meta`,
          scale.label,
          true,
          'white',
        )
      })
    } else {
      // banded-rows: horizontal stacked solid cobalt/ink/vermilionBlock strips
      const rowFills = ['cobalt', 'ink', 'vermilionBlock']
      const gap = 0.18
      const rh = Number(((ph - gap * (n - 1)) / n).toFixed(3))
      d.pathways.forEach((_, i) => {
        const y = py + i * (rh + gap)
        const rowBg = rowFills[i % rowFills.length]
        const secondaryCol = rowBg === 'vermilionBlock' ? 'white' : 'paper'
        box('PathPanel' + i, [px, y, pw, rh], rowBg)
        tx(
          'PathNum' + i,
          [px + 0.26, y + 0.22, 1.05, 0.8],
          `pathways[${i}].num`,
          40,
          true,
          secondaryCol,
          'numeral',
        )
        tx(
          'PathTitle' + i,
          [px + 1.45, y + 0.2, 3.1, 0.42],
          `pathways[${i}].title`,
          16.5,
          true,
          'white',
          'display',
        )
        tx(
          'PathMeta' + i,
          [px + 1.45, y + rh - 0.44, 3.1, 0.28],
          `pathways[${i}].meta`,
          scale.label,
          true,
          secondaryCol,
        )
        tx(
          'PathLine1_' + i,
          [px + 4.82, y + 0.2, 3.35, rh - 0.36],
          `pathways[${i}].body1`,
          scale.body,
          false,
          'white',
        )
        tx(
          'PathLine2_' + i,
          [px + 8.42, y + 0.2, 3.3, rh - 0.36],
          `pathways[${i}].body2`,
          scale.body,
          false,
          secondaryCol,
        )
      })
    }
    pageNum(false)
  }

  // --- ROLE 5: THEMED ROUTES / PROPORTIONAL SEGMENTED ARROW BARS ---
  if (role === 'pace') {
    header(false)
    const [tx0, ty0, tw0, th0] = r.tracks
    const defaultTones = ['vermilion', 'ink', 'cobalt', 'vermilion']
    const maxDur = Math.max(...d.routes.map((rt) => rt.durationValue))
    const n = d.routes.length
    const step = th0 / n
    const leftW = layoutId === 'proportional-bars' ? 2.42 : 2.28
    const barStartX = tx0 + leftW + 0.14
    const maxBarW = layoutId === 'proportional-bars' ? tw0 - leftW - 2.3 : tw0 - leftW - 1.95
    d.routes.forEach((rt, i) => {
      const ry = ty0 + i * step
      const tone = rt.tone ?? defaultTones[i % defaultTones.length]
      const barCol = TONE_GRAPHIC[tone]
      const inkCol = TONE_INK[tone]
      tx(
        `RouteTitle${i}`,
        [tx0, ry + 0.14, leftW, 0.4],
        `routes[${i}].title`,
        layoutId === 'proportional-bars' ? 14.5 : 13.5,
        true,
        'ink',
        'display',
      )
      tx(
        `RouteSub${i}`,
        [tx0, ry + 0.54, leftW, 0.28],
        `routes[${i}].durationLabel`,
        11.5,
        true,
        inkCol,
      )

      const bw = Math.max(1.2, (rt.durationValue / maxDur) * maxBarW)
      const segs = 4
      const gap = 0.05
      const segW = (bw - gap * (segs - 1)) / segs
      const textAreaW = tx0 + tw0 - barStartX
      tx(
        `RouteAction${i}`,
        [barStartX, ry - 0.04, textAreaW, 0.28],
        `routes[${i}].action`,
        scale.label,
        false,
        'muted',
      )
      for (let k = 0; k < segs; k++) {
        const sx = barStartX + k * (segW + gap)
        if (k < segs - 1) {
          box(`RouteSeg${i}_${k}`, [sx, ry + 0.28, segW, 0.34], barCol)
        } else {
          poly(
            `RouteTip${i}`,
            [sx, ry + 0.28, segW, 0.34],
            [
              [0, 0],
              [910, 0],
              [1000, 500],
              [910, 1000],
              [0, 1000],
            ],
            barCol,
          )
        }
      }
      tx(
        `RouteCap${i}`,
        [barStartX, ry + 0.7, textAreaW, 0.28],
        `routes[${i}].capacity`,
        scale.label,
        false,
        'muted',
      )
      const audX = barStartX + bw + 0.18
      const audW = Math.max(1.4, tx0 + tw0 - audX)
      const audY = ry + 0.28
      tx(
        `RouteAud${i}`,
        [audX, audY, audW, 0.5],
        `routes[${i}].audience`,
        11.5,
        true,
        inkCol,
        'body',
        'left',
        undefined,
        'top',
      )
    })

    const [nx, ny, nw, nh] = r.note
    if (layoutId === 'proportional-bars') {
      accentBar('PaceRule', nx, ny - 0.1, 1.15, 'vermilion', 0.048)
      tx('PaceNote', [nx, ny + 0.1, nw, nh], 'footnote', 11.5, false, 'ink')
    } else {
      box('PaceRailPanel', [nx, ny, nw, nh], 'ink')
      accentBar('PaceRule', nx + 0.26, ny + 0.32, 0.9, 'vermilion', 0.048)
      tx('PaceNote', [nx + 0.26, ny + 0.58, nw - 0.52, nh - 0.9], 'footnote', 13, false, 'white')
    }
    pageNum(false)
  }

  // --- ROLE 6: SINGLE-LINE MILESTONE TIMELINE ---
  if (role === 'timeline') {
    header(false)
    const [ax, ay, aw] = r.axis
    const lineY = layoutId === 'single-line' ? ay + 1.28 : ay + 1.44
    const n = d.nodes.length
    const slotW = Math.min(1.62, (aw - 0.4) / Math.max(1, n - 1) + 0.08)
    const padX = Math.max(0.68, slotW / 2)
    const startX = ax + padX
    const endX = ax + aw - padX
    box('TimeAxis', [startX, lineY, endX - startX, 0.028], 'ink')
    d.nodes.forEach((node, i) => {
      const cx = n === 1 ? (startX + endX) / 2 : startX + ((endX - startX) * i) / (n - 1)
      const hl = node.highlight ?? 'none'
      const isPeak = hl !== 'none'
      const dotD = isPeak ? 0.28 : 0.16
      const dotCol = hl === 'vermilion' ? 'vermilion' : hl === 'cobalt' ? 'cobalt' : 'ink'
      const textCol = hl === 'vermilion' ? 'vermilionInk' : hl === 'cobalt' ? 'cobalt' : 'ink'
      if (isPeak) {
        box(`NodeCap${i}`, [cx - 0.18, lineY - 0.34, 0.36, 0.032], 'cobalt')
      }
      box(`NodeDot${i}`, [cx - dotD / 2, lineY - dotD / 2 + 0.014, dotD, dotD], dotCol, {
        shapeKind: 'ellipse',
      })
      const stagger = layoutId === 'staggered-band' && i % 2 === 1 ? 0.36 : 0
      tx(
        `NodeDate${i}`,
        [cx - slotW / 2, lineY - 0.8, slotW, 0.36],
        `nodes[${i}].date`,
        isPeak ? 14.5 : 12,
        isPeak,
        textCol,
        'numeral',
        'center',
      )
      tx(
        `NodeLabel${i}`,
        [cx - slotW / 2, lineY + 0.34 + stagger, slotW, 0.44],
        `nodes[${i}].label`,
        11.5,
        isPeak,
        'ink',
        'body',
        'center',
      )
      if (node.detail) {
        tx(
          `NodeDetail${i}`,
          [cx - slotW / 2, lineY + 0.8 + stagger, slotW, 0.32],
          `nodes[${i}].detail`,
          10.5,
          isPeak,
          isPeak ? textCol : 'muted',
          'body',
          'center',
        )
      }
    })
    darkBand(r.band, 'takeaway')
    pageNum(false)
  }

  // --- ROLE 7: CARD-FREE KPI ARRAY + PROPORTION BAR ---
  if (role === 'kpi') {
    header(false)
    const defaultTones = ['ink', 'vermilion', 'cobalt', 'ink']
    const [kx, ky, kw, kh] = r.kpis
    const [px, py, pw] = r.proportion
    if (layoutId === 'grid-left') {
      const colW = (kw - 0.4) / 2
      const rowH = kh / 2
      d.kpis.forEach((k, i) => {
        const x = kx + (i % 2) * (colW + 0.4)
        const y = ky + Math.floor(i / 2) * rowH
        const vCol = TONE_INK[k.tone ?? defaultTones[i]]
        tx(`KpiEye${i}`, [x, y, colW, 0.28], `kpis[${i}].eyebrow`, scale.label, false, 'muted')
        const valComp = richTx(
          `KpiVal${i}`,
          [x, y + 0.34, colW, 0.68],
          `kpis[${i}].value`,
          [
            { text: k.value, sizePt: scale.kpi, color: vCol, bold: false, role: 'numeral' },
            ...(k.unit ? [{ text: ' ' + k.unit, sizePt: 13.5, color: 'muted', bold: false }] : []),
          ],
          scale.kpi,
          vCol,
        )
        valComp.bindings = [
          fitTextPlan(
            k.value,
            [x, y + 0.34, colW * 0.72, 0.68],
            { sizePt: scale.kpi, role: 'numeral', color: vCol, bold: false, lineHeight: 1.06 },
            `kpis[${i}].value`,
          ),
          ...(k.unit
            ? [
                fitTextPlan(
                  k.unit,
                  [x + colW * 0.72, y + 0.34, colW * 0.28, 0.4],
                  { sizePt: 13.5, role: 'body', color: 'muted', bold: false, lineHeight: 1.06 },
                  `kpis[${i}].unit`,
                ),
              ]
            : []),
        ]
        tx(
          `KpiCap${i}`,
          [x, y + 1.1, colW, 0.56],
          `kpis[${i}].caption`,
          scale.label,
          false,
          'muted',
        )
      })

      tx('PropEye', [px, py, pw, 0.28], 'proportionEyebrow', scale.label, false, 'muted')
      const w0 = Number((pw * (d.segments[0].pct / 100)).toFixed(3))
      box('PropSeg0', [px, py + 0.3, w0, 0.36], 'vermilion')
      box('PropSeg1', [px + w0, py + 0.3, Number((pw - w0).toFixed(3)), 0.36], 'cobalt')
      d.segments.forEach((seg, i) => {
        const sy = py + 0.76 + i * 0.26
        box(`PropSw${i}`, [px, sy + 0.05, 0.14, 0.14], i === 0 ? 'vermilion' : 'cobalt')
        tx(
          `PropLbl${i}`,
          [px + 0.22, sy, pw - 0.22, 0.28],
          `segments[${i}].label`,
          11.5,
          false,
          'ink',
          'body',
          'left',
          `${seg.label} ${seg.pct}% · ${seg.detail}`,
        )
      })
      tx('PropNote', [px, py + 1.32, pw, 0.48], 'proportionNote', scale.meta, false, 'muted')
      tx('RevEye', [px, py + rowH, pw, 0.28], 'estimateEyebrow', scale.label, false, 'muted')
      tx('RevBody', [px, py + rowH + 0.34, pw, 0.96], 'estimateBody', 11.5, false, 'ink')
    } else {
      // bar-top: full-width proportion bar + estimate strip on top, 4-col KPI row below
      const barW = 7.4
      tx('PropEye', [px, py, barW, 0.28], 'proportionEyebrow', scale.label, false, 'muted')
      const w0 = Number((barW * (d.segments[0].pct / 100)).toFixed(3))
      box('PropSeg0', [px, py + 0.34, w0, 0.38], 'vermilion')
      box('PropSeg1', [px + w0, py + 0.34, Number((barW - w0).toFixed(3)), 0.38], 'cobalt')
      d.segments.forEach((seg, i) => {
        const sx = px + i * 3.6
        box(`PropSw${i}`, [sx, py + 0.87, 0.14, 0.14], i === 0 ? 'vermilion' : 'cobalt')
        tx(
          `PropLbl${i}`,
          [sx + 0.22, py + 0.82, 3.3, 0.28],
          `segments[${i}].label`,
          11.5,
          false,
          'ink',
          'body',
          'left',
          `${seg.label} ${seg.pct}% · ${seg.detail}`,
        )
      })
      tx('PropNote', [px, py + 1.16, barW, 0.28], 'proportionNote', scale.meta, false, 'muted')

      tx('RevEye', [px + 7.85, py, pw - 7.85, 0.28], 'estimateEyebrow', scale.label, false, 'muted')
      tx('RevBody', [px + 7.85, py + 0.34, pw - 7.85, 1.0], 'estimateBody', 11.5, false, 'ink')
      rule('KpiSplitRule', kx, ky - 0.14, kw, 'rule', 0.014)

      const gap = 0.24
      const cw = Number(((kw - gap * 3) / 4).toFixed(3))
      d.kpis.forEach((k, i) => {
        const x = kx + i * (cw + gap)
        const vCol = TONE_INK[k.tone ?? defaultTones[i]]
        tx(`KpiEye${i}`, [x, ky, cw, 0.28], `kpis[${i}].eyebrow`, scale.label, false, 'muted')
        const valComp = richTx(
          `KpiVal${i}`,
          [x, ky + 0.32, cw, 0.58],
          `kpis[${i}].value`,
          [
            { text: k.value, sizePt: 25, color: vCol, bold: false, role: 'numeral' },
            ...(k.unit ? [{ text: ' ' + k.unit, sizePt: 12, color: 'muted', bold: false }] : []),
          ],
          25,
          vCol,
        )
        valComp.bindings = [
          fitTextPlan(
            k.value,
            [x, ky + 0.32, cw * 0.78, 0.58],
            { sizePt: 25, role: 'numeral', color: vCol, bold: false, lineHeight: 1.06 },
            `kpis[${i}].value`,
          ),
        ]
        tx(`KpiCap${i}`, [x, ky + 1.04, cw, 0.72], `kpis[${i}].caption`, 10.5, false, 'muted')
      })
    }
    darkBand(r.band, 'takeaway')
    pageNum(false)
  }

  // --- ROLE 8: VISUAL CASEBOOK WITH EDITABLE COLLAGE PLATES ---
  if (role === 'casebook') {
    header(false)
    const arts = ['kiln', 'loom', 'harbor']
    const lblCtx = d.labels?.context ?? 'Context'
    const lblAct = d.labels?.action ?? 'Action'
    const lblImp = d.labels?.implication ?? 'Implication'
    const [gx, gy, gw, gh] = r.gallery
    const n = d.cases.length
    if (layoutId === 'triptych-top') {
      const gap = 0.25
      const cw = Number(((gw - gap * (n - 1)) / n).toFixed(3))
      d.cases.forEach((c, i) => {
        const x = gx + i * (cw + gap)
        cs.push(
          collagePlate([x, gy, cw, 1.86], i + 1, preview, c.art ?? arts[i % arts.length], false),
        )
        tx(`CaseTag${i}`, [x, gy + 1.94, cw, 0.26], `cases[${i}].tag`, scale.meta, true, 'cobalt')
        tx(
          `CaseTitle${i}`,
          [x, gy + 2.2, cw, 0.38],
          `cases[${i}].title`,
          scale.subhead,
          true,
          'ink',
          'display',
        )
        tx(
          `CaseStat${i}`,
          [x, gy + 2.58, cw, 0.46],
          `cases[${i}].metric`,
          20,
          true,
          'vermilionInk',
          'numeral',
        )
        rule(`CaseRule${i}`, x, gy + 3.08, cw, 'rule', 0.015)
        tx(
          `CaseCtx${i}`,
          [x, gy + 3.16, cw, 0.48],
          `cases[${i}].context`,
          10.5,
          false,
          'muted',
          'body',
          'left',
          `${lblCtx}: ${c.context}`,
        )
        tx(
          `CaseAct${i}`,
          [x, gy + 3.68, cw, 0.48],
          `cases[${i}].action`,
          10.5,
          false,
          'ink',
          'body',
          'left',
          `${lblAct}: ${c.action}`,
        )
        tx(
          `CaseImp${i}`,
          [x, gy + 4.2, cw, 0.5],
          `cases[${i}].implication`,
          10.5,
          true,
          'vermilionInk',
          'body',
          'left',
          `${lblImp}: ${c.implication}`,
        )
      })
    } else {
      // feature-split: left horizontal rows of collage thumbs + right wide structured breakdown
      const gap = 0.2
      const rowH = Number(((gh - gap * (n - 1)) / n).toFixed(3))
      const picW = 3.15
      const textX = gx + picW + 0.32
      const textW = gw - picW - 0.32
      d.cases.forEach((c, i) => {
        const y = gy + i * (rowH + gap)
        cs.push(
          collagePlate([gx, y, picW, rowH], i + 1, preview, c.art ?? arts[i % arts.length], true),
        )
        tx(`CaseTag${i}`, [textX, y, 2.2, 0.26], `cases[${i}].tag`, scale.meta, true, 'cobalt')
        tx(
          `CaseTitle${i}`,
          [textX + 2.3, y - 0.04, 3.6, 0.36],
          `cases[${i}].title`,
          14.5,
          true,
          'ink',
          'display',
        )
        tx(
          `CaseStat${i}`,
          [textX + 6.0, y - 0.06, textW - 6.0, 0.38],
          `cases[${i}].metric`,
          16,
          true,
          'vermilionInk',
          'numeral',
          'right',
        )
        rule(`CaseRule${i}`, textX, y + 0.36, textW, 'ink', 0.016)
        const lineH = (rowH - 0.44) / 3
        tx(
          `CaseCtx${i}`,
          [textX, y + 0.44, textW, lineH],
          `cases[${i}].context`,
          10.5,
          false,
          'muted',
          'body',
          'left',
          `${lblCtx}: ${c.context}`,
        )
        tx(
          `CaseAct${i}`,
          [textX, y + 0.44 + lineH, textW, lineH],
          `cases[${i}].action`,
          10.5,
          false,
          'ink',
          'body',
          'left',
          `${lblAct}: ${c.action}`,
        )
        tx(
          `CaseImp${i}`,
          [textX, y + 0.44 + lineH * 2, textW, lineH],
          `cases[${i}].implication`,
          10.5,
          true,
          'vermilionInk',
          'body',
          'left',
          `${lblImp}: ${c.implication}`,
        )
      })
    }
    pageNum(false)
  }

  // --- ROLE 9: NATIVE EVIDENCE CHART + OUTCOME RAIL ---
  if (role === 'chart') {
    header(false)
    const [px, py, pw, ph] = r.plot
    tx('ChartEye', [px, py, pw, 0.28], 'chartEyebrow', scale.label, false, 'muted')
    const defaultPointColor = (i, len) =>
      i === len - 1 ? 'vermilion' : i >= Math.floor(len / 2) ? 'cobalt' : 'ink'
    cs.push({
      kind: 'chart',
      name: 'OutcomeChart',
      frame: [px, py + 0.38, pw, ph - 0.84],
      chart: d.kind,
      pointColors: d.points.map(
        (pt, i) => TONE_GRAPHIC[pt.tone ?? defaultPointColor(i, d.points.length)],
      ),
      valueSuffix: d.valueSuffix ?? '',
      data: {
        categories: d.points.map((pt) => pt.label),
        series: [{ name: d.seriesName, values: d.points.map((pt) => pt.value) }],
      },
    })
    tx('ChartSrc', [px, py + ph - 0.36, pw, 0.48], 'source', scale.meta, false, 'muted')

    const [rx, ry, rw, rh] = r.rail
    rule('RailTop', rx, ry, rw, 'ink', 0.025)
    const defaultNoteTones = ['vermilion', 'cobalt', 'ink']
    const step = (rh - 0.2) / d.notes.length
    d.notes.forEach((nt, i) => {
      const ny = ry + 0.18 + i * step
      const col = TONE_INK[nt.tone ?? defaultNoteTones[i % defaultNoteTones.length]]
      tx(`NoteVal${i}`, [rx, ny, rw, 0.52], `notes[${i}].value`, 28, true, col, 'numeral')
      tx(
        `NoteHead${i}`,
        [rx, ny + 0.5, rw, 0.3],
        `notes[${i}].heading`,
        12.5,
        true,
        'ink',
        'display',
      )
      tx(
        `NoteBody${i}`,
        [rx, ny + 0.82, rw, Math.max(0.46, step - 0.96)],
        `notes[${i}].body`,
        11,
        false,
        'muted',
      )
      if (i < d.notes.length - 1) rule(`NoteRule${i}`, rx, ny + step - 0.12, rw, 'rule', 0.014)
    })
    pageNum(false)
  }

  // --- ROLE 10: NATIVE OPEN-HAIRLINE LEDGER TABLE ---
  if (role === 'ledger') {
    header(false)
    const cells = [d.headers, ...d.rows]
    const cols = d.headers.length
    const [tx0, ty0, tw0, th0] = r.table
    const weights = cols === 5 ? [0.18, 0.28, 0.14, 0.28, 0.12] : [0.2, 0.34, 0.32, 0.14]
    const colWidths = weights.map((wt, idx) =>
      idx === weights.length - 1
        ? Number(
            (
              tw0 - weights.slice(0, -1).reduce((s, v) => s + Number((tw0 * v).toFixed(3)), 0)
            ).toFixed(3),
          )
        : Number((tw0 * wt).toFixed(3)),
    )
    const headerH = 0.52
    const rowH = (th0 - headerH) / d.rows.length
    const bindings = cells.flatMap((row, ri) =>
      row.map((val, ci) =>
        fitTextPlan(
          val,
          [
            0,
            0,
            Math.max(0.6, colWidths[ci] - 0.16),
            Math.max(0.28, ri === 0 ? 0.38 : rowH - 0.08),
          ],
          {
            sizePt: ri === 0 ? scale.label : scale.table,
            role: 'body',
            color: 'ink',
            bold: ri === 0 || ci === 0 || ci === cols - 1,
            lineHeight: 1.06,
          },
          ri === 0 ? `headers[${ci}]` : `rows[${ri - 1}][${ci}]`,
        ),
      ),
    )
    cs.push({
      kind: 'table',
      name: 'ChannelTable',
      frame: [tx0, ty0, tw0, th0],
      cells,
      colWidths,
      headerH,
      highlightRow: d.highlightRow,
      bindings,
    })

    const [sx, sy, sw, sh] = r.synthesis
    if (layoutId === 'ledger-wide') {
      darkBand([sx, sy, sw, sh], 'synthesis')
    } else {
      box('SynthPanel', [sx, sy, sw, sh], 'ink')
      accentBar('SynthRule', sx + 0.26, sy + 0.34, 0.9, 'vermilion', 0.048)
      tx(
        'SynthBody',
        [sx + 0.26, sy + 0.62, sw - 0.52, sh - 1.0],
        'synthesis',
        13.5,
        false,
        'white',
      )
    }
    if (d.source) tx('Source', [0.68, 6.84, 10.6, 0.26], 'source', scale.meta, false, 'muted')
    pageNum(false)
  }

  // --- ROLE 11: ACTION CHECKLIST + 3-STEP CONVERSION FUNNEL ---
  if (role === 'action') {
    header(false)
    const [cx, cy, cw, ch] = r.checklist
    const n = d.tasks.length
    const step = ch / n
    const defaultRoleTones = ['muted', 'vermilion', 'ink', 'cobalt']
    d.tasks.forEach((t, i) => {
      const ry = cy + i * step
      const rCol = TONE_INK[t.roleTone ?? defaultRoleTones[i % defaultRoleTones.length]]
      tx(`TaskRole${i}`, [cx, ry + 0.06, 0.94, 0.3], `tasks[${i}].role`, 12, true, rCol)
      tx(
        `TaskTitle${i}`,
        [cx + 1.0, ry + 0.04, cw - 2.72, 0.36],
        `tasks[${i}].title`,
        12.5,
        true,
        'ink',
        'display',
      )
      tx(
        `TaskDetail${i}`,
        [cx + 1.0, ry + 0.38, cw - 2.72, 0.28],
        `tasks[${i}].detail`,
        11,
        false,
        'muted',
      )
      if (t.urgency) {
        tx(
          `TaskUrg${i}`,
          [cx + 1.0, ry + 0.66, cw - 2.72, 0.28],
          `tasks[${i}].urgency`,
          11,
          true,
          'vermilionInk',
        )
      }
      if (t.circled) {
        const stampCol = t.stampTone === 'cobalt' ? 'cobalt' : 'vermilionBlock'
        const txtCol = t.stampTone === 'cobalt' ? 'cobalt' : 'vermilionInk'
        shapeText(
          `TaskStamp${i}`,
          [cx + cw - 0.94, ry + 0.06, 0.82, 0.82],
          `tasks[${i}].deadline`,
          12,
          txtCol,
          true,
          null,
          stampCol,
          'center',
          'ellipse',
          undefined,
          0.02,
          2.0,
        )
      } else {
        tx(
          `TaskDate${i}`,
          [cx + cw - 1.66, ry + 0.06, 1.66, 0.3],
          `tasks[${i}].deadline`,
          12,
          true,
          'ink',
          'body',
          'right',
        )
      }
      rule(`TaskRule${i}`, cx, ry + step - 0.12, cw, 'rule', 0.014)
    })

    const [fx, fy, fw] = r.funnel
    const stepColors = ['ink', 'cobalt', 'vermilionBlock']
    tx('FunnelEye', [fx, fy + 0.02, fw, 0.28], 'funnelEyebrow', scale.label, false, 'muted')
    const ySlots = [fy + 0.4, fy + 1.92, fy + 3.08]
    d.funnelSteps.forEach((st, i) => {
      const bw = Number(Math.max(0.9, fw * (st.share / 100)).toFixed(3))
      const sy = ySlots[i]
      if (i > 0 && d.funnelConversions?.[i - 1]) {
        tx(
          `FunnelConv${i}`,
          [fx, sy - 0.34, fw, 0.28],
          `funnelConversions[${i - 1}]`,
          11.5,
          true,
          'muted',
        )
      }
      if (i < 2 || bw >= fw * 0.56) {
        shapeText(
          `Funnel${i}`,
          [fx, sy, bw, 0.66],
          `funnelSteps[${i}].label`,
          13.5,
          'white',
          true,
          stepColors[i],
          null,
          'left',
          'rectangle',
          undefined,
          0.18,
        )
      } else {
        box(`Funnel${i}`, [fx, sy, bw, 0.66], stepColors[i])
        tx(
          `FunnelLbl${i}`,
          [fx + bw + 0.14, sy, fw - bw - 0.14, 0.66],
          `funnelSteps[${i}].label`,
          13.5,
          true,
          'vermilionInk',
          'display',
          'left',
          undefined,
          'middle',
        )
      }
      if (i === 0 && d.funnelReachNote) {
        tx(`FunnelSub${i}`, [fx, sy + 0.74, fw, 0.28], 'funnelReachNote', 10.5, false, 'muted')
      }
    })
    tx('FunnelFoot', [fx, fy + 3.9, fw, 0.28], 'funnelFootnote', scale.meta, false, 'muted')
    pageNum(false)
  }

  // --- ROLE 12: FOUR-AUDIENCE CLOSING + CTA + NEXT-YEAR DIRECTION ---
  if (role === 'closing') {
    const isDark = layoutId === 'dark-cta'
    header(isDark)
    accentBar('CloseTopRule', 0.68, 1.62, 1.15, 'vermilion', 0.05)

    const [gx, gy, gw, gh] = r.grid
    const colW = (gw - 0.62) / 2
    const rowH = gh / 2
    d.audiences.forEach((_, i) => {
      const x = gx + (i % 2) * (colW + 0.62)
      const y = gy + Math.floor(i / 2) * rowH
      tx(
        `CloseNum${i}`,
        [x, y, colW, 0.28],
        `audiences[${i}].num`,
        scale.label,
        false,
        isDark ? 'darkMuted' : 'muted',
      )
      tx(
        `CloseAct${i}`,
        [x, y + 0.34, colW, 0.48],
        `audiences[${i}].action`,
        23,
        true,
        isDark ? 'white' : 'vermilionInk',
        'display',
      )
      tx(
        `CloseDesc${i}`,
        [x, y + 0.88, colW, 0.56],
        `audiences[${i}].detail`,
        12,
        false,
        isDark ? 'darkMuted' : 'ink',
      )
    })
    const divCol = isDark ? 'ruleDark' : 'rule'
    rule('CloseMidH1', gx, gy + rowH - 0.14, colW - 0.06, divCol, 0.014)
    rule('CloseMidH2', gx + colW + 0.62, gy + rowH - 0.14, colW, divCol, 0.014)
    box('CloseMidV', [gx + colW + 0.28, gy, 0.014, gh - 0.16], divCol)

    const [cx, cy, cw] = r.cta
    if (!isDark) {
      accentBar('CloseBotRule', cx, cy, 1.15, 'vermilion', 0.05)
      tx('CloseTagline', [cx, cy + 0.22, 6.2, 0.32], 'tagline', 13, false, 'ink')
      shapeText(
        'CloseCta',
        [cx, cy + 0.66, 2.95, 0.64],
        'ctaLabel',
        16,
        'white',
        true,
        'vermilionBlock',
        null,
        'center',
        'rectangle',
        undefined,
        0.16,
      )
      const nyComp = richTx(
        'NextYear',
        [cx + 5.35, cy + 0.72, cw - 5.35, 0.62],
        'nextYear',
        [
          { text: d.nextYear, sizePt: 32, color: 'vermilionInk', bold: true, role: 'numeral' },
          { text: '  ' + d.nextDirection, sizePt: 12.5, color: 'ink', bold: false },
        ],
        32,
        'ink',
        'right',
      )
      nyComp.bindings = [
        fitTextPlan(
          d.nextYear,
          [cx + 5.35, cy + 0.72, 1.5, 0.62],
          { sizePt: 32, role: 'numeral', color: 'vermilionInk', bold: true, lineHeight: 1.06 },
          'nextYear',
        ),
        fitTextPlan(
          d.nextDirection,
          [cx + 6.85, cy + 0.72, cw - 6.85, 0.4],
          { sizePt: 12.5, role: 'body', color: 'ink', bold: false, lineHeight: 1.06 },
          'nextDirection',
        ),
      ]
    } else {
      // dark-cta: centered fluorescent chartreuse CTA button per design.md + tagline & next-year direction
      tx('CloseTagline', [cx, cy, cw, 0.32], 'tagline', 13, false, 'darkMuted', 'body', 'center')
      shapeText(
        'CloseCta',
        [cx + (cw - 3.4) / 2, cy + 0.42, 3.4, 0.64],
        'ctaLabel',
        16,
        'ink',
        true,
        'chartreuse',
        null,
        'center',
        'rectangle',
        undefined,
        0.16,
      )
      const nyComp = richTx(
        'NextYear',
        [cx, cy + 1.14, cw - 1.2, 0.36],
        'nextYear',
        [
          { text: d.nextYear, sizePt: 14, color: 'chartreuse', bold: true, role: 'numeral' },
          { text: '  ' + d.nextDirection, sizePt: 12, color: 'white', bold: false },
        ],
        14,
        'white',
        'left',
      )
      nyComp.bindings = [
        fitTextPlan(
          d.nextYear,
          [cx, cy + 1.14, 1.0, 0.36],
          { sizePt: 14, role: 'numeral', color: 'chartreuse', bold: true, lineHeight: 1.06 },
          'nextYear',
        ),
        fitTextPlan(
          d.nextDirection,
          [cx + 1.0, cy + 1.14, cw - 2.2, 0.36],
          { sizePt: 12, role: 'body', color: 'white', bold: false, lineHeight: 1.06 },
          'nextDirection',
        ),
      ]
    }
    pageNum(isDark)
  }

  return cs
}
