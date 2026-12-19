import { ensure, fields, hash, required } from './common.mjs'

export function sceneTraits(scene) {
  return [
    ...scene.landmarks.map((t) => 'Landmark: ' + t),
    ...scene.relations.map((t) => 'Relation: ' + t),
    ...(scene.lighting ?? []).map((t) => 'Lighting: ' + t),
  ]
}

// Check the replacement against its own previous original, including on
// the first appearance where recurring() has no earlier page to compare.
export function protectedTraits(row) {
  return [
    ...(row.subjects ?? []).flatMap((s) => s.invariants.map((t) => 'Subject ' + s.id + ': ' + t)),
    ...(row.scene ? sceneTraits(row.scene) : []),
  ]
}

// Build links from bound placements in slide order. A reference follows the
// actual generation edge, even when its source appears later in the deck.
export function continuityLinks(pages) {
  const links = []
  const sources = new Map(),
    history = new Map()
  const point = (slide, { placementId, contentHash }) => ({ slide, placementId, contentHash })
  for (const { slide, rows } of pages)
    for (const row of rows)
      if (!sources.has(row.taskId)) sources.set(row.taskId, { row, source: point(slide, row) })

  for (const { slide, rows } of pages) {
    const updates = new Map()
    for (const row of rows) {
      const target = point(slide, row)
      function add(kind, id, role, against, traits, allowedChanges = []) {
        links.push({
          kind,
          id,
          role,
          target,
          against,
          allowedChanges: [...allowedChanges],
          checks: traits.map((trait) => ({ trait, result: null, observation: '' })),
        })
      }
      function recurring(kind, id, role, traits, allowedChanges) {
        const key = kind + '/' + id
        const prior = history.get(key)
        if (prior) add(kind, id, role, prior, traits, allowedChanges)
        // Hold the first appearance fixed to catch gradual drift. Don't let
        // another slot on this slide displace the preceding page.
        const first = prior?.[0] ?? updates.get(key)?.[0]
        updates.set(key, first ? [first, target] : [target])
      }
      for (const s of row.subjects ?? [])
        recurring('subject', s.id, 'subject', s.invariants, s.allowedChanges)
      if (row.continuityGroup)
        recurring('group', row.continuityGroup, 'style', ['visual continuity'])
      if (row.scene) {
        const { id, allowedChanges } = row.scene
        recurring('scene', id, 'composition', sceneTraits(row.scene), allowedChanges)
      }
      if (row.revisionChecks) {
        const { beforeHash, change, preserve, kind, allowedChanges, localEdit } = row.revisionChecks
        if (kind)
          ensure(beforeHash !== row.contentHash, 'A semantic revision requires a different image')
        add(
          'revision',
          row.placementId,
          'meaning',
          [{ placementId: row.placementId, contentHash: beforeHash }],
          [
            ...change.map((t) => 'Change: ' + t),
            ...preserve.map((t) => 'Preserve: ' + t),
            ...(kind ? protectedTraits(row) : []),
            ...(localEdit
              ? [
                  ...localEdit.editable.map(
                    (box, i) =>
                      'Verify ' +
                      (localEdit.targets?.[i] ?? 'edit') +
                      ' in [' +
                      box.join(',') +
                      ']',
                  ),
                  ...localEdit.protected.map(
                    (box) => 'Verify fixed detail in [' + box.join(',') + ']',
                  ),
                  'Check all non-target regions against the original',
                ]
              : []),
          ],
          allowedChanges,
        )
      }
      for (const { taskId, contentHash, role } of row.references ?? []) {
        const anchor = sources.get(taskId)
        ensure(anchor && anchor.source.contentHash === contentHash, 'Stale continuity reference')
        const traits =
          role === 'subject'
            ? (row.subjects ?? [])
                .filter((s) => anchor.row.subjects?.some((a) => a.id === s.id))
                .map((s) => s.id)
            : [role]
        ensure(traits.length, 'Missing shared reference subject')
        add('reference', taskId, role, [anchor.source], traits)
      }
    }
    for (const [key, value] of updates) history.set(key, value)
  }
  return links
}

export function assessContinuity(pages, entries, advice) {
  const expected = continuityLinks(pages)
  if (!expected.length && entries === undefined) return []
  ensure(
    Array.isArray(entries) && entries.length === expected.length,
    'Incomplete continuity review',
  )
  const issues = []
  for (const [i, { checks, ...link }] of expected.entries()) {
    const record = entries[i]
    ensure(record && Array.isArray(record.checks), 'Missing continuity checks')
    const { checks: actual, ...provided } = record
    ensure(
      hash(link) === hash(provided) && actual.length === checks.length,
      'Stale continuity comparison',
    )
    for (const [j, { trait }] of checks.entries()) {
      const check = actual[j]
      fields(check, 'trait result observation')
      const { result, observation } = check
      ensure(
        trait === check.trait && ['match', 'drift', 'obscured', 'uncertain'].includes(result),
        'Invalid continuity decision',
      )
      required(observation, 'Continuity observation')
      if (result === 'match') continue
      const code = result === 'obscured' ? 'crop' : link.role
      const { slide, placementId } = link.target
      issues.push({
        slide,
        placementId,
        code,
        severity: 'high',
        disposition: 'repair',
        observation,
        continuity: {
          kind: link.kind,
          id: link.id,
          role: link.role,
          against: link.against,
          trait,
          result,
        },
        suggestion:
          link.kind === 'scene' && code === 'composition'
            ? 'Restore the fixed landmarks, spatial relations and lighting shared with the first and previous views.'
            : link.kind === 'revision' && code === 'meaning'
              ? 'Compare the previous original with the replacement and its slide. Verify the requested change and preserved details separately.'
              : link.kind === 'reference' && code === 'composition'
                ? 'Compare framing and subject position with the selected composition reference.'
                : advice[code],
      })
    }
  }
  return issues
}

export function preservesContinuity(source, original, task, revised) {
  if (
    revised.revisionChecks?.localEdit &&
    (original.shot !== revised.shot || original.viewpoint !== revised.viewpoint)
  )
    return false
  return (
    (!original.continuityGroup || original.continuityGroup === revised.continuityGroup) &&
    (!original.scene || hash([original.scene]) === hash([revised.scene])) &&
    (original.subjects ?? []).every((s) => revised.subjects?.some((r) => hash(r) === hash(s))) &&
    (source.references ?? []).every((ref) =>
      task.references?.some((r) => r.role === ref.role && r.taskId === ref.taskId),
    )
  )
}
