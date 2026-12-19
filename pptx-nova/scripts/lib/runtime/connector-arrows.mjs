// The operation name and version are also present on pre-arrow builds.
// Follow the operation's own line reference, never a sibling's shared defs.
export const connectorOps = ['add-connector', 'set-connector', 'set-shape']
export function connectorArrows(schema) {
  const full = schema?.commands?.pptx?.patchSchema?.jsonSchema
  const variants = full?.properties?.ops?.items?.oneOf
  const ops = Array.isArray(variants)
    ? variants.map((jsonSchema) => ({ op: jsonSchema?.properties?.op?.const, jsonSchema }))
    : schema?.operations
  const result = {}
  for (const name of connectorOps) {
    const matches = Array.isArray(ops) ? ops.filter((o) => o?.op === name) : []
    if (matches.length !== 1) continue
    const root = matches[0].jsonSchema
    const defs = root?.$defs ?? full?.$defs
    function resolve(node) {
      const seen = new Set()
      while (node?.$ref) {
        const key = node.$ref
        if (typeof key !== 'string' || !key.startsWith('#/$defs/') || seen.has(key)) return
        seen.add(key)
        node = defs?.[key.slice(8)]
      }
      return node
    }
    const line = resolve(root?.properties?.line)?.properties
    const ends = {}
    for (const key of ['headEnd', 'tailEnd']) {
      const props = resolve(line?.[key])?.properties
      const types = resolve(props?.type)?.enum
      const widths = resolve(props?.width)?.enum
      const lengths = resolve(props?.length)?.enum
      if (
        [types, widths, lengths].every(
          (a) => Array.isArray(a) && a.length && a.every((v) => typeof v === 'string'),
        )
      )
        ends[key] = { types, widths, lengths }
    }
    if (ends.headEnd && ends.tailEnd && line.color && line.width) result[name] = ends
  }
  return result
}
