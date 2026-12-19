import { statSync } from 'node:fs'
import { join } from 'node:path'
import { digest, ensure, regular } from './common.mjs'

const MiB = 1024 * 1024

// One entry per physical file. Never discount two different parts with identical bytes.
export function mediaReport(files, policy = {}, packageBytes = null) {
  const warnings = [],
    violations = [],
    seen = new Map()
  let totalBytes = 0,
    duplicateBytes = 0
  for (const file of files) {
    const { name, bytes, contentHash, placements } = file
    totalBytes += bytes
    if (seen.has(contentHash)) {
      duplicateBytes += bytes
      warnings.push({ code: 'duplicate-media', name, original: seen.get(contentHash) })
    } else seen.set(contentHash, name)
    if (bytes > (policy.warnImageBytes ?? 2 * MiB))
      warnings.push({ code: 'large-image', name, bytes })
    if (policy.maxImageBytes && bytes > policy.maxImageBytes)
      violations.push({ code: 'maxImageBytes', name, bytes })
    // A high-density thumbnail is legitimate when the same part also fills a slide.
    if (placements.length && placements.every((p) => p.ppi > (policy.warnPpi ?? 300)))
      warnings.push({
        code: 'excess-resolution',
        name,
        minimumPpi: Math.min(...placements.map((p) => p.ppi)),
      })
  }
  if (totalBytes > (policy.warnTotalMediaBytes ?? 20 * MiB))
    warnings.push({ code: 'large-deck-media', totalBytes })
  if (policy.maxTotalMediaBytes && totalBytes > policy.maxTotalMediaBytes)
    violations.push({ code: 'maxTotalMediaBytes', totalBytes })
  if (policy.maxPackageBytes && packageBytes > policy.maxPackageBytes)
    violations.push({ code: 'maxPackageBytes', packageBytes })
  return { files, totalBytes, duplicateBytes, packageBytes, warnings, violations }
}

export function selectedMedia(root, tasks, policy) {
  const files = new Map()
  let unknown = 0,
    estimatedRawBytes = 0
  for (const t of tasks) {
    if (t.status !== 'selected' || t.waitingFor) {
      if (t.candidate || t.status === 'blocked') continue
      const size = t.request.size
      if (size) estimatedRawBytes += size.width * size.height * 4
      else unknown++
      continue
    }
    const name = t.candidate.contentHash
    ensure(/^[a-f0-9]{64}$/.test(name), 'Invalid selected media')
    if (!files.has(name))
      files.set(name, {
        name,
        contentHash: name,
        bytes: statSync(regular(join(root, name))).size,
        placements: [],
      })
    for (const { placementId, ppi } of t.actual)
      files.get(name).placements.push({ placementId, ppi })
  }
  return { ...mediaReport([...files.values()], policy), estimatedRawBytes, unknown }
}

export function packageMedia(pkg, candidate, rows, binding) {
  const byId = new Map(binding.rows.map((r) => [r.placementId, r.ppi]))
  const files = pkg
    .partNames()
    .filter((n) => n.startsWith('ppt/media/'))
    .map((name) => {
      const bytes = pkg.partBytes(name)
      const placements = rows
        .filter((r) => r.media === name)
        .map(({ placementId }) => ({ placementId, ppi: byId.get(placementId) }))
      return { name, bytes: bytes.length, contentHash: digest(bytes), placements }
    })
  return mediaReport(files, binding.policy?.mediaBudget, statSync(candidate).size)
}

// Count the bytes of each stored part. The dry run cannot predict ZIP compression.
export function mediaTotals(pkg, path, mediaBudget) {
  const { files, ...totals } = packageMedia(pkg, path, [], { rows: [], policy: { mediaBudget } })
  return { parts: files.length, ...totals }
}

export function enforceMediaBudget(totals) {
  const exceeded = [...new Set(totals.violations.map((v) => v.code))]
  ensure(!exceeded.length, 'Media budget exceeded: ' + exceeded.join(', '))
}
