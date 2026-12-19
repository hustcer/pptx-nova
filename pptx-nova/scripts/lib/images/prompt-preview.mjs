import { withOriginal } from './dependencies.mjs'
import { mkdirSync } from 'node:fs'
import { ensure, json, regular, save, version } from './common.mjs'
import { prepare } from './providers.mjs'

// Derive field names from the real serializer. Empty stand-ins exercise the
// reference branch without reading an image or acquiring credentials.
function outboundFields(task) {
  const refs = withOriginal(task, task.references ?? [])
  if (task.request.mode !== 'api')
    return ['prompt', 'ratio', 'format', 'background', ...(refs.length ? ['references'] : [])]
  const { body } = prepare(
    task.request,
    '',
    refs.map(() => ({ bytes: Buffer.alloc(0), format: 'png' })),
  )
  if (typeof body !== 'string') return [...new Set(body.keys())]
  const fields = []
  function visit(value, path) {
    if (Array.isArray(value)) for (const entry of value) visit(entry, path + '[]')
    else if (value && typeof value === 'object')
      for (const [key, entry] of Object.entries(value)) visit(entry, path ? path + '.' + key : key)
    else fields.push(path)
  }
  visit(JSON.parse(body), '')
  return [...new Set(fields)]
}

// A private, non-authoritative preview. Reference pixels are only known
// after selection. No file paths, endpoint credentials or review data.
export function prompts(tasks, previous) {
  const rows = tasks
    .filter((t) => t.request.sourcePolicy === 'generate')
    .map((t) => {
      const { mode, type, model, prompt, ratio, size, variant, format, background, quality } =
        t.request
      return {
        id: t.id,
        variant,
        mode,
        type,
        model,
        requestHash: t.requestHash,
        outboundFields: outboundFields(t),
        prompt,
        ratio,
        size,
        format,
        background,
        quality,
        references: withOriginal(t, t.references ?? null)?.map(({ role, taskId, contentHash }) => ({
          role,
          taskId,
          contentHash,
        })),
      }
    })
  const report = { schemaVersion: version('prompts'), tasks: rows }
  if (previous !== undefined) {
    const prior = json(regular(previous))
    ensure(
      prior.schemaVersion === report.schemaVersion && Array.isArray(prior.tasks),
      'Expected previous prompts.json',
    )
    ensure(
      prior.tasks.every(
        (t) =>
          typeof t?.id === 'string' &&
          t.id.trim() &&
          Number.isSafeInteger(t.variant) &&
          t.variant >= 0 &&
          typeof t.prompt === 'string' &&
          typeof t.requestHash === 'string' &&
          /^[0-9a-f]{64}$/.test(t.requestHash),
      ),
      'Invalid prior prompt',
    )
    const key = (t) => JSON.stringify([t.id, t.variant])
    const old = new Map(prior.tasks.map((t) => [key(t), t]))
    ensure(old.size === prior.tasks.length, 'Duplicate prior task')
    report.changes = []
    for (const t of rows) {
      const before = old.get(key(t))
      old.delete(key(t))
      if (!before || before.prompt !== t.prompt || before.requestHash !== t.requestHash)
        report.changes.push({
          id: t.id,
          variant: t.variant,
          status: before ? 'changed' : 'added',
          previousPrompt: before?.prompt,
        })
    }
    for (const { id, variant } of old.values())
      report.changes.push({ id, variant, status: 'removed' })
  }
  return report
}
export function exportPrompts(tasks, out, previous) {
  const report = prompts(tasks, previous)
  mkdirSync(out, { mode: 0o700 })
  save(out, 'prompts.json', report)
  return {
    status: 'preview',
    submissions: 0,
    generatedCandidates: report.tasks.length,
    changes: report.changes?.length,
  }
}
