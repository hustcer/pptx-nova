export function frame(subjectId = 'candidate', m = {}, identity = {}) {
  const layout = {
    unit: 'pt',
    lineCount: 1,
    wordWrap: true,
    fontScale: 1,
    availableWidth: 90,
    availableHeight: 40,
    width: 70,
    height: 20,
    left: 0,
    right: 70,
    overflowLeft: 0,
    overflowRight: 0,
    remainingHeight: 20,
    ...m,
  }
  const overflowY = Math.max(0, -layout.remainingHeight)
  return {
    id: subjectId + '-frame',
    subjectId,
    slide: 1,
    checkId: 'pdf-final-layout',
    class: 'rendered-frame-fit',
    relation: 'same-render-pass',
    metrics: {
      shapeId: '7',
      shapeName: 'Title',
      elementKey: 0,
      columns: 1,
      fits: overflowY <= 0.5,
      overflowY,
      textMeasurement: layout,
      ...identity,
    },
  }
}

export function font(subjectId = 'candidate', change = {}) {
  return {
    id: subjectId + '-font',
    subjectId,
    slide: 1,
    checkId: 'font-resolution',
    class: 'rendered-font-use',
    relation: 'same-render-pass',
    metrics: {
      shapeId: '7',
      shapeName: 'Title',
      elementKey: 0,
      renderedFont: {
        requested: 'Inter',
        resolved: 'Inter',
        status: 'matched',
        estimated: false,
        segmentCount: 1,
        ...change,
      },
    },
  }
}

export function attachText(manifest, ...rows) {
  manifest.evidence = rows
  for (const check of manifest.checks) {
    const ids = rows.filter((r) => r.checkId === check.id).map((r) => r.id)
    if (ids.length) Object.assign(check, { evidenceIds: ids, outcome: 'pass' })
  }
  return manifest
}
