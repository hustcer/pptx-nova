import { canonicalSha256V1 } from '../runtime/canonical-json.mjs'

const nonblank = (value) => typeof value === 'string' && value.trim().length > 0

// Bind the source column and keyed observations separately. Their positions may differ.
function observations(series, keys, unit, period, population) {
  if (series?.unit !== unit) throw Error('Expected unit ' + unit)
  if (series.period !== period || series.population !== population)
    throw Error('Incompatible period or denominator: ' + unit)
  if (
    !nonblank(series.source) ||
    !Number.isInteger(series.decimals) ||
    series.decimals < 0 ||
    series.decimals > 9
  )
    throw Error('Missing source or invalid precision: ' + unit)
  if (!Array.isArray(series.rows)) throw Error('Missing observations: ' + unit)
  const byKey = new Map()
  for (const [index, row] of series.rows.entries()) {
    const { key, value, source } = row
    if (source !== undefined && !nonblank(source)) throw Error('Invalid source override: ' + key)
    if (byKey.has(key) || !keys.includes(key))
      throw Error('Duplicate or unexpected category: ' + key)
    if (
      !Number.isFinite(value) ||
      value < 0 ||
      (unit === 'ratio' && value > 1) ||
      Number(value.toFixed(series.decimals)) !== value
    )
      throw Error('Invalid value or precision: ' + key)
    byKey.set(key, { value, source: source ?? series.source + '/' + index })
  }
  return keys.map((key) => {
    if (!byKey.has(key)) throw Error('Missing category: ' + key)
    return byKey.get(key)
  })
}

export function requestEvidence({ keys, requests, success, statements }) {
  if (
    !Array.isArray(keys) ||
    keys.length < 2 ||
    keys.some((k) => typeof k !== 'string' || !k.trim()) ||
    new Set(keys).size !== keys.length
  )
    throw Error('Expected distinct ordered categories')
  const { period, population } = requests ?? {}
  if (!nonblank(period) || !nonblank(population)) throw Error('Missing period or denominator')
  const volumes = observations(requests, keys, 'thousand_requests', period, population)
  const ratios = observations(success, keys, 'ratio', period, population)
  const rows = keys.map((key, i) => {
    // Count first, then round once. A zero denominator cannot define a success ratio.
    const count = Math.round(volumes[i].value * 1000)
    if (!Number.isSafeInteger(count) || count <= 0 || count / 1000 !== volumes[i].value)
      throw Error('Invalid request count: ' + key)
    const scale = 10 ** success.decimals
    const numerator = BigInt(count) * BigInt(scale - Math.round(ratios[i].value * scale))
    const estimatedFailures = Number((2n * numerator + BigInt(scale)) / (2n * BigInt(scale)))
    return {
      key,
      requests: count,
      success: ratios[i].value,
      estimatedFailures,
      sources: { requests: volumes[i].source, success: ratios[i].source },
    }
  })
  if (!Array.isArray(statements)) throw Error('Missing statements')
  const claims = statements.map((item) => {
    if (['verbatim', 'review'].includes(item.kind) && nonblank(item.text))
      return { kind: item.kind, text: item.text }
    const { kind, metric, from, to } = item
    if (
      kind !== 'computed' ||
      metric !== 'estimatedFailures' ||
      from === to ||
      !keys.includes(from) ||
      !keys.includes(to)
    )
      throw Error('Unsupported claim or comparison')
    const delta = rows[keys.indexOf(to)][metric] - rows[keys.indexOf(from)][metric]
    return {
      kind,
      metric,
      from,
      to,
      delta,
      direction: delta < 0 ? 'decrease' : delta > 0 ? 'increase' : 'unchanged',
    }
  })
  return {
    sourceHash: canonicalSha256V1({ keys, requests, success }),
    period,
    population,
    inputDecimals: { requests: requests.decimals, success: success.decimals },
    rows,
    claims,
  }
}
