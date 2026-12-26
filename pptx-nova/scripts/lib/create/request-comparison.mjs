import { isDeepStrictEqual } from 'node:util'
import { requestEvidence } from './request-evidence.mjs'

// One keyed comparison feeds the table, chart series and narrative. Layouts
// choose their own page order, chart types, emphasis and line breaks.
export function requestComparison(input, { technical = false, showDelta = false } = {}) {
  if (!['合成数据', '业务数据'].includes(input?.sourceLabel))
    throw Error('Choose 合成数据 or 业务数据 for sourceLabel')

  const evidence = requestEvidence(input)
  if (evidence.population !== 'all requests in each quarter')
    throw Error('Expected all requests in each quarter as the denominator')
  const { rows, claims } = evidence
  const first = rows[0],
    last = rows.at(-1)
  if (!isDeepStrictEqual(input.keys, ['Q1', 'Q2', 'Q3', 'Q4']))
    throw Error('Request story requires ordered Q1 through Q4')
  if (
    claims[0]?.kind !== 'verbatim' ||
    claims.filter((c) => c.kind === 'verbatim').length !== 1 ||
    claims.filter((c) => c.kind === 'computed').length !== 1
  )
    throw Error('Expected an opening question and one computed comparison')
  const change = claims.find((c) => c.kind === 'computed')
  if (!change || change.from !== first.key || change.to !== last.key)
    throw Error('Expected first to last comparison')
  const direction = { increase: '增加', decrease: '减少', unchanged: '持平' }[change.direction]
  const question = technical
    ? '如何从季度请求总量和成功率估算失败次数？'
    : '从 Q1 到 Q4，估算失败次数如何变化？'
  const source = input.sourceLabel + '   /   分母为各季度全部请求'
  const result = '估算失败次数' + direction
  const percent = (r) => Number((r.success * 100).toFixed(7))
  return {
    evidence,
    delta: change.delta,
    categories: rows.map((r) => r.key),
    series: {
      volume: { name: '请求量', unit: '千次', values: rows.map((r) => r.requests / 1000) },
      rate: { name: '成功率', unit: '%', values: rows.map(percent) },
      failures: { name: '估算失败请求', unit: '次', values: rows.map((r) => r.estimatedFailures) },
    },
    audience: technical ? '技术人员' : '运营负责人',
    source,
    opening: {
      title: technical ? '成功率的分母' : '流量与失败次数',
      subtitle: question,
    },
    volume: {
      title: '先看请求量的变化',
      body:
        'Q1 为 ' +
        first.requests +
        ' 次，Q4 为 ' +
        last.requests +
        ' 次。这里统计请求，同一用户可能发起多次请求。',
    },
    rate: {
      label: '成功率',
      body:
        'Q1 为 ' +
        percent(first) +
        '%，Q4 为 ' +
        percent(last) +
        '%。估算失败次数时，还要看当季的请求总量。',
    },
    proof: {
      label: '首尾对照',
      title:
        showDelta && change.delta !== 0 ? result + ' ' + Math.abs(change.delta) + ' 次' : result,
      body:
        '请求总量从 ' +
        first.requests +
        ' 次变为 ' +
        last.requests +
        ' 次，估算失败次数从 ' +
        first.estimatedFailures +
        ' 次变为 ' +
        last.estimatedFailures +
        ' 次。',
    },
    formula: {
      terms: ['估算失败次数', '= 请求总量 ×（1 − 成功率）'],
      attribution: '成功率可能经过舍入，估算值需与原始日志核对',
    },
    close: {
      label: '回到原始日志',
      title: result,
      cta: technical ? '核对季度分母、舍入精度与实际失败记录' : '下一步核对日志中的实际失败记录',
      contact: '请求次数不能代替受影响人数，也不能证明改动的因果效果',
    },
  }
}
