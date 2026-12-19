import { writeFileSync } from 'node:fs'
import { png } from './image-inputs.mjs'
import { writeJson } from './common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { json, version, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
export async function supply(f, r, n) {
  const file = f.file('import.png'),
    receipt = f.file('receipt.json'),
    bytes = r.taskId === 'cover' ? png(2048, 1152, n) : png(1200, 900, n)
  writeFileSync(file, bytes)
  writeJson(receipt, {
    schemaVersion: version('receipt'),
    taskId: r.taskId,
    requestHash: r.requestHash,
    contentHash: digest(bytes),
    source: { kind: 'ai', licenseRisk: 'none', licenseNote: 'Test only' },
  })
  await execute('import', { ...f.resume, file, receipt })
}
export async function approve(f) {
  const form = json(f.file('run/review.json'))
  for (const e of form.entries)
    Object.assign(e, {
      decision: 'approved',
      reviewer: 'human',
      observations: 'Synthetic',
      rightsBasis: 'Test',
      allowReference: true,
      continuity: { subject: 'Test', action: 'Test', style: 'Test' },
    })
  const apply = f.file('checked.json')
  writeJson(apply, form)
  return execute('review', { ...f.resume, apply, 'auto-select': true })
}
