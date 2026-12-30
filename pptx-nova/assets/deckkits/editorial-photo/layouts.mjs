import { readFileSync } from 'node:fs'
import {
  assertDesignValue,
  designHash,
  selectDesignLayout,
  textUnits,
} from '../shared/design-contract.mjs'
import { estimateSlotBudgetTextFit } from '../shared/core-primitives.kit.mjs'
import { wrapCjkText } from '../shared/design-text.mjs'
import { regionArtwork } from '../../../scripts/lib/create/region-artwork.mjs'
import { planDiagram, resolveDiagramPhotoFit } from '../../../scripts/lib/create/diagram-layout.mjs'

// Only infer from the opening heading. An edit on an interior slide must
// never silently recolor an entire presentation.
const cues = {
  iris: /童话|寓言|亲子|绘本|儿童|旅行记|童书|故事|\b(children|storybook|fairy tales?)\b/iu,
  clay: /餐饮|美食|烘焙|面包|陶艺|手作|工艺|咖啡|\b(bakery|food|coffee|crafts?|ceramics?)\b/iu,
  azure: /医疗|健康|候诊|护理|旅行|步行|慢行|旅游|海岸|\b(care|health|clinic|travel|coast)\b/iu,
  graphite:
    /产品|设备|硬件|发布|键盘|计算|建筑|展厅|工业|\b(product|launch|architecture|hardware|computing)\b/iu,
}
export const photoPalettes = ['saffron', 'indigo', ...Object.keys(cues)]
const effects = ['hero-fade', 'scene-fade', 'cutout-stage', 'inset-left', 'inset-right']
export const directedLayouts = [
  ...effects,
  'hero-right',
  'hero-wide',
  'feature-left',
  'feature-right',
  'portrait-left',
]
export function photoPalette(content) {
  const key = content.meta?.photoPalette
  if (key === undefined) return 'saffron'
  if (key === 'auto') {
    const first = content.slides[0]?.data
    const heading = [first?.title, first?.label].join(' ')
    return Object.keys(cues).find((name) => cues[name].test(heading)) ?? 'saffron'
  }
  if (typeof key !== 'string' || !photoPalettes.includes(key)) throw Error('Unknown photoPalette')
  return key
}

export function photoColors(design, palette) {
  const C = design.colors
  if (palette === 'saffron') return C
  const colors = { ...C }
  for (const role of Object.keys(C)) {
    if (role === 'white' || role.includes('_')) continue
    const value = C[palette + '_' + role]
    if (!value) throw Error('Missing palette role ' + role)
    colors[role] = value
  }
  colors.print_orange = C[palette + '_print_mid']
  colors.print_red = colors.sea
  return colors
}

// Prefer a balanced pair of complete phrases. Keep source whitespace and
// explicit breaks. The original capacity check still runs on the result.
const words = new Intl.Segmenter('zh', { granularity: 'word' })
function balancedLines(value, capacity, body) {
  if (value.includes('\n') || textUnits(value) <= capacity || textUnits(value) > 2 * capacity)
    return
  let best
  for (const { index } of words.segment(value)) {
    const a = value.slice(0, index),
      b = value.slice(index)
    if (
      !a.trim() ||
      !b.trim() ||
      /^[\s，。！？、；：）》】」』,.!?;:·/–—-]/u.test(b) ||
      /[（《【「『(·/–—-]\s*$/u.test(a)
    )
      continue
    const left = textUnits(a),
      right = textUnits(b)
    if (Math.max(left, right) > capacity) continue
    const separatesLanguages = /\p{Script=Han}\s*$/u.test(a) && /^\p{Script=Latin}/u.test(b)
    const penalty =
      (/^[的与和及或]/u.test(b) ? 3 : 0) +
      (/\p{Script=Latin}\s+$/u.test(a) && /^\p{Script=Latin}/u.test(b) ? 1 : 0)
    const pause = body && /[，。！？；：]$/u.test(a)
    const score = Math.abs(left - right) + penalty - (separatesLanguages ? 2 : 0) - (pause ? 4 : 0)
    if (!best || score < best.score) best = { score, text: a + '\n' + b }
  }
  return best?.text
}

const schemas = new Map()
export function imagePolicies(layoutId) {
  if (['hero-full', 'hero-right', 'hero-fade', 'scene-fade'].includes(layoutId)) return ['cover']
  if (layoutId === 'image-stat' || layoutId === 'cutout-stage') return ['contain']
  return ['cover', 'contain']
}
export function budget(design, key, frame) {
  const { sizePt: fontPt, lineHeight } = design.photo.styles[key]
  return {
    fontPt,
    widthIn: frame[2],
    heightIn: frame[3],
    lineHeight,
    maxLines: Math.max(1, Math.floor((frame[3] * 72) / (fontPt * 1.35))),
  }
}
function fit(design, c, layoutId) {
  const b = budget(design, c.key, c.frame)
  const capacity = (b.widthIn * 70) / b.fontPt
  const balance =
    c.name === 'Title' ||
    (c.name === 'Body' && directedLayouts.includes(layoutId) && /\p{Script=Han}/u.test(c.value))
  const pair = balance && b.maxLines >= 2 && balancedLines(c.value, capacity, c.name === 'Body')
  const text =
    pair && estimateSlotBudgetTextFit(pair, b).estimatedLines <= b.maxLines
      ? pair
      : wrapCjkText(c.value, capacity)
  const { estimatedLines } = estimateSlotBudgetTextFit(text, b)
  if (
    estimatedLines > b.maxLines ||
    text
      .split(/\s+/)
      .some(
        (word) =>
          Array.from(word).reduce((sum, ch) => sum + (ch.codePointAt(0) > 255 ? 1 : 0.48), 0) *
            b.fontPt >
          b.widthIn * 72,
      )
  )
    throw Error((c.path ?? c.name) + ' exceeds frame')
  Object.assign(c, {
    value: text,
    estimatedLines,
    requiredHeight: (estimatedLines * b.fontPt * 1.32) / 72,
  })
}
// Start from the accepted line breaks and capacity. Larger type must fit
// the same lines with a little room for glyph and font variation.
const emphasis = {
  title: 'headline',
  hero: 'opening',
  statement: 'emphasis',
  body: 'lead',
  caption: 'credit',
}
function groupCopy(design, layers, id) {
  for (const c of layers) {
    const key = emphasis[c.key]
    if (!key || !design.photo.styles[key]) continue
    const b = budget(design, key, c.frame)
    const lines = c.value.split('\n')
    if (
      lines.length !== c.estimatedLines ||
      lines.length > b.maxLines ||
      lines.some((line) => textUnits(line) * b.fontPt > b.widthIn * 65) ||
      estimateSlotBudgetTextFit(c.value, b).estimatedLines !== lines.length
    )
      continue
    c.key = key
    c.requiredHeight = (lines.length * b.fontPt * 1.32) / 72
  }
  // Only move stacked text. Keep the established frames on grids, charts,
  // panoramic bands and spreads where a picture separates title and body.
  if (
    !/^(editorial-|inset-|feature-|hero-(full|right|fade|split)$|scene-fade$|statement$|interlude$)/u.test(
      id,
    )
  )
    return
  const title = layers.find((c) => c.name === 'Title'),
    body = layers.find((c) => c.name === 'Body')
  const [x, y, w] = title.frame
  const pause = id === 'interlude' || id === 'statement'
  const gap = pause ? 0.42 : 0.27
  const slack = body.frame[1] - y - title.requiredHeight - gap
  if (slack <= 0.1) return
  const top = y + slack * (pause ? 0.45 : 0.38)
  title.frame = [x, top, w, title.requiredHeight + 0.06]
  const [bx, , bw, bh] = body.frame
  body.frame = [id === 'statement' ? x : bx, top + title.requiredHeight + gap, bw, bh]
  if (id === 'statement') {
    const divider = layers.find((c) => c.name === 'Divider')
    const titleBottom = top + title.frame[3]
    divider.frame[1] = (titleBottom + body.frame[1] - divider.frame[3]) / 2
  }
}

// Without a requested photo set, present captions as pull quotes on the reading spread.
function reading(layers, id) {
  const frames = layers.filter((c) => c.kind === 'image')
  const captions = layers.filter((c) => c.path === 'captions[]')
  const other = layers.filter(
    (c) =>
      !['image', 'oval'].includes(c.kind) &&
      c.path !== 'captions[]' &&
      c.name !== 'Scrim' &&
      c.name !== 'Layer',
  )
  for (const [i, c] of frames.entries()) {
    let [x, y, w, h] = c.frame
    if (id === 'hero-full' || id === 'hero-fade') [x, y, w, h] = [6.7, 1.5, 6, 4.6]
    if (id === 'hero-right' || id === 'scene-fade') [x, y, w, h] = [0.63, 1.5, 6, 4.6]
    if (id === 'hero-split') [x, y, w, h] = [6.45, 1.2, 6.3, 5.3]
    if (id === 'chapter-scene' || id === 'hero-wide') [x, y, w, h] = [0.3, 0.3, 12.65, 3.95]
    const dark = [
      'hero-fade',
      'scene-fade',
      'hero-full',
      'hero-right',
      'hero-wide',
      'chapter-scene',
    ].includes(id)
    const color = dark ? 'signal' : 'accent'
    const a = Math.max(0.45, x + 0.33),
      top = y + h * 0.24
    other.push({ kind: 'rectangle', name: 'PullRule' + i, frame: [a, top, w - 0.66, 0.025], color })
    other.push({
      ...captions[i],
      key: w > 9 ? 'title' : 'pull',
      color: dark ? 'mint' : 'sea',
      frame: [a, top + 0.22, w - 0.84, h * 0.48],
      align: 'left',
    })
  }
  return other
}
export function chartLabelFrames(design, width, count = design.photo.capacity.chartPoints[1]) {
  const { axisReserveIn, legendReserveIn, heightIn } = design.photo.chartLabels
  return {
    category: [0, 0, (width - axisReserveIn) / count, heightIn],
    legend: [0, 0, width - legendReserveIn, heightIn],
  }
}
function validateData(design, slide) {
  const { type, data } = slide
  if (!schemas.has(type))
    schemas.set(
      type,
      JSON.parse(readFileSync(new URL('./schemas/' + type + '.schema.json', import.meta.url))),
    )
  assertDesignValue(data, schemas.get(type))
  const cell = (value, frame) => fit(design, { path: 'data label', value, key: 'data', frame })
  if (data.chart) {
    const { categories, series } = data.chart
    if (
      categories.length !== series[0].values.length ||
      new Set(categories).size !== categories.length
    )
      throw Error('Column categories must be distinct and match values')
    const { chart } = design.photo.families[type].variants.chart.regions
    const frames = chartLabelFrames(design, chart[2], categories.length)
    categories.forEach((t) => cell(t, frames.category))
    cell(series[0].name, frames.legend)
  }
  if (data.rows)
    for (const row of data.rows)
      for (const key of Object.keys(row)) cell(row[key], [0, 0, key === 'item' ? 5.15 : 2.91, 0.36])
}
export function resolvePhoto(design, content, assets = null) {
  const palette = photoPalette(content)
  const illustrated = content.slides.some((s) => Object.keys(s.imageSlots ?? {}).length)
  const mode = content.meta?.photoMode
  if (mode !== undefined && !['auto', 'placeholder'].includes(mode))
    throw Error('Unknown photoMode')
  const preview = mode === 'placeholder'
  if (preview && illustrated) throw Error('Remove photoMode placeholder before binding imageSlots')
  const layouts = [],
    warnings = []
  for (const [i, slide] of content.slides.entries()) {
    const family = design.photo.families[slide.type]
    if (!Object.hasOwn(design.photo.families, slide.type))
      throw Error('Unknown journal slide ' + slide.type)
    validateData(design, slide)
    const keys = Object.keys(slide.imageSlots ?? {}),
      N = slide.data.captions?.length ?? 0
    const artwork = slide.data.artwork
    const diagram = slide.data.diagram
    const photoDiagram = diagram?.kind === 'annotated' && Boolean(diagram.imageSlot)
    if (diagram && (artwork || preview || (keys.length && !photoDiagram)))
      throw Error('Diagram needs an unbound panoramic-band without artwork or placeholders')
    if (photoDiagram && (keys.length !== 1 || keys[0] !== diagram.imageSlot))
      throw Error('Annotated photo diagram requires binding only ' + diagram.imageSlot)
    if (artwork && (preview || keys.length))
      throw Error('Artwork needs an unbound region without picture placeholders')
    if (artwork && slide.data.rows?.length > 4)
      throw Error('illustrated-table fits at most four rows including the header')
    if (
      !photoDiagram &&
      keys.length &&
      (keys.length !== N ||
        !Array.from({ length: N }, (_, j) => 'photo.' + (j + 1)).every(
          (k) => typeof slide.imageSlots[k] === 'string' && slide.imageSlots[k].trim(),
        ))
    )
      throw Error('Bind every registered picture slot or replan the page')
    const errors = []
    const candidates = Object.entries(family.variants).flatMap(([layoutId, { regions }]) => {
      if (diagram && !['panoramic-band', 'panoramic-dark'].includes(layoutId)) return []
      if (layoutId === 'panoramic-dark' && slide.layoutId !== 'panoramic-dark') return []
      if (slide.data.pillars?.length && layoutId !== 'statement') return []
      if (artwork && !['hero-split', 'panoramic-band', 'illustrated-table'].includes(layoutId))
        return []
      if (!artwork && regions.artwork) return []
      if (effects.includes(layoutId) && slide.layoutId !== layoutId) return []
      try {
        const plan = compose(design, layoutId, regions, slide.data, i)
        if (diagram) {
          const photoFit = photoDiagram
            ? resolveDiagramPhotoFit(diagram, regions.image, slide, assets)
            : null
          plan.components = [
            planDiagram(diagram, regions.image, { photoFit }),
            ...plan.components.filter((c) => c.kind !== 'image'),
          ]
        } else if (artwork) {
          plan.artworkRegion = regions.artwork ?? regions.image
          plan.components = [
            ...regionArtwork(artwork, plan.artworkRegion),
            ...plan.components.filter((c) => c.kind !== 'image'),
          ]
        } else if (!preview && !keys.length && N)
          plan.components = reading(plan.components, layoutId)
        for (const c of plan.components) if (c.kind === 'text') fit(design, c, layoutId)
        if (
          keys.length ||
          (preview && N) ||
          ((illustrated || preview) && family.role === 'statement' && !slide.data.pillars?.length)
        )
          groupCopy(design, plan.components, layoutId)
        if (layoutId === 'statement')
          plan.components.find((c) => c.name === 'Title').color = 'signal'
        if (preview) for (const c of plan.components) if (c.kind === 'image') c.kind = 'placeholder'
        return [
          {
            ...plan,
            palette,
            layoutId,
            role: family.role,
            slideIndex: i,
            slideType: slide.type,
            fingerprint: designHash([
              diagram?.kind ?? family.role,
              plan.components.map((c) => c.frame),
            ]),
          },
        ]
      } catch (e) {
        errors.push(layoutId + ' ' + e.message)
        return []
      }
    })
    const wanted = slide.layoutId ?? 'auto'
    if (!candidates.some((c) => wanted === 'auto' || c.layoutId === wanted))
      throw Error('No layout fits slide ' + (i + 1) + ': ' + errors.join(', '))
    if (
      slide.type === 'photoStatementSlide' &&
      (slide.rhythm === 'breathing' || layouts.at(-1)?.dark)
    )
      candidates.reverse()
    const chosen = selectDesignLayout(candidates, wanted, layouts)
    chosen.candidates = candidates.map((c) => c.layoutId)
    chosen.reason = wanted === 'auto' ? 'fit-and-rhythm' : 'explicit'
    if (chosen.repeated) warnings.push('Repeated composition at slide ' + (i + 1))
    layouts.push(chosen)
  }
  return { layouts, warnings }
}
// Frame data drives both the image planner and the native renderer.
export function compose(design, id, r, d, n) {
  const layers = []
  const add = (kind, name, frame, extra) => layers.push({ kind, name, frame, ...extra })
  const text = (name, frame, value, key, color = 'ink', path = name, align = 'left') =>
    add('text', name, frame, { value, key, color, path, align })
  const full = !!r.plate,
    split = id === 'hero-split',
    wide = id === 'hero-wide',
    chapter = id === 'chapter-scene' || wide,
    rail = id === 'vertical-rail' || id === 'portrait-left',
    band = id === 'panoramic-band' || id === 'panoramic-dark',
    interlude = id === 'interlude',
    statement = id === 'statement'
  const dark = full || chapter || statement || id === 'panoramic-dark'
  const ink = dark ? 'white' : 'ink',
    muted = dark ? 'mint' : 'body'
  const frames = [r.image, r.image2, r.image3].filter(Boolean)
  if (r.layer)
    add(id === 'cutout-stage' ? 'rectangle' : 'oval', 'Layer', r.layer, {
      color: id === 'cutout-stage' ? 'signal' : 'mint',
    })
  for (const [j, f] of frames.entries())
    add('image', 'Picture' + (j + 1), f, { slotId: 'photo.' + (j + 1), idx: j + 1 })
  if (r.plate) {
    const fade =
      design.photo.families[id === 'scene-fade' ? 'photoStorySlide' : 'photoCoverSlide'].variants[
        id
      ].fade
    add('rectangle', 'Scrim', r.plate, { color: 'ink', fade })
  }
  const offset =
    id === 'scene-fade' ? 7.013 : (r.plate?.[0] ?? (id === 'portrait-left' ? r.image[2] : 0))
  const y = full ? 1.56 : wide ? 5.07 : chapter ? 4.57 : 0.4
  const w = full || split ? 5.04 : rail ? 6.66 : 12.08
  add('rectangle', 'Signal0', [offset + 0.62, y + 0.055, 0.36, 0.073], {
    color: dark ? 'signal' : 'accent',
  })
  text(
    'Label',
    [offset + 1.12, y, w - 1.45, 0.32],
    d.label,
    'label',
    dark ? 'mint' : 'sea',
    'label',
  )
  text(
    'Folio',
    [offset + 0.6 + w - 0.8, y, 0.8, 0.32],
    String(n + 1).padStart(2, '0'),
    'label',
    muted,
    null,
    'right',
  )
  if (!full && !split && !chapter)
    add('rectangle', 'Rule', [offset + 0.62, 0.782, w, 0.012], { color: dark ? 'sea' : 'line' })
  const hasPillars = statement && Boolean(d.pillars?.length)
  const titleFrame = hasPillars ? [0.61, 1.12, 11.96, 1.15] : r.title
  const bodyFrame = hasPillars
    ? [0.64, 2.38, 10.6, 0.96]
    : id === 'chart' && d.metric
      ? [0.64, 3.32, 4.42, 1.48]
      : r.body
  text(
    'Title',
    titleFrame,
    d.title,
    hasPillars
      ? 'hero'
      : statement || interlude
        ? 'statement'
        : full || split || rail
          ? 'hero'
          : 'title',
    ink,
    'title',
    interlude ? 'center' : 'left',
  )
  text('Body', bodyFrame, d.body, 'body', muted, 'body', interlude ? 'center' : 'left')
  if (interlude) add('rectangle', 'Divider', [6.1665, 1.67, 1, 0.055], { color: 'accent' })
  if (statement)
    add('rectangle', 'Divider', [0.61, hasPillars ? 3.56 : 4.35, 1.15, 0.055], { color: 'signal' })
  if (hasPillars) {
    const count = d.pillars.length
    const gap = 0.28
    const totalW = 12.08
    const cardW = (totalW - gap * (count - 1)) / count
    for (const [k, pillar] of d.pillars.entries()) {
      const px = 0.62 + k * (cardW + gap)
      add('card', 'PillarBg' + k, [px, 3.92, cardW, 2.55], { color: 'sea', border: 'print_orange' })
      add('rectangle', 'PillarBar' + k, [px + 0.24, 4.18, 0.52, 0.06], { color: 'signal' })
      text(
        'PillarTitle' + k,
        [px + 0.24, 4.4, cardW - 0.48, 0.44],
        pillar.title,
        'unit',
        'white',
        'pillars[].title',
      )
      text(
        'PillarBody' + k,
        [px + 0.24, 4.96, cardW - 0.48, 1.32],
        pillar.body,
        'data',
        'mint',
        'pillars[].body',
      )
    }
  }
  for (const [j, [x, fy, width, height]] of frames.entries()) {
    let frame = [x + 0.02, fy + height + 0.13, width - 0.04, 0.36]
    if (full) frame = [offset + 0.67, 5.81, offset ? 5.1 : 5.26, 0.32]
    if (id.startsWith('feature-')) frame = [x + 0.52, fy + height + 0.13, width - 1.04, 0.36]
    if (id === 'cutout-stage') frame = [0.65, 6.42, 5.16, 0.36]
    if (split) frame = [0.66, 6.7, 5.08, 0.34]
    if (chapter) frame = [8.48, 6.76, 4.33, 0.34]
    if (rail) frame = [offset + 0.64, 6.64, 6.52, 0.4]
    if (band) frame = [9.4, 6, 3.33, 0.58]
    text(
      'Caption' + (j + 1),
      frame,
      d.captions[j],
      'caption',
      muted,
      'captions[]',
      band ? 'right' : 'left',
    )
  }
  if (r.metric) {
    text('Metric', r.metric, d.metric, 'metric', 'accent', 'metric')
    text('Unit', r.unit, d.unit, 'unit', 'sea', 'unit')
  } else if (id === 'chart') {
    if (d.metric) {
      add('rectangle', 'MetricRule', [0.64, 4.95, 0.72, 0.045], { color: 'accent' })
      text('Metric', [0.62, 5.12, 4.42, 0.9], d.metric, 'hero', 'accent', 'metric')
    }
    if (d.unit) text('Unit', [0.64, 6.02, 4.42, 0.45], d.unit, 'data', 'sea', 'unit')
  }
  if (d.source)
    text(
      'Source',
      r.metric ? [7.28, 6.7, 5.4, 0.38] : [0.64, 6.66, 11.85, 0.36],
      d.source,
      'small',
      dark ? 'mint' : 'body',
      'source',
    )
  if (r.table)
    add('table', 'Log', r.table, {
      cells: d.rows.map((row) => [row.item, row.start, row.duration]),
    })
  if (r.chart) add('chart', 'Time', r.chart, { data: d.chart })
  return { components: layers, dark }
}
