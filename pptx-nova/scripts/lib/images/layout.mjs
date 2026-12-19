import { createDeck as cartesian } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { createDeck as pulse } from '../../../assets/deckkits/midnight-pulse/midnight-pulse.kit.mjs'
import { contract, ensure, hash } from './common.mjs'
import { checkLocalEdit } from './local-edit.mjs'
import { measure } from './geometry.mjs'
import { compile, facing } from './prompt.mjs'
import { subjectWindow } from './guidance.mjs'
import { referencePlan, originalInput } from './dependencies.mjs'
import { checkDimensions } from './raster.mjs'
import {
  storyboard,
  photoOptions,
  photoPromptPlan,
  validateSequence,
  withQuietZone,
} from './storyboard.mjs'
const kits = {
  'editorial-photo': { photo: true },
  cartesian: {
    build: cartesian,
    type: 'cartesianImageStatsSlide',
    slot: 'image.editorial',
    layouts: ['image-left', 'image-right'],
    policies: ['contain'],
  },
  'midnight-pulse': {
    build: pulse,
    type: 'pulseCoverSlide',
    slot: 'cover.photo',
    layouts: ['photoRail', 'widePhoto'],
    policies: ['cover', 'contain'],
  },
}
const rect = (o) => [o.x, o.y, o.w, o.h].map(parseFloat)
function probe(kit, content, p, index, layoutId) {
  const copy = structuredClone(content),
    slide = copy.slides[index]
  slide.layoutId = layoutId
  slide.imageSlots = { [p.slotId]: 'probe' }
  const deck = kit.build(copy, {
    assets: {
      resolveImageSlot: () => ({
        path: 'probe.png',
        mime: 'image/png',
        ratio: '1:1',
        fitPolicy: 'cover',
      }),
    },
  })
  const ops = deck.patch.ops.filter((o) => o.slide === index)
  const image = ops.find((o) => o.op === 'add-image' && o.assetSource?.path === 'probe.png')
  const label = ops.find((o) => o.op === 'add-text-box' && o.name.endsWith('_ImageLabel'))
  ensure(image && label, 'Layout omitted picture or caption')
  const frame = rect(image),
    caption = rect(label)
  return {
    ...p,
    index,
    layoutId,
    name: image.name,
    frame,
    caption,
    captionOverlay: caption[1] + caption[3] > frame[1],
    designHash: deck.designPlan.contractHash,
    designVersion: deck.designPlan.designVersion,
    captionText: slide.data.imageLabel,
  }
}
function placementOptions(plan, content, kit, p, taken, directed = false) {
  ensure(
    kit.photo || (p.slotId === kit.slot && p.slideType === kit.type && !p.crop && !p.callout),
    'Unsupported image slot or page type',
  )
  const matches = content.slides.flatMap((s, i) => (s.type === p.slideType ? [i] : []))
  const index = plan.slideMap?.[p.slideKey] ?? (matches.length === 1 ? matches[0] : null)
  ensure(
    matches.includes(index) && !taken.has(index + ':' + p.slotId) && !taken.has(p.placementId),
    'Duplicate placement or ambiguous slideKey',
  )
  taken.add(index + ':' + p.slotId)
  taken.add(p.placementId)
  const slide = content.slides[index]
  if (kit.photo) {
    const options = photoOptions(slide, p, index, content, directed)
    // Stable in slide order even when tasks are regrouped. Break geometric ties
    // without trading away crop quality or overriding a pinned composition.
    if (slide.type === 'photoStorySlide' && !p.echoOf) {
      const earlier = content.slides.slice(0, index).filter((s) => s.type === slide.type).length
      const preferred = earlier % 2 ? 'editorial-right' : 'editorial-left'
      options.sort((a, b) => Number(b.layoutId === preferred) - Number(a.layoutId === preferred))
    }
    return options
  }
  ensure(!slide.imageSlots?.[kit.slot], 'Existing image is locked')
  const layouts = kit.layouts.filter((id) =>
    [p.layoutId, slide.layoutId].every((choice) => !choice || choice === 'auto' || choice === id),
  )
  const options = [],
    errors = []
  for (const id of layouts) {
    try {
      const resolved = probe(kit, content, p, index, id)
      for (const fitPolicy of kit.policies)
        if (!p.fitPolicy || p.fitPolicy === fitPolicy) options.push({ ...resolved, fitPolicy })
    } catch (e) {
      errors.push(e.message)
    }
  }
  ensure(options.length, 'No legal layout: ' + errors.join(', '))
  return options
}

export function makeTasks(plan, content, route, sequence, expectedPixels) {
  contract('plan', plan)
  const graph = referencePlan(plan, route)
  ensure(content.meta.deckkit === plan.deckkit, 'Unsupported plan or DeckKit')
  const kit = kits[plan.deckkit],
    taken = new Set(),
    ids = new Set()
  ensure(!sequence || kit.photo, 'Sequence requires Editorial Photo')
  ensure(!plan.paletteSource || kit.photo, 'Image palette requires Editorial Photo')
  const promptPlan = kit.photo ? photoPromptPlan(plan, content) : plan
  const profiles = new Map((plan.subjects ?? []).map((s) => [s.id, structuredClone(s)]))
  ensure(profiles.size === (plan.subjects ?? []).length, 'Duplicate subject profile')
  const scenes = new Map()
  for (const scene of plan.scenes ?? []) {
    ensure(route.studio && !scenes.has(scene.id), 'Expected unique scenes with Studio enabled')
    distinctTraits([
      ...scene.landmarks,
      ...scene.relations,
      ...(scene.lighting ?? []),
      ...(scene.allowedChanges ?? []),
    ])
    scenes.set(scene.id, scene)
  }
  const tasks = plan.items.map((item) => {
    ensure(!ids.has(item.id), 'Duplicate ID')
    ids.add(item.id)
    ensure(!item.guidance || item.sourcePolicy === 'generate', 'Guidance requires generation')
    for (const p of item.placements) {
      if (p.revisionGoal) ensure(route.studio, 'Revision goals require Studio review')
      if (p.revisionChecks) {
        ensure(p.revisionGoal, 'Revision checks require a revisionGoal')
        distinctTraits([
          ...p.revisionChecks.change,
          ...p.revisionChecks.preserve,
          ...(p.revisionChecks.allowedChanges ?? []),
        ])
      }
      if (p.callout)
        ensure(
          ['user', 'licensed'].includes(item.sourcePolicy),
          'L1 requires an authorized base image',
        )
      if (p.crop?.mode === 'focal')
        ensure(
          p.crop.focalPoint && !p.crop.protectedRegions && !p.crop.subjectBoxes,
          'Expected focal point only',
        )
    }
    const explore = sequence && item.placements.length === 1 && !item.placements[0].echoOf
    const choices = item.placements.map((p) =>
      placementOptions(plan, content, kit, p, taken, !!explore),
    )
    const ratio = item.requestRatio
    ensure(/^\d{1,4}:\d{1,4}$/.test(ratio), 'Invalid requestRatio')
    const [w, h] = ratio.split(':').map(Number)
    ensure(w && h, 'Invalid ratio')
    const api = route.mode === 'api' && item.sourcePolicy === 'generate'
    // Direct can screen out layouts that exceed the known host resolution.
    // Keep the hint local to planning. Import always measures the actual file.
    const local = item.placements[0].revisionChecks?.localEdit
    if (local) {
      ensure(item.background !== 'transparent', 'Local edits require opaque output')
      if (item.sourcePolicy === 'generate' && !api)
        ensure(
          Math.abs((local.width * h) / (local.height * w) - 1) <= 0.02,
          'Local edit dimensions conflict with request ratio',
        )
    }
    const pixels = expectedPixels?.get(item.id)
    if (pixels) {
      checkDimensions(pixels)
      ensure(
        pixels.width * h === pixels.height * w,
        'expectedPixels must match requestRatio for ' + item.id,
      )
    }
    const scale = Math.floor(8192 / Math.max(w, h))
    ensure(scale > 0, 'Request ratio exceeds the supported raster range')
    const sizes = api ? route.sizes : [{ width: w * scale, height: h * scale, ratio }]
    const feasible = []
    for (const size of sizes) {
      if (api) checkDimensions(size)
      if (api && local && (size.width !== local.width || size.height !== local.height)) continue
      const ranked = choices.map((options) =>
        options
          .flatMap((p) => {
            try {
              const m = measure(p, local ?? pixels ?? size)
              const placement = withQuietZone(p, m.fit)
              if (item.guidance?.widthPercent) {
                const [left, , right] = subjectWindow([placement], size)
                if (right - left < item.guidance.widthPercent) return []
              }
              return [{ p: placement, loss: m.empty + m.cropped }]
            } catch {
              return []
            }
          })
          .sort((a, b) => a.loss - b.loss),
      )
      if (explore) {
        // Keep the cheapest feasible provider size for each layout and fit.
        // Multi-slot spreads and shared tasks retain the joint solution.
        for (const { p, loss } of ranked[0]) {
          if (content.slides[p.index].data.captions.length !== 1) continue
          const id = p.placementId
          if (!sequence.has(id)) sequence.set(id, new Map())
          const options = sequence.get(id),
            key = p.layoutId + '/' + p.fitPolicy
          // An off-centre crop may pass every measured box while losing the
          // other end of a process. Beyond 12% loss, charge 0.1 per extra
          // percentage point. Purposeful magnification remains available.
          const context =
            p.slideType === 'photoStorySlide' &&
            p.fitPolicy === 'cover' &&
            (p.crop?.zoom ?? 1) === 1
          const score =
            loss +
            (context ? Math.max(0, loss - 0.12) * 10 : 0) +
            Math.abs(Math.log(((size.width / size.height) * h) / w))
          if (!options.has(key) || options.get(key).score > score) options.set(key, { p, score })
        }
      }
      // Try both orientations before declaring a shared request impossible.
      const directions = item.sourcePolicy === 'generate' ? [1, -1] : [0]
      for (const direction of directions) {
        const best = ranked.map((list) =>
          list.find(({ p }) => !direction || !facing(p) || facing(p) === direction),
        )
        if (best.every(Boolean))
          feasible.push({
            size,
            placements: best.map((b) => b.p),
            // For generated art both directions compete. Retain slide order
            // preference when the best compatible directions cost the same.
            rank: kit.photo ? best.reduce((sum, b, i) => sum + ranked[i].indexOf(b), 0) : 0,
            score:
              best.reduce((sum, b) => sum + b.loss, 0) +
              Math.abs(Math.log(((size.width / size.height) * h) / w)),
          })
      }
    }
    const choice = feasible.sort((a, b) => a.score - b.score || a.rank - b.rank)[0]
    ensure(
      choice,
      'No feasible image dimensions or compatible facing for ' +
        item.id +
        '. Change layout or split placements.',
    )
    const { size } = choice
    const subjects = (item.subjectIds ?? []).map((id) => profiles.get(id))
    ensure(
      subjects.every(Boolean) && new Set(subjects).size === subjects.length,
      'Invalid subjectIds',
    )
    const placements = choice.placements.map((p) => ({
      ...p,
      ...(subjects.length ? { subjects } : {}),
      ...(scenes.has(p.continuityGroup) ? { scene: scenes.get(p.continuityGroup) } : {}),
    }))
    for (const p of placements) {
      const checks = p.revisionChecks
      if (checks?.localEdit) {
        ensure(
          placements.length === 1 && ['detail', 'action'].includes(checks.kind),
          'Local edits require one detail or action revision',
        )
        ensure(
          !item.useRevisionText || checks.originalReference,
          'Local edit instructions require the original reference',
        )
        checkLocalEdit(checks.localEdit)
      }
      if (!checks?.kind) continue
      const immutable = new Set(
        [
          ...subjects.flatMap((s) => s.invariants),
          ...(p.scene?.landmarks ?? []),
          ...(p.scene?.relations ?? []),
          ...(p.scene?.lighting ?? []),
        ].map(normalizeTrait),
      )
      ensure(
        [
          ...checks.change,
          ...(checks.allowedChanges ?? []),
          ...(checks.localEdit?.targets ?? []),
        ].every((t) => !immutable.has(normalizeTrait(t))),
        'Revision conflicts with a protected trait',
      )
    }
    if (item.useSceneText)
      ensure(
        item.sourcePolicy === 'generate' &&
          route.referencePolicy?.allowSceneText === true &&
          placements[0].scene &&
          placements.every((p) => p.scene?.id === placements[0].scene.id),
        'Scene text requires one shared scene and explicit permission',
      )
    if (item.useRevisionText)
      ensure(
        item.sourcePolicy === 'generate' &&
          route.referencePolicy?.allowRevisionText === true &&
          placements.length === 1 &&
          placements[0].revisionChecks?.kind,
        'Revision text requires one semantic revision and explicit permission',
      )
    const requested = size.ratio ?? size.width + ':' + size.height
    const [rw, rh] = requested.split(':').map(Number)
    ensure(
      Math.abs((size.width * rh) / (size.height * rw) - 1) <= 0.02,
      'Inconsistent provider ratio and dimensions',
    )
    const mode = item.sourcePolicy === 'generate' ? route.mode : 'manual'
    const edges = graph.entries.get(item.id)
    ensure(
      !placements.slice(1).some((p) => p.revisionChecks?.originalReference),
      'An original reference requires an isolated placement',
    )
    const original = originalInput({ placements })
    if (original) {
      const policy = route.referencePolicy
      ensure(
        placements.length === 1 &&
          placements[0].revisionChecks.kind &&
          mode !== 'manual' &&
          policy?.allowReferenceUpload &&
          policy.roles?.includes(original.role) &&
          (edges?.references.length ?? 0) < policy.maxReferences &&
          (item.references?.length ?? 0) < 4 &&
          (original.role === 'subject'
            ? subjects.length
            : item.useRevisionText ||
              ['action', 'lighting'].includes(placements[0].revisionChecks.kind)),
        'Original reference requires permission, compatible role and capacity',
      )
    }
    const instructions = original
      ? { ...edges, references: [...(edges?.references ?? []), original] }
      : edges
    const prompt =
      item.sourcePolicy === 'generate'
        ? compile(promptPlan, item, requested, placements, instructions, size)
        : ''
    const transparent = item.background === 'transparent'
    if (api && transparent) ensure(route.transparent === true, 'Unverified transparent output')
    const request = {
      mode,
      protocol: api
        ? route.type === 'seedream'
          ? 'ark/images/generations/v3'
          : route.type === 'gemini'
            ? 'interactions/2026-05-20'
            : instructions?.references.length
              ? 'images/edits/v1'
              : 'images/generations/v1'
        : mode + '/v1',
      prompt,
      ratio: requested,
      background: item.background ?? 'auto',
      format: transparent ? 'png' : (route.format ?? 'png'),
      ...(api
        ? {
            size,
            model: route.model,
            endpoint: route.baseUrl,
            type: route.type,
            quality: route.quality,
            ...(route.type === 'seedream'
              ? { fixedJpeg: route.fixedJpeg, downloadOrigins: route.downloadOrigins }
              : {}),
          }
        : {}),
      variant: item.variant ?? 0,
      sourcePolicy: item.sourcePolicy,
    }
    return {
      id: item.id,
      priority: item.priority,
      purpose: item.purpose,
      ...(graph.anchors.has(item.id) ? { anchor: true } : {}),
      ...(edges?.references.length ? { references: edges.references } : {}),
      ...(edges?.fallbacks.length ? { fallbackRoles: edges.fallbacks.map((r) => r.role) } : {}),
      request,
      placements,
      status: 'planned',
    }
  })
  // Never deliver the crossed shell or empty photo region on an omitted page.
  for (const [i, slide] of content.slides.entries())
    if (slide.type === kit.type)
      ensure(
        taken.has(i + ':' + kit.slot) || slide.imageSlots?.[kit.slot],
        'Missing binding for image slide ' + (i + 1),
      )
  for (const id of scenes.keys()) {
    const indices = tasks.flatMap((t) =>
      t.placements.filter((p) => p.scene?.id === id).map((p) => p.index),
    )
    ensure(new Set(indices).size >= 2, 'Scene needs a continuityGroup on two slides: ' + id)
  }
  validateSequence(tasks, content)
  return tasks.flatMap((task, i) => {
    const count = plan.items[i].candidateCount ?? 1
    ensure(
      count === 1 ||
        (task.request.sourcePolicy === 'generate' && !task.placements.some((p) => p.crop)),
      'Multiple candidates require generation without a pinned crop',
    )
    return Array.from({ length: count }, (_, offset) => {
      const request = { ...task.request, variant: task.request.variant + offset }
      ensure(Number.isSafeInteger(request.variant), 'Variant overflow')
      return {
        ...task,
        request,
        requestHash: hash({
          ...request,
          ...(request.mode === 'manual' ? { id: task.id } : {}),
          ...(task.references ? { references: task.references } : {}),
          ...(originalInput(task) ? { original: originalInput(task) } : {}),
        }),
      }
    })
  })
}

const normalizeTrait = (t) => t.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' ')
function distinctTraits(traits) {
  ensure(new Set(traits.map(normalizeTrait)).size === traits.length, 'Duplicate visual requirement')
}

export function checkCandidate(task, file) {
  const { width, height } = file.sourcePixels
  const { size, ratio, mode, format } = task.request
  if (size)
    ensure(
      width === size.width && height === size.height && format === file.format,
      'Unexpected provider dimensions or format',
    )
  const [a, b] = ratio.split(':').map(Number)
  if (mode !== 'manual')
    ensure(Math.abs(((width / height) * b) / a - 1) <= 0.02, 'Wrong image ratio')
  return task.placements.map((p) => {
    if (p.revisionChecks?.kind)
      ensure(
        file.contentHash !== p.revisionChecks.beforeHash,
        'A semantic revision requires a different image',
      )
    if (p.callout)
      ensure(
        file.source?.kind === task.request.sourcePolicy &&
          p.callout.contentHash === file.contentHash,
        'Unverified callout source',
      )
    if (p.crop) ensure(p.crop.contentHash === file.contentHash, 'Stale crop measurements')
    const geometry = measure(p, file.sourcePixels)
    p = withQuietZone(p, geometry.fit)
    return { ...p, ...geometry, placementHash: hash([file.contentHash, p, geometry]) }
  })
}

// Advisory only. Reuse the same capacity, direction and geometry checks as planning.
// Never write suggestions into a task, its request fingerprint or a selected layout.
export function directScenes({ plan, content }, tasks) {
  const pages = storyboard(content, tasks)
  const source = new Map(
    plan.items.flatMap((item) => item.placements.map((p) => [p.placementId, p])),
  )
  for (const t of tasks) {
    const [w, h] = t.request.ratio.split(':').map(Number)
    const scale = Math.floor(8192 / Math.max(w, h))
    const pixels = t.candidate?.sourcePixels ??
      t.request.size ?? { width: w * scale, height: h * scale }
    const direction =
      t.request.sourcePolicy === 'generate' && t.placements.map(facing).find(Boolean)
    for (const current of t.placements) {
      const page = pages[current.index]
      const slot = page.placements.find((p) => p.id === current.placementId)
      const options = placementOptions(
        plan,
        content,
        kits[plan.deckkit],
        source.get(slot.id),
        new Set(),
      )
      slot.options = options
        .flatMap((p) => {
          if (direction && facing(p) && facing(p) !== direction) return []
          if (page.placements.length > 1 && p.layoutId !== current.layoutId) return []
          try {
            const { fit, cropped, empty } = measure(p, pixels)
            withQuietZone(p, fit)
            return [
              {
                layout: p.layoutId,
                fit: p.fitPolicy,
                cropped,
                empty,
                facing: ['left', 'neutral', 'right'][facing(p) + 1],
                measured: !!t.candidate,
              },
            ]
          } catch {
            return []
          }
        })
        .sort((a, b) => a.cropped + a.empty - (b.cropped + b.empty))
    }
  }
  return pages
}
