import { isDeepStrictEqual } from 'node:util'
import { createDeck, DESIGN } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { finishDesign } from '../../../assets/deckkits/shared/design-contract.mjs'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { requestEvidence } from './request-evidence.mjs'

export const proofSlide = 3,
  closingSlide = 5
const reviewSlides = [proofSlide + 1, closingSlide + 1]
const requestStyle = 'pptx-nova-request-story/v1#'
export const isRequestStory = (content) => content?.meta?.style?.startsWith?.(requestStyle) === true

export function planRequestStory(
  input,
  { technical = false, paired = true, showDelta = false, trend = false } = {},
) {
  if (typeof trend !== 'boolean' || (trend && !paired)) throw Error('Trend needs paired exhibits')
  if (typeof showDelta !== 'boolean') throw Error('Invalid proof direction')
  if (typeof technical !== 'boolean' || typeof paired !== 'boolean')
    throw Error('Invalid request story options')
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
  const scope = {
    technical,
    paired,
    ...(showDelta ? { showDelta } : {}),
    ...(trend ? { trend } : {}),
  }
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
  const lastPoint = rows.length - 1
  failures.seriesStyles = [
    {
      points: [
        {
          point: lastPoint,
          fill: { type: 'solid', color: DESIGN.colors[change.delta > 0 ? 'specimen1' : 'ink'] },
        },
      ],
    },
  ]
  failures.caption += '   ·   Q4 ' + last.estimatedFailures
  const slides = [],
    outline = [],
    dependencies = []
  function page(type, layoutId, data, purpose, proof, refs) {
    slides.push({ type, layoutId, data })
    outline.push({
      type,
      ...(data.title ? { title: data.title } : {}),
      purpose,
      layoutIntent: proof,
      rhythm: slides.length === 1 ? 'anchor' : data.specimen ? 'dense' : 'breathing',
      proofObject: { kind: proof, proves: data.body ?? data.subtitle ?? data.quote ?? data.cta },
    })
    for (const [suffix, inputs] of Object.entries(refs)) {
      const slide = slides.length - 1
      dependencies.push({
        slide,
        kind: suffix.match(/^ExhibitChart\d+$/) ? 'chart' : 'text',
        name: 'S' + slide + '_' + suffix,
        inputs,
      })
    }
  }
  page(
    'cartesianCoverSlide',
    'wide',
    {
      label: '运营复盘   /   Q1 — Q4     ·     ' + input.sourceLabel,
      title: technical ? '成功率的分母' : '流量与失败次数',
      subtitle: question,
    },
    '提出首尾季度的比较问题',
    '开场提问',
    { Label: ['sourceLabel'] },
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
          'Q1 为 ' +
          first.requests +
          ' 次，Q4 为 ' +
          last.requests +
          ' 次。这里统计请求，同一用户可能发起多次请求。',
        specimen: { kind: 'charts', charts: [volumes] },
      },
      '每季处理多少请求？',
      '依次读四个季度的柱高',
      { Source: ['sourceLabel'], Body: ['requests'], ExhibitChart0: ['requests'] },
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
      { Source: ['sourceLabel'], Body: ['success'], ExhibitChart0: ['success'] },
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
      source,
      specimen: {
        kind: 'charts',
        charts: paired ? [trend ? { ...volumes, kind: 'line' } : volumes, failures] : [failures],
      },
    },
    question,
    paired ? '同序双图，各读各的纵轴' : '先读主图，再核对请求量',
    {
      Source: ['sourceLabel'],
      Title: ['requests', 'success'],
      Body: ['requests', 'success'],
      ['ExhibitChartLabel' + Number(paired)]: ['requests', 'success'],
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
  const content = {
    meta: {
      deckkit: 'cartesian',
      designScope: 'complete',
      style: requestStyle + hash({ input, scope }),
    },
    slides,
  }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: slides[0].data.subtitle,
    artDirection: {
      mode: 'read',
      audience: technical ? '技术人员' : '运营负责人',
      idea: '按同一季度顺序对照规模、比率与次数',
      restraint: '仅比较给定数据，不推断因果',
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    slides: outline,
    assumptions: ['静态阅读版，按各季度全部请求估算失败次数，不能据此推断原因。'],
    requestStory: { input, scope },
  }
  const { patch } = attachRequestNotes(content, createDeck(content))
  dependencies.push(
    { slide: proofSlide, kind: 'notes', name: 'notes', inputs: ['requests', 'success'] },
    { slide: closingSlide, kind: 'notes', name: 'notes', inputs: ['requests', 'success'] },
  )
  const highlight = 'S' + proofSlide + '_ExhibitChart' + Number(paired)
  dependencies.push({
    slide: proofSlide,
    name: highlight,
    kind: 'emphasis',
    inputs: ['requests', 'success'],
  })
  const bindings = dependencies.map((binding) => {
    const expected = readBinding(patch, binding)
    if (expected === undefined) throw Error('Missing or ambiguous object: ' + binding.name)
    return { ...binding, expected: structuredClone(expected) }
  })
  return { content, lock, evidence, bindings, patch }
}

function readBinding(patch, { slide, name, kind }) {
  if (kind === 'notes' || kind === 'emphasis') {
    const ops = patch.ops.filter(
      (op) =>
        op.slide === slide &&
        (kind === 'notes'
          ? op.op === 'set-slide-notes'
          : op.op === 'set-chart' && op.shape?.name === name),
    )
    if (ops.length !== 1) return
    return kind === 'notes' ? ops[0].text : ops[0].series
  }
  const writes = patch.ops.filter(
    (op) =>
      op.slide === slide &&
      ((op.op === 'add-chart' && op.name === name) ||
        (op.op === 'set-text-frame' && op.shape?.name === name && op.text !== undefined)),
  )
  return writes.length === 1 ? (writes[0].data ?? writes[0].text) : undefined
}

export function changedRequestObjects(plan, patch) {
  return plan.bindings
    .filter((binding) => !isDeepStrictEqual(readBinding(patch, binding), binding.expected))
    .map((b) =>
      b.kind === 'notes'
        ? 'S' + b.slide + '_Notes'
        : b.kind === 'emphasis'
          ? b.name + '.emphasis'
          : b.name,
    )
}

// Only this opt-in static story adds notes. Keep the design-plan patch hash current.
export function attachRequestNotes(content, result) {
  if (!isRequestStory(content)) return result
  const { patch, designPlan } = result
  const proof = content.slides[proofSlide].data,
    close = content.slides[closingSlide].data
  const notes = [
    { op: 'set-slide-notes', slide: proofSlide, text: proof.title + '。' + proof.body },
    {
      op: 'set-slide-notes',
      slide: closingSlide,
      text: close.title + '。' + close.cta + '。' + close.contact + '。',
    },
  ]
  return finishDesign(
    DESIGN,
    content,
    { ...patch, ops: [...patch.ops, ...notes] },
    designPlan.layouts,
  )
}

export function checkRequestStory(lock, content, patch, input = lock.requestStory?.input, records) {
  if (!Object.hasOwn(lock, 'requestStory') && !isRequestStory(content) && input === undefined)
    return
  if (!input || !lock.requestStory || !isRequestStory(content))
    throw Error('Missing request source, lock or content marker')
  if (!Array.isArray(patch?.ops)) throw Error('Request story needs a built patch')
  const plan = planRequestStory(input, lock.requestStory.scope)
  const stale = changedRequestObjects(plan, patch)
  if (stale.length)
    throw Error('Stale request evidence: ' + stale.join(', ') + '. Rebuild from source.')
  if (!isDeepStrictEqual(content, plan.content))
    throw Error('Request story content or source changed')
  for (const k of Object.keys(plan.lock)) {
    if (!isDeepStrictEqual(lock[k], plan.lock[k])) throw Error('Request story lock drift: ' + k)
  }
  if (
    records &&
    (!isDeepStrictEqual(records.outline, plan.lock.slides) ||
      !isDeepStrictEqual(records.mapping, { evidence: plan.evidence, bindings: plan.bindings }))
  )
    throw Error('Request outline or evidence mapping changed')
  // JSON roundtrip omits undefined optional fields, as build.mjs does.
  if (!isDeepStrictEqual(patch, JSON.parse(JSON.stringify(plan.patch))))
    throw Error('Request story patch drift')
  return { sourceHash: plan.evidence.sourceHash, bindings: plan.bindings.length }
}

export function requestPrompts(source) {
  const prompts = [
    {
      id: 'request-verbatim',
      slides: [1, ...reviewSlides],
      question:
        'Compare the retained original statement and source label with the computed comparison. Report contradictions and unsupported claims before delivery.',
    },
    {
      id: 'request-action',
      slides: reviewSlides,
      question:
        'Check the estimate, Q4 emphasis and speaker notes. Review the proposed next step and rule out unsupported causal claims.',
    },
  ]
  source.statements.forEach((s, i) => {
    if (s.kind === 'review')
      prompts.push({
        id: 'request-review-' + i,
        slides: reviewSlides,
        question:
          'Review source statements[' +
          i +
          '] against the supplied evidence. Record limitations; do not infer causation.',
      })
  })
  return prompts
}
