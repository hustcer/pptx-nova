export function attachTextFreeContrast(manifest) {
  const candidate = manifest.artifacts.filter((a) => a.subjectId === 'candidate')
  const image = candidate.find((a) => a.mimeType === 'image/png')
  const id = 'rendered-contrast'
  manifest.provenance = [
    { id: 'render', stage: 'pdf-render' },
    { id: 'raster', stage: 'pdfium-raster', parameters: { dpi: 144 } },
    {
      id: 'contrast',
      stage: id,
      relation: 'candidate-only',
      parameters: {
        mode: 'standard',
        dpi: 144,
        pdfArtifactId: candidate.find((a) => a.mimeType === 'application/pdf').id,
        normalThreshold: 4.5,
        largeThreshold: 3,
        largeTextPt: 18,
        measuredObjects: 0,
        high: 0,
        medium: 0,
        low: 0,
        gaps: 0,
      },
    },
  ]
  manifest.checks.splice(-1, 0, {
    id,
    required: true,
    outcome: 'skipped',
    reason: 'No text to audit on the selected slides.',
    evidenceIds: [],
    findingIds: [],
  })
  manifest.checks.find((c) => c.id === 'pdfium-raster').evidenceIds = ['page']
  manifest.evidence = [
    {
      id: 'page',
      subjectId: 'candidate',
      slide: image.slide,
      checkId: 'pdfium-raster',
      class: 'raster-artifact',
      provenanceIds: ['raster'],
      metrics: { valid: true, expectedSlide: image.slide, byteLength: image.byteLength },
    },
  ]
}
