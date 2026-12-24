import { pictureSlot } from '../shared/picture-guides.mjs'
import { fitTextPlan } from '../shared/text-layout.mjs'

// Warm candlelit nocturne picture guide: close-value chiaroscuro stone curves,
// expansive warm-umber bloom tucked behind foreground drapery, razor-slender
// diagonal taper, sleek amber teardrop and whisper-fine rising smoke ribbon.
function nocturne(frame, i, preview, mode = 'portrait', count = 1) {
  let layers
  if (mode === 'portrait') {
    // Cover portrait (left ~17% sits behind the cut paper Fold + gold Edge;
    // bottom-right holds white Page text on the dark Basin).
    layers = [
      [
        'Veil',
        'shadow',
        'path',
        [0, 195],
        [340, 120, 680, 255, 1000, 130],
        [1000, 1000],
        [0, 1000],
      ],
      ['Aura', 'umber', 'circle', 0.615, 0.455, 0.72],
      [
        'Drapery',
        'stone',
        'path',
        [0, 775],
        [310, 665, 685, 585, 1000, 495],
        [1000, 1000],
        [0, 1000],
      ],
      ['FoldShadow', 'shadow', 'path', [390, 1000], [600, 815, 810, 725, 1000, 665], [1000, 1000]],
      ['Glow', 'accent', 'circle', 0.598, 0.43, 0.2],
      [
        'Wisp',
        'light',
        'path',
        [597, 344],
        [632, 272, 642, 206, 600, 132],
        [572, 82, 594, 40, 638, 0],
        [624, 0],
        [581, 42, 560, 84, 588, 136],
        [628, 208, 620, 272, 595, 344],
      ],
      ['Stem', 'black', 'path', [262, 882], [274, 882], [597, 466], [590, 464]],
      ['Reach', 'light', 'path', [602, 462], [1000, 408], [1000, 417], [603, 465]],
      [
        'Flame',
        'gold',
        'path',
        [597, 466],
        [633, 456, 635, 402, 596, 350],
        [559, 402, 561, 456, 597, 466],
      ],
      [
        'Core',
        'cream',
        'path',
        [597, 459],
        [614, 454, 615, 424, 597, 396],
        [579, 424, 580, 454, 597, 459],
      ],
      ['Basin', 'dusk', 'path', [0, 876], [330, 842, 690, 848, 1000, 874], [1000, 1000], [0, 1000]],
    ]
  } else if (mode === 'thesis') {
    // Full-bleed thesis spread: text occupies left 67% & top 21%;
    // right gallery (u 685..1000, v 225..875) carries the full focal study.
    layers = [
      [
        'Veil',
        'shadow',
        'path',
        [0, 650],
        [320, 585, 580, 290, 1000, 155],
        [1000, 1000],
        [0, 1000],
      ],
      ['Aura', 'umber', 'circle', 0.81, 0.54, 0.45],
      ['Drapery', 'stone', 'path', [685, 1000], [728, 790, 835, 635, 1000, 540], [1000, 1000]],
      ['FoldShadow', 'shadow', 'path', [825, 1000], [875, 845, 935, 745, 1000, 680], [1000, 1000]],
      ['Glow', 'accent', 'circle', 0.805, 0.52, 0.14],
      [
        'Wisp',
        'light',
        'path',
        [804, 434],
        [823, 382, 830, 336, 809, 286],
        [798, 260, 800, 240, 808, 222],
        [794, 242, 790, 264, 802, 290],
        [822, 338, 816, 382, 803, 434],
      ],
      ['Stem', 'black', 'path', [704, 876], [711, 876], [805, 558], [801, 556]],
      ['Reach', 'light', 'path', [808, 555], [1000, 504], [1000, 512], [809, 558]],
      [
        'Flame',
        'gold',
        'path',
        [805, 560],
        [822, 550, 823, 496, 804, 444],
        [786, 496, 788, 550, 805, 560],
      ],
      [
        'Core',
        'cream',
        'path',
        [805, 553],
        [813, 548, 814, 518, 805, 490],
        [796, 518, 797, 548, 805, 553],
      ],
      ['Basin', 'dusk', 'path', [0, 874], [340, 844, 700, 848, 1000, 872], [1000, 1000], [0, 1000]],
    ]
  } else if (mode === 'film') {
    // Full-bleed vertical film panels (4-5 columns) running edge-to-edge below
    // the black header bar: aligned chiaroscuro waves span the earlier columns,
    // the center climax column holds the candlelit ember in the open mid-stage,
    // and the final column shifts to a calm matte culmination tone.
    const n = Math.max(4, count)
    const last = i === n - 1
    const mid = Math.floor(n / 2)
    const veilY = (t) => Math.round(335 + 88 * Math.sin(t * Math.PI * 1.4 - 0.3))
    const ridgeY = (t) => Math.round(614 - 40 * Math.sin(t * Math.PI * 1.25 + 0.15))
    const basinY = (t) => Math.round(716 + 14 * Math.sin(t * Math.PI * 1.15 - 0.2))
    const t0 = i / n,
      t1 = (i + 1) / n,
      tm1 = t0 + (t1 - t0) / 3,
      tm2 = t0 + ((t1 - t0) * 2) / 3
    if (last) {
      // Calm architectural matte culmination panel matching the final gold milestone.
      layers = [
        [
          'Ridge',
          'stone',
          'path',
          [0, ridgeY(t0)],
          [333, ridgeY(tm1), 667, ridgeY(tm2), 1000, ridgeY(t1)],
          [1000, 1000],
          [0, 1000],
        ],
        [
          'Basin',
          'dusk',
          'path',
          [0, basinY(t0)],
          [333, basinY(tm1), 667, basinY(tm2), 1000, basinY(t1)],
          [1000, 1000],
          [0, 1000],
        ],
      ]
      return {
        ...pictureSlot('view' + i, frame, 'shadow', 'paper', layers, false, i + 1),
        kind: preview ? 'pictureFill' : 'art',
      }
    }
    const auraY = (t) => {
      const dist = Math.abs(t - (mid + 0.54) / n) * n
      return Math.round(Math.min(720, 462 + 95 * dist * dist))
    }
    layers = [
      [
        'Veil',
        'shadow',
        'path',
        [0, veilY(t0)],
        [333, veilY(tm1), 667, veilY(tm2), 1000, veilY(t1)],
        [1000, 1000],
        [0, 1000],
      ],
    ]
    if (Math.abs(i - mid) <= 1) {
      layers.push([
        'Aura',
        'umber',
        'path',
        [0, auraY(t0)],
        [333, auraY(tm1), 667, auraY(tm2), 1000, auraY(t1)],
        [1000, 1000],
        [0, 1000],
      ])
    }
    layers.push([
      'Ridge',
      'stone',
      'path',
      [0, ridgeY(t0)],
      [333, ridgeY(tm1), 667, ridgeY(tm2), 1000, ridgeY(t1)],
      [1000, 1000],
      [0, 1000],
    ])
    if (i === mid) {
      // Single poised candlelit centerpiece in the generous open middle gallery
      // (v 420..710), with quiet smoke rising to the top and dark Basin closing
      // the panel beneath the lower metrics.
      layers.push(
        ['Glow', 'accent', 'circle', 0.56, 0.562, 0.34],
        [
          'Wisp',
          'stone',
          'path',
          [560, 478],
          [635, 396, 650, 308, 588, 212],
          [542, 142, 572, 70, 642, 0],
          [616, 0],
          [546, 72, 518, 146, 562, 218],
          [622, 310, 612, 396, 557, 478],
        ],
        ['Stem', 'black', 'path', [262, 735], [276, 735], [562, 588], [553, 585]],
        ['Reach', 'light', 'path', [568, 584], [1000, 545], [1000, 553], [569, 588]],
        [
          'Flame',
          'gold',
          'path',
          [560, 590],
          [610, 582, 612, 534, 559, 488],
          [508, 534, 510, 582, 560, 590],
        ],
        [
          'Core',
          'cream',
          'path',
          [560, 584],
          [584, 580, 585, 552, 560, 528],
          [535, 552, 536, 580, 560, 584],
        ],
      )
    }
    layers.push([
      'Basin',
      'dusk',
      'path',
      [0, basinY(t0)],
      [333, basinY(tm1), 667, basinY(tm2), 1000, basinY(t1)],
      [1000, 1000],
      [0, 1000],
    ])
  } else {
    // Ambient full-bleed scene (pair, plan, panorama): serene expansive chiaroscuro
    // waves in dusk/shadow/stone with a restrained warm-umber atmospheric horizon
    // tucked softly behind the lower-right drape, keeping all text high-contrast.
    layers = [
      [
        'Veil',
        'shadow',
        'path',
        [0, 675],
        [330, 605, 640, 315, 1000, 175],
        [1000, 1000],
        [0, 1000],
      ],
      ['Aura', 'umber', 'path', [690, 1000], [745, 755, 855, 585, 1000, 495], [1000, 1000]],
      ['Drapery', 'stone', 'path', [520, 1000], [670, 825, 835, 680, 1000, 565], [1000, 1000]],
      ['FoldShadow', 'shadow', 'path', [760, 1000], [845, 865, 925, 765, 1000, 695], [1000, 1000]],
      [
        'Wisp',
        'stone',
        'path',
        [914, 558],
        [930, 445, 902, 320, 924, 195],
        [936, 125, 926, 60, 906, 0],
        [896, 0],
        [916, 62, 925, 127, 913, 197],
        [891, 322, 919, 446, 911, 558],
      ],
      ['Basin', 'dusk', 'path', [0, 878], [350, 850, 700, 854, 1000, 876], [1000, 1000], [0, 1000]],
    ]
  }
  return {
    ...pictureSlot('view' + i, frame, 'dusk', 'paper', layers, false, i + 1),
    kind: preview ? 'pictureFill' : 'art',
  }
}

export function compose(design, role, r, d, page, preview) {
  const scale = design.folio.typeScale,
    cs = [],
    dark = !!r.scene || !!r.film,
    fg = dark ? 'paper' : 'ink',
    W = design.canvas.widthIn,
    span = W - 1.36
  const box = (name, frame, color) => cs.push({ kind: 'box', name, frame, color })
  const path = (name, frame, color, points) => cs.push({ kind: 'path', name, frame, color, points })
  const rule = (name, x, y, w, color = fg) => box(name, [x, y, w, design.folio.rulePt / 72], color)
  const tx = (
    name,
    frame,
    key,
    size = scale.body,
    bold = false,
    color = fg,
    face = 'body',
    align = 'left',
    literal,
  ) => {
    const value =
      literal ??
      key
        .replace(/\[(\d+)\]/g, '.$1')
        .split('.')
        .reduce((a, k) => a[k], d)
    if (/\r|^\s*\n|\n\s*\n|\n\s*$/.test(value))
      throw Error(key + ': use nonempty lines separated by LF')
    // Large mixed-script runs need the full allocation for CJK ascenders.
    const t = fitTextPlan(
      value,
      frame,
      { sizePt: size, role: face, color, bold, lineHeight: 1.06 },
      key,
    )
    if (size < 23) t.frame[3] = t.requiredHeight
    cs.push({ ...t, name, align })
  }
  const chart = (name, frame, chart, series, points, color = 'accent') =>
    cs.push({
      kind: 'chart',
      name,
      frame,
      chart,
      color,
      data: {
        categories: points.map((v) => v.label),
        series: [{ name: series, values: points.map((v) => v.value) }],
      },
    })
  if (r.scene) cs.push(nocturne(r.scene, 0, preview, role === 'thesis' ? 'thesis' : 'ambient'))
  if (role === 'cover') {
    if (r.portrait) {
      cs.push(nocturne(r.portrait, 0, preview, 'portrait'))
      const [x, y, , h] = r.portrait
      path('Fold', [x - 0.03, y, 0.86, h], 'paper', [
        [0, 0],
        [980, 0],
        [910, 260],
        [160, 530],
        [630, 660],
        [35, 1000],
      ])
      path('Edge', [x + 0.12, 1.95, 0.67, 2.05], 'gold', [
        [900, 0],
        [1000, 0],
        [120, 1000],
        [35, 1000],
      ])
    }
    tx('Section', [0.69, 0.59, 7.8, 0.4], 'section', 12, true)
    rule('Dash', 0.7, 2.08, 0.95, 'gold')
    tx('Title', r.title, 'title', scale.cover, false, fg, 'display')
    tx('Subtitle', r.subtitle, 'subtitle', 19)
    box('Strip', r.strip, 'black')
    tx(
      'Headline',
      [r.strip[0] + 0.24, r.strip[1] + 0.23, r.strip[2] - 0.48, 0.42],
      'headline',
      14,
      true,
      'paper',
    )
  } else {
    if (!dark) rule('Top', 0.68, 0.405, span)
    const filmHeader = role === 'timeline'
    tx(
      'Title',
      [0.68, filmHeader ? 0.41 : 0.55, dark ? 10.45 : span, 0.56],
      'title',
      scale.title,
      false,
      fg,
      'display',
    )
    tx(
      'Subtitle',
      [0.69, filmHeader ? 0.99 : 1.15, span, 0.4],
      'subtitle',
      13,
      false,
      dark ? 'mist' : 'body',
    )
  }
  if (role === 'thesis') {
    d.facts.forEach((_, i) => {
      const [x, y, w, h] = r.facts,
        step = h / d.facts.length,
        top = y + i * step
      rule('Rule' + i, x, top, w, 'gray')
      tx('Value' + i, [x, top + 0.2, 2.08, 0.67], `facts[${i}].value`, 29, true)
      tx('Label' + i, [x + 2.25, top + 0.28, w - 2.25, step - 0.33], `facts[${i}].label`, 15)
    })
  }
  if (role === 'timeline') {
    const [x, y, w, h] = r.film,
      n = d.steps.length,
      step = w / n
    d.steps.forEach((_, i) => {
      const left = x + i * step,
        panelW = i < n - 1 ? step - 0.015 : step,
        padL = i === 0 ? 0.41 : i === n - 1 ? 0.22 : 0.24,
        padR = i === n - 1 ? 0.41 : i === 0 ? 0.14 : 0.24,
        a = left + padL,
        b = step - padL - padR,
        k = 'steps[' + i + '].',
        last = i === n - 1
      cs.push(nocturne([left, y, panelW, h], i, preview, 'film', n))
      tx(
        'Index' + i,
        [a, y + 0.4, b, 0.26],
        'structural',
        11,
        false,
        'mist',
        'body',
        'left',
        String(i + 1).padStart(2, '0'),
      )
      tx('Date' + i, [a, y + 0.74, b, 0.65], k + 'date', scale.date, false, last ? 'gold' : 'paper')
      box('Tick' + i, [a, y + 1.46, 0.48, 0.028], last ? 'gold' : 'paper')
      tx('Step' + i, [a, y + 1.7, b, 0.9], k + 'heading', 13, false, 'paper')
      tx('Detail' + i, [a, y + h - 1.38, b, 0.54], k + 'note', 12, false, 'mist')
      tx('Result' + i, [a, y + h - 0.94, b, 0.44], k + 'value', 17, true, 'paper')
    })
  }
  if (r.notes) {
    const [x, y, w, h] = r.notes,
      step = h / d.notes.length
    d.notes.forEach((_, i) => {
      const a = y + i * step
      rule('Line' + i, x, a, w)
      tx(
        'Index' + i,
        [x, a + 0.13, w, 0.42],
        'structural',
        16,
        false,
        'accent',
        'display',
        'left',
        String(i + 1).padStart(2, '0'),
      )
      tx('Heading' + i, [x, a + 0.62, w, 0.39], `notes[${i}].heading`, 15, true)
      tx('Body' + i, [x, a + 1.09, w, step - 1.13], `notes[${i}].body`, 13)
    })
  }
  if (r.groups) {
    const [x, y, w, h] = r.groups
    d.groups.forEach((g, i) => {
      const a = y + (i * h) / 2,
        k = 'groups[' + i + '].'
      const mix = role === 'mix'
      tx(
        'Group' + i,
        [x + (mix ? 2.8 : 0), a + 0.06, w - (mix ? 2.8 : 0), 0.37],
        k + 'name',
        14,
        true,
      )
      chart(
        'Graph' + i,
        mix ? [x, a, 2.45, 2.38] : [x, a + 0.43, w, 1.93],
        mix ? 'doughnut' : 'bar',
        g.name,
        g.points,
        i ? 'body' : 'ink',
      )
      if (mix)
        g.points.forEach((p, j) => {
          const top = a + 0.63 + j * 0.53
          box('Key' + i + j, [x + 2.81, top + 0.08, 0.14, 0.14], ['accent', 'gray', 'ink'][j])
          tx('Category' + i + j, [x + 3.14, top, w - 4.4, 0.4], k + 'points[' + j + '].label', 14)
          tx(
            'Share' + i + j,
            [x + w - 1.14, top, 1.06, 0.4],
            'derived',
            14,
            true,
            'ink',
            'body',
            'right',
            p.value + '%',
          )
        })
    })
  }
  if (role === 'trend') {
    const [x, y, w, h] = r.plot,
      step = w / d.points.length
    tx('Unit', [x, y, w, 0.36], 'unit', 14, true)
    chart('Volume', [x, y + 0.39, w, h - 0.39], 'column', d.unit, d.points)
    d.points.forEach((p, i) => {
      const a = x + (i + 0.5) * step
      chart('Share' + i, [a - 0.62, y + h + 0.03, 1.24, 1.24], 'doughnut', d.part, [
        { label: d.part, value: p.share },
        { label: d.rest, value: 100 - p.share },
      ])
      tx(
        'Rate' + i,
        [a - step / 2, y + h + 1.32, step, 0.36],
        'derived',
        12,
        true,
        'ink',
        'body',
        'center',
        p.share + '% ' + d.part,
      )
    })
    tx(
      'Other',
      [x, y + h + 1.76, w, 0.3],
      'rest',
      11,
      false,
      'body',
      'body',
      'center',
      d.rest + '  /  ' + d.part,
    )
  }
  if (role === 'pair') {
    const [x, y, w] = r.pair
    for (const [i, k] of ['before', 'after'].entries()) {
      const a = x + i * w * 0.55
      tx('Amount' + i, [a, y, w * 0.4, 1.02], k, scale.metric, true, i ? 'gold' : 'paper')
      tx('Period' + i, [a, y + 1.05, w * 0.44, 0.46], i ? 'to' : 'from', 15)
    }
    path('Arrow', [x + w * 0.41, y + 0.44, w * 0.11, 0.16], 'paper', [
      [0, 465],
      [910, 465],
      [880, 0],
      [1000, 500],
      [880, 1000],
      [910, 535],
      [0, 535],
    ])
    rule('Line', x, 4.65, w)
    d.notes.forEach((_, i) => {
      const a = x + (i * w) / 3
      tx('Heading' + i, [a, 4.96, w / 3 - 0.24, 0.44], `notes[${i}].heading`, 16, true)
      tx('Body' + i, [a, 5.55, w / 3 - 0.24, 1.04], `notes[${i}].body`, 13)
    })
  }
  if (role === 'audit') {
    const cells = [d.headers, ...d.rows],
      frame = r.table
    const bindings = cells.flatMap((row, i) =>
      row.map((v, j) =>
        fitTextPlan(
          v,
          [0, 0, frame[2] / 5 - 0.26, 0.31],
          { sizePt: scale.table, lineHeight: 1.06, bold: !i },
          i ? 'rows[' + (i - 1) + '][' + j + ']' : 'headers[' + j + ']',
        ),
      ),
    )
    cs.push({ kind: 'table', name: 'Ledger', cells, frame, bindings })
    tx('Note', [0.69, 6.24, span, 0.33], 'note', 12)
  }
  if (role === 'plan') {
    const [x, y, w, h] = r.bands,
      step = h / d.actions.length
    d.actions.forEach((_, i) => {
      const top = y + i * step,
        k = 'actions[' + i + '].',
        a = top + (step - 0.16) / 2 - 0.16
      box('Band' + i, [x, top, w, step - 0.16], 'mist')
      box('Mark' + i, [x + 0.22, a + 0.02, 0.05, 0.28], 'gold')
      tx('Target' + i, [x + 0.42, a - 0.04, 1.99, 0.41], k + 'value', 17, true, 'ink')
      tx('Action' + i, [x + 2.58, a, w - 5.2, 0.37], k + 'heading', 14, false, 'ink')
      tx(
        'Owner' + i,
        [x + w - 2.5, a + 0.02, 2.25, 0.32],
        k + 'owner',
        12,
        false,
        'body',
        'body',
        'right',
      )
    })
    box('Rail', [x, 5.62, w, 0.8], 'black')
    tx('Decision', [x + 0.29, 5.85, w - 0.58, 0.37], 'decision', 14, true, 'paper')
  }
  if (!dark && role !== 'cover') rule('Bottom', 0.68, 6.69, span)
  const filmPage = role === 'timeline'
  tx(
    'Source',
    [filmPage ? 0.41 : 0.69, filmPage ? 7.08 : 6.82, r.portrait ? 7.48 : 10.43, 0.28],
    'source',
    scale.source,
    false,
    dark ? 'mist' : 'body',
  )
  tx(
    'Page',
    [11.57, filmPage ? 0.48 : 6.82, 1.05, 0.28],
    'structural',
    11,
    true,
    filmPage ? 'mist' : r.portrait || dark ? 'paper' : 'body',
    'body',
    'right',
    page,
  )
  return cs
}
