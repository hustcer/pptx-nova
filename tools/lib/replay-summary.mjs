import { need } from './study-evidence.mjs'

export const replayArms = ['A', 'B', 'C']
const topicCount = 12

// Express here replays authored plans. Wall time excludes writing and actual review.
export function replaySummary(rows) {
  const tasks = new Set(rows.map((r) => r.id))
  need(
    rows.length === topicCount * replayArms.length && tasks.size === topicCount,
    'Expected 12 complete triples',
  )
  for (const { elapsedMs, renders, renderMs } of rows) {
    need(Number.isSafeInteger(elapsedMs) && elapsedMs > 0, 'Invalid elapsed time')
    need(Number.isSafeInteger(renders) && renders > 0, 'Invalid render count')
    need(
      Number.isFinite(renderMs) && renderMs > 0 && renderMs <= elapsedMs + 1,
      'Invalid render time',
    )
  }
  const medianMs = {}
  for (const arm of replayArms) {
    const group = rows.filter((r) => r.arm === arm)
    need(
      group.length === topicCount && new Set(group.map((r) => r.id)).size === topicCount,
      'Missing or duplicate arm',
    )
    const ms = group.map((r) => r.elapsedMs).sort((a, b) => a - b)
    const middle = ms.length / 2
    medianMs[arm] = (ms[middle - 1] + ms[middle]) / 2
  }
  const ratios = { B: medianMs.B / medianMs.A, C: medianMs.C / medianMs.A }
  return {
    builds: rows.length,
    renders: rows.reduce((sum, row) => sum + row.renders, 0),
    pages: rows.reduce((sum, row) => sum + row.pages, 0),
    matchesArchive: rows.filter((r) => r.matchesArchive).length,
    medianMs,
    ratios,
    replayWithinExpressBudget: Math.max(ratios.B, ratios.C) <= 1.5,
    slowest: rows.toSorted((a, b) => b.elapsedMs - a.elapsedMs)[0],
    limits: [
      'Frozen authored candidates only',
      'Timing logs are local measurements outside the ballot seal',
      'No authoring, reader or playback measurements',
    ],
  }
}
