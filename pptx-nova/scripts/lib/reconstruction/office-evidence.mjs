import { checkedAsset, limits, requireRecord } from './io.mjs'
import { xmlText } from './plan.mjs'

export function verifyOfficeEvidence(root, entries = [], build) {
  if (!Array.isArray(entries) || entries.length > limits.pages * 2)
    throw new Error('Invalid Office evidence list')
  const opened = new Set()
  const edited = new Set()
  const pageIds = build.pages.map((page) => page.pageId)
  const sha256 = build.candidate.sha256
  for (const entry of entries) {
    requireRecord(entry, ['report', 'editedCopy'], 'Office evidence reference')
    const report = JSON.parse(
      checkedAsset(root, entry.report, limits.jsonBytes).bytes.toString('utf8'),
    )
    const sameCandidate = (report.input?.sha256 ?? report.candidateSha256) === sha256
    if (!sameCandidate) throw new Error('Office evidence belongs to another candidate')
    if (report.repairObserved === true || report.observations?.repairSignals?.length)
      throw new Error('PowerPoint repair was observed for the candidate')
    if (report.schemaVersion === 'pptx-nova-clean-open/v1') {
      if (
        entry.editedCopy ||
        report.status !== 'pass' ||
        report.gate?.passed !== true ||
        report.environment?.platform !== 'darwin' ||
        report.environment?.osascriptAvailable !== true ||
        report.environment?.powerPointAvailable !== true ||
        report.environment?.uiScriptingAuthorized !== true ||
        typeof report.cleanup?.stagedPath !== 'string' ||
        !report.cleanup.stagedPath ||
        report.observations?.openedDocument !== true ||
        !Array.isArray(report.observations.repairSignals)
      )
        throw new Error('Office clean-open evidence did not pass')
      pageIds.forEach((id) => opened.add(id))
    } else if (report.schemaVersion === 'pptx-office-roundtrip/v1') {
      if (
        report.status !== 'passed' ||
        report.application !== 'Microsoft PowerPoint for Mac' ||
        report.slides !== pageIds.length ||
        report.reopenedSlides !== pageIds.length ||
        report.missingEdits?.length ||
        entry.editedCopy?.sha256 !== report.output?.sha256
      )
        throw new Error('Office round-trip evidence did not pass')
      checkedAsset(root, entry.editedCopy, limits.runInputBytes * 2)
      pageIds.forEach((id) => opened.add(id))
      if (Object.values(report.edits ?? {}).some((value) => value === true)) edited.add(pageIds[0])
    } else if (report.schemaVersion === 'reconstruction-office-review/v1') {
      if (
        report.status !== 'passed' ||
        report.repairObserved !== false ||
        report.platform !== 'darwin' ||
        !Array.isArray(report.pages) ||
        !report.pages.length ||
        report.pages.length > pageIds.length
      )
        throw new Error('Documented Office review did not pass')
      xmlText(report.version, 'PowerPoint version')
      if (report.pages.some((page) => page.editedAndReopened === true)) {
        if (!entry.editedCopy || report.editedSha256 !== entry.editedCopy.sha256)
          throw new Error('Documented edit and reopen need the saved PPTX copy')
        checkedAsset(root, entry.editedCopy, limits.runInputBytes * 2)
      }
      const cited = new Set()
      for (const page of report.pages) {
        if (!pageIds.includes(page.pageId) || cited.has(page.pageId) || page.opened !== true)
          throw new Error('Invalid documented Office page coverage')
        xmlText(page.basis, 'Office page review basis')
        cited.add(page.pageId)
        opened.add(page.pageId)
        if (page.editedAndReopened === true) edited.add(page.pageId)
      }
    } else throw new Error('Unsupported Office review evidence')
  }
  for (const page of build.pages) {
    if (
      (page.office?.includes('open') && !opened.has(page.pageId)) ||
      (page.office?.includes('edit-and-reopen') && !edited.has(page.pageId))
    )
      throw new Error(`Required Office evidence is missing for ${page.pageId}`)
  }
  return { opened: [...opened], editedAndReopened: [...edited] }
}
