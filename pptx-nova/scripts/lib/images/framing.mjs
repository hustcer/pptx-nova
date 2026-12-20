import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { photoOptions } from './storyboard.mjs'
import { box } from './geometry.mjs'
import { detectSubjects } from './subjects.mjs'
import { bytesOf } from './queue.mjs'
import { ensure, fields, version, hash } from './common.mjs'

function overlap([x, y, w, h], [u, v, a, b]) {
  return (
    Math.max(0, Math.min(x + w, u + a) - Math.max(x, u)) *
    Math.max(0, Math.min(y + h, v + b) - Math.max(y, v))
  )
}

// Boxes refer to the oriented source bytes, never the PowerPoint frame.
export function coverage(regions, crop = {}, quietZone) {
  ensure(
    Array.isArray(regions) && regions.length > 0 && regions.length <= 32,
    'Expected 1–32 protected boxes',
  )
  const { left = 0, top = 0, right = 0, bottom = 0 } = crop ?? {}
  const window = [left, top, 1 - left - right, 1 - top - bottom]
  return regions.map((rect) => {
    ensure(Array.isArray(rect) && rect.length === 4, 'Invalid protected box')
    const [x, y, w, h] = box(rect)
    ensure(w * h > 0 && x + w > x && y + h > y, 'Degenerate protected box')
    const inside =
      x >= left - 1e-12 &&
      y >= top - 1e-12 &&
      x + w <= 1 - right + 1e-12 &&
      y + h <= 1 - bottom + 1e-12
    const occluded = !!quietZone && overlap(rect, quietZone) > 0
    return {
      rect,
      retention: inside ? 1 : Math.min(1, overlap(rect, window) / (w * h)),
      occluded,
      passed: inside && !occluded,
    }
  })
}

function strategies(ctx, p, varyLayout) {
  if (!varyLayout)
    return [
      { layoutId: p.layoutId, fitPolicy: 'cover' },
      ...(p.crop ? [] : [{ layoutId: p.layoutId, fitPolicy: 'contain' }]),
    ]
  const slide = ctx.inputs.content.slides[p.index]
  const source = ctx.inputs.plan.items
    .flatMap((i) => i.placements)
    .find((q) => q.placementId === p.placementId)
  // The content layout, caption capacity, composition and annotation constraints still apply.
  return photoOptions(
    slide,
    { ...source, layoutId: 'auto', fitPolicy: undefined },
    p.index,
    ctx.inputs.content,
  )
    .filter((q) => q.layoutId !== p.layoutId)
    .sort((a, b) => Number(a.fitPolicy !== p.fitPolicy) - Number(b.fitPolicy !== p.fitPolicy))
}

// Prefer balanced margins around the measured subject rather than stopping at
// the first feasible edge. Explicit focal points still take precedence.
export function focalCenter(regions) {
  return [0, 1].map((axis) => {
    const near = Math.min(...regions.map((r) => r[axis]))
    const far = Math.max(...regions.map((r) => r[axis] + r[axis + 2]))
    return (near + far) / 2
  })
}

export function previewPlacement(ctx, preview, { task, placementId, contentHash }, strategy) {
  const plan = structuredClone(ctx.inputs.plan)
  const next = plan.items
    .find((i) => i.id === task)
    ?.placements.find((p) => p.placementId === placementId)
  ensure(next, 'Unknown placement')
  const { layoutId, fitPolicy, crop } = strategy
  Object.assign(next, { layoutId, fitPolicy })
  if (crop) next.crop = crop
  const { tasks, report } = preview(ctx, plan, 'placement', placementId)
  ensure(
    report.changed.length === 1 &&
      report.changed[0] === placementId &&
      !report.submissions &&
      !report.cascade.length,
    'Requires additional work',
  )
  const proposed = tasks
    .find((t) => t.id === task && t.candidate?.contentHash === contentHash)
    ?.actual?.find((p) => p.placementId === placementId)
  ensure(
    proposed && proposed.layoutId === layoutId && proposed.fitPolicy === fitPolicy,
    'Cannot reuse the measured source',
  )
  return { plan, proposed }
}

function proposal(ctx, t, p, regions, preview, varyLayout) {
  const id = p.placementId
  const before = coverage(regions, p.fit.crop, p.quietZone)
  const base = {
    placementId: id,
    candidateId: t.candidateId,
    contentHash: t.candidate.contentHash,
    before,
  }
  if (!varyLayout && before.every((b) => b.passed)) return { ...base, action: 'keep' }
  const blocked = (reason) => ({ ...base, action: 'blocked', reason })
  if (ctx.state.locks?.some((l) => l.placement === id)) return blocked('Locked placement')
  if (ctx.inputs.plan.deckkit !== 'editorial-photo')
    return blocked('Replan the layout for this DeckKit')
  const item = ctx.inputs.plan.items.find((i) => i.id === t.id)
  if (item.candidateCount > 1) return blocked('Review the individual variants before replanning')
  const failures = []
  const original = item.placements.find((q) => q.placementId === id).crop
  for (const { layoutId, fitPolicy } of strategies(ctx, p, varyLayout)) {
    const action = varyLayout ? 'relayout' : fitPolicy === 'cover' ? 'reposition' : 'contain'
    const strategy = { layoutId, fitPolicy }
    if (fitPolicy === 'cover')
      strategy.crop = {
        ...original,
        mode: 'subject-safe',
        focalPoint: original?.focalPoint ?? focalCenter(regions),
        contentHash: base.contentHash,
        protectedRegions: [...(original?.protectedRegions ?? []), ...regions],
      }
    try {
      const { plan, proposed } = previewPlacement(ctx, preview, { task: t.id, ...base }, strategy)
      const after = coverage(regions, proposed.fit.crop, proposed.quietZone)
      ensure(
        after.every((b) => b.passed),
        'Subject still clipped or occluded',
      )
      return { ...base, action, after, proposed, revision: plan }
    } catch (error) {
      failures.push(action + ' · ' + error.message)
    }
  }
  return blocked(failures.join(' / ') || 'No alternate layout within content constraints')
}

export function framingExport(ctx, out, input, preview, detect = false) {
  const schemaVersion = version('framing')
  const targets = ctx.state.tasks.flatMap((t) =>
    t.candidate && !t.waitingFor ? t.actual.map((p) => ({ t, p })) : [],
  )
  const entries = targets.map(({ t, p }) => ({
    candidateId: t.candidateId,
    contentHash: t.candidate.contentHash,
    placementId: p.placementId,
    placementHash: p.placementHash,
    protectedRegions: [],
    varyLayout: false,
  }))
  const write = (name, data) =>
    writeFileSync(join(out, name), JSON.stringify(data, null, 2) + '\n', {
      mode: 0o600,
      flag: 'wx',
    })
  const form = { schemaVersion, snapshot: ctx.state.snapshot, entries }
  const results = new Map()
  const cache = new Map()
  function suggest(key) {
    if (!cache.has(key)) cache.set(key, detectSubjects(bytesOf(ctx.root, key)))
    return cache.get(key)
  }
  if (detect)
    for (const [i, e] of entries.entries()) {
      const suggestion = suggest(e.contentHash)
      Object.assign(e, { suggestion, decision: 'pending', reviewer: '' })
      const { p } = targets[i]
      results.set(p, {
        suggestion,
        before: suggestion.regions.length
          ? coverage(suggestion.regions, p.fit.crop, p.quietZone)
          : [],
      })
    }
  if (input !== undefined) {
    fields(input, 'schemaVersion snapshot entries')
    ensure(
      input.schemaVersion === schemaVersion &&
        input.snapshot === form.snapshot &&
        Array.isArray(input.entries),
      'Stale framing form',
    )
    const seen = new Set()
    for (const entry of input.entries) {
      fields(
        entry,
        'candidateId contentHash placementId placementHash protectedRegions varyLayout suggestion decision reviewer',
      )
      ensure(
        entry.varyLayout === undefined || typeof entry.varyLayout === 'boolean',
        'Invalid layout option',
      )
      const i = entries.findIndex(
        (e) =>
          e.candidateId === entry.candidateId &&
          e.contentHash === entry.contentHash &&
          e.placementId === entry.placementId &&
          e.placementHash === entry.placementHash,
      )
      ensure(i >= 0, 'Stale framing measurement')
      const { t, p } = targets[i]
      ensure(!seen.has(p), 'Duplicate framing measurement')
      seen.add(p)
      ensure(Array.isArray(entry.protectedRegions), 'Expected protected boxes')
      let regions = entry.protectedRegions
      let review
      const { suggestion, decision, reviewer } = entry
      if (suggestion !== undefined || decision !== undefined || reviewer !== undefined) {
        ensure(
          suggestion && hash(suggestion) === hash(suggest(entry.contentHash)),
          'Stale subject suggestion',
        )
        ensure(
          ['human', 'vision'].includes(reviewer) &&
            ['accept', 'adjust', 'reject'].includes(decision),
          'Review each subject suggestion',
        )
        review = { suggestion, decision, reviewer }
        Object.assign(entries[i], review)
        if (decision === 'adjust') ensure(regions.length, 'Supply corrected boxes')
        else {
          ensure(!regions.length, 'Use adjust for manual corrections')
          if (decision === 'reject') {
            ensure(!entry.varyLayout, 'Cannot vary layout on rejection')
            results.set(p, { ...entries[i], before: [], action: 'rejected' })
            continue
          }
          ensure(suggestion.regions.length, 'No detected subject to accept')
          regions = suggestion.regions
        }
      }
      if (!regions.length && !entry.varyLayout) continue
      const result = proposal(ctx, t, p, regions, preview, entry.varyLayout)
      entries[i].varyLayout = !!entry.varyLayout
      entries[i].protectedRegions = entry.protectedRegions
      results.set(p, { ...result, ...review })
    }
    ensure(results.size, 'Supply at least one protected box')
  }
  write('framing.json', form)
  if (input === undefined) return results
  const report = []
  for (const result of results.values()) {
    const { revision, proposed, ...row } = result
    if (revision) {
      row.plan = 'reframe-' + (report.length + 1) + '.json'
      write(row.plan, revision)
      result.plan = row.plan
      row.layoutId = proposed.layoutId
      row.fitPolicy = proposed.fitPolicy
      row.fit = proposed.fit
    }
    report.push(row)
  }
  write('framing-report.json', {
    schemaVersion: version('framing-report'),
    snapshot: form.snapshot,
    entries: report,
  })
  return results
}
