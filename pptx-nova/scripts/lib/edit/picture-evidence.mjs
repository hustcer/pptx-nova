import { isDeepStrictEqual } from 'node:util'
import { ASSETS_MANIFEST_SCHEMA_VERSION } from '../assets/asset-manifest.mjs'
import { header } from '../images/raster.mjs'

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

export function verifyPictureEvidence(contract, evidence, bytes, candidate) {
  const target = contract.targets[0]
  if (!isDeepStrictEqual(evidence['assets-manifest'], pictureAssets(target, bytes)))
    throw Error('Missing or mismatched picture asset provenance')
  for (const key of ['dry-run', 'apply']) {
    const result = evidence[key]
    const op = result?.opResults?.[0]
    const selector = op?.resolvedSelectors?.[0]?.resolved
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
}
