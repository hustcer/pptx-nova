import { existsSync, readFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { createHash } from 'node:crypto'

// Only a trusted, explicitly configured evidence directory is consulted.
// Never discover evidence in an input deck, its directory, or the working directory.
export function openProof(sha256, size) {
  const dir = process.env.PPTX_NOVA_CLEAN_OPEN_DIR
  if (!dir) return
  const path = join(dir, sha256 + '.json')
  if (!existsSync(path)) return
  const bytes = readFileSync(path)
  const r = JSON.parse(bytes)
  if (
    r.schemaVersion === 'pptx-nova-clean-open/v1' &&
    r.status === 'skipped' &&
    r.input?.sha256 === sha256 &&
    !r.observations?.repairSignals?.length &&
    !r.repairObserved &&
    !r.cleanup?.repairDialogDismissed &&
    !r.observations?.openError
  )
    return
  const e = r.environment,
    o = r.observations,
    c = r.cleanup
  if (
    r.schemaVersion !== 'pptx-nova-clean-open/v1' ||
    r.status !== 'pass' ||
    r.repairObserved === true ||
    r.gate?.passed !== true ||
    r.gate.reason !== 'opened-without-repair-dialog' ||
    r.input?.sha256 !== sha256 ||
    r.input.byteLength !== size ||
    r.error !== null ||
    e?.platform !== 'darwin' ||
    e.appName !== 'Microsoft PowerPoint' ||
    e.powerPointAvailable !== true ||
    e.osascriptAvailable !== true ||
    e.uiScriptingAuthorized !== true ||
    (e.openDelayMs !== undefined &&
      (!Number.isSafeInteger(e.openDelayMs) || e.openDelayMs < 8000)) ||
    o?.openedDocument !== true ||
    o.openError !== null ||
    !o.presentationName ||
    o.presentationName !== r.input.name ||
    !Array.isArray(o.repairSignals) ||
    o.repairSignals.length ||
    !Array.isArray(o.windows) ||
    !o.windows.length ||
    o.windows.some((w) => w.modalLike !== false) ||
    !Array.isArray(o.nonRepairDialogs) ||
    o.nonRepairDialogs.length ||
    c?.closeStaged?.ok !== true ||
    c.repairDialogDismissed !== null ||
    c.tmpRemoved !== true ||
    c.lockReleased !== true ||
    !c.stagedPath ||
    basename(c.stagedPath) !== r.input.name ||
    (c.stagedSha256 !== undefined && c.stagedSha256 !== sha256)
  )
    throw Error('Missing, failed or inconsistent live PowerPoint evidence for ' + sha256)
  return { sha256: createHash('sha256').update(bytes).digest('hex'), inputSha256: sha256 }
}

// A successful local observation cannot override broken geometry, XML,
// relationships, arbitrary owner sharing, tool failure or an incomplete scan.
export function reviewableFinding(i) {
  switch (i.ruleId) {
    case 'xdoc/part-truth/owner-identity':
      return (
        i.code === 'part-truth' &&
        i.part === 'ppt/notesMasters/_rels/notesMaster1.xml.rels' &&
        i.message.includes(
          "shares 'ppt/theme/theme1.xml' between 'ppt/slideMasters/slideMaster1.xml' and 'ppt/notesMasters/notesMaster1.xml'",
        )
      )
    case 'sdk/child-order/p:presentation':
      return (
        i.code === 'child-order' &&
        i.part === 'ppt/presentation.xml' &&
        i.message === '<p:presentation> child <p:notesMasterIdLst> must come before <p:sldIdLst>'
      )
    case 'sdk/child-element/a:p/a:pPr':
      return (
        i.code === 'child-cardinality' &&
        i.message === '<a:p> allows at most 1 occurrence(s) of <a:pPr>, found 3'
      )
    case 'sdk/child-element/c:barChart/c:axId':
      return (
        i.code === 'child-cardinality' &&
        i.message === '<c:barChart> allows at most 2 occurrence(s) of <c:axId>, found 3'
      )
    default:
      return false
  }
}
