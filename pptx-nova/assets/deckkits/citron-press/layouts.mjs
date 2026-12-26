import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Bespoke warm-charcoal editorial halftone/architectural native picture plates.
// Keep art strictly monochrome warm-charcoal so chapter colors and Citron signal remain dominant.
function halftonePlate(frame, idx, preview, variant = 'aerial', mirror = false) {
  let layers
  if (variant === 'aerial') {
    layers = [
      ['RoadA', 'inkUmber', 'path', [0, 0], [1000, 0], [1000, 1000], [0, 1000]],
      ['Lane1', 'inkGraphite', 'path', [120, 0], [490, 0], [1000, 620], [1000, 960], [640, 1000]],
      ['Lane2', 'inkPewter', 'path', [260, 0], [340, 0], [1000, 740], [1000, 810]],
      ['Cross1', 'inkGraphite', 'path', [0, 640], [1000, 160], [1000, 320], [0, 810]],
      ['Streak1', 'inkStone', 'path', [310, 0], [335, 0], [1000, 755], [1000, 780]],
      ['Streak2', 'inkMist', 'path', [0, 725], [1000, 240], [1000, 260], [0, 748]],
      [
        'ArcCorner',
        'inkStone',
        'path',
        [60, 0],
        [140, 160, 320, 220, 480, 140],
        [450, 95],
        [300, 165, 175, 120, 110, 0],
      ],
      ['ShadowBlock', 'inkNight', 'path', [0, 420], [380, 580], [220, 1000], [0, 1000]],
    ]
  } else if (variant === 'nightWindows') {
    layers = [
      ['TowerA', 'inkUmber', 'path', [0, 0], [620, 0], [620, 1000], [0, 1000]],
      ['TowerB', 'inkGraphite', 'path', [620, 90], [1000, 90], [1000, 1000], [620, 1000]],
      ['TowerC', 'inkNight', 'path', [0, 480], [560, 420], [560, 1000], [0, 1000]],
      ['W0', 'inkStone', 'rectangle', 0.1, 0.14, 0.08, 0.04],
      ['W1', 'inkMist', 'rectangle', 0.24, 0.14, 0.08, 0.04],
      ['W2', 'inkPewter', 'rectangle', 0.38, 0.14, 0.08, 0.04],
      ['W3', 'inkMist', 'rectangle', 0.1, 0.24, 0.08, 0.04],
      ['W4', 'inkStone', 'rectangle', 0.38, 0.24, 0.08, 0.04],
      ['W5', 'inkMist', 'rectangle', 0.7, 0.18, 0.12, 0.05],
      ['W6', 'inkStone', 'rectangle', 0.7, 0.27, 0.12, 0.05],
      ['W7', 'inkMist', 'rectangle', 0.18, 0.56, 0.09, 0.045],
      ['W8', 'inkStone', 'rectangle', 0.36, 0.56, 0.09, 0.045],
      ['W9', 'inkMist', 'rectangle', 0.74, 0.5, 0.09, 0.045],
      ['W10', 'inkStone', 'rectangle', 0.12, 0.72, 0.11, 0.055],
      ['W11', 'inkPewter', 'rectangle', 0.28, 0.72, 0.11, 0.055],
      ['W12', 'inkMist', 'rectangle', 0.64, 0.74, 0.12, 0.06],
      ['W13', 'inkMist', 'rectangle', 0.1, 0.88, 0.14, 0.08],
    ]
  } else if (variant === 'readingRoom') {
    layers = [
      ['Wall', 'inkUmber', 'rectangle', 0, 0, 1, 0.58],
      ['LampBeam', 'inkGraphite', 'path', [220, 0], [540, 0], [720, 620], [110, 620]],
      ['LampCore', 'inkPewter', 'path', [310, 110], [450, 110], [560, 560], [210, 560]],
      ['Shelf1', 'inkStone', 'rectangle', 0.06, 0.2, 0.22, 0.025],
      ['Shelf2', 'inkStone', 'rectangle', 0.06, 0.34, 0.22, 0.025],
      ['Desk', 'inkPewter', 'rectangle', 0.08, 0.58, 0.84, 0.08],
      ['Shadow', 'inkNight', 'path', [0, 660], [1000, 660], [1000, 1000], [0, 1000]],
      ['Page1', 'inkMist', 'rectangle', 0.26, 0.52, 0.16, 0.06],
      ['Page2', 'inkStone', 'rectangle', 0.58, 0.52, 0.18, 0.06],
    ]
  } else if (variant === 'terrace') {
    layers = [
      ['Sky', 'inkGraphite', 'rectangle', 0, 0, 1, 0.46],
      ['Canopy', 'inkUmber', 'path', [0, 0], [640, 0], [580, 260, 320, 380, 0, 320]],
      ['Step1', 'inkPewter', 'path', [180, 520], [1000, 420], [1000, 540], [120, 640]],
      ['Step2', 'inkStone', 'path', [100, 640], [1000, 540], [1000, 670], [40, 780]],
      ['Step3', 'inkGraphite', 'path', [0, 780], [1000, 670], [1000, 840], [0, 920]],
      ['Base', 'inkNight', 'path', [0, 900], [1000, 820], [1000, 1000], [0, 1000]],
      ['Lantern', 'inkMist', 'rectangle', 0.72, 0.26, 0.03, 0.18],
    ]
  } else if (variant === 'gallery') {
    layers = [
      ['Hall', 'inkUmber', 'rectangle', 0, 0, 1, 0.78],
      ['Alcove', 'inkGraphite', 'path', [240, 100], [760, 100], [760, 780], [240, 780]],
      ['Plinth', 'inkPewter', 'path', [360, 160], [640, 160], [640, 720], [360, 720]],
      ['LightCone', 'inkStone', 'path', [420, 160], [580, 160], [620, 640], [380, 640]],
      ['FrameLine', 'inkMist', 'rectangle', 0.44, 0.26, 0.12, 0.3],
      [
        'Crowd',
        'inkNight',
        'path',
        [0, 720],
        [280, 690, 680, 740, 1000, 700],
        [1000, 1000],
        [0, 1000],
      ],
    ]
  } else {
    layers = [
      ['Backdrop', 'inkUmber', 'rectangle', 0, 0, 1, 0.64],
      ['WindowL', 'inkGraphite', 'path', [40, 60], [420, 60], [420, 620], [40, 620]],
      ['WindowR', 'inkPewter', 'path', [540, 60], [960, 60], [960, 620], [540, 620]],
      ['Mullion', 'inkNight', 'rectangle', 0.42, 0, 0.12, 0.66],
      ['Table', 'inkStone', 'path', [180, 680], [820, 680], [880, 780], [120, 780]],
      ['BookA', 'inkMist', 'rectangle', 0.36, 0.64, 0.12, 0.06],
      ['BookB', 'inkMist', 'rectangle', 0.54, 0.64, 0.1, 0.06],
      ['Floor', 'inkNight', 'rectangle', 0, 0.78, 1, 0.22],
    ]
  }
  return {
    ...pictureSlot('view' + idx, frame, 'inkNight', 'white', layers, mirror, idx),
    kind: preview ? 'pictureFill' : 'art',
  }
}

const tagUnits = (text) =>
  [...String(text)].reduce((n, ch) => n + (ch.codePointAt(0) > 255 ? 1.06 : 0.64), 0)

const CHAPTER_ORDER = ['lime', 'peach', 'slate', 'coral', 'sage', 'citron']
const LARGE_LIGHT_INK = new Set(['slate', 'coral'])

export function compose(design, role, r, d, page, preview, layoutId) {
  const scale = design.citron.typeScale
  const cs = []
  const ruleH = design.citron.rulePt / 72

  const box = (name, frame, color, extra = {}) =>
    cs.push({ kind: 'box', name, frame, color, ...extra })
  const rule = (name, x, y, w, color = 'black', h = ruleH) => box(name, [x, y, w, h], color)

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
    color = 'black',
    face = 'body',
    align = 'left',
    literal,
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
    if (size < 22) t.frame[3] = Math.min(frame[3], Math.max(t.requiredHeight, 0.24))
    cs.push({ ...t, name, align })
  }

  const richTx = (name, frame, key, runs, size = scale.body, color = 'black', align = 'left') => {
    const fullText = runs.map((rn) => rn.text).join('')
    if (/\r|^\s*\n|\n\s*\n|\n\s*$/.test(fullText))
      throw Error(key + ': use nonempty lines separated by LF')
    const maxPt = Math.max(size, ...runs.map((rn) => rn.sizePt ?? size))
    const t = fitTextPlan(
      fullText,
      frame,
      { sizePt: maxPt, role: 'body', color, bold: runs.some((rn) => rn.bold), lineHeight: 1.06 },
      key,
    )
    cs.push({
      ...t,
      kind: 'richText',
      name,
      runs,
      align,
      frame: [
        frame[0],
        frame[1],
        frame[2],
        Math.min(frame[3], Math.max(t.requiredHeight, frame[3])),
      ],
    })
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
    cornerRadius = 0,
    literal,
    padX,
  ) => {
    const value = literal ?? read(key)
    if (/\r|\n/.test(value)) throw Error(key + ': single line required')
    const pad = padX ?? (cornerRadius > 0 ? 0.08 : 0.06)
    const t = fitTextPlan(
      value,
      [frame[0], frame[1], Math.max(0.24, frame[2] - pad * 2), frame[3]],
      { sizePt: size, role: 'body', color, bold, lineHeight: 1.04 },
      key,
    )
    cs.push({
      ...t,
      kind: 'shapeText',
      name,
      frame,
      allocatedFrame: frame,
      fill,
      line,
      align,
      cornerRadius,
      padX: pad,
    })
  }

  // Seamless single-shape top-left capsule pill flush at x=0 (text starts at x=0.44 for >=0.40in margin)
  const bleedTab = (dark = false) => {
    const label = d.tab
    const textW = Math.max(1.5, Math.min(4.4, tagUnits(label) * (scale.label / 72) * 1.18 + 0.34))
    const pillW = Number((0.44 + textW + 0.24).toFixed(3))
    box('TabPill', [0, 0.4, pillW, 0.36], dark ? 'white' : 'black', { cornerRadius: 0.18 })
    shapeText(
      'TabText',
      [0.44, 0.4, textW, 0.36],
      'tab',
      scale.label,
      dark ? 'black' : 'white',
      true,
      dark ? 'white' : 'black',
      null,
      'left',
      0,
      undefined,
      0.02,
    )
  }

  const footer = (align = 'right', dark = false, x = 0.55, w = 12.23) => {
    const text = `${d.footer} · ${page}`
    tx(
      'Footer',
      [x, 7.0, w, 0.26],
      'footer',
      scale.meta,
      false,
      dark ? 'ash' : 'muted',
      'body',
      align,
      text,
    )
  }

  const folioCode = (dark = false) => {
    if (!d.folioCode) return
    const t = fitTextPlan(
      d.folioCode,
      [12.56, 3.25, 0.46, 0.26],
      {
        sizePt: scale.meta,
        role: 'body',
        color: dark ? 'ash' : 'muted',
        bold: false,
        lineHeight: 1.04,
      },
      'folioCode',
    )
    cs.push({
      ...t,
      kind: 'stamp',
      name: 'FolioCode',
      frame: [12.56, 3.25, 0.46, 0.26],
      allocatedFrame: [12.56, 3.25, 0.46, 0.26],
    })
  }

  const headerBlock = (titleX = 0.55, titleW = 12.1) => {
    tx('Title', [titleX, 0.94, titleW, 0.5], 'title', scale.title, true, 'black', 'display')
    tx('Subtitle', [titleX, 1.44, titleW, 0.32], 'subtitle', scale.subtitle, false, 'muted')
  }

  // --- ROLE 1: COVER ---
  if (role === 'cover') {
    const photoRight = layoutId === 'split-right'
    cs.push(halftonePlate(r.photo, 1, preview, 'aerial', !photoRight))
    if (photoRight) {
      cs.push({
        kind: 'freeform',
        name: 'CoverCutPeach',
        frame: [7.18, 0, 2.9, 6.36],
        color: 'peach',
        points: [
          [0, 0],
          [960, 0],
          [820, 380, 520, 720, 110, 1000],
          [0, 1000],
        ],
      })
      cs.push({
        kind: 'freeform',
        name: 'CoverCutPaper',
        frame: [7.18, 0, 2.84, 6.36],
        color: 'paper',
        points: [
          [0, 0],
          [945, 0],
          [805, 380, 500, 720, 80, 1000],
          [0, 1000],
        ],
      })
    } else {
      cs.push({
        kind: 'freeform',
        name: 'CoverCutPeach',
        frame: [3.02, 0, 2.88, 6.36],
        color: 'peach',
        points: [
          [40, 0],
          [1000, 0],
          [1000, 1000],
          [890, 1000],
          [480, 720, 180, 380, 40, 0],
        ],
      })
      cs.push({
        kind: 'freeform',
        name: 'CoverCutPaper',
        frame: [3.08, 0, 2.82, 6.36],
        color: 'paper',
        points: [
          [55, 0],
          [1000, 0],
          [1000, 1000],
          [920, 1000],
          [500, 720, 195, 380, 55, 0],
        ],
      })
    }

    const [px, py, pw] = r.panel
    box('KickerRule', [px, py + 0.11, 0.24, 0.03], 'black')
    tx('Kicker', [px + 0.36, py, pw - 0.36, 0.3], 'kicker', scale.label, true, 'coralInk')
    tx('Title1', [px, py + 1.0, pw, 0.88], 'titleLine1', scale.cover, true, 'black', 'display')
    tx('Title2', [px, py + 1.86, pw, 0.88], 'titleLine2', scale.cover, true, 'black', 'display')
    richTx(
      'Title3',
      [px, py + 2.72, pw, 0.92],
      'titleAccent',
      [
        { text: '→ ', sizePt: scale.cover, color: 'black', bold: true, role: 'display' },
        {
          text: d.titleAccent,
          sizePt: scale.cover,
          color: 'coralInk',
          bold: true,
          role: 'display',
        },
      ],
      scale.cover,
      'coralInk',
    )
    tx('DeckSubtitle', [px, py + 4.18, pw - 0.1, 0.64], 'subtitle', 13.5, false, 'muted')

    const [bx, by, bw, bh] = r.bar
    box('ColophonBar', [bx, by, bw, bh], 'black')
    tx('ColophonMain', [0.65, by + 0.16, 9.4, 0.3], 'colophon', 13, false, 'white')
    tx('ColophonMeta', [0.65, by + 0.48, 9.4, 0.26], 'scopeLine', scale.meta, false, 'ash')
    shapeText(
      'CoverBadge',
      [10.78, by + 0.1, 1.88, 0.38],
      'badge',
      13.5,
      'black',
      true,
      'citron',
      null,
      'center',
      0,
    )
    tx(
      'CoverPage',
      [10.78, by + 0.48, 1.88, 0.26],
      'structural',
      scale.meta,
      false,
      'ash',
      'body',
      'right',
      page,
    )
  }

  // --- ROLE 2: SIX-CHAPTER EDITORIAL INDEX ---
  if (role === 'index') {
    bleedTab(false)
    headerBlock()
    const [gx, gy, gw, gh] = r.grid
    const cols = layoutId === 'grid-3x2' ? 3 : 2
    const rowsCount = Math.ceil(d.items.length / cols)
    const gapX = 0.22
    const gapY = 0.2
    const cw = Number(((gw - gapX * (cols - 1)) / cols).toFixed(3))
    const ch = Number(((gh - gapY * (rowsCount - 1)) / rowsCount).toFixed(3))
    d.items.forEach((item, i) => {
      const col = i % cols
      const row = Math.floor(i / cols)
      const x = Number((gx + col * (cw + gapX)).toFixed(3))
      const y = Number((gy + row * (ch + gapY)).toFixed(3))
      const swatch = CHAPTER_ORDER[i % CHAPTER_ORDER.length]
      const headInk = LARGE_LIGHT_INK.has(swatch) ? 'white' : 'black'
      box('IndexCard' + i, [x, y, cw, ch], swatch)
      const compact = rowsCount === 3
      tx(
        'Num' + i,
        [x + 0.24, y + (compact ? 0.14 : 0.22), compact ? 0.64 : 1.0, compact ? 0.44 : 0.52],
        `items[${i}].number`,
        compact ? 24 : scale.blockNum,
        true,
        headInk,
        'numeral',
      )
      if (compact) {
        tx(
          'Head' + i,
          [x + 0.96, y + 0.18, cw - 1.2, 0.42],
          `items[${i}].title`,
          18,
          true,
          headInk,
          'display',
        )
        tx(
          'Body' + i,
          [x + 0.24, y + 0.68, cw - 0.48, ch - 0.82],
          `items[${i}].summary`,
          scale.body,
          false,
          'black',
        )
      } else {
        tx(
          'Head' + i,
          [x + 0.24, y + 0.82, cw - 0.48, 0.42],
          `items[${i}].title`,
          18,
          true,
          headInk,
          'display',
        )
        tx(
          'Body' + i,
          [x + 0.24, y + 1.3, cw - 0.48, ch - 1.48],
          `items[${i}].summary`,
          scale.body,
          false,
          'black',
        )
      }
    })
    footer('right', false)
  }

  // --- ROLE 3: HERO METRIC & TAGGED EVIDENCE LIST ---
  if (role === 'metric') {
    const accent = d.accent ?? 'peach'
    const photoRight = layoutId === 'photo-right'
    const stripeX = photoRight ? r.photo[0] - 0.06 : r.photo[0] + r.photo[2]
    box('AccentStripe', [stripeX, 0, 0.06, 7.5], accent)
    cs.push(halftonePlate(r.photo, 1, preview, 'nightWindows', !photoRight))
    if (photoRight) {
      bleedTab(false)
      folioCode(true)
    } else {
      const label = d.tab
      const textW = Math.max(1.5, Math.min(4.2, tagUnits(label) * (scale.label / 72) * 1.18 + 0.34))
      shapeText(
        'TabInset',
        [r.body[0], 0.4, textW + 0.32, 0.36],
        'tab',
        scale.label,
        'white',
        true,
        'black',
        null,
        'center',
        0.18,
      )
      folioCode(false)
    }

    const [bx, by, bw] = r.body
    tx('Kicker', [bx, by, bw, 0.58], 'kicker', scale.subtitle, false, 'muted')
    tx('HeroVal', [bx, by + 0.58, 2.75, 0.92], 'heroValue', 50, true, 'black', 'numeral')
    tx('HeroClaim', [bx + 2.9, by + 0.64, bw - 2.9, 0.9], 'heroClaim', 20, true, 'black', 'display')
    rule('Divider', bx, by + 1.72, bw, 'black', 0.028)

    const step = d.rows.length === 4 ? 0.82 : 1.04
    d.rows.forEach((row, i) => {
      const y = by + 2.08 + i * step
      shapeText(
        'Tag' + i,
        [bx, y, 0.94, 0.34],
        `rows[${i}].tag`,
        scale.label,
        'black',
        true,
        accent,
        null,
        'center',
        0,
        undefined,
        0.04,
      )
      tx(
        'Row' + i,
        [bx + 1.1, y + 0.02, bw - 1.1, step - 0.14],
        `rows[${i}].detail`,
        12,
        false,
        'black',
      )
    })

    tx('Source', [bx, 6.58, bw, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false, bx, bw)
  }

  // --- ROLE 4: PROPORTIONAL INTERVAL STRIP + INVERSE BLACK INSIGHT ---
  if (role === 'interval') {
    const accent = d.accent ?? 'peach'
    bleedTab(false)
    headerBlock()
    const [sx, sy, sw] = r.strip
    const stripH = 1.62
    const totalW = d.blocks.reduce((sum, b) => sum + b.weight, 0)
    let curX = sx
    d.blocks.forEach((b, i) => {
      const bw = (sw * b.weight) / totalW
      const isFocus = !!b.focus
      box('Block' + i, [curX, sy, bw, stripH], isFocus ? accent : 'white', {
        line: 'black',
        lineWidthPt: 1,
      })
      tx(
        'BLabel' + i,
        [curX + 0.12, sy + 0.14, bw - 0.22, 0.26],
        `blocks[${i}].period`,
        scale.label,
        isFocus,
        isFocus ? 'black' : 'muted',
      )
      tx(
        'BVal' + i,
        [curX + 0.12, sy + 0.54, bw - 0.22, 0.5],
        `blocks[${i}].value`,
        scale.blockNum,
        true,
        'black',
        'numeral',
      )
      tx(
        'BCap' + i,
        [curX + 0.12, sy + 1.14, bw - 0.22, 0.3],
        `blocks[${i}].caption`,
        scale.meta,
        false,
        isFocus ? 'black' : 'muted',
      )
      tx(
        'Tick' + i,
        [curX, sy + stripH + 0.08, 0.8, 0.26],
        `blocks[${i}].startTick`,
        scale.meta,
        false,
        'muted',
      )
      box(
        'Rule' + i,
        [curX, sy + stripH + 0.4, bw, isFocus ? 0.036 : 0.016],
        isFocus ? 'black' : 'ruleLight',
      )
      tx(
        'Note' + i,
        [curX, sy + stripH + 0.56, Math.max(0.8, bw - 0.14), 1.48],
        `blocks[${i}].note`,
        scale.body,
        false,
        'black',
      )
      curX += bw
    })
    tx(
      'TickEnd',
      [sx + sw - 0.72, sy + stripH + 0.08, 0.72, 0.26],
      'endTick',
      scale.meta,
      false,
      'muted',
      'body',
      'right',
    )

    const [ix, insY, iw, ih] = r.insight
    box('InsightBox', [ix, insY, iw, ih], 'black')
    shapeText(
      'InsightBadge',
      [ix + 0.26, insY + 0.26, 1.14, 0.3],
      'insight.badge',
      scale.label,
      'black',
      true,
      'citron',
      null,
      'center',
      0,
      undefined,
      0.04,
    )
    tx(
      'InsightVal',
      [ix + 0.26, insY + 0.72, iw - 0.52, 0.8],
      'insight.value',
      scale.hero,
      true,
      'white',
      'numeral',
    )
    tx(
      'InsightSub',
      [ix + 0.26, insY + 1.56, iw - 0.52, 0.3],
      'insight.label',
      scale.body,
      false,
      'ash',
    )
    rule('InsightRule', ix + 0.26, insY + 1.98, iw - 0.52, 'ruleDark')
    richTx(
      'InsightCopy',
      [ix + 0.26, insY + 2.18, iw - 0.52, 1.68],
      'insight.context',
      [
        { text: d.insight.context + '\n', sizePt: scale.body, color: 'ash', bold: false },
        { text: d.insight.callout, sizePt: 15.5, color: 'citron', bold: true },
      ],
      15.5,
      'ash',
    )
    const insComp = cs[cs.length - 1]
    insComp.bindings = [
      fitTextPlan(
        d.insight.context,
        [ix + 0.26, insY + 2.18, iw - 0.52, 0.58],
        { sizePt: scale.body, role: 'body', color: 'ash', bold: false, lineHeight: 1.06 },
        'insight.context',
      ),
      fitTextPlan(
        d.insight.callout,
        [ix + 0.26, insY + 2.82, iw - 0.52, 0.78],
        { sizePt: 15.5, role: 'body', color: 'citron', bold: true, lineHeight: 1.06 },
        'insight.callout',
      ),
    ]

    tx('Source', [0.55, 6.58, 12.2, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false)
  }

  // --- ROLE 5: VISUAL CASE BOOK ---
  if (role === 'casebook') {
    const accent = d.accent ?? 'lime'
    bleedTab(false)
    headerBlock()
    const [gx, gy, gw, gh] = r.gallery
    const arts = ['readingRoom', 'terrace', 'gallery']
    const lblAction = d.labels?.action ?? 'Action'
    const lblEvidence = d.labels?.evidence ?? 'Evidence'
    const lblTakeaway = d.labels?.takeaway ?? 'Takeaway'

    if (layoutId === 'triptych-top') {
      const gap = 0.34
      const colW = Number(((gw - gap * (d.cases.length - 1)) / d.cases.length).toFixed(3))
      d.cases.forEach((c, i) => {
        const x = Number((gx + i * (colW + gap)).toFixed(3))
        cs.push(halftonePlate([x, gy, colW, 2.34], i + 1, preview, arts[i % arts.length], false))
        const tagW = Math.min(
          1.56,
          Math.max(1.18, tagUnits(c.tag) * (scale.label / 72) * 1.15 + 0.22),
        )
        tx(
          'CTitle' + i,
          [x, gy + 2.48, colW - tagW - 0.14, 0.38],
          `cases[${i}].title`,
          16,
          true,
          'black',
          'display',
        )
        shapeText(
          'CTag' + i,
          [x + colW - tagW, gy + 2.52, tagW, 0.32],
          `cases[${i}].tag`,
          scale.label,
          'black',
          true,
          accent,
          null,
          'center',
          0,
          undefined,
          0.04,
        )
        rule('CRule' + i, x, gy + 2.96, colW, 'black', 0.018)
        richTx('CAct' + i, [x, gy + 3.1, colW, 0.56], `cases[${i}].action`, [
          { text: lblAction + ' | ', bold: true },
          { text: c.action },
        ])
        richTx('CEvd' + i, [x, gy + 3.7, colW, 0.58], `cases[${i}].evidence`, [
          { text: lblEvidence + ' | ', bold: true },
          { text: c.evidence },
        ])
        richTx('CTake' + i, [x, gy + 4.32, colW, 0.56], `cases[${i}].takeaway`, [
          { text: lblTakeaway + ' | ', bold: true },
          { text: c.takeaway },
        ])
      })
    } else {
      // rows-split: genuinely distinct horizontal editorial rows (left photo plate + right structured fields)
      const gapY = 0.2
      const rowH = Number(((gh - gapY * (d.cases.length - 1)) / d.cases.length).toFixed(3))
      const picW = 3.25
      const textX = gx + picW + 0.36
      const textW = gw - picW - 0.36
      d.cases.forEach((c, i) => {
        const y = Number((gy + i * (rowH + gapY)).toFixed(3))
        cs.push(halftonePlate([gx, y, picW, rowH], i + 1, preview, arts[i % arts.length], false))
        const tagW = Math.min(
          1.66,
          Math.max(1.2, tagUnits(c.tag) * (scale.label / 72) * 1.15 + 0.22),
        )
        tx(
          'CTitle' + i,
          [textX, y, textW - tagW - 0.16, 0.36],
          `cases[${i}].title`,
          15.5,
          true,
          'black',
          'display',
        )
        shapeText(
          'CTag' + i,
          [textX + textW - tagW, y, tagW, 0.3],
          `cases[${i}].tag`,
          scale.label,
          'black',
          true,
          accent,
          null,
          'center',
          0,
          undefined,
          0.04,
        )
        rule('CRule' + i, textX, y + 0.4, textW, 'black', 0.016)
        const fieldStep = (rowH - 0.48) / 3
        richTx('CAct' + i, [textX, y + 0.48, textW, fieldStep], `cases[${i}].action`, [
          { text: lblAction + ' | ', bold: true },
          { text: c.action },
        ])
        richTx(
          'CEvd' + i,
          [textX, y + 0.48 + fieldStep, textW, fieldStep],
          `cases[${i}].evidence`,
          [{ text: lblEvidence + ' | ', bold: true }, { text: c.evidence }],
        )
        richTx(
          'CTake' + i,
          [textX, y + 0.48 + fieldStep * 2, textW, fieldStep],
          `cases[${i}].takeaway`,
          [{ text: lblTakeaway + ' | ', bold: true }, { text: c.takeaway }],
        )
      })
    }
    footer('right', false)
  }

  // --- ROLE 6: NATIVE EDITORIAL COLUMN / BAR CHART ---
  if (role === 'chart') {
    const accent = d.accent ?? 'coral'
    bleedTab(false)
    headerBlock()
    cs.push({
      kind: 'chart',
      name: 'EvidenceChart',
      frame: r.plot,
      chart: d.kind,
      data: {
        categories: d.points.map((pt) => pt.label),
        series: [{ name: d.seriesName, values: d.points.map((pt) => pt.value) }],
      },
    })
    const [rx, ry, rw] = r.rail
    box('ChartInsight', [rx, ry, rw, 2.44], 'black')
    shapeText(
      'ChartBadge',
      [rx + 0.24, ry + 0.22, 1.32, 0.3],
      'railBadge',
      scale.label,
      'black',
      true,
      'citron',
      null,
      'center',
      0,
      undefined,
      0.04,
    )
    tx(
      'ChartHero',
      [rx + 0.24, ry + 0.62, rw - 0.48, 0.8],
      'railKpi',
      scale.hero,
      true,
      'white',
      'numeral',
    )
    tx(
      'ChartHeroDesc',
      [rx + 0.24, ry + 1.46, rw - 0.48, 0.86],
      'railSummary',
      scale.body,
      false,
      'ash',
    )

    d.notes.forEach((_, i) => {
      const ny = ry + 2.64 + i * 0.92
      shapeText(
        'NTag' + i,
        [rx, ny, 0.94, 0.3],
        `notes[${i}].tag`,
        scale.label,
        'black',
        true,
        accent,
        null,
        'center',
        0,
        undefined,
        0.04,
      )
      tx(
        'NCopy' + i,
        [rx + 1.06, ny, rw - 1.06, 0.84],
        `notes[${i}].body`,
        scale.body,
        false,
        'black',
      )
    })
    tx('Source', [0.55, 6.58, 12.2, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false)
  }

  // --- ROLE 7: NATIVE EDITORIAL AUDIENCE / CHANNEL MIX DOUGHNUT ---
  if (role === 'mix') {
    const accent = d.accent ?? 'sage'
    bleedTab(false)
    headerBlock()
    const palette =
      accent === 'citron'
        ? ['black', 'citron', 'muted', 'ruleLight', 'ash']
        : ['black', 'citron', accent, 'ruleLight', 'muted']
    const tagBgs =
      accent === 'citron'
        ? ['black', 'citron', 'muted', 'white', 'ash']
        : ['black', 'citron', accent, 'white', 'muted']
    const tagInks =
      accent === 'citron'
        ? ['white', 'black', 'white', 'black', 'black']
        : ['white', 'black', 'black', 'black', 'white']
    cs.push({
      kind: 'chart',
      name: 'MixRing',
      frame: r.ring,
      chart: 'doughnut',
      colors: palette.slice(0, d.parts.length),
      data: {
        categories: d.parts.map((pt) => pt.label),
        series: [{ name: d.seriesName, values: d.parts.map((pt) => pt.value) }],
      },
    })
    const [rx, ry, rw, rh] = r.ring
    tx(
      'RingVal',
      [rx + rw / 2 - 1.05, ry + rh / 2 - 0.5, 2.1, 0.64],
      'centerValue',
      36,
      true,
      'black',
      'numeral',
      'center',
    )
    tx(
      'RingSub',
      [rx + rw / 2 - 1.05, ry + rh / 2 + 0.16, 2.1, 0.3],
      'centerLabel',
      scale.label,
      true,
      'muted',
      'body',
      'center',
    )
    const [bx, by, bw, bh] = r.breakdown
    const step = bh / d.parts.length
    d.parts.forEach((pt, i) => {
      const y = by + i * step
      shapeText(
        'Pct' + i,
        [bx, y + 0.04, 0.8, 0.36],
        'derived',
        13,
        tagInks[i],
        true,
        tagBgs[i],
        tagBgs[i] === 'white' ? 'black' : null,
        'center',
        0,
        `${pt.value}%`,
        0.04,
      )
      tx(
        'SegHead' + i,
        [bx + 0.96, y, bw - 0.96, 0.36],
        `parts[${i}].label`,
        scale.subhead,
        true,
        'black',
        'display',
      )
      tx(
        'SegBody' + i,
        [bx + 0.96, y + 0.34, bw - 0.96, Math.max(0.32, step - 0.48)],
        `parts[${i}].note`,
        scale.body,
        false,
        'muted',
      )
      if (i < d.parts.length - 1) rule('SegRule' + i, bx, y + step - 0.12, bw, 'ruleLight')
    })
    tx('Source', [0.55, 6.58, 12.2, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false)
  }

  // --- ROLE 8: DARK INVERSE VOICES / PULL QUOTE ---
  if (role === 'voices') {
    const accent = d.accent ?? 'slate'
    bleedTab(true)
    folioCode(true)
    const [qx, qy, qw] = r.quote
    box('QuoteDash', [qx, qy, 0.52, 0.075], 'citron')
    richTx(
      'QuoteText',
      [qx, qy + 0.44, qw, 2.12],
      'quoteLead',
      [
        {
          text: d.quoteLead + ' ',
          sizePt: scale.quote,
          color: 'white',
          bold: true,
          role: 'display',
        },
        {
          text: d.quoteHighlight,
          sizePt: scale.quote,
          color: 'citron',
          bold: true,
          role: 'display',
        },
      ],
      scale.quote,
      'white',
    )
    const quoteComp = cs[cs.length - 1]
    quoteComp.bindings = [
      fitTextPlan(
        d.quoteLead,
        [qx, qy + 0.44, qw, 1.6],
        { sizePt: scale.quote, role: 'display', color: 'white', bold: true, lineHeight: 1.06 },
        'quoteLead',
      ),
      fitTextPlan(
        d.quoteHighlight,
        [qx, qy + 1.44, qw, 1.1],
        { sizePt: scale.quote, role: 'display', color: 'citron', bold: true, lineHeight: 1.06 },
        'quoteHighlight',
      ),
    ]
    tx('Speaker', [qx, qy + 2.74, qw, 0.34], 'speaker', 13, false, 'ash')
    cs.push(
      halftonePlate([qx, qy + 3.24, qw, 2.02], 1, preview, 'voices', layoutId === 'quote-right'),
    )
    tx('PhotoCap', [qx, qy + 5.34, qw, 0.26], 'photoCaption', scale.meta, false, 'ash')

    const [px, py, pw, ph] = r.pillars
    const step = ph / d.pillars.length
    d.pillars.forEach((_, i) => {
      const y = py + i * step
      box('Sq' + i, [px, y + 0.04, 0.14, 0.14], accent)
      tx(
        'PHead' + i,
        [px + 0.32, y, pw - 0.32, 0.34],
        `pillars[${i}].heading`,
        13.5,
        true,
        'white',
        'display',
      )
      tx('PBody' + i, [px, y + 0.42, pw, step - 0.66], `pillars[${i}].body`, 12, false, 'ash')
      if (i < d.pillars.length - 1) rule('PRule' + i, px, y + step - 0.18, pw, 'ruleDark')
    })
    footer('right', true)
  }

  // --- ROLE 9: OPEN EDITORIAL LEDGER TABLE ---
  if (role === 'ledger') {
    const accent = d.accent ?? 'lime'
    bleedTab(false)
    headerBlock()
    const cells = [d.headers, ...d.rows]
    const cols = d.headers.length
    const [, , tw0, th0] = r.table
    const firstW = Number((tw0 * 0.3).toFixed(3))
    const restW = Number(((tw0 - firstW) / (cols - 1)).toFixed(3))
    const colWidths = [firstW, ...Array(cols - 1).fill(restW)]
    const rowH = (th0 - 0.5) / d.rows.length
    const bindings = cells.flatMap((row, ri) =>
      row.map((val, ci) =>
        fitTextPlan(
          val,
          [
            0,
            0,
            Math.max(0.5, colWidths[ci] - 0.16),
            Math.max(0.28, ri === 0 ? 0.38 : rowH - 0.08),
          ],
          {
            sizePt: ri === 0 ? scale.label : scale.table,
            role: 'body',
            color: 'black',
            bold: ri === 0 || ci === 0 || ci === cols - 1,
            lineHeight: 1.06,
          },
          ri === 0 ? `headers[${ci}]` : `rows[${ri - 1}][${ci}]`,
        ),
      ),
    )
    cs.push({
      kind: 'table',
      name: 'Ledger',
      frame: r.table,
      cells,
      colWidths,
      accent,
      highlightRow: d.highlightRow,
      bindings,
    })

    const [sx, sy, sw, sh] = r.synthesis
    box('SynthBar', [sx, sy, sw, sh], 'black')
    if (layoutId === 'ledger-wide') {
      box('SynthSq', [sx + 0.22, sy + 0.21, 0.16, 0.16], 'citron')
      tx('SynthText', [sx + 0.54, sy + 0.15, sw - 0.72, 0.32], 'synthesis', 12.5, true, 'white')
    } else {
      shapeText(
        'SynthBadge',
        [sx + 0.24, sy + 0.26, 1.28, 0.3],
        'structural',
        scale.label,
        'black',
        true,
        'citron',
        null,
        'center',
        0,
        'SYNTHESIS',
        0.04,
      )
      tx('SynthText', [sx + 0.24, sy + 0.76, sw - 0.48, sh - 1.0], 'synthesis', 13, true, 'white')
    }
    tx('Source', [0.55, 6.58, 12.2, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false)
  }

  // --- ROLE 10: EDITORIAL / CAMPAIGN WAVE TIMELINE ---
  if (role === 'timeline') {
    const accent = d.accent ?? 'sage'
    bleedTab(false)
    headerBlock()
    const [tx0, ty0, tw0, th0] = r.track
    const [sx, sy, sw, sh] = r.summary

    if (layoutId === 'waves-horizontal') {
      rule('WaveSpine', tx0, ty0 + 0.56, tw0, 'black', 0.025)
      const gap = 0.26
      const colW = Number(((tw0 - gap * (d.waves.length - 1)) / d.waves.length).toFixed(3))
      d.waves.forEach((w, i) => {
        const x = Number((tx0 + i * (colW + gap)).toFixed(3))
        const isFocus = !!w.focus
        box('Node' + i, [x, ty0 + 0.46, 0.2, 0.2], isFocus ? 'citron' : 'black')
        shapeText(
          'WPeriod' + i,
          [x, ty0, 1.44, 0.3],
          `waves[${i}].period`,
          scale.label,
          'black',
          true,
          isFocus ? accent : 'white',
          'black',
          'center',
          0,
          undefined,
          0.04,
        )
        box('WBox' + i, [x, ty0 + 0.9, colW, th0 - 0.9], isFocus ? accent : 'white', {
          line: 'black',
          lineWidthPt: 1,
        })
        tx(
          'WTitle' + i,
          [x + 0.2, ty0 + 1.1, colW - 0.4, 0.38],
          `waves[${i}].title`,
          15.5,
          true,
          'black',
          'display',
        )
        tx(
          'WMetric' + i,
          [x + 0.2, ty0 + 1.56, colW - 0.4, 0.5],
          `waves[${i}].metric`,
          22,
          true,
          'black',
          'numeral',
        )
        rule('WRule' + i, x + 0.2, ty0 + 2.16, colW - 0.4, 'black', 0.015)
        tx(
          'WBody' + i,
          [x + 0.2, ty0 + 2.32, colW - 0.4, th0 - 2.48],
          `waves[${i}].detail`,
          scale.body,
          false,
          'black',
        )
      })
      box('WaveBar', [sx, sy, sw, sh], 'black')
      box('WaveSq', [sx + 0.2, sy + 0.16, 0.14, 0.14], 'citron')
      tx(
        'WaveSynth',
        [sx + 0.48, sy + 0.1, sw - 0.64, 0.28],
        'pacingNote',
        scale.body,
        true,
        'white',
      )
    } else {
      // waves-staged: vertical left wave tracks + right inverse black pacing rail
      const gapY = 0.14
      const rowH = Number(((th0 - gapY * (d.waves.length - 1)) / d.waves.length).toFixed(3))
      d.waves.forEach((w, i) => {
        const y = Number((ty0 + i * (rowH + gapY)).toFixed(3))
        const isFocus = !!w.focus
        box('WBox' + i, [tx0, y, tw0, rowH], isFocus ? accent : 'white', {
          line: 'black',
          lineWidthPt: 1,
        })
        shapeText(
          'WPeriod' + i,
          [tx0 + 0.18, y + 0.16, 1.36, 0.28],
          `waves[${i}].period`,
          scale.label,
          isFocus ? 'black' : 'white',
          true,
          isFocus ? 'citron' : 'black',
          null,
          'center',
          0,
          undefined,
          0.04,
        )
        tx(
          'WMetric' + i,
          [tx0 + 0.18, y + 0.54, 1.8, 0.42],
          `waves[${i}].metric`,
          17,
          true,
          'black',
          'numeral',
        )
        tx(
          'WTitle' + i,
          [tx0 + 2.1, y + 0.1, tw0 - 2.3, 0.34],
          `waves[${i}].title`,
          14.5,
          true,
          'black',
          'display',
        )
        tx(
          'WBody' + i,
          [tx0 + 2.1, y + 0.44, tw0 - 2.3, rowH - 0.46],
          `waves[${i}].detail`,
          scale.body,
          false,
          'black',
        )
      })
      box('WaveBar', [sx, sy, sw, sh], 'black')
      shapeText(
        'WaveBadge',
        [sx + 0.26, sy + 0.28, 1.24, 0.3],
        'structural',
        scale.label,
        'black',
        true,
        'citron',
        null,
        'center',
        0,
        'PACING',
        0.04,
      )
      tx('WaveSynth', [sx + 0.26, sy + 0.82, sw - 0.52, sh - 1.1], 'pacingNote', 14, true, 'white')
    }
    tx('Source', [0.55, 6.58, 12.2, 0.26], 'source', scale.meta, false, 'muted')
    footer('left', false)
  }

  // --- ROLE 11: THREE-ROLE PLAYBOOK MATRIX ---
  if (role === 'playbook') {
    const accent = d.accent ?? 'sage'
    bleedTab(false)
    headerBlock()
    const [cx0, cy0, , ch0] = r.columns
    const [bx, by, bw, bh] = r.bar
    const gap = 0.23
    const bandTop = layoutId === 'band-top'
    const widths = [3.5, 4.72, 3.55]
    const tones = bandTop
      ? [
          { bg: 'black', ink: 'white', subInk: 'ash', rule: 'citron' },
          { bg: accent, ink: 'black', subInk: 'black', rule: 'black' },
          { bg: 'white', ink: 'black', subInk: 'muted', rule: 'black' },
        ]
      : [
          { bg: 'white', ink: 'black', subInk: 'muted', rule: 'black' },
          { bg: accent, ink: 'black', subInk: 'black', rule: 'black' },
          { bg: 'black', ink: 'white', subInk: 'ash', rule: 'citron' },
        ]

    let x = cx0
    d.columns.forEach((col, ci) => {
      const w = widths[ci]
      const t = tones[ci]
      box('Col' + ci, [x, cy0, w, ch0], t.bg, { line: 'black', lineWidthPt: 1 })
      tx(
        'CRole' + ci,
        [x + 0.24, cy0 + 0.18, w - 0.48, 0.42],
        `columns[${ci}].role`,
        18,
        true,
        t.ink,
        'display',
      )
      tx(
        'CMeta' + ci,
        [x + 0.24, cy0 + 0.58, w - 0.48, 0.26],
        `columns[${ci}].meta`,
        scale.meta,
        false,
        t.subInk,
      )
      rule('CDiv' + ci, x + 0.24, cy0 + 0.88, w - 0.48, t.rule, 0.018)

      const step = (ch0 - 1.12) / col.moves.length
      col.moves.forEach((mv, mi) => {
        const my = cy0 + 1.04 + mi * step
        richTx(
          `Move_${ci}_${mi}`,
          [x + 0.24, my, w - 0.48, step - 0.08],
          `columns[${ci}].moves[${mi}].detail`,
          [
            { text: mv.lead + ' ', color: t.ink, bold: true },
            { text: mv.detail, color: t.ink },
          ],
          scale.body,
          t.ink,
        )
        const moveComp = cs[cs.length - 1]
        moveComp.bindings = [
          fitTextPlan(
            mv.lead,
            [x + 0.24, my, w - 0.48, 0.28],
            { sizePt: scale.body, role: 'body', color: t.ink, bold: true, lineHeight: 1.06 },
            `columns[${ci}].moves[${mi}].lead`,
          ),
          fitTextPlan(
            mv.detail,
            [x + 0.24, my, w - 0.48, step - 0.08],
            { sizePt: scale.body, role: 'body', color: t.ink, bold: false, lineHeight: 1.06 },
            `columns[${ci}].moves[${mi}].detail`,
          ),
        ]
      })
      x += w + gap
    })

    box('BaseBar', [bx, by, bw, bh], 'black')
    box('BaseSq', [bx + 0.22, by + (bh - 0.16) / 2, 0.16, 0.16], 'citron')
    tx(
      'BaseText',
      [bx + 0.54, by + (bh - 0.3) / 2, bw - 0.72, 0.3],
      'baseline',
      12.5,
      true,
      'white',
    )
    footer('right', false)
  }

  // --- ROLE 12: FULL-BLEED ATMOSPHERIC OUTLOOK CLOSING ---
  if (role === 'outlook') {
    const panelLeft = layoutId === 'panel-left'
    cs.push(halftonePlate(r.scene, 1, preview, 'aerial', !panelLeft))
    folioCode(true)

    const [px, py, pw, ph] = r.panel
    box('OutlookPanel', [px, py, pw, ph], 'paper')
    box('OutlookBar', [panelLeft ? px : px + pw - 0.1, py, 0.1, ph], 'citron')

    const ix = px + (panelLeft ? 0.42 : 0.34)
    const iw = pw - 0.78
    shapeText(
      'OutlookTab',
      [ix, py + 0.34, 2.1, 0.34],
      'tab',
      scale.label,
      'white',
      true,
      'black',
      null,
      'center',
      0.17,
    )
    tx('OutlookTitle', [ix, py + 0.86, iw, 0.94], 'title', scale.title, true, 'black', 'display')

    d.outlooks.forEach((_, i) => {
      const oy = py + 1.94 + i * 1.18
      tx('OHead' + i, [ix, oy, iw, 0.3], `outlooks[${i}].heading`, 13, true, 'black', 'display')
      tx('OBody' + i, [ix, oy + 0.32, iw, 0.78], `outlooks[${i}].body`, scale.body, false, 'black')
    })

    rule('ORule1', ix, py + 4.34, iw, 'black', 0.018)
    tx('MetricsLabel', [ix, py + 4.48, iw, 0.28], 'metricsLabel', scale.label, false, 'muted')

    d.metrics.forEach((_, i) => {
      const col = i % 2
      const row = Math.floor(i / 2)
      tx(
        'Score' + i,
        [ix + col * (iw / 2), py + 4.84 + row * 0.34, iw / 2 - 0.14, 0.3],
        `metrics[${i}]`,
        12,
        true,
        'black',
      )
    })

    rule('ORule2', ix, py + 5.6, iw, 'ruleLight', 0.014)
    tx('Cadence', [ix, py + 5.7, iw, 0.5], 'cadence', scale.meta, false, 'muted')

    footer(panelLeft ? 'right' : 'left', true)
  }

  return cs
}
