import { join } from 'node:path'
import { SKILL_ROOT } from '../runtime/skill-paths.mjs'
import { DESIGN } from '../../../assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import {
  resolvePhoto,
  imagePolicies,
  photoPalette,
  photoColors,
  directedLayouts,
} from '../../../assets/deckkits/editorial-photo/layouts.mjs'
import { designHash } from '../../../assets/deckkits/shared/design-contract.mjs'
import { ensure, json } from './common.mjs'
import { quietZone } from './geometry.mjs'

const patterns = json(join(SKILL_ROOT, 'assets/image-renderings/compositions.json'))
export function photoPromptPlan(plan, content) {
  if (plan.paletteSource && content.meta.photoPalette === 'auto') return plan
  if (content.meta.photoPalette === undefined || !plan.style || plan.style.palette !== undefined)
    return plan
  const { ink, paper, signal, sea } = photoColors(DESIGN, photoPalette(content))
  return {
    ...plan,
    style: { ...plan.style, palette: [ink, paper, signal, sea].map((hex) => '#' + hex) },
  }
}
export function photoOptions(slide, p, index, content, directed = false) {
  const slots = Object.fromEntries(
    (slide.data.captions ?? []).map((_, i) => ['photo.' + (i + 1), 'probe']),
  )
  ensure(
    Object.hasOwn(slots, p.slotId) && !Object.keys(slide.imageSlots ?? {}).length,
    'Invalid or locked photo slot',
  )
  const options = []
  for (const layoutId of Object.keys(DESIGN.photo.families[slide.type]?.variants ?? {})) {
    const composition = patterns[layoutId]
    if (
      !composition ||
      (!directed &&
        directedLayouts.includes(layoutId) &&
        ![p.layoutId, slide.layoutId].includes(layoutId) &&
        !p.composition) ||
      [p.layoutId, slide.layoutId].some((id) => id && id !== 'auto' && id !== layoutId) ||
      (p.composition && p.composition !== composition) ||
      (p.callout && layoutId !== 'editorial-left')
    )
      continue
    let layout
    try {
      layout = resolvePhoto(DESIGN, { slides: [{ ...slide, layoutId, imageSlots: slots }] })
        .layouts[0]
    } catch {
      continue
    }
    const part = (name) => layout.components.find((c) => c.name === name)
    const suffix = p.slotId.slice(-1),
      prefix = 'S' + index + '_'
    const image = part('Picture' + suffix),
      label = part('Caption' + suffix)
    const plate = part('Scrim'),
      layer = part('Layer')
    for (const fitPolicy of imagePolicies(layoutId)) {
      if ((p.fitPolicy && p.fitPolicy !== fitPolicy) || (p.crop && fitPolicy !== 'cover')) continue
      options.push({
        ...p,
        index,
        layoutId,
        composition,
        fitPolicy,
        visualRole: p.visualRole ?? layout.role,
        name: prefix + image.name,
        frame: image.frame,
        caption: label.frame,
        captionName: prefix + label.name,
        captionText: label.value,
        designHash: designHash(DESIGN),
        designVersion: DESIGN.version,
        ...(plate
          ? {
              scrim: {
                frame: plate.frame,
                color: photoColors(DESIGN, photoPalette(content))[plate.color],
                ...(plate.fade
                  ? { direction: 'gradient', ...plate.fade }
                  : { opacity: 1, direction: 'solid' }),
              },
              title: part('Title').value,
            }
          : {}),
        ...(layer ? { layer: layer.frame } : {}),
      })
    }
  }
  ensure(options.length, 'No legal editorial-photo layout or composition')
  return options
}
export function withQuietZone(p, fit) {
  if (!p.scrim) return p
  const zone = quietZone(p.scrim.frame, fit)
  const [x, y, w, h] = zone
  for (const [u, v, a, b] of [
    ...(p.crop?.protectedRegions ?? []),
    ...(p.crop?.subjectBoxes ?? []).map((s) => s.rect),
  ])
    ensure(u >= x + w || v >= y + h || u + a <= x || v + b <= y, 'Subject hidden by title plate')
  return { ...p, quietZone: zone }
}
export function validateSequence(tasks, content) {
  const pages = new Map(),
    ids = new Map(),
    keys = new Map()
  for (const task of tasks)
    for (const p of task.placements) {
      const page = pages.get(p.index) ?? []
      ensure(
        (!page.length || (page[0].slideKey === p.slideKey && page[0].layoutId === p.layoutId)) &&
          (!keys.has(p.slideKey) || keys.get(p.slideKey) === p.index),
        'Inconsistent slideKey or layout',
      )
      keys.set(p.slideKey, p.index)
      page.push(p)
      pages.set(p.index, page)
      ids.set(p.placementId, p)
    }
  if (content.meta.deckkit === 'editorial-photo') {
    // Validate native pages too, before a paid request can be submitted.
    resolvePhoto(DESIGN, {
      meta: content.meta,
      slides: content.slides.map((s, i) => {
        const planned = pages.get(i)
        if (!planned) return s
        ensure(planned.length === s.data.captions.length, 'Bind every picture slot or replan')
        return {
          ...s,
          layoutId: planned[0].layoutId,
          imageSlots: Object.fromEntries(planned.map((p) => [p.slotId, p.placementId])),
        }
      }),
    })
  }
  for (const p of ids.values()) {
    for (const id of p.distinctFrom ?? [])
      ensure(id !== p.placementId && ids.has(id) && id !== p.echoOf, 'Invalid distinctFrom')
    if (p.echoOf)
      ensure(ids.get(p.echoOf)?.index < p.index, 'echoOf must identify an earlier placement')
  }
}

export function storyboard(content, tasks) {
  const pages = content.slides.map((slide, index) => ({
    index,
    type: slide.type,
    layout: slide.layoutId ?? 'auto',
    placements: [],
    warnings: [],
  }))
  const hashes = new Map()
  for (const task of tasks)
    for (const p of task.actual ?? task.placements) {
      const page = pages[p.index]
      page.slideKey = p.slideKey
      page.layout = p.layoutId
      const id = p.placementId
      page.placements.push({
        id,
        slot: p.slotId,
        role: p.visualRole,
        composition: p.composition ?? p.layoutId,
        caption: p.captionText,
        purpose: task.purpose,
        advice: [],
        subjects: p.subjects,
        shot: p.shot,
        viewpoint: p.viewpoint,
        revisionGoal: p.revisionGoal,
        revisionChecks: p.revisionChecks,
        scene: p.scene,
        continuityGroup: p.continuityGroup,
        echoOf: p.echoOf,
        distinctFrom: p.distinctFrom,
        quietZone: p.quietZone,
        callout: p.callout,
      })
      if (p.cropped > 0.15 && !p.crop?.protectedRegions?.length && !p.crop?.subjectBoxes?.length) {
        page.warnings.push(
          'Unmeasured crop: ' +
            id +
            ' · ' +
            Math.round(p.cropped * 100) +
            '%. Check the source edges in framing.json.',
        )
      }
      if (task.candidate) hashes.set(id, task.candidate.contentHash)
    }
  const resolved =
    content.meta?.deckkit === 'editorial-photo'
      ? resolvePhoto(DESIGN, {
          meta: content.meta,
          slides: pages.map((page, i) =>
            page.placements.length
              ? {
                  ...content.slides[i],
                  layoutId: page.layout,
                  imageSlots: Object.fromEntries(page.placements.map((p) => [p.slot, p.id])),
                }
              : content.slides[i],
          ),
        }).layouts
      : null
  const titles = new Map()
  let lastStatement
  for (const [i, page] of pages.entries()) {
    const slide = content.slides[i]
    if (resolved) {
      page.layout = resolved[i].layoutId
      page.palette = resolved[i].palette
    }
    const title = slide.data?.title
    if (typeof title === 'string' && title.trim()) {
      const key = title.trim().replace(/\s+/g, ' ')
      if (titles.has(key))
        page.warnings.push(
          'Repeated title from slide ' + titles.get(key) + '. Check for an intentional reprise.',
        )
      else titles.set(key, i + 1)
    }
    if (slide.type === 'photoStatementSlide') {
      if (
        lastStatement !== undefined &&
        i - lastStatement <= 2 &&
        pages[lastStatement].layout === page.layout
      )
        page.warnings.push(
          'Repeated statement layout since slide ' +
            (lastStatement + 1) +
            '. Compare emphasis and vary the reading rhythm.',
        )
      lastStatement = i
    }
    if (i >= 3 && !page.placements.some((p) => p.echoOf)) {
      const layouts = pages.slice(i - 3, i + 1).map((s) => s.layout)
      if (!layouts.includes('auto') && layouts[0] === layouts[2] && layouts[1] === layouts[3])
        page.warnings.push(
          'Repeated layout pair. Compare a different image scale, layout or reading page.',
        )
    }
    if (resolved) {
      const heading = resolved[i].components.find((c) => c.name === 'Title')
      if (heading?.value.includes('\n') || heading?.estimatedLines > 1)
        page.warnings.push(
          'Wrapped title. Review phrase breaks and short final lines: ' +
            heading.value.replaceAll('\n', ' / '),
        )
    }
  }
  const seen = new Map(),
    groups = new Map()
  let previous = []
  for (const page of pages) {
    page.placements.sort((a, b) => a.slot.localeCompare(b.slot))
    for (const p of page.placements) {
      const h = hashes.get(p.id)
      if (h && seen.has(h) && (!p.echoOf || hashes.get(p.echoOf) !== h))
        page.warnings.push('Repeated image: ' + p.id + ' / ' + seen.get(h))
      if (h) seen.set(h, p.id)
      if (h && p.distinctFrom?.some((id) => hashes.get(id) === h))
        page.warnings.push('Identical distinctFrom: ' + p.id)
      if (p.continuityGroup) p.previousInGroup = groups.get(p.continuityGroup)
      if (p.echoOf) continue
      for (const [key, hint] of [
        ['shot', 'Change scale between context and detail.'],
        ['viewpoint', 'Vary camera position without flipping the subject.'],
        ['composition', 'Compare another legal layout or declare an intentional echo.'],
      ]) {
        if (!p[key] || !previous.some((q) => q[key] === p[key])) continue
        page.warnings.push('Repeated ' + key + ': ' + p.id)
        p.advice.push(hint)
      }
    }
    if (page.placements.length) previous = page.placements
    for (const p of page.placements) if (p.continuityGroup) groups.set(p.continuityGroup, p.id)
  }
  return pages
}
