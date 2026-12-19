import { ensure, fields, required, hash } from './common.mjs'
import { coverage, focalCenter } from './framing.mjs'
import { measure } from './geometry.mjs'
import { photoOptions, withQuietZone } from './storyboard.mjs'
import { facing } from './prompt.mjs'

const kinds = ['subject', 'person', 'face', 'product', 'hand', 'part', 'text']
export function sceneForm(ctx, targets) {
  const entries = targets.map(({ t, p }) => ({
    candidateId: t.candidateId,
    contentHash: t.candidate.contentHash,
    placementId: p.placementId,
    placementHash: p.placementHash,
    reviewer: '',
    observation: '',
    decision: 'pending',
    regions: [],
    varyLayout: false,
    varyFit: false,
  }))
  // Include pending siblings, current selections and locks. The plan hash alone
  // does not change when a candidate is approved or a lock is added.
  return {
    schemaVersion: 'pptx-nova-image-scenes/v1',
    snapshot: hash([
      ctx.state.snapshot,
      ctx.state.locks,
      ctx.state.tasks.map((t) => [t.id, t.candidateId, t.status, t.waitingFor]),
      entries,
    ]),
    entries,
  }
}

export function readScenes(form, input) {
  fields(input, 'schemaVersion snapshot entries')
  ensure(
    input.schemaVersion === form.schemaVersion &&
      input.snapshot === form.snapshot &&
      Array.isArray(input.entries) &&
      input.entries.length === form.entries.length,
    'Stale or incomplete scene review',
  )
  const key = (e) => hash([e.candidateId, e.contentHash, e.placementId, e.placementHash])
  const byId = new Map(
    input.entries.map((e) => {
      fields(e, Object.keys(form.entries[0]).join(' '))
      return [key(e), e]
    }),
  )
  return form.entries.map((entry) => {
    const e = byId.get(key(entry))
    ensure(e, 'Stale or duplicate scene')
    ensure(
      ['vision', 'human'].includes(e.reviewer) && ['confirmed', 'skip'].includes(e.decision),
      'Review every scene',
    )
    required(e.observation, 'Scene observation')
    ensure(
      typeof e.varyLayout === 'boolean' &&
        typeof e.varyFit === 'boolean' &&
        Array.isArray(e.regions),
      'Invalid scene options',
    )
    if (e.decision === 'skip') {
      ensure(!e.regions.length && !e.varyLayout && !e.varyFit, 'Cannot direct a skipped scene')
      return e
    }
    ensure(e.regions.length >= 1 && e.regions.length <= 32, 'Expected 1–32 semantic regions')
    for (const region of e.regions) {
      fields(region, 'kind label rect')
      ensure(kinds.includes(region.kind), 'Invalid semantic kind')
      required(region.label, 'Region label')
    }
    return e
  })
}

// Sample both edges of the legal interval as well as the balanced center.
// A title plate can hide a subject in the centered window.
function crops(option, regions, contentHash) {
  if (option.fitPolicy === 'contain') return [undefined]
  const crop = option.crop
  const protectedRegions = [
    ...new Map(
      [...(crop?.protectedRegions ?? []), ...regions].map((r) => [r.join(','), r]),
    ).values(),
  ]
  const points = crop?.focalPoint
    ? [crop.focalPoint]
    : [
        focalCenter(regions),
        ...(option.scrim
          ? [
              [0, 0],
              [1, 1],
            ]
          : []),
      ]
  return points.map((focalPoint) => ({
    ...crop,
    contentHash,
    mode: 'subject-safe',
    protectedRegions,
    focalPoint,
  }))
}

function describe(p, regions) {
  const { fit, cropped, empty, layoutId, fitPolicy, ppi, frame, quietZone } = p
  const checks = coverage(regions, fit.crop, quietZone)
  const { left = 0, right = 0, top = 0, bottom = 0 } = fit.crop ?? {}
  const [u, v] = focalCenter(regions)
  const x = fit.x + (fit.w * (u - left)) / (1 - left - right)
  const y = fit.y + (fit.h * (v - top)) / (1 - top - bottom)
  const area = (fit.w * fit.h) / (13.333 * 7.5)
  return {
    layoutId,
    fitPolicy,
    frame,
    fit,
    ppi,
    cropped,
    empty,
    quietZone,
    scrim: p.scrim,
    coverage: checks,
    center: [x / 13.333, y / 7.5],
    area,
    side: x < 5.33 ? 'left' : x > 8 ? 'right' : 'center',
    dark: !!p.scrim || ['hero-wide', 'chapter-scene'].includes(layoutId),
  }
}

export function compareScene(ctx, { t, p }, entry) {
  const regions = entry.regions.map((r) => r.rect)
  const locked = ctx.state.locks?.some((l) => l.placement === p.placementId) ?? false
  const row = {
    ...entry,
    task: t.id,
    slide: p.index + 1,
    status: t.status,
    locked,
    options: [],
    excluded: [],
    before: [],
  }
  if (entry.decision === 'skip') return row
  const current = describe(p, regions)
  row.before = current.coverage
  const item = ctx.inputs.plan.items.find((i) => i.id === t.id)
  const source = item.placements.find((q) => q.placementId === p.placementId)
  const options = photoOptions(
    ctx.inputs.content.slides[p.index],
    {
      ...source,
      layoutId: entry.varyLayout ? 'auto' : p.layoutId,
      fitPolicy: entry.varyFit ? undefined : p.fitPolicy,
    },
    p.index,
    ctx.inputs.content,
    true,
  ).filter(
    (q) =>
      q.layoutId !== 'cutout-stage' ||
      p.layoutId === 'cutout-stage' ||
      item.background === 'transparent',
  )
  const direction = t.request.sourcePolicy === 'generate' && t.placements.map(facing).find(Boolean)
  const seen = new Set()
  function add(q, keep) {
    const summary = describe(q, regions)
    ensure(
      summary.coverage.every((b) => b.passed),
      'Clipped subject or title overlap',
    )
    const key = hash([q.layoutId, q.fitPolicy, q.fit])
    if (seen.has(key)) return
    seen.add(key)
    row.options.push({ ...summary, keep, crop: q.crop })
  }
  if (row.before.every((b) => b.passed)) add(p, true)
  if (locked && t.status !== 'selected') {
    row.options = []
    row.fixedReason = 'Locked to another candidate'
    return row
  }
  if (locked || p.callout || p.echoOf || t.status === 'rejected') {
    row.fixedReason = locked
      ? 'Locked'
      : p.callout
        ? 'Check leader and label manually'
        : p.echoOf
          ? 'Intentional echo'
          : 'Rejected candidate'
    if (t.status === 'rejected') row.options = []
    return row
  }
  for (const option of options) {
    const { layoutId, fitPolicy } = option
    const exclude = (reason) => row.excluded.push({ layoutId, fitPolicy, reason })
    if (direction && facing(option) && direction !== facing(option)) {
      exclude('Conflicting facing')
      continue
    }
    let reason
    for (const crop of crops(option, regions, entry.contentHash)) {
      try {
        const next = { ...option, crop }
        const geometry = measure(next, t.candidate.sourcePixels)
        add({ ...withQuietZone(next, geometry.fit), ...geometry }, false)
        reason = undefined
        break
      } catch (error) {
        reason = error.message
      }
    }
    if (reason) exclude(reason)
  }
  return row
}
