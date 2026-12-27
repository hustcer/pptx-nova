import { nativeDisplayUnits, readDisplayUnits } from '../pptx/native-chart-readback.mjs'

// Compare the emitted intent with xdoc's final slide-local identities, including Morph renames.
export function nativeOps(patch) {
  return patch.ops.filter(
    (op) =>
      (['add-connector', 'set-connector'].includes(op.op) &&
        (op.begin?.shape || op.end?.shape || op.line?.headEnd || op.line?.tailEnd)) ||
      (op.op === 'set-shape' && (op.line?.headEnd || op.line?.tailEnd)) ||
      (op.op === 'set-chart' && (op.axes?.length || op.dataLabels?.length || op.legend)),
  )
}

function unique(items, predicate) {
  const matches = items?.filter(predicate)
  return matches?.length === 1 ? matches[0] : undefined
}

function chartAxis(chart, axis) {
  const { axes } = chart
  if (axis === 'x' || axis === 'y')
    return unique(
      axes,
      (a) => a.kind === 'value' && a.position === (axis === 'x' ? 'bottom' : 'left'),
    )
  if (chart.kind !== 'combo' || axis !== 'value') return unique(axes, (a) => a.kind === axis)
  // A secondary value axis also points at the category axis. Only the primary
  // axis has a reciprocal link. Never infer that identity from order or side.
  const category = unique(axes, (a) => a.kind === 'category')
  if (axes?.every((a) => a.crossAxisId === undefined))
    return unique(axes, (a) => a.kind === 'value')
  if (!Number.isInteger(category?.crossAxisId) || !Number.isInteger(category.id)) return undefined
  if (!unique(axes, (a) => a.id === category.id)) return undefined
  const primary = unique(axes, (a) => a.id === category.crossAxisId)
  if (primary?.kind !== 'value' || primary.crossAxisId !== category.id) return undefined
  return primary
}

function checkChart(chart, op, check, units) {
  const legend = op.legend
  if (legend) {
    check('chart.legend.position', legend.position, chart.legend?.position)
    check('chart.legend.overlay', legend.includeInLayout, chart.legend?.overlay)
  }
  for (const { axis, scale, ticks, title, displayUnits } of op.axes ?? []) {
    const actual = chartAxis(chart, axis)
    const prefix = 'chart.axes.' + axis + '.'
    check(prefix + 'present', true, Boolean(actual))
    if (actual?.kind === 'value') {
      const native = nativeDisplayUnits(actual)
      const index = chart.axes.filter((a) => a.kind === 'value').indexOf(actual)
      const observed = native ?? units()?.[index]
      if (displayUnits !== undefined || observed) {
        check(
          prefix + 'displayUnits.unit',
          displayUnits?.unit ?? null,
          observed?.unit,
          displayUnits === undefined,
        )
        check(
          prefix + 'displayUnits.showLabel',
          displayUnits ? (displayUnits.showLabel ?? false) : null,
          observed?.showLabel,
          displayUnits === undefined,
        )
      }
    }
    for (const key of ['min', 'max', 'majorUnit', 'minorUnit', 'logBase'])
      check(prefix + key, scale?.[key], actual?.[key])
    if (scale?.reverseOrder !== undefined)
      check(prefix + 'orientation', scale.reverseOrder ? 'maxMin' : 'minMax', actual?.orientation)
    for (const key of ['numberFormat', 'numberFormatLinked'])
      check(prefix + key, ticks?.[key], actual?.[key])
    check(prefix + 'tickLabelPosition', ticks?.labelPosition, actual?.tickLabelPosition)
    check(prefix + 'title', title === null ? null : title?.text, actual?.title)
  }
  for (const label of op.dataLabels ?? []) {
    const { plot = 0, series, point } = label.scope ?? {}
    if (point !== undefined) continue // inspect only discloses plot and series labels
    const host =
      series === undefined
        ? chart.plots?.[plot]
        : chart.plots?.flatMap((p) => p.series ?? [])[series]
    const prefix =
      (series === undefined ? 'chart.plots[' + plot : 'chart.series[' + series) + '].dataLabels.'
    for (const key of [
      'numberFormat',
      'position',
      'showValue',
      'showSeriesName',
      'showCategoryName',
      'showLegendKey',
      'showPercentage',
    ]) {
      const field = key === 'showPercentage' ? 'showPercent' : key
      check(prefix + field, label[key], host?.dataLabels?.[field])
    }
  }
}

function checkConnector(connector, op, resolve, check) {
  check('connector.kind', op.kind, connector.kind)
  for (const end of ['headEnd', 'tailEnd']) {
    const arrow = op.line?.[end]
    for (const key of ['type', 'width', 'length']) {
      const field = 'connector.' + end + '.' + key
      if (key === 'type' && !arrow && op.op === 'add-connector')
        check(field, 'none', connector[end]?.type ?? 'none')
      else check(field, arrow?.[key], connector[end]?.[key])
    }
  }
  for (const side of ['begin', 'end']) {
    const expected = op[side]
    const prefix = 'connector.' + side + '.'
    if (!expected?.shape) {
      if (op.op === 'add-connector') check(prefix + 'shapeId', null, connector[side]?.shapeId)
      for (const key of ['x', 'y']) {
        if (expected?.[key] === undefined) continue
        const [, length, unit] = /^(-?[\d.]+)(emu|in|cm|mm|pt|px)$/.exec(expected[key]) ?? []
        const emu = Math.trunc(
          Number(length) * { emu: 1, in: 914400, cm: 360000, mm: 36000, pt: 12700, px: 9525 }[unit],
        )
        const actual = Number(connector[side]?.[key + 'Emu'])
        check(prefix + key + 'Emu', emu, Math.abs(emu - actual) <= 1 ? emu : actual)
      }
      continue
    }
    const target = resolve(expected.shape)
    check(prefix + 'target', true, Number.isInteger(target?.id))
    check(prefix + 'shapeId', target?.id, connector[side]?.shapeId)
    check(prefix + 'site', expected.site, connector[side]?.site)
  }
}

export function checkNativeReadback(patch, inspect, candidate) {
  // Later styling operations may override individual properties on the same shape.
  const facts = new Map()
  const ops = nativeOps(patch)
  let units
  for (const op of ops) {
    const slide = op.slide
    const shapes = unique(inspect?.slides, (page) => page.index === slide)?.shapes
    const renames = patch.ops
      .slice(patch.ops.indexOf(op))
      .filter(
        (item) => item.slide === slide && item.op === 'set-shape' && item.name && item.shape?.name,
      )
    const resolve = ({ name, id }) => {
      for (const rename of renames) if (rename.shape.name === name) name = rename.name
      return unique(
        shapes,
        (s) =>
          (id !== undefined || name !== undefined) &&
          (id === undefined || s.id === id) &&
          (name === undefined || s.name === name),
      )
    }
    const selector = op.shape ?? { name: op.name }
    const shape = resolve(selector)
    const check = (field, expected, actual, fallback = false) => {
      if (expected === undefined) return
      const key = JSON.stringify([slide, shape?.id ?? selector, field])
      if (fallback && facts.has(key)) return
      facts.set(key, {
        slide,
        name: selector.name ?? selector.id,
        field,
        expected,
        actual: actual ?? null,
      })
    }
    const key = op.op === 'set-chart' ? 'chart' : 'connector'
    check(key + '.present', true, Boolean(shape?.[key]))
    if (!shape?.[key]) continue
    if (key === 'chart')
      checkChart(shape.chart, op, check, () => {
        if (!candidate) return
        units ??= readDisplayUnits(candidate)
        return units.get(slide + ':' + shape.id)
      })
    else checkConnector(shape.connector, op, resolve, check)
  }
  const issues = [...facts.values()].filter((fact) => fact.expected !== fact.actual)
  return { operations: ops.length, fields: facts.size, issues }
}
