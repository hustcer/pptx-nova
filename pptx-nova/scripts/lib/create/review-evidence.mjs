import { createHash } from 'node:crypto'
import { isDeepStrictEqual as equal } from 'node:util'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { createOps } from '../../../assets/deckkits/shared/core-primitives.kit.mjs'
import { directedLink } from './directed-links.mjs'

const roles = {
  evaluation: ['sample', 'replay', 'verify', 'decide'],
  coordination: ['split', 'dispatch', 'verify', 'merge'],
  operations: ['receive', 'execute', 'verify', 'deliver'],
  causal: ['cause', 'mechanism', 'effect', 'impact'],
}
const need = (ok, message) => {
  if (!ok) throw Error(message)
}
const text = (s) => typeof s === 'string' && s.trim().length > 0
const compact = (s) => s.replace(/\s/g, '')
const substantive = (s) => text(s) && [...compact(s)].length >= 6
const distinct = (items) => items.every(text) && new Set(items.map(compact)).size === items.length
function pageText(ops, page) {
  const visible = new Map()
  for (const op of ops) {
    if (op.slide !== page - 1) continue
    if (['add-text-box', 'add-shape'].includes(op.op) && text(op.name)) {
      need(!visible.has(op.name), 'Ambiguous object name on page ' + page)
      visible.set(op.name, '')
    }
    if (op.op === 'set-text-frame' && typeof op.text === 'string' && visible.has(op.shape?.name))
      visible.set(op.shape.name, op.text)
  }
  return [...visible.values()]
}
const fits = (s, limit) =>
  text(s) &&
  !/[\r\n]/.test(s) &&
  [...s].reduce((n, c) => n + (c.codePointAt(0) > 127 ? 1 : 0.62), 0) <= limit
// Integer percent labels must never round a failing value up to the gate.
const rate = (n) => Number.isInteger(n) && n >= 0 && n <= 100
const digest = (s) => createHash('sha256').update(s).digest('hex')
const prefix = 'review.'
const node = (i) => prefix + 'step.' + (i + 1)

// Non-blocking diagnostics apply to ordinary Create patches, too. Only the
// opt-in proof contract below requires a particular layout and task grammar.
export function reviewRisks(ops) {
  const issues = []
  for (const op of ops) {
    if (!op) continue
    const page = op.slide + 1
    if (
      op.op === 'add-chart' &&
      op.data?.series?.length > 1 &&
      ['column', 'line', 'bar'].includes(op.kind)
    ) {
      const styles = ops.filter(
        (o) =>
          o?.op === 'set-chart' && o.slide === op.slide && op.name && o.shape?.name === op.name,
      )
      const size = (font) =>
        typeof font?.size === 'string' &&
        /^\d+(\.\d+)?pt$/.test(font.size) &&
        parseFloat(font.size) >= 12
      const axes = styles.flatMap((s) => (Array.isArray(s.axes) ? s.axes : []))
      const gaps = ['category', 'value'].filter(
        (axis) => !size(axes.findLast((a) => a?.axis === axis && a.ticks?.font)?.ticks.font),
      )
      if (!size(styles.findLast((s) => s.legend)?.legend?.font)) gaps.push('legend')
      if (gaps.length)
        issues.push({
          code: 'chart-reading-size',
          message:
            'Slide ' +
            page +
            ' ' +
            (op.name ?? op.kind) +
            ': verify ' +
            gaps.join(', ') +
            ' in the rendered chart. Prefer explicit 12pt or larger type.',
        })
    }
    if (
      ((op.op === 'add-shape' &&
        ['right-arrow', 'left-arrow', 'down-arrow', 'up-arrow'].includes(op.kind)) ||
        (op.op === 'add-connector' && (!op.begin?.shape || !op.end?.shape))) &&
      !issues.some((x) => x.page === page)
    ) {
      issues.push({
        page,
        code: 'flow-loose-arrow',
        message:
          'Slide ' +
          page +
          ': for a process, prefer connectors bound to both nodes. Keep standalone arrows for decoration.',
      })
    }
  }
  return issues
}

function sourceIndex(source) {
  const sections = new Map()
  let current, fence
  for (const line of source.split(/\r?\n/)) {
    const marker = line.match(/^ {0,3}(`{3,}|~{3,})/)
    if (marker) {
      if (!fence) {
        fence = marker[1]
        // An excerpt cannot span an omitted code block.
        sections.get(current)?.push([])
      } else if (marker[1].startsWith(fence) && line.trim() === marker[1]) fence = null
      continue
    }
    if (fence) continue
    const heading = line.match(/^ {0,3}#{1,6}(?:[ \t]+(.*))?$/)
    if (heading) {
      current = (heading[1] ?? '').trim().replace(/\s+#+$/, '')
      sections.set(current, sections.has(current) ? null : [[]])
    } else sections.get(current)?.at(-1).push(line)
  }
  return sections
}
function validate(plan, source, count) {
  need(
    plan?.chart && plan.flow && Array.isArray(plan.flow.steps),
    'Supply reviewPlan with chart and flow steps',
  )
  const { question, kind, citations, chart, flow } = plan
  need(
    text(question) && typeof kind === 'string' && Object.hasOwn(roles, kind),
    'Declare a question and evaluation, coordination, operations or causal intent',
  )
  const valid = (p) => Number.isInteger(p) && p >= 1 && p <= count
  need(
    valid(chart.page) && valid(flow.page) && chart.page !== flow.page,
    'Use distinct existing pages for chart and flow',
  )
  need(
    flow.kind === kind &&
      equal(
        flow.steps.map((s) => s.role),
        roles[kind],
      ),
    'Flow roles must answer the ' + kind + ' question in order',
  )
  need(
    distinct(flow.steps.map((s) => s.title)) &&
      flow.steps.every((s) => fits(s.title, 7) && fits(s.action, 9) && fits(s.output, 9)),
    'Use four distinct short stages with an action and observable output',
  )
  need(typeof flow.y === 'number' && flow.y >= 0 && flow.y <= 5, 'Invalid flow top in inches')
  need(
    text(chart.metric) && fits(chart.metric, 22) && rate(chart.threshold),
    'Expected a percentage metric and an integer threshold in [0,100]',
  )
  need(
    Array.isArray(chart.categories) &&
      chart.categories.length >= 2 &&
      chart.categories.length <= 4 &&
      distinct(chart.categories) &&
      chart.categories.every((s) => fits(s, 7)),
    'Use 2–4 distinct short categories',
  )
  need(
    Array.isArray(chart.series) &&
      chart.series.length === 2 &&
      distinct(chart.series.map((s) => s.name)) &&
      chart.series.every(
        (s) =>
          fits(s.name, 10) &&
          Array.isArray(s.values) &&
          s.values.length === chart.categories.length &&
          s.values.every(rate),
      ),
    'Expected baseline and candidate integer percentage series aligned to categories',
  )
  need(
    Array.isArray(citations) &&
      citations.length >= 3 &&
      new Set(citations.map((c) => c.page)).size >= 3 &&
      distinct(citations.map((c) => c.claim)),
    'Map at least three distinct claims onto three or more pages',
  )
  const index = sourceIndex(source)
  const covered = new Set()
  for (const c of citations) {
    const blocks = index.get(c.heading)
    need(
      valid(c.page) &&
        blocks &&
        substantive(c.anchor) &&
        blocks.some((lines) => lines.join('\n').includes(c.anchor.replace(/\r\n/g, '\n'))),
      'Missing or ambiguous source evidence for page ' + c.page + ' in ' + c.heading,
    )
    need(substantive(c.claim), 'Use a substantive visible claim on page ' + c.page)
    covered.add(c.heading)
  }
  const minimum = plan.minimumSections ?? 3
  need(
    Number.isInteger(minimum) && minimum >= 3 && covered.size >= minimum,
    'Insufficient coverage for the required source sections (minimum ' + minimum + ')',
  )
  need(
    citations.some((c) => c.page === flow.page),
    'Cite the process evidence',
  )
}

function proofOps({ chart, flow, palette = {} }, legacy) {
  const p = createOps()
  const {
    ink = '163448',
    accent = '006B62',
    secondary = '647990',
    tint = 'EDF5F5',
    line = '37998F',
  } = palette
  need(
    [ink, accent, secondary, tint, line].every(
      (color) => typeof color === 'string' && /^[0-9A-F]{6}$/i.test(color),
    ) && accent.toUpperCase() !== secondary.toUpperCase(),
    'Use six-digit HEX colors and distinct series fills',
  )
  const font = { name: 'Arial', eastAsian: 'Microsoft YaHei', color: ink, size: '14pt' }
  const slide = chart.page - 1
  const name = prefix + 'comparison'
  const { categories, series } = chart
  p.ops.push(
    {
      op: 'add-chart',
      slide,
      name,
      kind: 'column',
      variant: 'clustered',
      legend: 'bottom',
      x: '0.68in',
      y: '2.40in',
      w: '7.40in',
      h: '4.06in',
      data: { categories, series: series.map(({ name, values }) => ({ name, values })) },
    },
    {
      op: 'set-chart',
      slide,
      shape: { name },
      legend: { position: 'bottom', includeInLayout: false, font },
      axes: [
        { axis: 'category', ticks: { font, major: 'none', minor: 'none', labelPosition: 'low' } },
        {
          axis: 'value',
          scale: { min: 0, max: 110, majorUnit: 20 },
          ticks: {
            font,
            numberFormat: '0"%"',
            numberFormatLinked: false,
            major: 'none',
            minor: 'none',
          },
        },
      ],
      series: [secondary, accent].map((color, series) => ({
        series,
        fill: { type: 'solid', color },
        invertIfNegative: false,
      })),
      dataLabels: [
        {
          showValue: true,
          position: 'outside-end',
          numberFormat: '0"%"',
          font: { ...font, bold: true },
        },
      ],
    },
  )
  const f = flow.page - 1
  flow.steps.forEach(({ title, action, output }, i) => {
    const id = node(i)
    p.box(f, id, 'rectangle', 0.62 + 3.14 * i, flow.y, 2.64, 2.4, tint)
    p.setText(f, id, ['0' + (i + 1), title, action, output].join('\n'))
    for (const [j, size] of [15, 18, 15, 15].entries()) {
      p.runFont(
        f,
        id,
        { ...font, size: size + 'pt', bold: j < 2, color: j === 0 ? accent : ink },
        j,
      )
      p.ops.push({
        op: 'set-paragraph',
        slide: f,
        shape: { name: id },
        paragraph: j,
        format: { alignment: 'center', spaceAfter: j === 1 ? '9pt' : '4pt' },
      })
    }
    p.ops.push({
      op: 'set-text-frame',
      slide: f,
      shape: { name: id },
      frame: {
        verticalAnchor: 'middle',
        marginLeft: '0.04in',
        marginRight: '0.04in',
        autofit: { mode: 'none' },
      },
    })
  })
  // Pre-arrow locks must replay their original operations byte for byte.
  for (let i = 0; i < 3; i++) {
    const id = prefix + 'link.' + (i + 1)
    if (!legacy) {
      p.ops.push(
        directedLink(f, id, node(i), node(i + 1), line, { hypothesis: flow.kind === 'causal' }),
      )
      continue
    }
    p.ops.push({
      op: 'add-connector',
      slide: f,
      name: id,
      kind: 'straight',
      begin: { shape: { name: node(i) }, site: 3 },
      end: { shape: { name: node(i + 1) }, site: 1 },
    })
    p.setLine(f, id, line, '2pt')
  }
  return p.ops
}

// Compose into explicitly reserved spaces. Never remove existing chart or flow objects.
export function composeReview(lock, base, source, { legacy = false } = {}) {
  const plan = lock.reviewPlan
  need(
    base.schemaVersion === 'pptx-patch/v1' &&
      Array.isArray(base.ops) &&
      !Object.hasOwn(lock, 'reviewBinding'),
    'Expected an uncomposed Create patch and lock',
  )
  const count = base.ops.filter((o) => o.op === 'add-slide').length
  need(
    count === lock.slides.length && lock.canvas?.format === 'ppt169',
    'Use matching slides and a ppt169 canvas',
  )
  validate(plan, source, count)
  const { chart, flow } = plan
  need(
    lock.objective === plan.question && pageText(base.ops, 1).includes(plan.question),
    'Keep the decision question in the objective and opening',
  )
  const floor = Math.min(...chart.series[1].values)
  const verdict = floor >= chart.threshold ? 'approve' : 'hold'
  need(distinct([chart.approve, chart.hold]), 'Supply two distinct decision texts')
  const tokens = {
    decision: chart[verdict],
    minimum: floor + '%',
    threshold: chart.threshold + '%',
  }
  chart.categories.forEach((_, i) => {
    tokens['baseline.' + i] = chart.series[0].values[i] + '%'
    tokens['candidate.' + i] = chart.series[1].values[i] + '%'
  })
  for (const page of [1, count]) {
    const copy = pageText(base.ops, page)
    need(
      copy.includes('{{decision}}') && copy.some((t) => t.includes('{{minimum}}')),
      'Bind decision and minimum on page ' + page,
    )
  }
  need(
    pageText(base.ops, chart.page).some((t) => t.includes('{{threshold}}')),
    'Bind threshold on chart page',
  )
  const rendered = base.ops.map((o) => {
    need(
      !o.name?.startsWith(prefix) && !o.shape?.name?.startsWith(prefix),
      'Reserved review object name',
    )
    if (
      [chart.page - 1, flow.page - 1].includes(o.slide) &&
      o.op.startsWith('add-') &&
      o.op !== 'add-slide'
    ) {
      const [x, y, w, h] = [o.x, o.y, o.w, o.h].map((s) =>
        typeof s === 'string' && /^\d+(\.\d+)?in$/.test(s) ? parseFloat(s) : NaN,
      )
      const [left, top, right, bottom] =
        o.slide === chart.page - 1 ? [0.68, 2.4, 8.08, 6.46] : [0.62, flow.y, 12.68, flow.y + 2.4]
      need(
        [x, y, w, h].every(Number.isFinite) &&
          (x + w <= left || y + h <= top || x >= right || y >= bottom),
        'Reserve an empty exhibit frame on page ' + (o.slide + 1),
      )
    }
    if (o.op !== 'set-text-frame' || !text(o.text)) return o
    const value = o.text.replace(/\{\{([^{}]+)\}\}/g, (token, key) =>
      Object.hasOwn(tokens, key) ? tokens[key] : token,
    )
    need(!value.includes('{{'), 'Unknown evidence placeholder')
    return { ...o, text: value }
  })
  for (const page of [1, count]) {
    const copy = pageText(rendered, page)
    need(
      copy.includes(tokens.decision) &&
        copy.some((t) => t.includes(tokens.minimum)) &&
        !copy.includes(chart[verdict === 'approve' ? 'hold' : 'approve']),
      'Check decision and minimum on page ' + page,
    )
  }
  const chartCopy = pageText(rendered, chart.page)
  const { trigger, response } = flow.exception ?? {}
  if (flow.kind === 'causal') {
    need(
      !legacy &&
        substantive(flow.hypothesis) &&
        plan.citations.some((c) => c.page === flow.page && c.claim === flow.hypothesis) &&
        pageText(rendered, flow.page).some((t) => t.includes(flow.hypothesis)),
      'Show and cite the causal hypothesis on the flow page',
    )
  } else need(legacy || flow.hypothesis === undefined, 'Only causal flows may declare a hypothesis')
  need(
    distinct([trigger, response]) &&
      pageText(rendered, flow.page).some((t) => {
        const start = t.indexOf(trigger)
        return start >= 0 && t.includes(response, start + trigger.length)
      }),
    'Show the exception trigger followed by the recovery action on the flow page',
  )
  need(
    chartCopy.some((t) => t.includes(chart.metric)) &&
      chartCopy.some((t) => t.includes(tokens.threshold)),
    'Show metric and threshold on chart page',
  )
  for (const { page, claim } of plan.citations)
    need(
      pageText(rendered, page).some((t) => compact(t).includes(compact(claim))),
      'Missing visible source claim on page ' + page,
    )
  const patch = { ...base, ops: [...rendered, ...proofOps(plan, legacy)] }
  const reviewBinding = {
    ...(!legacy ? { links: 'directed/v1' } : {}),
    sourceHash: digest(source),
    baseHash: hash(base),
    planHash: hash(plan),
    patchHash: hash(patch),
    lockHash: hash(lock),
    verdict,
  }
  const result = { ...lock, reviewBinding }
  checkReview(result, patch)
  return { lock: result, patch }
}

export function checkReview(lock, patch) {
  if (!Object.hasOwn(lock, 'reviewPlan') && !Object.hasOwn(lock, 'reviewBinding')) {
    need(
      !Array.isArray(patch?.ops) ||
        !patch.ops.some(
          (o) =>
            o?.op === 'add-chart' &&
            o.name === 'review.comparison' &&
            patch.ops.some((x) => x?.name === node(0)),
        ),
      'Missing review lock',
    )
    return
  }
  const b = lock.reviewBinding,
    plan = lock.reviewPlan
  need(
    b && plan && hash(plan) === b.planHash && patch && hash(patch) === b.patchHash,
    'Recompose review evidence after changing the plan or patch',
  )
  const original = { ...lock }
  delete original.reviewBinding
  need(
    hash(original) === b.lockHash &&
      b.verdict ===
        (Math.min(...plan.chart.series[1].values) >= plan.chart.threshold ? 'approve' : 'hold'),
    'Review lock drift',
  )
  const legacy = b.links === undefined
  need(legacy ? plan.kind !== 'causal' : b.links === 'directed/v1', 'Invalid review link contract')
  const proof = proofOps(plan, legacy)
  need(equal(patch.ops.slice(-proof.length), proof), 'Native evidence drift')
  return {
    kind: plan.kind,
    sections: new Set(plan.citations.map((c) => c.heading)).size,
    claims: plan.citations.length,
    verdict: b.verdict,
  }
}
