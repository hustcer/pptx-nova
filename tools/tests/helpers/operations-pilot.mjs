// Development brief only. Production DeckKits contain no copy or fallback facts from this task.
import { readFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createDeck, DESIGN } from '../../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { requestEvidence } from '../../../pptx-nova/scripts/lib/create/request-evidence.mjs'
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
    keys: [...keys],
    requests: series(task.source.requests),
    success,
    statements: structuredClone(task.statements),
  }
}

export function operationsPlan(input, { technical = false, paired = true } = {}) {
  const evidence = requestEvidence(input)
  const { rows, claims } = evidence
  const first = rows[0],
    last = rows.at(-1)
  if (!isDeepStrictEqual(input.keys, task.source.keys))
    throw Error('Pilot requires the frozen quarters')
  const change = claims.find((c) => c.kind === 'computed')
  if (!change || change.from !== first.key || change.to !== last.key)
    throw Error('Expected first to last comparison')
  const direction = { increase: '增加', decrease: '减少', unchanged: '持平' }[change.direction]
  const source = '合成数据   /   同一模拟年度，各季度均以当季全部请求为分母'
  const chart = (name, unit, values) => ({
    kind: 'column',
    caption: name + '  /  ' + unit,
    data: {
      categories: rows.map((r) => r.key),
      series: [{ name, values }],
    },
  })
  const volumes = chart(
    '请求量',
    '千次',
    rows.map((r) => r.requests / 1000),
  )
  const percent = (r) => Number((r.success * 100).toFixed(7))
  const rates = { ...chart('成功率', '%', rows.map(percent)), kind: 'line', yScale: { max: 100 } }
  const failures = chart(
    '估算失败请求',
    '次',
    rows.map((r) => r.estimatedFailures),
  )
  const slides = [],
    outline = [],
    dependencies = []
  function page(type, layoutId, data, purpose, proof, refs) {
    slides.push({ type, layoutId, data })
    outline.push({
      type,
      title: data.title,
      purpose,
      layoutIntent: proof,
      rhythm: slides.length === 1 ? 'anchor' : data.specimen ? 'dense' : 'breathing',
      proofObject: { kind: proof, proves: data.body ?? data.subtitle ?? data.quote ?? data.cta },
    })
    for (const [suffix, inputs] of Object.entries(refs)) {
      const slide = slides.length - 1
      dependencies.push({ slide, name: 'S' + slide + '_' + suffix, inputs })
    }
  }
  page(
    'cartesianCoverSlide',
    'wide',
    {
      label: '运营复盘   /   Q1 — Q4     ·     合成数据',
      title: technical ? '成功率的分母' : '流量与失败次数',
      subtitle: technical ? '如何从季度请求总量和成功率估算失败次数？' : claims[0].text,
    },
    '提出首尾季度的比较问题',
    '开场提问',
    {},
  )
  const volume = () =>
    page(
      'cartesianAnalyticalSlide',
      'wide',
      {
        label: '请求规模',
        title: '先看请求量的变化',
        source,
        body:
          '从 ' +
          first.requests +
          ' 次到 ' +
          last.requests +
          ' 次。这里统计请求，同一用户可能发起多次请求。',
        specimen: { kind: 'charts', charts: [volumes] },
      },
      '每季处理多少请求？',
      '依次读四个季度的柱高',
      { Body: ['requests'], ExhibitChart0: ['requests'] },
    )
  const rate = () =>
    page(
      'cartesianAnalyticalSlide',
      'rail',
      {
        label: '成功率',
        title: '成功率没有告诉我们失败次数',
        source,
        body:
          'Q1 为 ' +
          percent(first) +
          '%，Q4 为 ' +
          percent(last) +
          '%。估算失败次数时，还要看当季的请求总量。',
        specimen: { kind: 'charts', charts: [rates] },
      },
      '成功率的分母是什么？',
      '先读分母说明，再对照百分比',
      { Body: ['success'], ExhibitChart0: ['success'] },
    )
  if (technical) {
    rate()
    volume()
  } else {
    volume()
    rate()
  }
  const result = '估算失败次数' + direction
  page(
    paired ? 'cartesianComparisonSlide' : 'cartesianAnalyticalSlide',
    'wide',
    {
      label: '首尾对照',
      title: result,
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
      source,
      specimen: { kind: 'charts', charts: paired ? [volumes, failures] : [failures] },
    },
    '失败请求次数也上升了吗？',
    paired ? '同序双图，各读各的纵轴' : '先读主图，再核对请求量',
    {
      Title: ['requests', 'success'],
      Body: ['requests', 'success'],
      ...(paired
        ? { ExhibitChart0: ['requests'], ExhibitChart1: ['requests', 'success'] }
        : { ExhibitChart0: ['requests', 'success'] }),
    },
  )
  page(
    'cartesianStatementSlide',
    'reading',
    {
      quote: '估算失败次数\n= 请求总量 ×（1 − 成功率）',
      attribution: '成功率可能经过舍入，估算值需与原始日志核对',
    },
    '如何复算结果？',
    '可编辑公式文本与估算限制',
    {},
  )
  page(
    'cartesianClosingSlide',
    'centered',
    {
      label: '回到原始日志',
      title: result,
      cta: technical ? '核对季度分母、舍入精度与实际失败记录' : '下一步核对日志中的实际失败记录',
      contact: '请求次数不能代替受影响人数，也不能证明改动的因果效果',
    },
    '还需要确认哪些事实？',
    '先读结论，再读限制',
    { Title: ['requests', 'success'] },
  )
  const content = { meta: { deckkit: 'cartesian', designScope: 'complete' }, slides }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: slides[0].data.subtitle,
    artDirection: {
      mode: 'read',
      audience: technical ? '技术人员' : task.audience,
      idea: '按同一季度顺序对照规模、比率与次数',
      restraint: '仅比较合成数据，不推断因果',
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    slides: outline,
    assumptions: [task.precisionNote, '静态阅读对照实验，固定文案以外的动效变量。'],
  }
  const { patch } = createDeck(content)
  const bindings = dependencies.map((binding) => {
    const expected = readBinding(patch, binding)
    if (expected === undefined) throw Error('Missing or ambiguous object: ' + binding.name)
    return { ...binding, expected: structuredClone(expected) }
  })
  return { content, lock, evidence, bindings, patch }
}

// Only the Cartesian pilot's generated chart and plain-text writes are in scope.
// The standard runner separately checks the actual PPTX against its final patch.
function readBinding(patch, { slide, name }) {
  const writes = patch.ops.filter(
    (op) =>
      op.slide === slide &&
      ((op.op === 'add-chart' && op.name === name) ||
        (op.op === 'set-text-frame' && op.shape?.name === name && op.text !== undefined)),
  )
  return writes.length === 1 ? (writes[0].data ?? writes[0].text) : undefined
}

export function operationsDrift(plan, patch) {
  return plan.bindings
    .filter((binding) => !isDeepStrictEqual(readBinding(patch, binding), binding.expected))
    .map((b) => b.name)
}
