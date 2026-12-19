import { ensure } from './common.mjs'
import { protectedTraits } from './continuity.mjs'

// Only structured subject IDs and scene membership establish continuity.
// A style group by itself says nothing about identity or object positions.
function links(target, prior) {
  const scene = target.scene?.id
  return prior
    .map((p) => ({
      taskId: p.placementId,
      generated: p.generated,
      subjects: (target.subjects ?? [])
        .filter((s) => p.subjects?.some((o) => s.id === o.id))
        .map((s) => 'subject:' + s.id),
      scene: scene && scene === p.scene?.id ? 'scene:' + scene : null,
      compatible: ['shot', 'viewpoint'].every((k) => !p[k] || !target[k] || p[k] === target[k]),
    }))
    .filter((c) => c.subjects.length || c.scene)
}

// Prefer the earliest shot covering the most as-yet unrepresented subjects.
// One image occupies one slot and has one role, even when both roles apply.
function planLinks(target, candidates, policy, strategy) {
  const needs = [
    ...new Set(candidates.flatMap((c) => [...c.subjects, ...(c.scene ? [c.scene] : [])])),
  ]
  const remaining = new Set(needs)
  const suggestions = []
  const eligible = candidates.filter((c) => c.generated)
  const limit = policy?.allowReferenceUpload ? (policy.maxReferences ?? 0) : 0
  for (const role of ['subject', 'composition']) {
    if (!policy?.roles?.includes(role)) continue
    while (suggestions.length < limit) {
      let best,
        covered = []
      for (const c of eligible) {
        if (suggestions.some((r) => r.taskId === c.taskId)) continue
        const gain = (role === 'subject' ? c.subjects : c.compatible ? [c.scene] : []).filter(
          (id) => remaining.has(id),
        )
        if (gain.length > covered.length) {
          best = c
          covered = gain
        }
      }
      if (!best) break
      suggestions.push({ taskId: best.taskId, role })
      for (const id of covered) remaining.delete(id)
    }
  }
  ensure(
    strategy !== 'require' || suggestions.length,
    'Reference required for ' + target.placementId,
  )
  const applied = strategy !== 'suggest' && suggestions.length > 0
  const uncovered = applied ? [...remaining] : needs
  const reason = !eligible.length
    ? 'no-generated-source'
    : !policy?.allowReferenceUpload
      ? 'upload-disabled'
      : !limit || suggestions.length === limit
        ? 'reference-limit'
        : 'no-compatible-role'
  return {
    strategy,
    status: !suggestions.length
      ? 'text-only'
      : !applied
        ? 'suggested'
        : remaining.size
          ? 'partial'
          : 'planned',
    suggestions,
    uncovered,
    checks: protectedTraits(target),
    ...(uncovered.length
      ? { reason: !applied && suggestions.length ? 'preview-only' : reason }
      : {}),
  }
}

export function directReferences(plan, decisions, route, strategy = 'suggest') {
  const prior = []
  const subjects = new Map(plan.subjects?.map((s) => [s.id, s]))
  const scenes = new Map(plan.scenes?.map((s) => [s.id, s]))
  for (const item of plan.items) {
    const p = item.placements[0]
    const target = {
      ...p,
      generated: item.sourcePolicy === 'generate',
      scene: scenes.get(p.continuityGroup),
      subjects: item.subjectIds?.map((id) => subjects.get(id)),
    }
    ensure(!target.subjects || target.subjects.every(Boolean), 'Invalid subjectIds')
    const candidates = links(target, prior)
    if (target.generated && candidates.length) {
      const advice = planLinks(target, candidates, route.referencePolicy, strategy)
      const page = decisions.pages[plan.slideMap[item.id]]
      page.referencePlan = advice
      if (advice.uncovered.length) page.warnings.push('verify-continuity')
      if (strategy !== 'suggest' && advice.suggestions.length) item.references = advice.suggestions
    }
    prior.push(target)
  }
}
