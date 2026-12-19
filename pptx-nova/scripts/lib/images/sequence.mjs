import { mkdirSync } from 'node:fs'
import { artDirection } from './art-direction.mjs'
import { chosen } from './candidates.mjs'
import { ensure, save, version } from './common.mjs'
import { makeTasks } from './layout.mjs'
import { DESIGN } from '../../../assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { resolvePhoto } from '../../../assets/deckkits/editorial-photo/layouts.mjs'

// Preferred beats are soft. Explicit choices, page capacity and request
// feasibility are resolved by the same planner used for the actual run.
const arcs = {
  travel: ['establish', 'observe', 'detail', 'panorama'],
  product: ['detail', 'observe', 'reveal', 'detail'],
  documentary: ['observe', 'detail', 'establish', 'observe'],
  craft: ['detail', 'establish', 'observe', 'detail'],
  story: ['establish', 'detail', 'reveal', 'observe'],
}
function beat(p, ordinal, count, intent) {
  if (p.echoOf) return 'echo'
  if (p.slideType === 'photoCoverSlide') return 'opening'
  if (p.slideType === 'photoChapterSlide') return 'establish'
  if (p.slideType === 'photoGridSlide') return 'process'
  if (p.slideType === 'photoPairSlide') return 'compare'
  if (p.slideType === 'photoStatSlide') return 'evidence'
  if (/close|detail|特写/iu.test(p.shot)) return 'detail'
  if (/wide|全景|远景/iu.test(p.shot)) return 'panorama'
  if (ordinal === count - 1) return 'return'
  if (count >= 6 && ordinal === Math.round((count - 1) * 0.72)) return 'reveal'
  return arcs[intent][ordinal % 4]
}
function preference(p, role, intent) {
  const id = p.layoutId
  if (role === 'opening') {
    const opening = {
      product: 'hero-split',
      craft: 'hero-fade',
      story: 'hero-fade',
      travel: 'hero-wide',
      documentary: 'hero-full',
    }
    return id === opening[intent] ? 0 : 0.34
  }
  // Product details benefit from width. Report copy needs room for
  // explanation. Give the closing shot a different emphasis by genre.
  const details = {
    product: ['feature-left', 'feature-right', 'cutout-stage'],
    documentary: ['editorial-left', 'editorial-right'],
    craft: ['portrait-left', 'vertical-rail', 'cutout-stage', 'editorial-right'],
    story: ['editorial-left', 'portrait-left'],
    travel: ['feature-left', 'feature-right'],
  }
  const closing = {
    product: ['editorial-right', 'cutout-stage'],
    documentary: ['feature-right', 'feature-left'],
    craft: ['feature-left', 'scene-fade'],
    story: ['scene-fade', 'feature-right'],
    travel: ['scene-fade', 'panoramic-band', 'editorial-left'],
  }
  const preferred = {
    observe: ['editorial-left', 'editorial-right'],
    detail: details[intent],
    establish: ['feature-left', 'feature-right'],
    panorama: ['panoramic-band'],
    reveal: ['scene-fade', 'cutout-stage'],
    return: closing[intent],
  }[role]
  if (!preferred || preferred.includes(id)) return 0
  // Preserve context around an explanation, even outside measured boxes.
  if (id.startsWith('inset-') && preferred.includes(id.replace('inset-', 'editorial-'))) return 0.07
  return 0.43
}
function side(p) {
  const [x, , w] = p.scrim?.frame ?? p.frame
  const center = x + w / 2
  if (Math.abs(center - 6.6665) < 1) return 'center'
  const left = p.scrim ? center > 6.6665 : center < 6.6665
  return left ? 'left' : 'right'
}
function repeat(history, p) {
  if (p.echoOf) return 0
  const last = history.at(-1)
  const similar = history.filter((q) => q.composition === p.composition).length
  const mirror =
    history.length >= 3 &&
    history.at(-2).layoutId === p.layoutId &&
    history.at(-3).layoutId === last.layoutId
  return (
    0.19 * similar +
    (last?.layoutId === p.layoutId ? 0.42 : 0) +
    (last && side(last) === side(p) ? 0.13 : 0) +
    (mirror ? 0.65 : 0)
  )
}
export function exportSequence(data, choices, mode, out) {
  const { plan, content, report } = planSequence(data, choices, mode)
  mkdirSync(out, { mode: 0o700 })
  save(out, 'plan.json', plan)
  save(out, 'content.json', content)
  save(out, 'sequence.json', report)
  return report
}
export function planSequence(data, choices, mode) {
  const { inputs, route, tasks } = data
  const { plan, content } = structuredClone(inputs)
  const art = artDirection({ inputs }, [], mode)
  if (mode === 'images') plan.paletteSource = 'images'
  if (!art.pinned) {
    if (plan.paletteSource || art.intent === 'documentary') content.meta.photoPalette ??= 'auto'
    else content.meta.photoPalette = art.suggested
  }
  const source = new Map(
    plan.items.flatMap((item) => item.placements.map((p) => [p.placementId, { item, p }])),
  )
  const groups = new Map()
  for (const t of chosen(tasks))
    for (const p of t.placements) {
      if (!groups.has(p.index)) groups.set(p.index, [])
      groups.get(p.index).push(p)
    }
  const pictures = [...groups.keys()].sort((a, b) => a - b)
  // Bound search by a four-picture memory and a fixed beam. A pair or
  // triptych advances the visual sequence once, regardless of task order.
  let paths = [{ cost: 0, history: [] }]
  for (const [ordinal, index] of pictures.entries()) {
    const first = groups.get(index).sort((a, b) => a.slotId.localeCompare(b.slotId))[0]
    const role = beat(first, ordinal, pictures.length, art.intent)
    const { item, p: requested } = source.get(first.placementId)
    const options = choices.get(first.placementId)
    const alternatives = options ? [...options.values()] : [{ p: first, score: 0 }]
    const candidates = alternatives.filter(({ p }) => {
      const explicit =
        [requested.layoutId, content.slides[index].layoutId].includes(p.layoutId) ||
        requested.composition
      if (explicit || !options) return true
      if (p.layoutId === 'cutout-stage') return item.background === 'transparent'
      if (
        p.scrim &&
        item.sourcePolicy !== 'generate' &&
        !p.crop?.protectedRegions?.length &&
        !p.crop?.subjectBoxes?.length
      )
        return false
      return true
    })
    ensure(
      candidates.length,
      'Specify a safe title area or a different layout for slide ' + (index + 1),
    )
    const next = paths.flatMap((path) =>
      candidates.map(({ p, score }) => ({
        prior: path,
        p,
        role,
        cost: path.cost + score * 0.85 + preference(p, role, art.intent) + repeat(path.history, p),
        history: [...path.history.slice(-3), p],
      })),
    )
    paths = next.sort((a, b) => a.cost - b.cost).slice(0, 32)
  }
  const roles = new Map()
  for (let node = paths[0]; node.p; node = node.prior) {
    roles.set(node.p.index, node.role)
    for (const current of groups.get(node.p.index)) {
      const { layoutId, fitPolicy } = current === groups.get(node.p.index)[0] ? node.p : current
      Object.assign(source.get(current.placementId).p, { layoutId, fitPolicy })
    }
  }
  const frozen = chosen(makeTasks(plan, content, route))
  const byPage = content.slides.map(() => [])
  for (const t of frozen) for (const p of t.placements) byPage[p.index].push(p)
  const slides = content.slides.map((s, i) =>
    byPage[i].length
      ? {
          ...s,
          layoutId: byPage[i][0].layoutId,
          imageSlots: Object.fromEntries(byPage[i].map((p) => [p.slotId, p.placementId])),
        }
      : s,
  )
  const { layouts } = resolvePhoto(DESIGN, { ...content, slides })
  const shots = {
    opening: 'wide',
    establish: 'wide',
    detail: 'close-up',
    observe: 'medium',
    panorama: 'wide',
    reveal: 'isolated subject',
    return: 'wide',
  }
  const pictured = []
  const pages = layouts.map(({ layoutId, dark }, i) => {
    const slide = content.slides[i]
    if (slide.type === 'photoStatementSlide') slide.layoutId = layoutId
    const prior = byPage[i].length ? pictured.slice(-3) : layouts.slice(Math.max(0, i - 3), i)
    if (byPage[i].length) pictured.push(layouts[i])
    const warnings = []
    if (!byPage[i].some((p) => p.echoOf)) {
      if (prior.at(-1)?.layoutId === layoutId) warnings.push('Repeated layout')
      if (
        prior.length === 3 &&
        prior[2].layoutId !== layoutId &&
        prior[1].layoutId === layoutId &&
        prior[0].layoutId === prior[2].layoutId
      )
        warnings.push('Alternating layout loop')
    }
    return {
      slide: i + 1,
      beat: roles.get(i) ?? (slide.type === 'photoStatementSlide' ? 'pause' : 'native'),
      layoutId,
      dark,
      suggestedShot: byPage[i].length === 1 && !byPage[i][0].shot ? shots[roles.get(i)] : undefined,
      warnings,
      pictures: byPage[i].map(({ placementId, shot, fitPolicy, quietZone, composition }) => ({
        placementId,
        shot,
        fitPolicy,
        quietZone,
        composition,
      })),
    }
  })
  const report = {
    schemaVersion: version('sequence'),
    status: 'proposed',
    intent: art.intent,
    palette: layouts[0].palette,
    paletteSource: plan.paletteSource,
    submissions: 0,
    pages,
  }
  return { plan, content, report }
}
