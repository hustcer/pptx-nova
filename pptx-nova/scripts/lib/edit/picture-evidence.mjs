import { isDeepStrictEqual } from 'node:util'
import { ASSETS_MANIFEST_SCHEMA_VERSION } from '../assets/asset-manifest.mjs'
import { header } from '../images/raster.mjs'
import { contract as validate, ensure, version } from '../images/common.mjs'
import { enforceMediaBudget, mediaTotals } from '../images/media.mjs'

export const pictureEvidence = ['apply', 'assets-manifest']

export function pictureAssets(target, bytes) {
  const { sourceKind, licenseRisk, rightsBasis, afterHash } = target.expected
  if (
    !['user', 'licensed', 'ai'].includes(sourceKind) ||
    licenseRisk !== 'none' ||
    !rightsBasis?.trim()
  )
    throw Error(
      'Require --source-kind user, licensed or ai, --license-risk none and verified rights',
    )
  const { width, height, format } = header(bytes)
  return {
    schemaVersion: ASSETS_MANIFEST_SCHEMA_VERSION,
    assetRoot: '.',
    entries: [
      {
        id: 'replacement',
        kind: 'image',
        status: sourceKind === 'ai' ? 'generated' : 'available',
        source: { kind: sourceKind, licenseNote: rightsBasis },
        licenseRisk,
        path: 'replacement.' + format,
        contentHash: afterHash,
        pptxUse: {
          slotId: 'slide-' + (target.slide + 1) + '-shape-' + target.resolvedIdentity.id,
          sourcePixels: { width, height },
        },
      },
    ],
  }
}

export function verifyPictureDiff(diff, facts, sourceHash, candidateHash) {
  const binding = { algorithm: 'sha256', baseline: sourceHash, target: candidateHash }
  const slide = diff?.slides?.[facts.slide - 1]
  const matches = slide?.shapeChanges?.filter(
    (c) => c.baseline?.id === facts.shapeId || c.target?.id === facts.shapeId,
  )
  const change = matches?.[0]
  const field = change?.changes?.[0]
  ensure(
    diff?.detail === 'full' &&
      diff.status === 'success' &&
      diff.schemaVersion === 'pptx-diff/v1' &&
      isDeepStrictEqual(diff.inputBinding, binding) &&
      diff.summary?.shapeChanged === 1 &&
      diff.summary.byCategory?.media?.changed === 1 &&
      slide?.slide === facts.slide &&
      matches?.length === 1 &&
      change.conclusion === 'changed' &&
      change.reliability === 'reliable' &&
      isDeepStrictEqual(change.changedFields, ['image.mediaSha256']) &&
      change.changes?.length === 1 &&
      field?.field === 'image.mediaSha256' &&
      field.category === 'media' &&
      field.reliability === 'reliable' &&
      field.before === facts.original &&
      field.after === facts.replacement,
    'Expected one reliable image.mediaSha256 change for the approved picture',
  )
  for (const [shape, part, sha, count] of [
    [change.baseline, facts.before, facts.original, facts.beforeReferences],
    [change.target, facts.after, facts.replacement, facts.afterReferences],
  ])
    ensure(
      shape?.id === facts.shapeId &&
        shape.shapeType === 'picture' &&
        shape.image?.mediaPartName === part &&
        shape.image.mediaSha256 === sha &&
        shape.image.mediaReferenceCount === count,
      'Native picture identity or reference count disagrees with package readback',
    )
  // Other users of the old part retain their bytes even when the count drops.
  // Package counts can also include non-picture edges such as a layout reference.
  const pending = new Set(facts.sharedPictures.map(({ slide, shapeId }) => slide + '/' + shapeId))
  for (const page of diff.slides) {
    for (const sibling of page.shapeChanges) {
      if (sibling === change) continue
      const before = sibling.baseline?.image
      const after = sibling.target?.image
      if (before?.mediaPartName !== facts.before && after?.mediaPartName !== facts.before) continue
      ensure(
        sibling.conclusion === 'unchanged' &&
          sibling.reliability === 'reliable' &&
          sibling.baseline.id === sibling.target.id &&
          before?.mediaPartName === facts.before &&
          after?.mediaPartName === facts.before &&
          before.mediaSha256 === facts.original &&
          after.mediaSha256 === facts.original &&
          before.mediaReferenceCount === facts.beforeReferences &&
          after.mediaReferenceCount === facts.remainingReferences,
        'Inconsistent shared picture evidence',
      )
      pending.delete(page.slide + '/' + sibling.baseline.id)
    }
  }
  ensure(!pending.size, 'Missing shared picture evidence in native diff')
}

export function verifyPictureEvidence(
  contract,
  evidence,
  { source, output, facts, candidate, candidateHash },
) {
  const target = contract.targets[0]
  const bytes = output.partBytes(facts.after)
  const { mediaPruning, mediaBudget } = target.expected
  verifyPictureDiff(evidence['semantic-diff'], facts, contract.source.sha256, candidateHash)
  if (!isDeepStrictEqual(evidence['assets-manifest'], pictureAssets(target, bytes)))
    throw Error('Missing or mismatched picture asset provenance')
  for (const key of ['dry-run', 'apply']) {
    const result = evidence[key]
    const op = result?.opResults?.[0]
    const selector = op?.resolvedSelectors?.[0]?.resolved
    ensure(
      isDeepStrictEqual(result?.mediaPruning, mediaPruning ?? undefined) &&
        (!facts.removed || result?.changedParts?.includes(facts.removed)),
      'Inconsistent media pruning evidence in ' + key,
    )
    if (
      result?.schemaVersion !== 'pptx-' + key + '/v1' ||
      result.status !== 'success' ||
      result.input !== contract.source.pptx ||
      (key === 'apply' && result.output !== candidate) ||
      !Array.isArray(result.semanticIssues) ||
      result.semanticIssues.length ||
      result.opResults?.length !== 1 ||
      op.op !== 'set-image' ||
      op.status !== 'success' ||
      op.resolvedSelectors?.length !== 1 ||
      selector?.shapeType !== 'picture' ||
      selector.slide !== target.slide ||
      selector.id !== target.resolvedIdentity.id
    )
      throw Error('Expected one successful set-image with complete ' + key + ' evidence')
  }
  validate('config', { schemaVersion: version('config'), mode: 'manual', mediaBudget })
  const before = mediaTotals(source, contract.source.pptx, mediaBudget)
  const after = mediaTotals(output, candidate, mediaBudget)
  const deltaBytes = after.totalBytes - before.totalBytes
  const savedBytes = mediaPruning?.savedBytes ?? 0
  ensure(
    deltaBytes === (facts.added.includes(facts.after) ? bytes.length : 0) - savedBytes,
    'Media byte delta disagrees with the approved replacement',
  )
  enforceMediaBudget(after)
  return { before, after, deltaBytes, packageDeltaBytes: after.packageBytes - before.packageBytes }
}
