// Rectangle and text-box sites are top, left, bottom, right. Shape bindings
// survive edits. Direction follows the business order, not the drawing order.
const CONNECTOR_KINDS = new Set(['straight', 'elbow', 'curve'])

export function directedLink(
  slide,
  name,
  from,
  to,
  color,
  { vertical = false, hypothesis = false, handoff = false, kind = 'straight' } = {},
) {
  if (!CONNECTOR_KINDS.has(kind)) throw Error('Unsupported connector kind: ' + kind)
  return {
    op: 'add-connector',
    slide,
    name,
    kind,
    begin: { shape: { name: from }, site: vertical ? 2 : 3 },
    end: { shape: { name: to }, site: vertical ? 0 : 1 },
    line: {
      color,
      width: handoff ? '1.4pt' : '2pt',
      ...(hypothesis ? { dash: 'dash' } : {}),
      headEnd: { type: 'none' },
      tailEnd: { type: hypothesis ? 'stealth' : 'triangle', width: 'large' },
    },
  }
}
