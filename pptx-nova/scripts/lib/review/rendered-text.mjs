// Validate the optional same-pass extensions without treating a legacy v1
// manifest, a chart title or a multi-column frame as measured single-column text.
const layoutCheck = 'pdf-final-layout'
const fontCheck = 'font-resolution'
const statuses = new Set([
  'matched',
  'substituted',
  'glyph-fallback',
  'missing-glyph',
  'unverified',
])
const near = (a, b) => Math.abs(a - b) < 0.001
const positive = (n) => Number.isSafeInteger(n) && n > 0
const requireFact = (ok, message) => {
  if (!ok) throw Error('text-fit: ' + message)
}

export function textCapabilities(action, report) {
  const metrics = (report?.oneOf ?? [report]).find((s) => s?.properties?.evidence)?.properties
    .evidence.items?.properties?.metrics?.properties
  const textMeasurement =
    action?.textMeasurement?.checkId === layoutCheck &&
    action.textMeasurement.evidenceClass === 'rendered-frame-fit'
  const renderedFont =
    action?.renderedFont?.checkId === fontCheck &&
    action.renderedFont.evidenceClass === 'rendered-font-use'
  return {
    textMeasurement,
    renderedFont,
    fontWeight:
      renderedFont &&
      ['requestedWeight', 'resolvedWeight'].every((k) => metrics?.renderedFont?.properties?.[k]),
    tableCell:
      textMeasurement &&
      ['row', 'column', 'rowSpan', 'columnSpan'].every((k) => metrics?.tableCell?.properties?.[k]),
  }
}

function checkLayout({ columns, fits, overflowY, textMeasurement: m }) {
  requireFact(
    columns === 1 &&
      typeof fits === 'boolean' &&
      m?.unit === 'pt' &&
      typeof m.wordWrap === 'boolean' &&
      Number.isSafeInteger(m.lineCount) &&
      m.lineCount >= 0 &&
      [
        'availableWidth',
        'availableHeight',
        'width',
        'height',
        'left',
        'right',
        'remainingHeight',
        'overflowLeft',
        'overflowRight',
        'fontScale',
      ].every((k) => Number.isFinite(m[k])) &&
      m.fontScale > 0 &&
      m.width >= 0 &&
      m.height >= 0 &&
      Number.isFinite(overflowY) &&
      overflowY >= 0 &&
      (fits ? overflowY <= 0.5 : overflowY > 0.5) &&
      near(m.width, m.right - m.left) &&
      near(m.remainingHeight, m.availableHeight - m.height) &&
      near(m.overflowLeft, Math.max(0, -m.left)) &&
      near(m.overflowRight, Math.max(0, m.right - m.availableWidth)) &&
      near(overflowY, Math.max(0, -m.remainingHeight)),
    'invalid final frame measurement',
  )
}

function checkFont(f) {
  requireFact(
    statuses.has(f?.status) &&
      typeof f.estimated === 'boolean' &&
      positive(f.segmentCount) &&
      [f.requested, f.resolved].every((n) => typeof n === 'string' && n.length <= 255) &&
      (!['matched', 'substituted'].includes(f.status) || f.resolved.trim()) &&
      (f.status !== 'substituted' || f.requested.trim()),
    'invalid rendered font selection',
  )
  if ('requestedWeight' in f || 'resolvedWeight' in f)
    requireFact(
      [400, 700].includes(f.requestedWeight) &&
        (f.resolvedWeight === null || (positive(f.resolvedWeight) && f.resolvedWeight <= 1000)),
      'invalid rendered font weight',
    )
}

export function textRows(manifest) {
  const rows = manifest.evidence ?? []
  requireFact(Array.isArray(rows), 'invalid evidence list')
  const facts = rows.filter(
    (r) =>
      r?.class === 'rendered-font-use' ||
      r?.class === 'rendered-font-limit' ||
      (r?.metrics &&
        ['textMeasurement', 'renderedFont', 'tableCell'].some((k) => Object.hasOwn(r.metrics, k))),
  )
  const byId = new Map()
  for (const r of rows) byId.set(r?.id, byId.has(r?.id) ? null : r)
  const sets = new Map()
  for (const check of manifest.checks ?? []) {
    if (![layoutCheck, fontCheck].includes(check.id)) continue
    const ids = check.evidenceIds ?? []
    requireFact(Array.isArray(ids), 'invalid evidence IDs')
    const set = new Set(ids)
    requireFact(
      set.size === ids.length && ids.every((id) => byId.get(id)?.checkId === check.id),
      'missing or duplicated text evidence',
    )
    requireFact(!set.size || check.outcome !== 'skipped', 'skipped check reported text evidence')
    sets.set(check.id, set)
  }
  const slides = new Map()
  for (const subject of manifest.subjects ?? []) {
    requireFact(!slides.has(subject.id), 'duplicate subject')
    slides.set(subject.id, new Set(subject.selectedSlides))
  }
  const cells = new Map()
  for (const r of facts) {
    const frame = r.class === 'rendered-frame-fit'
    const limit = r.class === 'rendered-font-limit'
    const m = r.metrics
    requireFact(
      m &&
        typeof m === 'object' &&
        r.checkId === (frame ? layoutCheck : fontCheck) &&
        r.relation === 'same-render-pass' &&
        typeof r.id === 'string' &&
        r.id &&
        sets.get(r.checkId)?.has(r.id) &&
        ['candidate', 'reference'].includes(r.subjectId) &&
        slides.has(r.subjectId) &&
        (limit ? r.slide === null : positive(r.slide) && slides.get(r.subjectId).has(r.slide)),
      'unbound object or slide in ' + r.id,
    )
    if (limit) {
      requireFact(
        m.truncated === true && !m.renderedFont && !m.textMeasurement && !('tableCell' in m),
        'invalid truncation marker',
      )
      continue
    }
    requireFact(
      Number.isSafeInteger(m.elementKey) &&
        [m.shapeId, m.shapeName].every((v) => v === null || typeof v === 'string'),
      'invalid object identity',
    )
    if (frame && !('renderedFont' in m)) checkLayout(m)
    else {
      requireFact(
        r.class === 'rendered-font-use' && !('textMeasurement' in m),
        'unexpected evidence class',
      )
      checkFont(m.renderedFont)
    }
    if ('tableCell' in m) {
      const c = m.tableCell
      requireFact(
        c &&
          ['row', 'column'].every((k) => Number.isSafeInteger(c[k]) && c[k] >= 0) &&
          positive(c.rowSpan) &&
          positive(c.columnSpan) &&
          Number.isSafeInteger(c.row + c.rowSpan) &&
          Number.isSafeInteger(c.column + c.columnSpan),
        'invalid table cell coordinates',
      )
      const key = JSON.stringify([r.subjectId, r.slide, m.shapeId, m.elementKey, c.row, c.column])
      const seen = cells.get(key)
      requireFact(
        !seen ||
          (!(frame && seen.frame) &&
            seen.rowSpan === c.rowSpan &&
            seen.columnSpan === c.columnSpan),
        'duplicate or conflicting table cell evidence',
      )
      cells.set(key, { rowSpan: c.rowSpan, columnSpan: c.columnSpan, frame: frame || seen?.frame })
    }
  }
  return facts
}
