// Development brief only. Production DeckKits contain no copy or fallback facts from this task.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { skillPath } from './common.mjs'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
export const task = read(new URL('../fixtures/design-roadmap/operations.json', import.meta.url))

export function operationsSource(revised = false) {
  const { keys, period, population, pointer } = task.source
  const file = task.assets[0]
  const data = pointer
    .slice(1)
    .split('/')
    .reduce((o, k) => o[k], read(skillPath('assets/deckkits/' + file)))
  if (!isDeepStrictEqual(keys, data.categories)) throw Error('Source categories changed')
  const series = ({ name, unit, decimals, values }) => {
    const index = data.series.findIndex((s) => s.name === name)
    if (!isDeepStrictEqual(data.series[index]?.values, values))
      throw Error('Source changed: ' + name)
    const source = file + '#' + pointer + '/series/' + index + '/values'
    return {
      source,
      unit,
      decimals,
      period,
      population,
      rows: keys.map((key, i) => ({ key, value: values[i], source: source + '/' + i })),
    }
  }
  const success = series(task.source.success)
  if (revised) {
    const row = success.rows.find((r) => r.key === task.revision.key)
    row.value = task.revision.success
    row.source = 'operations.json#/revision/success'
  }
  return {
    sourceLabel: '合成数据',
    keys: [...keys],
    requests: series(task.source.requests),
    success,
    statements: structuredClone(task.statements),
  }
}
