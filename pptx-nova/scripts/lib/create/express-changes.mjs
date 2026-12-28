// Comparing PNG bytes is a navigation aid only. Re-review even unchanged pages.
export function renderChanges(before, after) {
  const hashes = (manifest) => {
    const pages = manifest.artifacts.filter(
      (a) => a.subjectId === 'candidate' && a.mimeType === 'image/png',
    )
    const count = manifest.subjects.find((s) => s.id === 'candidate')?.slideCount
    const map = new Map(pages.map((p) => [p.slide, p.sha256]))
    if (
      !count ||
      pages.length !== count ||
      map.size !== count ||
      pages.some(
        (p) =>
          !Number.isInteger(p.slide) ||
          p.slide < 1 ||
          p.slide > count ||
          !/^[a-f0-9]{64}$/.test(p.sha256),
      )
    )
      throw Error('Expected a complete previous Create render for comparison')
    return map
  }
  const prior = hashes(before)
  const current = hashes(after)
  const changed = []
  const neighbors = []
  for (let page = 1; page <= current.size; page++)
    if (prior.get(page) !== current.get(page)) changed.push(page)
  for (const page of changed)
    for (const n of [page - 1, page + 1])
      if (current.has(n) && !changed.includes(n) && !neighbors.includes(n)) neighbors.push(n)
  return {
    previousCount: prior.size,
    changed,
    neighbors,
    previousFindings: (before.findings ?? []).map(({ slide, kind, message }) => ({
      slide,
      kind,
      message,
    })),
  }
}
