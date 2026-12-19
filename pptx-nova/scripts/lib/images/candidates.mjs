import { generationHash, descendants, guardCascade } from './dependencies.mjs'
export { generationHash }
import { ensure, hash } from './common.mjs'

// Queue rows are independent attempts at the same logical task. Only one row
// per task may flow into the storyboard or the delivery manifest.
export function groups(tasks) {
  const byId = new Map()
  for (const t of tasks) {
    if (!byId.has(t.id)) byId.set(t.id, [])
    byId.get(t.id).push(t)
  }
  return [...byId.values()]
}

export function representative(group) {
  const selected = group.filter((t) => t.status === 'selected')
  ensure(selected.length <= 1, 'Multiple selections for one task')
  return selected[0] ?? group.find((t) => t.status === 'approved') ?? group[0]
}

export function chosen(tasks) {
  return groups(tasks).map(representative)
}

export function assertLocks(state, tasks) {
  const placements = new Map()
  for (const group of groups(tasks)) {
    const selected = representative(group)
    const allowed = selected.status === 'selected' ? [selected] : group
    for (const p of selected.placements)
      placements.set(
        p.placementId,
        allowed.map((t) => t.candidate?.contentHash),
      )
  }
  for (const lock of state.locks ?? [])
    ensure(
      placements.get(lock.placement)?.includes(lock.contentHash),
      'Locked image conflict: ' + lock.placement,
    )
}

export function changeLock(state, id, lock) {
  const t = state.tasks.find((t) => t.id === id && (!lock || t.status === 'selected'))
  ensure(t, 'Select a task before locking')
  const ids = new Set(t.placements.map((p) => p.placementId))
  state.locks = (state.locks ?? []).filter((l) => !ids.has(l.placement))
  if (lock)
    for (const placement of ids)
      state.locks.push({ placement, contentHash: t.candidate.contentHash })
}

export function selectCandidate(state, t, cascade = false) {
  ensure(
    t &&
      !t.waitingFor &&
      ['approved', 'selected'].includes(t.status) &&
      t.review?.decision === 'approved',
    'Candidate not approved',
  )
  if (t.status === 'selected') return
  ensure(
    state.tasks.every(
      (other) =>
        other.id !== t.id || ['selected', 'approved', 'blocked', 'rejected'].includes(other.status),
    ),
    'Resolve and review all candidates before selection',
  )
  const variants = state.tasks.filter((other) => other.id === t.id)
  const current = variants.find((other) => other.status === 'selected')
  const previous = variants.find((other) => other.previousSelection)
  const priorHash = current?.candidate.contentHash ?? previous?.previousSelection
  if (t.anchor && priorHash && priorHash !== t.candidate.contentHash)
    guardCascade(state, descendants(state.tasks, t.id), cascade)
  if (previous) delete previous.previousSelection
  if (current) current.status = 'approved'
  t.status = 'selected'
  assertLocks(state, state.tasks)
  if (state.bound) state.out = null
  state.bound = null
}

// A review covers individual placements. Splitting off a placement can narrow
// its coverage, but never introduce an unreviewed crop or a different file.
export function carryReview(task, previous) {
  const review = previous.review
  if (!review || task.priority !== previous.priority || task.purpose !== previous.purpose) return
  const placements = task.actual.map((p) => p.placementHash)
  if (!placements.every((p) => review.placements.includes(p))) return
  ensure(
    review.taskId === task.id &&
      review.contentHash === task.candidate.contentHash &&
      review.candidateId === hash([generationHash(task), review.contentHash, review.placements]) &&
      hash(review.placements) === hash(previous.actual.map((p) => p.placementHash)) &&
      review.decision === (previous.status === 'selected' ? 'approved' : previous.status),
    'Invalid previous review',
  )
  task.review = { ...review, placements, candidateId: task.candidateId }
  task.status = previous.status
}

// A narrower placement list can remove derived prompt clauses. The retained
// bytes still belong to the original request, never to a new cache entry.

export function retainOrigins(state, tasks, original, revised, placement, allowed) {
  const source = original.items.find((i) => i.placements.some((p) => p.placementId === placement))
  const remaining = revised.items.find((i) => i.id === source?.id)
  const style = (plan) => ({ ...plan, items: undefined })
  // Reuse the selected bytes when only the framing changes, even when that
  // changes a directional prompt. Never credit those bytes to the new prompt.
  const withoutFraming = (item) => ({
    ...item,
    placements: item.placements.map((p) =>
      allowed.includes(p.placementId)
        ? {
            ...p,
            layoutId: undefined,
            crop: undefined,
            fitPolicy: undefined,
            composition: undefined,
          }
        : p,
    ),
  })
  const sameStyle = hash(style(original)) === hash(style(revised))
  const reframe = new Set(
    original.items
      .filter((item) => {
        const next = revised.items.find((i) => i.id === item.id)
        return sameStyle && next && hash(withoutFraming(item)) === hash(withoutFraming(next))
      })
      .map((item) => item.id),
  )
  const split =
    source?.placements.length > 1 &&
    remaining &&
    sameStyle &&
    hash(remaining) ===
      hash({ ...source, placements: source.placements.filter((p) => p.placementId !== placement) })
  for (const t of tasks) {
    const previous = state.tasks.find(
      (o) => o.id === t.id && o.request.variant === t.request.variant,
    )
    if (!previous) continue
    if (previous.requestHash === t.requestHash) {
      if (previous.originalRequestHash) t.originalRequestHash = previous.originalRequestHash
      if (previous.referenceInputs) t.referenceInputs = previous.referenceInputs
    } else if (
      ((split && t.id === source.id) || reframe.has(t.id)) &&
      hash(t.references ?? []) === hash(previous.references ?? []) &&
      (previous.candidate || previous.status === 'blocked') &&
      hash({ ...previous.request, prompt: t.request.prompt }) === hash(t.request)
    ) {
      t.originalRequestHash = generationHash(previous)
      if (previous.referenceInputs) t.referenceInputs = previous.referenceInputs
    }
  }
}

export function placementChanges(before, after) {
  function describe(tasks) {
    const map = new Map()
    for (const t of tasks)
      for (const p of t.placements) {
        if (!map.has(p.placementId)) map.set(p.placementId, [])
        map.get(p.placementId).push([t.id, generationHash(t), t.purpose, t.priority, t.anchor, p])
      }
    return map
  }
  const old = describe(before),
    next = describe(after)
  ensure(
    hash([...old.keys()].sort()) === hash([...next.keys()].sort()),
    'Edit must preserve placements',
  )
  return [...next.keys()].filter((id) => hash(old.get(id)) !== hash(next.get(id)))
}
