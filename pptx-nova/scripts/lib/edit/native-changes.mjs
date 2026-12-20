import {
  displayUnitName,
  nativeDisplayUnits,
  readDisplayUnits,
} from '../pptx/native-chart-readback.mjs'

export function normalizeNativeChange(change) {
  if (!/^chart\.valueAxes\[\d+\]\.displayUnits\.unit$/.test(change.field)) return change
  const unit = (v) => (v === null ? null : displayUnitName(v))
  return { ...change, before: unit(change.before), after: unit(change.after) }
}

// xdoc diff v1 embeds JSON strings, including all chart data in one field.
// Project only presentation semantics. Editing series values must remain possible.
const scalar = (value) =>
  value === null || ['string', 'boolean'].includes(typeof value) || Number.isFinite(value)
const native = (field) => /^(?:chart$|connector\.|groupConnectors$)/.test(field)

export function validateNativeChanges(target) {
  const list = target.expected?.nativeChanges
  if (list === undefined) return
  if (
    target.kind === 'slide' ||
    target.kind === 'document-fonts' ||
    target.expected.alreadyCompliant ||
    !Array.isArray(list) ||
    !list.length
  )
    throw Error('nativeChanges requires an editable object and a nonempty list')
  const fields = new Set()
  for (const change of list) {
    const { field, before, after } = change ?? {}
    if (
      typeof field !== 'string' ||
      !/^(?:chart\.|connector\.|groupConnectors\[)/.test(field) ||
      fields.has(field) ||
      !scalar(before) ||
      !scalar(after) ||
      before === after ||
      Object.keys(change).length !== 3
    )
      throw Error('Invalid or duplicate nativeChanges field for ' + target.id)
    fields.add(field)
    const normalized = normalizeNativeChange(change)
    if (normalized.before === normalized.after) throw Error('Unchanged native display unit')
  }
}

function project(field, raw) {
  const facts = new Map()
  if (raw === undefined || raw === null) return facts
  if (field === 'connector.kind' || field === 'connector.preset') {
    if (typeof raw !== 'string' || !raw) throw Error('Missing connector kind or preset')
    return facts.set(field, raw)
  }
  const value = typeof raw === 'string' ? JSON.parse(raw) : raw
  const object = (item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw Error('Invalid ' + field + ' evidence')
  }
  function pick(prefix, item, keys) {
    if (item === undefined) return
    object(item)
    for (const key of keys)
      if (Object.hasOwn(item, key)) {
        if (!scalar(item[key])) throw Error('Invalid ' + prefix + '.' + key)
        facts.set(prefix + '.' + key, item[key])
      }
  }
  function end(prefix, item) {
    if (item === undefined) return
    if (prefix.endsWith('End')) {
      if (!item?.type) throw Error('Missing arrow type')
      pick(prefix, item, ['type', 'width', 'length'])
    } else {
      if (
        (item?.shapeId === undefined) !== (item?.site === undefined) ||
        (item?.shapeId === undefined && (item?.xEmu === undefined || item?.yEmu === undefined))
      )
        throw Error('Missing connector endpoint evidence')
      pick(prefix, item, ['shapeId', 'site'])
    }
  }
  if (field === 'groupConnectors') {
    if (!Array.isArray(value)) throw Error('Invalid group connector list')
    for (const item of value) {
      const key = 'groupConnectors[' + item.id + ']'
      if (!Number.isInteger(item.id) || facts.has(key + '.id'))
        throw Error('Ambiguous connector id')
      pick(key, item, ['id', 'parentId'])
      object(item.connector)
      pick(key, item.connector, ['kind', 'preset'])
      for (const side of ['begin', 'end', 'headEnd', 'tailEnd'])
        end(key + '.' + side, item.connector[side])
    }
  } else if (field === 'chart') {
    if (!value?.kind || (!Array.isArray(value.axes) && !Array.isArray(value.plots)))
      throw Error('Missing native chart axis or plot evidence')
    pick('chart', value, ['kind', 'variant', 'title'])
    pick('chart.legend', value.legend, ['position', 'overlay'])
    let valueIndex = 0
    for (const [i, axis] of (value.axes ?? []).entries()) {
      pick('chart.axes[' + i + ']', axis, [
        'kind',
        'id',
        'crossAxisId',
        'position',
        'deleted',
        'orientation',
        'title',
        'min',
        'max',
        'majorUnit',
        'minorUnit',
        'logBase',
        'tickLabelPosition',
        'numberFormat',
        'numberFormatLinked',
      ])
      const units = nativeDisplayUnits(axis)
      if (units)
        pick('chart.valueAxes[' + valueIndex + '].displayUnits', units, ['unit', 'showLabel'])
      if (axis.kind === 'value') valueIndex++
    }
    const labels = [
      'deleted',
      'position',
      'numberFormat',
      'numberFormatLinked',
      'showValue',
      'showPercent',
      'showSeriesName',
      'showCategoryName',
      'showLegendKey',
      'showBubbleSize',
    ]
    for (const [i, plot] of (value.plots ?? []).entries()) {
      const key = 'chart.plots[' + i + ']'
      pick(key, plot, ['element', 'direction', 'grouping'])
      pick(key + '.dataLabels', plot.dataLabels, labels)
      for (const [j, series] of (plot.series ?? []).entries())
        pick(key + '.series[' + j + '].dataLabels', series.dataLabels, labels)
      for (const [j, id] of (plot.axisIds ?? []).entries()) {
        if (!Number.isInteger(id)) throw Error('Invalid chart axis id')
        facts.set(key + '.axisIds[' + j + ']', id)
      }
    }
  } else if (/^connector\.(?:begin|end|headEnd|tailEnd)$/.test(field)) end(field, value)
  else throw Error('Unknown connector field ' + field)
  return facts
}

export function displayUnitDiff(source, candidate) {
  let baseline, target
  return (slide, shape) => {
    if (shape.baseline?.shapeType !== 'chart' || shape.target?.shapeType !== 'chart') return []
    baseline ??= readDisplayUnits(source)
    target ??= readDisplayUnits(candidate)
    const a = baseline.get(slide + ':' + shape.baseline.id)
    const b = target.get(slide + ':' + shape.target.id)
    if (!a || !b) throw Error('Missing native chart identity')
    const result = []
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      for (const key of ['unit', 'showLabel']) {
        const before = a[i]?.[key] ?? null
        const after = b[i]?.[key] ?? null
        if (before !== after)
          result.push({ field: 'chart.valueAxes[' + i + '].displayUnits.' + key, before, after })
      }
    }
    return result
  }
}

export function protectedChanges(shape, fallbackUnits) {
  const items = (shape.changes ?? []).filter((change) => native(change.field))
  const missing = shape.changedFields?.find(
    (field) => native(field) && !items.some((c) => c.field === field),
  )
  if (missing) throw Error('Missing full field evidence for ' + missing)
  const changes = []
  let nativeUnits = false
  const endpoints = {}
  for (const { field, before, after, reliability } of items) {
    if (
      shape.reliability !== 'reliable' ||
      shape.conclusion === 'unchanged' ||
      reliability !== 'reliable' ||
      (before === undefined && after === undefined)
    )
      throw Error('Incomplete native evidence for ' + field)
    const a = project(field, before)
    const b = project(field, after)
    if (field === 'connector.begin' || field === 'connector.end') {
      const point = (raw) => {
        const value = typeof raw === 'string' ? JSON.parse(raw) : raw
        if (value?.xEmu !== undefined && value?.yEmu !== undefined)
          return value.xEmu + ',' + value.yEmu
      }
      endpoints[field.slice('connector.'.length)] = [point(before), point(after)]
    }
    for (const key of new Set([...a.keys(), ...b.keys()])) {
      if (key.startsWith('chart.valueAxes[')) nativeUnits = true
      if (a.get(key) !== b.get(key))
        changes.push({ field: key, before: a.get(key) ?? null, after: b.get(key) ?? null })
    }
  }
  // A complete swap can reverse a free arrow without changing its line style.
  const { begin, end } = endpoints
  if (begin?.[0] && end?.[0] && begin[0] !== end[0] && begin[0] === end[1] && begin[1] === end[0])
    changes.push({
      field: 'connector.direction',
      before: begin[0] + ' -> ' + end[0],
      after: begin[1] + ' -> ' + end[1],
    })
  if (!nativeUnits && fallbackUnits) changes.push(...fallbackUnits())
  return changes
}
