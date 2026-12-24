import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Carbon Zine darkroom architectural picture guides: pure monochrome tonal plates
// (noir -> slate -> graphite -> pewter -> fog -> glint) keeping edge zones safe for
// crisp white/silver masthead and page counter contrast.
function darkroom(frame, idx, preview, variant = 'atrium', mirror = false) {
  let layers
  if (variant === 'atrium') {
    layers = [
      ['Shaft', 'slate', 'path', [0, 0], [720, 0], [420, 1000], [0, 1000]],
      ['Beam', 'graphite', 'path', [180, 0], [540, 0], [820, 740], [340, 740]],
      ['Rim', 'pewter', 'path', [360, 140], [500, 140], [660, 580], [490, 580]],
      ['Accent', 'fog', 'path', [440, 200], [472, 200], [585, 510], [552, 510]],
      ['Basin', 'noir', 'path', [0, 760], [360, 720, 700, 790, 1000, 740], [1000, 1000], [0, 1000]],
      ['TopEdge', 'noir', 'rectangle', 0, 0, 1, 0.12],
      ['TickH', 'glint', 'rectangle', 0.1, 0.22, 0.08, 0.004],
      ['TickV', 'glint', 'rectangle', 0.1, 0.22, 0.004, 0.05],
      ['TickH2', 'glint', 'rectangle', 0.82, 0.82, 0.08, 0.004],
      ['TickV2', 'glint', 'rectangle', 0.896, 0.77, 0.004, 0.05],
    ]
  } else if (variant === 'fullbleed') {
    layers = [
      ['Pane', 'slate', 'path', [520, 0], [1000, 0], [1000, 1000], [460, 1000]],
      ['Glow', 'graphite', 'path', [575, 110], [920, 45], [960, 620], [550, 720]],
      ['Slant', 'pewter', 'path', [640, 150], [850, 95], [885, 420], [625, 480]],
      ['MullionV', 'noir', 'rectangle', 0.62, 0, 0.032, 1],
      ['MullionH', 'noir', 'rectangle', 0.5, 0.72, 0.5, 0.04],
      ['Vignette', 'noir', 'path', [0, 0], [560, 0], [520, 1000], [0, 1000]],
    ]
  } else if (variant === 'corridor') {
    layers = [
      ['WallL', 'slate', 'path', [0, 110], [360, 260], [360, 760], [0, 880]],
      ['WallR', 'graphite', 'path', [1000, 110], [640, 260], [640, 760], [1000, 880]],
      ['Portal', 'pewter', 'rectangle', 0.36, 0.26, 0.28, 0.5],
      ['Inner', 'fog', 'rectangle', 0.42, 0.33, 0.16, 0.36],
      [
        'Floor',
        'noir',
        'path',
        [0, 870],
        [360, 760],
        [640, 760],
        [1000, 870],
        [1000, 1000],
        [0, 1000],
      ],
      ['Rail', 'glint', 'rectangle', 0.08, 0.82, 0.84, 0.006],
    ]
  } else if (variant === 'mist') {
    layers = [
      ['Sky', 'graphite', 'path', [0, 0], [1000, 0], [1000, 460], [0, 520]],
      [
        'Ridge1',
        'pewter',
        'path',
        [0, 460],
        [340, 390, 660, 510, 1000, 420],
        [1000, 1000],
        [0, 1000],
      ],
      [
        'Ridge2',
        'slate',
        'path',
        [0, 620],
        [320, 580, 680, 660, 1000, 590],
        [1000, 1000],
        [0, 1000],
      ],
      ['Basin', 'noir', 'path', [0, 790], [360, 760, 680, 820, 1000, 770], [1000, 1000], [0, 1000]],
      ['Mast1', 'noir', 'rectangle', 0.28, 0.44, 0.008, 0.42],
      ['Mast2', 'noir', 'rectangle', 0.33, 0.5, 0.006, 0.36],
      ['Mast3', 'noir', 'rectangle', 0.72, 0.38, 0.01, 0.48],
      ['TopEdge', 'noir', 'rectangle', 0, 0, 1, 0.12],
      ['BotEdge', 'noir', 'rectangle', 0, 0.87, 1, 0.13],
    ]
  } else if (variant === 'triptych') {
    layers = [
      ['Band', 'slate', 'path', [0, 180], [1000, 80], [1000, 820], [0, 920]],
      ['Streak', 'graphite', 'path', [0, 380], [1000, 290], [1000, 560], [0, 650]],
      ['Beam', 'pewter', 'path', [0, 455], [1000, 375], [1000, 430], [0, 510]],
      ['Edge', 'fog', 'rectangle', 0.14, 0.08, 0.012, 0.84],
    ]
  } else if (variant === 'cinema') {
    layers = [
      ['Horizon', 'slate', 'path', [0, 320], [1000, 240], [1000, 1000], [0, 1000]],
      ['Light', 'graphite', 'path', [160, 340], [820, 260], [880, 540], [120, 620]],
      ['Bar1', 'fog', 'rectangle', 0.22, 0.42, 0.16, 0.04],
      ['Bar2', 'pewter', 'rectangle', 0.42, 0.42, 0.28, 0.04],
      ['Bar3', 'glint', 'rectangle', 0.74, 0.42, 0.09, 0.04],
      ['Base', 'noir', 'path', [0, 680], [1000, 640], [1000, 1000], [0, 1000]],
    ]
  } else if (variant === 'roadmap') {
    layers = [
      ['Desk', 'slate', 'path', [0, 0], [1000, 0], [1000, 1000], [0, 1000]],
      ['Tracks', 'graphite', 'path', [140, 160], [1000, 50], [1000, 740], [140, 860]],
      ['Rail1', 'pewter', 'path', [260, 220], [920, 140], [920, 175], [260, 255]],
      ['Rail2', 'pewter', 'path', [260, 630], [920, 560], [920, 595], [260, 665]],
      ['Band', 'noir', 'rectangle', 0, 0.31, 1, 0.24],
      ['Veil', 'noir', 'path', [0, 0], [320, 0], [180, 1000], [0, 1000]],
    ]
  } else {
    layers = [
      ['Plane', 'slate', 'path', [0, 240], [1000, 160], [1000, 740], [0, 740]],
      ['Prism', 'graphite', 'path', [180, 240], [820, 320], [740, 690], [140, 650]],
      ['Highlight', 'pewter', 'path', [300, 310], [680, 370], [640, 540], [280, 500]],
      ['TopEdge', 'noir', 'rectangle', 0, 0, 1, 0.22],
      ['Base', 'noir', 'rectangle', 0, 0.74, 1, 0.26],
    ]
  }
  return {
    ...pictureSlot('view' + idx, frame, 'noir', 'white', layers, mirror, idx),
    kind: preview ? 'pictureFill' : 'art',
  }
}

const tagUnits = (text) =>
  [...String(text)].reduce((n, ch) => n + (ch.codePointAt(0) > 255 ? 1.08 : 0.65), 0)

export function compose(design, role, r, d, page, preview) {
  const scale = design.carbon.typeScale
  const cs = []
  const ruleH = design.carbon.rulePt / 72

  const box = (name, frame, color) => cs.push({ kind: 'box', name, frame, color })
  const rule = (name, x, y, w, color = 'hairline') => box(name, [x, y, w, ruleH], color)
  const vrule = (name, x, y, h, color = 'hairline') => box(name, [x, y, ruleH, h], color)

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
    color = 'white',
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

  const shapeText = (
    name,
    frame,
    key,
    size,
    color,
    bold,
    fill,
    line,
    align = 'left',
    cornerRadius,
    literal,
  ) => {
    const value = literal ?? read(key)
    if (/\r|\n/.test(value)) throw Error(key + ': single-line label required')
    const innerW = Math.max(0.2, frame[2] - 0.16)
    const t = fitTextPlan(
      value,
      [frame[0] + 0.08, frame[1], innerW, frame[3]],
      { sizePt: size, role: 'body', color, bold, lineHeight: 1.06 },
      key,
    )
    cs.push({
      kind: 'shapeText',
      name,
      frame,
      allocatedFrame: frame,
      path: key,
      text: value,
      style: t.style,
      fill,
      line,
      align,
      cornerRadius,
    })
  }

  const pills = (startX, y, maxW, tags) => {
    const h = 0.34
    const gap = 0.12
    const widths = tags.map((tag) =>
      Math.max(0.84, Number((tagUnits(tag) * (scale.label / 72) + 0.34).toFixed(3))),
    )
    const totalW = widths.reduce((sum, w) => sum + w, 0) + gap * Math.max(0, tags.length - 1)
    if (totalW > maxW + 0.01) {
      throw Error(`tags: combined width ${totalW.toFixed(2)}in exceeds ${maxW.toFixed(2)}in`)
    }
    let cx = startX
    tags.forEach((tag, i) => {
      shapeText(
        'Tag' + i,
        [cx, y, widths[i], h],
        `tags[${i}]`,
        scale.label,
        'white',
        true,
        null,
        'white',
        'center',
        Number((h / 2).toFixed(3)),
        tag,
      )
      cx = Number((cx + widths[i] + gap).toFixed(3))
    })
  }

  const chrome = (showMasthead = true, showStamp = true) => {
    if (showMasthead)
      tx('Masthead', [0.55, 0.41, 9.5, 0.28], 'masthead', scale.meta, false, 'silver')
    tx(
      'Page',
      [0.55, 6.82, 1.2, 0.28],
      'structural',
      scale.meta,
      false,
      'silver',
      'body',
      'left',
      page,
    )
    if (showStamp) {
      const value = d.issueStamp
      if (/\r|\n/.test(value)) throw Error('issueStamp: single-line stamp required')
      const t = fitTextPlan(
        value,
        [12.5, 3.56, 0.42, 0.28],
        { sizePt: scale.meta, role: 'body', color: 'silver', bold: false, lineHeight: 1.06 },
        'issueStamp',
      )
      cs.push({
        kind: 'stamp',
        name: 'IssueStamp',
        frame: [12.5, 3.56, 0.42, 0.28],
        allocatedFrame: [12.5, 3.56, 0.42, 0.28],
        path: 'issueStamp',
        text: value,
        style: t.style,
      })
    }
  }

  // --- ROLE 1: COVER ---
  if (role === 'cover') {
    const mirror = r.photo[0] > 0
    cs.push(darkroom(r.photo, 1, preview, 'atrium', mirror))
    const [px, py, pw] = r.panel
    tx('Masthead', [px, py, pw, 0.28], 'masthead', scale.meta, false, 'silver')
    tx('Issue', [px, py + 0.34, pw, 0.28], 'issue', scale.meta, true, 'white')
    tx('Year', [px, 1.62, 2.5, 0.48], 'year', scale.year, true, 'white', 'numeral')
    tx('Title', [px, 2.22, pw, 2.08], 'title', scale.cover, true, 'white', 'display')
    tx('Deck', [px, 4.42, pw - 0.1, 0.64], 'subtitle', scale.subtitle, false, 'silver')
    rule('MetaRule', px, 6.08, 2.55, 'white')
    tx('Meta1', [px, 6.26, 3.65, 0.28], 'metaLine1', scale.meta, false, 'silver')
    tx('Meta2', [px, 6.58, 3.65, 0.28], 'metaLine2', scale.meta, false, 'ash')
    // Cover-only 11-bar crimson -> magenta vertical equalizer burst
    const [bx, by, bw, bh] = r.burst
    const heights = [0.84, 0.68, 0.78, 0.56, 0.94, 0.74, 0.88, 0.52, 0.76, 0.64, 0.9]
    const spectrum = [
      'crimson',
      'crimson',
      'rose',
      'rose',
      'cerise',
      'cerise',
      'pink',
      'pink',
      'orchid',
      'orchid',
      'magenta',
    ]
    const gap = 0.048
    const barW = (bw - gap * (heights.length - 1)) / heights.length
    heights.forEach((ratio, i) => {
      const h = Number((bh * ratio).toFixed(3))
      box(
        'Burst' + i,
        [
          Number((bx + i * (barW + gap)).toFixed(3)),
          Number((by + (bh - h)).toFixed(3)),
          Number(barW.toFixed(3)),
          h,
        ],
        spectrum[i],
      )
    })
    chrome(false, false)
  }

  // --- ROLE 2: INDEX + KPIS + 4-FRAME STORYBOARD ---
  if (role === 'index') {
    chrome(true, true)
    const [ix, idxY, iw] = r.index
    const [kx] = r.kpis
    tx('Title', [ix, idxY, iw, 1.05], 'title', scale.title, true, 'white', 'display')
    tx('MixLine', [ix, idxY + 1.12, iw, 0.28], 'mixLine', scale.label, false, 'silver')
    tx('IndexHead', [ix, idxY + 1.54, 4.2, 0.26], 'indexLabel', scale.label, false, 'ash')
    const step = 2.4 / d.rows.length
    d.rows.forEach((_, i) => {
      const ry = idxY + 1.9 + i * step
      tx('RowTopic' + i, [ix, ry, 3.6, 0.34], `rows[${i}].topic`, scale.row, false, 'white')
      tx('RowMetric' + i, [ix + 3.7, ry, 2.75, 0.34], `rows[${i}].metric`, scale.row, true, 'white')
      tx(
        'RowRef' + i,
        [ix + 6.55, ry + 0.02, 0.85, 0.28],
        `rows[${i}].ref`,
        scale.label,
        false,
        'ash',
        'body',
        'right',
      )
      if (i < d.rows.length - 1) rule('RowRule' + i, ix, ry + step - 0.08, iw - 0.05)
    })
    tx('StripLabel', [ix, 5.26, 5.4, 0.26], 'stripLabel', scale.label, false, 'ash')
    const thumbGap = 0.1
    const thumbW = Number(((iw - thumbGap * 3) / 4).toFixed(3))
    for (let i = 0; i < 4; i++) {
      cs.push(
        darkroom(
          [Number((ix + i * (thumbW + thumbGap)).toFixed(3)), 5.58, thumbW, 1.04],
          i + 1,
          preview,
          i % 2 ? 'corridor' : 'plate',
          i > 1,
        ),
      )
    }
    const divX = ix < kx ? ix + iw + 0.4 : kx + 3.55 + 0.38
    vrule('Divider', divX, 1.4, 5.22)
    tx('KpiLeadLbl', [kx, 1.62, 3.5, 0.26], 'leadKpi.label', scale.label, false, 'ash')
    const valW = Math.min(
      2.1,
      Math.max(1.25, Number((tagUnits(d.leadKpi.value) * (scale.hero / 72) + 0.2).toFixed(3))),
    )
    tx('KpiLeadVal', [kx, 2.04, valW, 0.9], 'leadKpi.value', scale.hero, true, 'white', 'numeral')
    tx(
      'KpiLeadUnit',
      [kx + valW + 0.06, 2.44, 3.55 - valW - 0.06, 0.38],
      'leadKpi.unit',
      15,
      true,
      'white',
    )
    rule('KpiRule1', kx, 3.12, 1.7)
    d.secondaryKpis.forEach((_, i) => {
      const sy = 3.42 + i * 1.52
      tx(
        'KpiVal' + i,
        [kx, sy, 3.55, 0.66],
        `secondaryKpis[${i}].value`,
        scale.kpi,
        true,
        'white',
        'numeral',
      )
      tx(
        'KpiLbl' + i,
        [kx, sy + 0.72, 3.55, 0.28],
        `secondaryKpis[${i}].label`,
        scale.label,
        false,
        'ash',
      )
      if (i === 0) rule('KpiRule2', kx, sy + 1.2, 1.7)
    })
  }

  // --- ROLE 3: FEATURE (HERO + DIPTYCH + 2-COL COPY + CAPSULES) ---
  if (role === 'feature') {
    const heroLeft = r.hero[0] === 0
    cs.push(darkroom(r.hero, 1, preview, 'corridor', !heroLeft))
    const [dx, dy, dw, dh] = r.diptych
    const dW = Number(((dw - 0.12) / 2).toFixed(3))
    cs.push(darkroom([dx, dy, dW, dh], 2, preview, 'plate', false))
    cs.push(darkroom([Number((dx + dW + 0.12).toFixed(3)), dy, dW, dh], 3, preview, 'atrium', true))
    chrome(true, true)
    const [cx, cy, cw] = r.copy
    tx('Eyebrow', [cx, cy, cw, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [cx, cy + 0.3, cw, 0.56], 'title', 21, true, 'white', 'display')
    tx('Deck', [cx, cy + 0.88, cw, 0.34], 'subtitle', scale.subtitle, false, 'white')
    tx('Shift', [cx, cy + 1.32, cw, 0.76], 'shift', scale.shift, true, 'white', 'numeral')
    tx('Context', [cx, cy + 2.1, cw, 0.34], 'context', scale.label, false, 'ash')
    const colW = Number(((cw - 0.18) / 2).toFixed(3))
    tx('ColLeft', [cx, cy + 2.52, colW, 1.14], 'colLeft', scale.body, false, 'silver')
    tx(
      'ColRight',
      [Number((cx + colW + 0.18).toFixed(3)), cy + 2.52, colW, 1.14],
      'colRight',
      scale.body,
      false,
      'silver',
    )
    pills(cx, 6.4, cw, d.tags)
  }

  // --- ROLE 4: FULLBLEED ATMOSPHERIC + OVERLAY ---
  if (role === 'fullbleed') {
    const rightOverlay = r.copy[0] > 4
    cs.push(darkroom(r.scene, 1, preview, 'fullbleed', rightOverlay))
    chrome(true, true)
    const [cx, cy, cw] = r.copy
    tx('Eyebrow', [cx, cy, cw, 0.28], 'eyebrow', scale.label, false, 'silver')
    tx('Title', [cx, cy + 0.34, cw, 0.58], 'title', scale.title, true, 'white', 'display')
    tx('Deck', [cx, cy + 0.96, cw, 0.36], 'subtitle', scale.subtitle, false, 'white')
    tx('Shift', [cx, cy + 1.48, cw, 0.78], 'shift', scale.shift, true, 'white', 'numeral')
    tx('Context', [cx, cy + 2.32, cw, 0.3], 'context', scale.label, false, 'silver')
    tx('Body', [cx, cy + 2.78, cw, 1.18], 'body', scale.body, false, 'silver')
    pills(cx, 6.02, cw, d.tags)
  }

  // --- ROLE 5: 5-FRAME MOSAIC + COMPARATIVE STACK ---
  if (role === 'mosaic') {
    const [wx] = r.wall
    const gap = 0.06
    const frames = [
      [wx, 0, 3.12, 4.18, 'atrium', false],
      [wx + 3.12 + gap, 0, 2.52, 2.74, 'plate', true],
      [wx + 3.12 + gap, 2.74 + gap, 2.52, 1.68, 'corridor', false],
      [wx, 4.18 + gap, 2.16, 3.26, 'plate', false],
      [wx + 2.16 + gap, 4.48 + gap, 3.48, 2.96, 'cinema', false],
    ]
    frames.forEach(([fx, fy, fw, fh, v, mir], i) => {
      cs.push(
        darkroom([Number(fx.toFixed(3)), Number(fy.toFixed(3)), fw, fh], i + 1, preview, v, mir),
      )
    })
    chrome(true, true)
    const [mx, my, mw] = r.metrics
    tx('Eyebrow', [mx, my, mw, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [mx, my + 0.34, mw, 0.56], 'title', scale.title, true, 'white', 'display')
    tx('Deck', [mx, my + 0.92, mw, 0.36], 'subtitle', scale.subtitle, false, 'white')
    tx('LeadLbl', [mx, my + 1.84, 1.65, 0.32], 'leadLabel', scale.label, true, 'silver')
    tx(
      'LeadMain',
      [mx + 1.7, my + 1.48, 2.2, 0.8],
      'leadValue',
      scale.hero,
      true,
      'white',
      'numeral',
    )
    tx('LeadVs', [mx + 3.95, my + 1.74, mw - 3.95, 0.44], 'leadBaseline', 20, true, 'ash')
    tx('Context', [mx, my + 2.34, mw, 0.3], 'context', scale.label, false, 'ash')
    const compStep = d.comparisons.length === 3 ? 0.54 : 0.72
    d.comparisons.forEach((item, i) => {
      const cy = my + 2.82 + i * compStep
      rule('CompRule' + i, mx, cy, mw)
      tx('CompLbl' + i, [mx, cy + 0.14, 2.5, 0.34], `comparisons[${i}].label`, 13, true, 'white')
      tx(
        'CompVal' + i,
        [mx + 2.58, cy + 0.12, 1.45, 0.36],
        `comparisons[${i}].value`,
        15,
        true,
        'white',
      )
      tx(
        'CompBase' + i,
        [mx + 4.1, cy + 0.14, mw - 4.1, 0.34],
        `comparisons[${i}].baseline`,
        13,
        false,
        'silver',
      )
    })
    const footY = my + 2.82 + d.comparisons.length * compStep + 0.16
    tx('Breakdown', [mx, footY, mw, 0.32], 'breakdown', scale.label, false, 'silver')
    tx('Takeaway', [mx, footY + 0.42, mw, 0.68], 'takeaway', scale.body, false, 'silver')
  }

  // --- ROLE 6: SCREENING FUNNEL + EDGE-BLEED PHOTO ---
  if (role === 'funnel') {
    cs.push(darkroom(r.photo, 1, preview, 'mist', r.photo[0] === 0))
    chrome(true, true)
    const [fx, fy, fw] = r.funnel
    tx('Eyebrow', [fx, fy, fw, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [fx, fy + 0.32, fw, 0.56], 'title', 22, true, 'white', 'display')
    tx('Deck', [fx, fy + 0.9, fw, 0.34], 'subtitle', scale.subtitle, false, 'white')
    const valW = Math.min(
      3.3,
      Math.max(2.0, Number((tagUnits(d.heroValue) * (scale.hero / 72) + 0.22).toFixed(3))),
    )
    tx('HeroVal', [fx, fy + 1.36, valW, 0.86], 'heroValue', scale.hero, true, 'white', 'numeral')
    tx(
      'HeroUnit',
      [fx + valW + 0.1, fy + 1.76, fw - valW - 0.1, 0.38],
      'heroUnit',
      15,
      true,
      'white',
    )
    tx('Bench', [fx, fy + 2.3, fw, 0.3], 'benchmark', scale.label, false, 'silver')
    tx('FunnelHead', [fx, fy + 2.74, fw, 0.26], 'funnelLabel', scale.label, false, 'ash')
    const maxCount = d.tiers[0].count
    const barMaxW = fw - 0.15
    const barStep = d.tiers.length === 4 ? 0.4 : 0.48
    const barH = d.tiers.length === 4 ? 0.34 : 0.4
    d.tiers.forEach((tier, i) => {
      const solid = i === d.tiers.length - 1
      const ratio = tier.count / maxCount
      const label = `${tier.count}  ${tier.label}`
      const minTextW = Number((tagUnits(label) * (11.5 / 72) + 0.46).toFixed(3))
      const bw = Math.min(barMaxW, Math.max(minTextW, Number((barMaxW * ratio).toFixed(3))))
      shapeText(
        'Funnel' + i,
        [fx, fy + 3.08 + i * barStep, bw, barH],
        `tiers[${i}].label`,
        11.5,
        solid ? 'carbon' : 'white',
        true,
        solid ? 'white' : null,
        solid ? null : 'white',
        'left',
        0,
        label,
      )
    })
    const ratY = fy + 3.08 + d.tiers.length * barStep + 0.12
    tx('Rationale', [fx, ratY, fw, 0.56], 'rationale', scale.body, false, 'silver')
    pills(fx, 6.26, fw, d.tags)
  }

  // --- ROLE 7: STAGGERED 3-FRAME VERTICAL TRIPTYCH + STEP FLOW ---
  if (role === 'process') {
    const [tx0, ty0, tw0] = r.triptych
    const stripGap = 0.18
    const stripW = Number(((tw0 - stripGap * 2) / 3).toFixed(3))
    cs.push(darkroom([tx0, ty0, stripW, 3.12], 1, preview, 'triptych', false))
    cs.push(
      darkroom(
        [Number((tx0 + stripW + stripGap).toFixed(3)), ty0 + 0.7, stripW, 3.52],
        2,
        preview,
        'triptych',
        false,
      ),
    )
    cs.push(
      darkroom(
        [Number((tx0 + (stripW + stripGap) * 2).toFixed(3)), ty0 + 1.6, stripW, 3.92],
        3,
        preview,
        'triptych',
        true,
      ),
    )
    chrome(true, true)
    const [fx, fy, fw] = r.flow
    tx('Eyebrow', [fx, fy, fw, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [fx, fy + 0.32, fw, 0.56], 'title', 22, true, 'white', 'display')
    tx('Deck', [fx, fy + 0.9, fw, 0.34], 'subtitle', scale.subtitle, false, 'white')
    const deltaW = Math.min(
      2.1,
      Math.max(1.3, Number((tagUnits(d.deltaValue) * (scale.kpi / 72) + 0.2).toFixed(3))),
    )
    tx('DeltaVal', [fx, fy + 1.32, deltaW, 0.66], 'deltaValue', scale.kpi, true, 'white', 'numeral')
    tx(
      'DeltaCtx',
      [fx + deltaW + 0.12, fy + 1.56, fw - deltaW - 0.12, 0.32],
      'deltaContext',
      scale.label,
      false,
      'silver',
    )
    tx('FlowHead', [fx, fy + 2.12, fw, 0.26], 'flowLabel', scale.label, false, 'ash')
    const stepH = d.steps.length === 4 ? 0.66 : 0.84
    const firstNodeY = fy + 2.48 + 0.06
    const lastNodeY = fy + 2.48 + (d.steps.length - 1) * stepH + 0.06
    // Terminate vertical spine cleanly at the center of the final node (no stray tail)
    vrule('FlowSpine', fx + 0.09, firstNodeY + 0.05, lastNodeY - firstNodeY, 'hairline')
    d.steps.forEach((_, i) => {
      const sy = fy + 2.48 + i * stepH
      box('Node' + i, [fx + 0.04, sy + 0.06, 0.11, 0.11], 'white')
      tx('StepHead' + i, [fx + 0.35, sy, fw - 0.35, 0.32], `steps[${i}].heading`, 13, true, 'white')
      tx(
        'StepDetail' + i,
        [fx + 0.35, sy + 0.31, fw - 0.35, 0.3],
        `steps[${i}].detail`,
        11.5,
        false,
        'ash',
      )
    })
    pills(fx, 6.26, fw, d.tags)
  }

  // --- ROLE 8: NATIVE MONOCHROME COLUMN / BAR CHART + EDITORIAL RAIL ---
  if (role === 'chart') {
    chrome(true, true)
    tx('Eyebrow', [0.55, 0.86, 11.5, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [0.55, 1.18, 11.5, 0.56], 'title', scale.title, true, 'white', 'display')
    tx('Deck', [0.55, 1.76, 11.5, 0.32], 'subtitle', scale.subtitle, false, 'silver')
    cs.push({
      kind: 'chart',
      name: 'VolumeChart',
      frame: r.plot,
      chart: d.kind,
      data: {
        categories: d.points.map((pt) => pt.label),
        series: [{ name: d.seriesName, values: d.points.map((pt) => pt.value) }],
      },
    })
    const [rx, ry, rw, rh] = r.rail
    const divX = r.plot[0] < rx ? r.plot[0] + r.plot[2] + 0.32 : rx + rw + 0.32
    vrule('RailDiv', divX, ry, rh)
    tx('RailKpi', [rx, ry + 0.04, rw, 0.8], 'railKpi', scale.hero, true, 'white', 'numeral')
    tx('RailKpiLbl', [rx, ry + 0.88, rw, 0.28], 'railLabel', scale.label, false, 'ash')
    d.notes.forEach((_, i) => {
      const ny = ry + 1.26 + i * 1.46
      rule('RailRule' + i, rx, ny, rw)
      tx('NoteHead' + i, [rx, ny + 0.14, rw, 0.32], `notes[${i}].heading`, 13, true, 'white')
      tx('NoteBody' + i, [rx, ny + 0.48, rw, 0.92], `notes[${i}].body`, scale.body, false, 'silver')
    })
    tx('Source', [2.05, 6.82, 10.2, 0.28], 'source', scale.meta, false, 'ash')
  }

  // --- ROLE 9: NATIVE MONOCHROME DOUGHNUT MIX ---
  if (role === 'mix') {
    chrome(true, true)
    tx('Eyebrow', [0.55, 0.86, 11.5, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [0.55, 1.18, 11.5, 0.56], 'title', scale.title, true, 'white', 'display')
    tx('Deck', [0.55, 1.76, 11.5, 0.32], 'subtitle', scale.subtitle, false, 'silver')
    const swatches = ['white', 'silver', 'ash', 'pewter', 'graphite']
    cs.push({
      kind: 'chart',
      name: 'MixRing',
      frame: r.ring,
      chart: 'doughnut',
      colors: swatches.slice(0, d.parts.length),
      data: {
        categories: d.parts.map((part) => part.label),
        series: [{ name: d.seriesName, values: d.parts.map((part) => part.value) }],
      },
    })
    const [rx, ry, rw, rh] = r.ring
    tx(
      'RingCenterVal',
      [rx + rw / 2 - 1.0, ry + rh / 2 - 0.48, 2.0, 0.64],
      'centerValue',
      scale.kpi,
      true,
      'white',
      'numeral',
      'center',
    )
    tx(
      'RingCenterLbl',
      [rx + rw / 2 - 1.0, ry + rh / 2 + 0.16, 2.0, 0.28],
      'centerLabel',
      scale.label,
      false,
      'ash',
      'body',
      'center',
    )
    const [bx, by, bw, bh] = r.breakdown
    const rowStep = bh / d.parts.length
    d.parts.forEach((part, i) => {
      const y = by + i * rowStep
      box('Swatch' + i, [bx, y + 0.08, 0.14, 0.14], swatches[i])
      tx('PartName' + i, [bx + 0.32, y, bw - 1.7, 0.34], `parts[${i}].label`, 14, true, 'white')
      tx(
        'PartPct' + i,
        [bx + bw - 1.3, y - 0.04, 1.3, 0.42],
        'derived',
        18,
        true,
        'white',
        'numeral',
        'right',
        `${part.value}%`,
      )
      tx(
        'PartNote' + i,
        [bx + 0.32, y + 0.34, bw - 0.36, 0.32],
        `parts[${i}].note`,
        11.5,
        false,
        'ash',
      )
      if (i < d.parts.length - 1) rule('PartRule' + i, bx, y + rowStep - 0.14, bw)
    })
    tx('Source', [2.05, 6.82, 10.2, 0.28], 'source', scale.meta, false, 'ash')
  }

  // --- ROLE 10: OPEN HAIRLINE NATIVE TABLE ---
  if (role === 'ledger') {
    chrome(true, true)
    tx('Eyebrow', [0.55, 0.86, 11.5, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [0.55, 1.18, 11.5, 0.56], 'title', scale.title, true, 'white', 'display')
    tx('Deck', [0.55, 1.76, 11.5, 0.32], 'subtitle', scale.subtitle, false, 'silver')
    const cells = [d.headers, ...d.rows]
    const cols = d.headers.length
    const [, , tw0, th0] = r.table
    const firstW = Number((tw0 * 0.32).toFixed(3))
    const restW = Number(((tw0 - firstW) / (cols - 1)).toFixed(3))
    const colWidths = [firstW, ...Array(cols - 1).fill(restW)]
    const rowH = (th0 - 0.48) / d.rows.length
    const bindings = cells.flatMap((row, ri) =>
      row.map((val, ci) =>
        fitTextPlan(
          val,
          [
            0,
            0,
            Math.max(0.5, colWidths[ci] - 0.18),
            Math.max(0.28, ri === 0 ? 0.38 : rowH - 0.08),
          ],
          {
            sizePt: ri === 0 ? scale.label : scale.table,
            role: 'body',
            color: ri === 0 ? 'silver' : 'white',
            bold: ri === 0 || ci === 1,
            lineHeight: 1.06,
          },
          ri === 0 ? `headers[${ci}]` : `rows[${ri - 1}][${ci}]`,
        ),
      ),
    )
    cs.push({ kind: 'table', name: 'Ledger', frame: r.table, cells, colWidths, bindings })
    if (r.takeaway[0] > 5) {
      vrule('TakeDiv', r.takeaway[0] - 0.36, r.takeaway[1], r.takeaway[3])
      tx(
        'TakeHead',
        [r.takeaway[0], r.takeaway[1] + 0.06, r.takeaway[2], 0.28],
        'structural',
        scale.label,
        true,
        'white',
        'body',
        'left',
        'KEY SYNTHESIS',
      )
      tx(
        'Takeaway',
        [r.takeaway[0], r.takeaway[1] + 0.44, r.takeaway[2], r.takeaway[3] - 0.48],
        'takeaway',
        scale.body,
        false,
        'silver',
      )
    } else {
      tx('Takeaway', r.takeaway, 'takeaway', scale.body, false, 'silver')
    }
    tx('Source', [2.05, 6.82, 10.2, 0.28], 'source', scale.meta, false, 'ash')
  }

  // --- ROLE 11: EDITORIAL STATEMENT / MANIFESTO + CINEMA STRIP ---
  if (role === 'statement') {
    chrome(true, true)
    tx('Eyebrow', [0.55, 0.86, 11.5, 0.26], 'eyebrow', scale.label, false, 'ash')
    const wide = r.statement[2] > 9
    tx('Statement', r.statement, 'statement', wide ? scale.statement : 28, true, 'white', 'display')
    cs.push(darkroom(r.cinema, 1, preview, 'cinema', false))
    const [nx, ny, nw, nh] = r.notes
    if (wide) {
      rule('StmtRule', nx, ny - 0.2, nw, 'rule')
      const colGap = 0.34
      const colW = Number(((nw - colGap * 2) / 3).toFixed(3))
      d.notes.forEach((_, i) => {
        const cx = Number((nx + i * (colW + colGap)).toFixed(3))
        tx('NoteHead' + i, [cx, ny, colW, 0.32], `notes[${i}].heading`, 13, true, 'white')
        tx(
          'NoteBody' + i,
          [cx, ny + 0.36, colW, nh - 0.38],
          `notes[${i}].body`,
          scale.body,
          false,
          'silver',
        )
      })
    } else {
      vrule('StmtRule', nx - 0.35, ny, nh, 'rule')
      const rowStep = nh / d.notes.length
      d.notes.forEach((_, i) => {
        const cy = ny + i * rowStep
        if (i > 0) rule('NoteRule' + i, nx, cy - 0.1, nw)
        tx('NoteHead' + i, [nx, cy + 0.06, nw, 0.34], `notes[${i}].heading`, 13.5, true, 'white')
        tx(
          'NoteBody' + i,
          [nx, cy + 0.42, nw, rowStep - 0.56],
          `notes[${i}].body`,
          scale.body,
          false,
          'silver',
        )
      })
    }
    tx('Source', [2.05, 6.82, 10.2, 0.28], 'source', scale.meta, false, 'ash')
  }

  // --- ROLE 12: CLOSING ROADMAP + INVERTED WHITE CONTACT BAR ---
  if (role === 'roadmap') {
    const rightPhoto = r.photo[0] > 4
    cs.push(darkroom(r.photo, 1, preview, rightPhoto ? 'roadmap' : 'cinema', false))
    chrome(true, true)
    const [hx, hy, hw] = r.header
    tx('Eyebrow', [hx, hy, hw, 0.26], 'eyebrow', scale.label, false, 'ash')
    tx('Title', [hx, hy + 0.3, hw, 0.54], 'title', 22, true, 'white', 'display')
    tx('Lead', [hx, hy + 0.88, hw, rightPhoto ? 0.66 : 0.44], 'lead', scale.body, false, 'silver')
    const [tx0, ty0, tw0] = r.timeline
    const axisY = ty0 + 0.68
    rule('TimeAxis', tx0, axisY, tw0, 'rule')
    const wStep = tw0 / d.waves.length
    d.waves.forEach((_, i) => {
      const wx = Number((tx0 + i * wStep + 0.14).toFixed(3))
      const ww = Number((wStep - 0.28).toFixed(3))
      tx('WaveDate' + i, [wx, ty0, ww, 0.28], `waves[${i}].date`, scale.label, false, 'silver')
      tx('WaveTitle' + i, [wx, ty0 + 0.3, ww, 0.34], `waves[${i}].milestone`, 13.5, true, 'white')
      box('WaveNode' + i, [wx + 0.14, axisY - 0.06, 0.13, 0.13], 'white')
      tx(
        'WaveDeliv' + i,
        [wx, axisY + 0.24, ww, 0.32],
        `waves[${i}].deliverable`,
        12,
        true,
        'white',
      )
    })
    const [ax, ay, aw] = r.actions
    const [cx, cy, cw] = r.contact
    if (rightPhoto) {
      tx('Budget', [ax, ay, aw, 0.36], 'budgetLine', scale.label, false, 'silver')
      tx('ActHead', [ax, ay + 0.54, 4.0, 0.26], 'actionsLabel', scale.label, false, 'ash')
      d.actions.forEach((_, i) => {
        const y = ay + 0.9 + i * 0.44
        tx('ActNum' + i, [ax, y, 0.48, 0.32], `actions[${i}].code`, 14, true, 'white')
        tx(
          'ActTxt' + i,
          [ax + 0.54, y + 0.01, aw - 0.56, 0.32],
          `actions[${i}].text`,
          13,
          false,
          'silver',
        )
      })
      tx('ContactLbl', [cx, cy, cw, 0.26], 'contactLabel', scale.label, false, 'silver')
      shapeText(
        'ContactBar',
        [cx, cy + 0.3, cw, 0.48],
        'contact',
        13,
        'carbon',
        true,
        'white',
        null,
        'center',
        0,
      )
    } else {
      tx('ActHead', [ax, ay, 4.0, 0.26], 'actionsLabel', scale.label, false, 'ash')
      d.actions.forEach((_, i) => {
        const y = ay + 0.36 + i * 0.46
        tx('ActNum' + i, [ax, y, 0.48, 0.32], `actions[${i}].code`, 14, true, 'white')
        tx(
          'ActTxt' + i,
          [ax + 0.54, y + 0.01, aw - 0.56, 0.32],
          `actions[${i}].text`,
          13,
          false,
          'silver',
        )
      })
      tx('Budget', [cx, cy, cw, 0.56], 'budgetLine', scale.label, false, 'silver')
      tx('ContactLbl', [cx, cy + 0.88, cw, 0.26], 'contactLabel', scale.label, false, 'silver')
      shapeText(
        'ContactBar',
        [cx, cy + 1.18, cw, 0.48],
        'contact',
        13,
        'carbon',
        true,
        'white',
        null,
        'center',
        0,
      )
    }
  }

  return cs
}
