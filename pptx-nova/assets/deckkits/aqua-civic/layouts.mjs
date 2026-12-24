import { pictureMode, pictureSlot } from '../shared/picture-guides.mjs'

// Keep ripples local to each frame so replacing one view cannot break the other.
function shore(slot, frame, index) {
  const high = slot === 'field.after',
    cover = slot === 'cover.photo'
  return pictureSlot(
    slot,
    frame,
    'mist',
    'deep',
    [
      ['Sun', 'accent', 'circle', cover ? 0.54 : 0.73, cover ? 0.27 : 0.36, cover ? 0.28 : 0.46],
      [
        'Bank',
        'history',
        'path',
        [0, 430],
        [240, 220, 430, 580, 1000, high ? 490 : 358],
        [1000, 1000],
        [0, 1000],
      ],
      [
        'Water',
        'blue',
        'path',
        [0, high ? 470 : 620],
        [460, 680, 540, 420, 1000, 535],
        [1000, 1000],
        [0, 1000],
      ],
      [
        'Surf',
        'pale',
        'path',
        [0, 755],
        [395, 535, 565, 920, 1000, 638],
        [1000, 705],
        [565, 955, 390, 615, 0, 796],
      ],
      ['Wake', 'deep', 'path', [0, 875], [350, 735, 650, 990, 1000, 826], [1000, 1000], [0, 1000]],
    ],
    high,
    index,
  )
}
import { fitTextPlan } from '../shared/text-layout.mjs'
import { designHash, selectDesignLayout } from '../shared/design-contract.mjs'

export function compose(design, role, r, d, images = {}, path = 'data', preview = false) {
  const { styles, chrome, limits } = design.aqua,
    cs = []
  const box = (name, frame, color = 'rule', kind = 'box') => cs.push({ kind, name, frame, color })
  const line = (name, x, y, w) => box(name, [x, y, w, 0.009])
  const mark = (name, x, y) => box(name, [x, y, 0.31, 0.052], 'accent')
  function tx(name, frame, value, key = 'body', field = name, extra = {}) {
    const paths = [field].flat().map((k) => path + '.' + k)
    const c = { ...fitTextPlan(value, frame, { ...styles[key], ...extra }, paths[0]), name, paths }
    cs.push(c)
    return c
  }
  function band(name, [x, y, w, h], value, tone, key, field, shapeKind = 'rectangle') {
    const c = tx(name, [x + 0.06, y + 0.02, w - 0.12, h - 0.04], value, key, field)
    Object.assign(c, { kind: 'owned', frame: [x, y, w, h], color: tone, shapeKind })
  }
  function curve(name, frame, fill, points, line, linePt) {
    const commands = points.map(([x, y, x1, y1, x2, y2], i) =>
      x1 === undefined
        ? { type: i ? 'line' : 'move', x, y }
        : { type: 'cubic', x, y, x1, y1, x2, y2 },
    )
    if (fill) commands.push({ type: 'close' })
    cs.push({
      kind: 'path',
      name,
      frame,
      fill,
      line,
      linePt,
      path: { width: 1000, height: 1000, commands },
    })
  }
  const photo = (name, f, slot) => cs.push({ kind: 'image', name, frame: f, slot })
  const notes = ([x, y, w, h], horizontal = false) => {
    const n = d.notes.length
    d.notes.forEach((v, i) => {
      const a = x + (horizontal ? (i * w) / n : 0),
        b = y + (horizontal ? 0 : (i * h) / n),
        width = horizontal ? w / n - 0.22 : w
      if (i && !horizontal) line('Divider' + i, a, b - 0.11, w)
      mark('Rule' + i, a, b + 0.11)
      tx(
        'Heading' + i,
        [a + 0.43, b, width - 0.43, 0.32],
        v.heading,
        'label',
        `notes[${i}].heading`,
      )
      tx(
        'Note' + i,
        [a, b + 0.38, width, (horizontal ? h : h / n) - 0.53],
        v.body,
        'body',
        `notes[${i}].body`,
      )
    })
  }
  const palette = ['accent', 'blue', 'history', 'pale']
  const ranked = d.parts?.map((v, i) => i).sort((a, b) => d.parts[b].value - d.parts[a].value)
  const tones = d.parts?.map((v, i) => palette[ranked.indexOf(i)])
  function split(items, field, draw) {
    const sum = items.reduce((a, v) => a + v.value, 0)
    let start = 0
    items.forEach((v, i) => {
      const share = v.value / sum
      const minShare =
        field === 'sources'
          ? limits.railShare
          : role === 'mix'
            ? limits.ringShare
            : limits.stripShare
      if (!(share >= minShare))
        throw Error(path + '.' + field + ': segment too small for this layout')
      draw(v, i, start, share)
      start += share
    })
  }
  if (role === 'cover') {
    const [x, , w, h] = r.photo
    if (preview) cs.push(shore('cover.photo', r.photo, 1))
    else if (images['cover.photo']) photo('Water', r.photo, 'cover.photo')
    else {
      box('Sky', r.photo, 'mist')
      for (const [i, tone] of ['pale', 'history', 'blue'].entries()) {
        const top = h * (0.23 + i * 0.19)
        curve('Tide' + i, [x, top, w, h - top], tone, [
          [0, 260],
          [1000, 50, 400, 0, 620, 420],
          [1000, 1000],
          [0, 1000],
        ])
      }
    }
    const f = [x, 0, w * 0.69, h],
      arc = [
        [75, 0],
        [1000, 1000, 68, 720, 230, 940],
      ]
    curve('Mat', f, 'paper', [...arc, [-5, 1000], [-5, 0]])
    curve('Edge', f, null, arc, 'accent', 3)
    mark('Flag', 0.85, 0.71)
    tx('label', [1.32, 0.59, 6.6, 0.35], d.label, 'label')
    tx('intro', [0.85, 1.95, 7.18, 0.65], d.intro, 'intro')
    tx('title', [0.82, 2.86, 7.43, 1.8], d.title, 'hero')
    tx('subtitle', [0.86, 4.99, 7.35, 0.72], d.subtitle, 'heading')
    band('year', [12.08, 0.53, 0.76, 2.93], [...String(d.year)].join('\n'), 'deep', 'year', 'year')
    band('summary', r.strip, d.summary, 'accent', 'band', 'summary')
    tx('source', [0.85, 7, 11.7, 0.28], d.source, 'small')
    return cs
  }
  box('Mount', [0, 0, 13.333, 7.5], 'white')
  box('Sheet', chrome.mat, role === 'mix' ? 'cream' : 'paper')
  mark('Flag', 0.8, 0.57)
  tx('label', [1.25, 0.45, 11.31, 0.31], d.label, 'label')
  tx('title', [0.78, 0.85, 11.8, 0.56], d.title, 'title')
  tx('subtitle', [0.8, 1.47, 11.75, 0.34], d.subtitle)
  tx('source', chrome.source, d.source, 'small')
  if (role === 'reach') {
    const [x, y, w, h] = r.channel
    curve(
      'Channel',
      r.channel,
      'pale',
      [
        [0, 210],
        [1000, 180, 350, 0, 560, 510],
        [1000, 790],
        [0, 760, 700, 980, 320, 530],
      ],
      'history',
      1,
    )
    const step = w / d.sites.length
    d.sites.forEach((v, i) => {
      const up = i % 2 === 0,
        a = x + (i + 0.5) * step,
        b = y + h * (up ? 0.38 : 0.62)
      box('Leader' + i, [a, up ? 2.54 : b, 0.014, up ? b - 2.54 : 4.09 - b], 'deep')
      box('Elbow' + i, [a, up ? 2.54 : 4.09, 0.26, 0.014], 'deep')
      box('Pin' + i, [a - 0.095, b - 0.095, 0.19, 0.19], 'deep', 'circle')
      tx(
        'Site' + i,
        [a - step * 0.5 + 0.02, up ? 2.09 : 4.19, step - 0.04, 0.35],
        v,
        'label',
        `sites[${i}]`,
        { alignment: 'center' },
      )
    })
    line('Horizon', 0.8, 4.8, 11.73)
    notes(r.notes, true)
  }
  if (role === 'phases') {
    const [x, y, w, h] = r.track
    let start = x
    const total = d.phases.reduce((n, v) => n + v.duration, 0)
    d.phases.forEach((v, i) => {
      const width = (w * v.duration) / total,
        p = 'phases[' + i + ']'
      if (width < limits.phaseWidthIn) throw Error(path + '.' + p + ': phase too short for labels')
      band(
        'Phase' + i,
        [start, y, width, h],
        v.heading + '\n' + v.duration + ' ' + d.unit,
        ['history', 'accent', 'pale'][i],
        'stage',
        [p + '.heading', p + '.duration', 'unit'],
      )
      box('Tick' + i, [start, y + h, 0.021, 0.31], ['blue', 'accent', 'blue'][i])
      v.facts.forEach((t, j) =>
        tx(
          'Fact' + i + '_' + j,
          [start, r.facts[1] + j * 0.77, width - 0.15, 0.62],
          t,
          'heading',
          p + '.facts[' + j + ']',
        ),
      )
      start += width
    })
    line('Base', 0.8, 5.99, 11.73)
    mark('Close', 0.8, 6.41)
    tx('closing', [1.28, 6.28, 11.25, 0.43], d.closing, 'heading')
  }
  if (role === 'field' || role === 'journey') {
    const [x, y, w, h] = r.facts,
      step = h / d.facts.length
    d.facts.forEach((v, i) => {
      const top = y + step * i
      if (i) line('Rule' + i, x, top - 0.07, w)
      mark('Dash' + i, x, top + 0.13)
      tx('Metric' + i, [x + 0.5, top, w - 0.5, 0.47], v.value, 'value', `facts[${i}].value`)
      tx('Detail' + i, [x, top + 0.49, w, step - 0.58], v.body, 'body', `facts[${i}].body`)
    })
  }
  if (role === 'field') {
    const [x, y, w, h] = r.photos
    d.views.forEach((v, i) => {
      const top = y + (i * (h + 0.13)) / 2,
        slot = ['field.before', 'field.after'][i],
        height = (h - 0.13) / 2 - 0.44
      if (preview) cs.push(shore(slot, [x, top, w, height], i + 1))
      else if (images[slot]) photo('Scene' + i, [x, top, w, height], slot)
      else {
        box('Ground' + i, [x, top, w, height], i ? 'mist' : 'cream')
        tx(
          'Reading' + i,
          [x + 0.25, top + 0.66, w - 0.5, 0.64],
          v.reading,
          'intro',
          `views[${i}].reading`,
          { alignment: 'center' },
        )
      }
      band(
        'Caption' + i,
        [x, top + height, w, 0.44],
        preview || images[slot] ? v.label + '   /   ' + v.reading : v.label,
        'ink',
        'caption',
        preview || images[slot]
          ? [`views[${i}].label`, `views[${i}].reading`]
          : `views[${i}].label`,
      )
    })
  }
  if (role === 'outcomes') {
    const [x, y, w, h] = r.table,
      cells = [d.columns, ...d.rows],
      widths = [0.34, 0.19, 0.19, 0.28].map((a) => w * a),
      rh = h / cells.length,
      bindings = []
    cells.forEach((row, i) => {
      let a = x
      row.forEach((t, j) => {
        const f = [a + 0.07, y + i * rh + 0.05, widths[j] - 0.14, rh - 0.1],
          style = { ...styles.body, bold: i === 0 },
          k = path + '.' + (i ? 'rows[' + (i - 1) + ']' : 'columns') + '[' + j + ']'
        fitTextPlan(t, f, style, k)
        bindings.push({ frame: f, paths: [k], style })
        a += widths[j]
      })
    })
    cs.push({
      kind: 'table',
      name: 'Ledger',
      frame: r.table,
      cells,
      widths,
      columns: widths.map(() => ({ align: 'left' })),
      rowHeights: cells.map(() => rh),
      bindings,
      useBindingStyles: true,
    })
    box('Priority', [x - 0.09, y + rh + 0.08, 0.05, rh - 0.16], 'accent')
    notes(r.notes)
  }
  if (role === 'journey' || role === 'plan') {
    const [x, y, w, h] = r.steps,
      n = d.steps.length,
      step = w / n,
      plan = role === 'plan'
    line('Axis', x + step / 2, y + 1.26, w - step)
    d.steps.forEach((v, i) => {
      const a = x + step * i,
        mid = a + step / 2,
        p = 'steps[' + i + ']',
        center = { alignment: 'center' }
      tx('Value' + i, [a, y, step, 0.47], v.value, 'value', p + '.value', center)
      tx('Label' + i, [a, y + 0.57, step, 0.32], v.label, 'label', p + '.label', center)
      if (plan)
        band(
          'Node' + i,
          [mid - 0.34, y + 0.92, 0.68, 0.68],
          v.code,
          i === 1 ? 'accent' : 'history',
          'node',
          p + '.code',
          'ellipse',
        )
      else
        box('Dot' + i, [mid - 0.085, y + 1.175, 0.17, 0.17], i === 1 ? 'accent' : 'blue', 'circle')
      tx(
        'Step' + i,
        [a + 0.06, y + 1.71, step - 0.12, h - 1.71],
        v.body,
        'small',
        p + '.body',
        center,
      )
    })
    if (!plan) {
      box('Spine', [9.1, 2.1, 0.009, 4.5])
      line('Bottom', 0.8, 5.5, 8.05)
      tx('closing', [0.8, 5.83, 8.05, 0.72], d.closing, 'heading')
    } else {
      notes(r.notes)
      const [a, b, width, height] = r.strip
      split(d.parts, 'parts', (v, i, start, share) => {
        box('Allocation' + i, [a + width * start, b, width * share, height], tones[i])
        box('Swatch' + i, [a + (width * i) / 4, b - 0.4, 0.16, 0.16], tones[i])
        tx(
          'Part' + i,
          [a + (width * i) / 4 + 0.24, b - 0.48, width / 4 - 0.32, 0.34],
          v.label + '  ' + v.value + ' ' + d.unit,
          'label',
          ['parts[' + i + '].label', 'parts[' + i + '].value', 'unit'],
        )
      })
    }
  }
  if (role === 'mix') {
    const [x, y, w] = r.rail
    box('Rail', r.rail, 'accent')
    tx('heading', [x + 0.29, y + 0.29, w - 0.58, 0.39], d.heading, 'heading')
    const [a, b, width] = r.list
    cs.push({
      kind: 'chart',
      chartKind: 'doughnut',
      name: 'Mix',
      frame: r.ring,
      holeSize: 43,
      showValues: true,
      pointTones: tones,
      numberFormat: '0',
      data: {
        categories: d.parts.map((v) => v.label),
        series: [{ name: d.unit, values: d.parts.map((v) => v.value) }],
      },
    })
    split(d.parts, 'parts', (v, i) => {
      box('Key' + i, [a, b + i + 0.15, 0.18, 0.18], tones[i])
      tx(
        'Category' + i,
        [a + 0.32, b + i, width - 0.32, 0.36],
        v.label,
        'heading',
        `parts[${i}].label`,
      )
      tx(
        'Amount' + i,
        [a + 0.32, b + i + 0.41, width - 0.32, 0.38],
        v.value + ' ' + d.unit,
        'body',
        [`parts[${i}].value`, 'unit'],
      )
    })
    split(d.sources, 'sources', (v, i, start, share) => {
      box(
        'Segment' + i,
        [x + 0.27, y + 0.79 + start * 3.08, 0.49, 3.08 * share],
        ['white', 'blue', 'pale'][i],
      )
      const caption = tx(
        'Origin' + i,
        [x + 0.99, y + 0.79 + start * 3.08, w - 1.14, 3.08 * share],
        v.label + '  ' + v.value + ' ' + d.unit,
        'label',
        [`sources[${i}].label`, `sources[${i}].value`, 'unit'],
      )
      caption.anchor = 'middle'
    })
    tx('closing', [x + 0.27, y + 4.04, w - 0.54, 0.74], d.closing, 'heading')
  }
  return cs
}
export function resolveDeck(design, content, validate) {
  if (content.meta?.deckkit !== design.id) throw Error('DeckKit identity mismatch')
  const preview = pictureMode(content)
  const layouts = [],
    b = design.aqua
  for (const [s, slide] of content.slides.entries()) {
    const f = b.families[slide.type],
      path = 'slides[' + s + ']'
    if (!f || slide.customOps) throw Error(path + ': registered civic slides only')
    validate(slide.type, slide.data, path + '.data')
    const allowed = { cover: ['cover.photo'], field: ['field.before', 'field.after'] }[f.role] ?? []
    const { imageSlots = {} } = slide
    if (!imageSlots || typeof imageSlots !== 'object' || Array.isArray(imageSlots))
      throw Error(path + ': imageSlots must map photo slots to asset IDs')
    const keys = Object.keys(imageSlots)
    if (
      keys.length &&
      (keys.length !== allowed.length ||
        keys.some(
          (k) => !allowed.includes(k) || typeof imageSlots[k] !== 'string' || !imageSlots[k].trim(),
        ))
    )
      throw Error(path + ': supply the complete registered photo set')
    const failures = [],
      candidates = []
    for (const [layoutId, v] of Object.entries(f.variants)) {
      try {
        const components = compose(
          design,
          f.role,
          v.regions,
          slide.data,
          slide.imageSlots,
          path + '.data',
          preview,
        )
        if (f.role !== 'cover')
          components.push({
            ...fitTextPlan(
              [s + 1, content.slides.length].map((v) => String(v).padStart(2, '0')).join(' / '),
              b.chrome.page,
              b.styles.small,
              'structural.page',
            ),
            name: 'Page',
          })
        candidates.push({
          layoutId,
          role: f.role,
          components,
          fingerprint: designHash({ role: f.role, layoutId }),
        })
      } catch (e) {
        failures.push(layoutId + ': ' + e.message)
      }
    }
    let chosen
    try {
      chosen = selectDesignLayout(candidates, slide.layoutId ?? 'auto', layouts, 2)
    } catch (e) {
      throw Error(path + ': ' + e.message + ' ' + failures.join('; '))
    }
    if (chosen.repeated) throw Error(path + ': repeated composition')
    layouts.push({
      ...chosen,
      slideIndex: s,
      slideType: slide.type,
      candidates: candidates.map((c) => c.layoutId),
      reason: slide.layoutId && slide.layoutId !== 'auto' ? 'explicit' : 'fit-and-rhythm',
    })
  }
  return { layouts, warnings: [] }
}
