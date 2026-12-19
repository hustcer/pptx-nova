import { DESIGN } from '../../../assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { photoPalette, photoColors } from '../../../assets/deckkits/editorial-photo/layouts.mjs'
import { decode, header } from './raster.mjs'
import { bytesOf } from './queue.mjs'
import { ensure } from './common.mjs'

export const directions = ['auto', 'images', 'documentary', 'product', 'story', 'travel', 'craft']

export function paletteInk(content, name) {
  ensure(name === photoPalette(content), 'Image palette changed')
  return photoColors(DESIGN, name).ink
}

export function selectedPalette(ctx, rows) {
  return artDirection(
    ctx,
    rows.map(({ taskId, placementId, contentHash }) => ({
      task: taskId,
      placementId,
      contentHash,
      status: 'selected',
      options: [],
    })),
    'images',
  )
}

// Give each distinct original one vote. Ignore transparent pixels and nearly
// achromatic highlights when estimating the dominant hue family.
export function colorSample({ width, height, pixel }, options = []) {
  let light = 0,
    chroma = 0,
    colorful = 0,
    warm = 0,
    cool = 0,
    pink = 0,
    count = 0
  const edges = []
  const lastRow = []
  for (let y = 0; y < 40; y++)
    for (let x = 0; x < 40; x++) {
      const n = pixel(Math.floor(((x + 0.5) * width) / 40), Math.floor(((y + 0.5) * height) / 40))
      const above = lastRow[x]
      lastRow[x] = undefined
      if (n < 0) continue
      const r = n >> 16,
        g = (n >> 8) & 255,
        b = n & 255
      count++
      const brightness = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255
      light += brightness
      const left = x ? lastRow[x - 1] : undefined
      edges.push([
        (x + 0.5) / 40,
        (y + 0.5) / 40,
        Math.max(
          Math.abs(brightness - (above ?? brightness)),
          Math.abs(brightness - (left ?? brightness)),
        ),
      ])
      lastRow[x] = brightness
      const spread = Math.max(r, g, b) - Math.min(r, g, b)
      chroma += spread
      if (spread < 35) continue
      colorful++
      if (Math.min(r, b) > g + 15) pink++
      else if (r > b + 20) warm++
      else if (b > r + 20) cool++
    }
  if (!count) return null
  for (const option of options) {
    if (!option.quietZone) continue
    const [u, v, w, h] = option.quietZone
    const covered = edges.filter(([x, y]) => x >= u && x < u + w && y >= v && y < v + h)
    if (covered.length)
      option.plateDetail = covered.reduce((sum, p) => sum + p[2], 0) / covered.length
  }
  const votes = { warm, cool, pink }
  const best = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0]
  // Keep the legacy tone for intent-led directions. For image-led choices,
  // abstain on sparse cutouts, weak highlights and split colour families.
  const family =
    count < 80
      ? null
      : colorful < count * 0.08
        ? 'neutral'
        : votes[best] >= count * 0.12 && votes[best] >= colorful * 0.6
          ? best
          : null
  return {
    tone: votes[best] >= count * 0.12 ? best : 'neutral',
    lightness: light / count,
    chroma: chroma / (255 * count),
    family,
  }
}

// A reused original cannot outvote a spread. Unmeasured images still count
// towards the denominator, so a single readable PNG cannot decide a deck.
export function imageConsensus(rows) {
  const originals = new Map()
  for (const row of rows) {
    if (row.status !== 'selected') continue
    if (!originals.has(row.contentHash) || row.sample) originals.set(row.contentHash, row.sample)
  }
  const samples = [...originals.values()].filter(Boolean)
  const votes = { warm: 0, cool: 0, pink: 0, neutral: 0 }
  for (const s of samples) if (s.family) votes[s.family]++
  const majority = Object.keys(votes).find((k) => votes[k] >= 2 && votes[k] > originals.size / 2)
  const median = (key) => {
    const values = samples.map((s) => s[key]).sort((a, b) => a - b)
    const mid = Math.floor(values.length / 2)
    return values.length && (values[mid] + values[Math.floor((values.length - 1) / 2)]) / 2
  }
  const lightness = median('lightness'),
    chroma = median('chroma')
  const pictures = rows
    .filter((r) => r.status === 'selected')
    .map(({ placementId, contentHash, sample }) => {
      const warnings = []
      if (!sample?.family) warnings.push('Check colour manually')
      else if (majority && sample.family !== majority) warnings.push('Different colour family')
      if (sample && samples.length >= 3) {
        if (Math.abs(sample.lightness - lightness) > 0.32) warnings.push('Large brightness change')
        if (Math.abs(sample.chroma - chroma) > 0.28) warnings.push('Large chroma change')
      }
      return { placementId, contentHash, sample, warnings }
    })
  return {
    votes,
    distinctImages: samples.length,
    selectedImages: originals.size,
    majority: majority ?? null,
    pictures,
  }
}

export function artDirection(ctx, rows, mode) {
  ensure(directions.includes(mode), 'Unknown art direction')
  const { content, plan } = ctx.inputs
  const inferred = photoPalette({ ...content, meta: { photoPalette: 'auto' } })
  const heading = content.slides[0]?.data
  const destination = /旅行|步行|旅游|慢行|海岸|\b(travel|coast)\b/iu.test(
    [heading?.title, heading?.label].join(' '),
  )
  const intent =
    mode === 'auto' || mode === 'images'
      ? ({
          iris: 'story',
          graphite: 'product',
          clay: 'craft',
          azure: destination ? 'travel' : 'documentary',
        }[inferred] ?? 'documentary')
      : mode
  const cache = new Map()
  for (const row of rows) {
    if (row.status === 'rejected' || (row.decision === 'skip' && mode !== 'images')) continue
    if (!cache.has(row.contentHash)) {
      const bytes = bytesOf(ctx.root, row.contentHash)
      const { width, height } = header(bytes)
      const pixels = width * height <= 8_000_000 && decode(bytes, { inspectPixels: true }).pixels
      const options = rows
        .filter((r) => r.contentHash === row.contentHash)
        .flatMap((r) => r.options)
      cache.set(row.contentHash, pixels ? colorSample(pixels, options) : null)
    }
    row.sample = cache.get(row.contentHash)
  }
  const votes = { warm: 0, cool: 0, pink: 0, neutral: 0 }
  const selected = new Set(rows.filter((r) => r.status === 'selected').map((r) => r.task))
  const used = new Set()
  for (const row of rows) {
    if (
      !row.sample ||
      used.has(row.contentHash) ||
      (selected.has(row.task) && row.status !== 'selected')
    )
      continue
    used.add(row.contentHash)
    votes[row.sample.tone]++
  }
  const tone = Object.keys(votes).find((k) => votes[k] > used.size / 2)
  const byTone = { warm: 'clay', cool: 'azure', pink: 'iris', neutral: 'graphite' }
  const byIntent = { story: 'iris', product: 'graphite', craft: 'clay', travel: 'azure' }
  const explicit = !!(
    plan.style?.palette ||
    (content.meta.photoPalette && content.meta.photoPalette !== 'auto')
  )
  const frozen = !explicit && plan.paletteSource && ctx.state?.imagePalette
  const current = frozen || photoPalette(content)
  const pinned = !!(explicit || frozen)
  const consensus = mode === 'images' ? imageConsensus(rows) : null
  if (consensus) {
    consensus.frozen = !!frozen
    if (pinned && consensus.majority && byTone[consensus.majority] !== current)
      for (const pic of consensus.pictures)
        if (pic.sample?.family === consensus.majority)
          pic.warnings.push('Compare with locked palette')
  }
  const suggested = pinned
    ? current
    : consensus
      ? (byTone[consensus.majority] ?? current)
      : (byIntent[intent] ?? byTone[tone] ?? current)
  const { ink, paper, signal, sea } = photoColors(DESIGN, suggested)
  return {
    mode,
    intent,
    current,
    pinned,
    suggested,
    swatches: [ink, paper, signal, sea],
    votes,
    distinctImages: used.size,
    ...consensus,
  }
}

// Costs are preferences only. Impossible geometry is excluded upstream.
function cost(option, row, intent) {
  const { area, cropped, empty, keep, quietZone } = option
  const goal = { product: 0.47, story: 0.49, craft: 0.43, travel: 0.62, documentary: 0.34 }[intent]
  const target = row.cover
    ? intent === 'product'
      ? 0.54
      : 0.88
    : /wide|远景|全景/iu.test(row.shot)
      ? 0.6
      : /detail|close|特写/iu.test(row.shot)
        ? 0.48
        : row.closing && ['craft', 'documentary'].includes(intent)
          ? 0.33
          : goal
  return (
    cropped * 0.8 +
    empty * 1.25 +
    Math.abs(area - target) * 1.15 +
    (keep ? 0 : 0.055) +
    (option.plateDetail ?? 0) * 0.75 +
    (intent === 'product' && quietZone ? 0.18 : 0)
  )
}
function transition(a, b) {
  return (
    (a.layoutId === b.layoutId ? 0.22 : 0) +
    (a.side === b.side ? 0.16 : 0) +
    (Math.abs(a.area - b.area) < 0.06 ? 0.16 : 0) +
    (a.tone === 'dark' && b.tone === 'dark' ? 0.06 : 0)
  )
}

export function directSequence(rows, intent) {
  for (const row of rows) {
    for (const option of row.options) {
      option.tone = option.dark
        ? 'dark'
        : (row.sample?.lightness ?? 0.5) * option.area + 0.97 * (1 - option.area) > 0.82
          ? 'light'
          : 'mid'
      option.cost = cost(option, row, intent)
    }
    row.options.sort((a, b) => a.cost - b.cost || a.layoutId.localeCompare(b.layoutId))
    row.recommended = row.options[0]
  }
  // Keep variants of a shared image together. Rank only fully measured sets
  // that already fit every requested placement. Never approve or select one.
  const groups = new Map()
  for (const row of rows) {
    if (!groups.has(row.task)) groups.set(row.task, new Map())
    const variants = groups.get(row.task)
    if (!variants.has(row.candidateId)) variants.set(row.candidateId, [])
    variants.get(row.candidateId).push(row)
  }
  const ranking = []
  const path = []
  for (const [task, variants] of groups) {
    const sets = [...variants.values()]
    const eligible = sets.filter((set) => set.every((row) => row.options.some((o) => o.keep)))
    const ranked = eligible
      .map((set) => ({
        candidateId: set[0].candidateId,
        cost: set.reduce((sum, row) => sum + row.options.find((o) => o.keep).cost, 0),
      }))
      .sort((a, b) => a.cost - b.cost)
    ranking.push({ task, ranked })
    const selected =
      sets.find((set) => set[0].status === 'selected') ?? (sets.length === 1 ? sets[0] : undefined)
    if (selected) path.push(...selected.filter((r) => r.options.length))
  }
  // Minimize total loss across adjacent pictures, including native interludes.
  // Dynamic programming prevents an attractive opening from forcing a repeated run.
  path.sort((a, b) => a.slide - b.slide || a.placementId.localeCompare(b.placementId))
  let frontier = []
  for (const row of path) {
    frontier = row.options.map((option) => {
      let best = Infinity,
        prior
      for (const node of frontier) {
        const score =
          node.score +
          (row.echoOf || row.slide === node.row.slide ? 0 : transition(node.option, option))
        if (score < best) {
          best = score
          prior = node
        }
      }
      return { option, row, prior, score: option.cost + (prior ? best : 0) }
    })
  }
  let node = frontier.sort((a, b) => a.score - b.score)[0]
  while (node) {
    node.row.recommended = node.option
    node = node.prior
  }
  return ranking
}
