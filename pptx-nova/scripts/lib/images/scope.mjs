import { inputHash } from './dependencies.mjs'
import { chosen, generationHash, groups } from './candidates.mjs'
import { ensure, hash } from './common.mjs'

export const scopes = ['placement', 'asset', 'continuity-group', 'subject']

export function scopeIds(plan, scope, target) {
  const ids = plan.items.flatMap((item) =>
    item.placements
      .filter((p) => {
        if (scope === 'placement') return p.placementId === target
        if (scope === 'asset') return item.id === target
        if (scope === 'subject') return item.subjectIds?.includes(target)
        return p.continuityGroup === target
      })
      .map((p) => p.placementId),
  )
  ensure(target && ids.length, 'Expected an existing --' + scope + ' or --only')
  return ids
}

export function editScope(before, after, scope, target) {
  const ids = scopeIds(before, scope, target)
  if (scope === 'subject') {
    const replacement = after.subjects?.find((s) => s.id === target)
    const subjects = before.subjects.map((s) => (s.id === target ? replacement : s))
    ensure(
      replacement && hash({ ...before, subjects }) === hash(after),
      'Subject edit must change only one existing profile',
    )
  } else if (scope !== 'placement') {
    ensure(
      hash([...ids].sort()) === hash(scopeIds(after, scope, target).sort()),
      'Edit must preserve scope membership',
    )
  }
  return ids
}

export function impact(before, after, ledger = []) {
  const cached = new Set(ledger.filter((r) => r.status === 'received').map((r) => r.requestHash))
  const previous = new Map()
  for (const task of chosen(before))
    for (const p of task.actual ?? task.placements) previous.set(p.placementId, { task, p })
  return groups(after).flatMap((group) => {
    const task =
      group.find((t) => t.status === 'selected') ??
      group.find(
        (t) =>
          t.candidate &&
          t.status === 'validated' &&
          t.candidate.contentHash ===
            previous.get(t.placements[0].placementId)?.task.candidate?.contentHash,
      ) ??
      group.find((t) => t.status === 'validated') ??
      group[0]
    return (task.actual ?? task.placements).map((p) => {
      const { task: old, p: prior } = previous.get(p.placementId)
      const same = task.candidate && task.candidate.contentHash === old.candidate?.contentHash
      const reframed =
        same &&
        hash([p.fit, p.frame, p.layoutId]) !== hash([prior.fit, prior.frame, prior.layoutId])
      let action = 'review'
      if (task.waitingFor) action = 'waiting-reference'
      else if (!task.candidate)
        action = cached.has(inputHash(task))
          ? 'cache-hit'
          : task.request.mode === 'manual'
            ? 'import'
            : 'generate'
      else if (reframed) action = 'reframe'
      else if (task.status === 'selected') action = 'reuse'
      return {
        placementId: p.placementId,
        slide: p.index + 1,
        action,
        task: task.id,
        layout: p.layoutId,
        previousLayout: prior.layoutId,
        ppi: p.ppi,
        cropped: p.cropped,
        reviewRequired: !!task.waitingFor || task.status !== 'selected',
        requestChanged: generationHash(old) !== generationHash(task),
        waitingFor: task.waitingFor,
      }
    })
  })
}
