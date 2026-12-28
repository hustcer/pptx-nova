// Find one reading task before choosing the host. Only explicit labels become nodes.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { SKILL_ROOT } from '../runtime/skill-paths.mjs'
import { fitCapability, hasCapabilityFit } from '../deckkits/capability-fit.mjs'
import { validateDiagram } from './diagram-layout.mjs'
import { renderDiagramTrial } from './express-trial.mjs'

const arrow = /→|->/
const exchange =
  /往返|双向|互相|彼此|收发|应答|回复|回传|来回|对话|通话|复诵|[和与跟][^，。]{1,10}说话|\b(?:two-way|round trip|reply|replies|responds?|back and forth|talk (?:to|with)|acknowledgment|acknowledgement)\b/i
const cues = [
  [
    'exception',
    /异常|例外|不符|不一致|不匹配|未通过|退回|拒收|失败|对不上|破损|否则|若.+则|\b(?:unless|otherwise|mismatch|exceptions?|fails?|rejected)\b/i,
  ],
  ['exchange', exchange],
  [
    'transfer',
    /传递|传到|传输|传导|传给|传动|传振|送到|流向|交接|经由|原理|如何运作|怎样工作|从.{1,24}(?:到|经)|\b(?:handoffs?|transfers?|travels?|transmits?|passes through|how .+ works)\b/i,
  ],
]
const alternatives = {
  exchange: 'Compare paired speaker rows. Can you name both senders, recipients and messages?',
  exception: 'Compare a decision table. Can you see the stop condition and next owner?',
  transfer: 'Compare a labelled object. Can you trace each handoff without the body?',
}

function labels(text) {
  const parts = text.split(arrow).map((s) => s.trim())
  if (parts.length < 2 || parts.some((s) => !s))
    throw Error('Use nonempty labels separated by → or ->')
  return parts
}

// Match only a complete, ordered clause. Never turn a noun list into a causal claim.
function explicitPath(brief) {
  for (const part of brief.split(/[。！？；;\n：:，]|[.,](?=\s|$)/)) {
    const text = part.trim()
    if (arrow.test(text)) {
      // Don't include surrounding instructions in the first or last node.
      if (
        /^(?:请(?:用|把|将|画|制作|展示|说明|解释)|帮我|给我|用.+(?:解释|展示)|(?:please|show|explain|illustrate|describe)\b)/i.test(
          text,
        )
      )
        return
      return text
    }
    const via =
      /^从([^，,]{1,16}?)经(?:过|由)?([^，,]{1,16}?)到(?:达)?([^，,]{1,16})$/.exec(text) ??
      /^from (.{1,24}?) via (.{1,24}?) to (.{1,24}?)\.?$/i.exec(text)
    if (via) return via.slice(1).join('→')
  }
}

export function discoverRelation({ brief, trace, branch }) {
  if (!brief?.trim()) throw Error('Supply the request with --brief')
  if (branch !== undefined && trace === undefined) throw Error('Supply --trace with --branch')
  const explicit = trace !== undefined
  const path = explicit ? trace : explicitPath(brief)
  const hasPath = Boolean(path) || arrow.test(brief)
  const cue = cues.find(([, re]) => re.test(brief))
  const relation =
    branch !== undefined ? 'exception' : (cue?.[0] ?? (hasPath ? 'transfer' : undefined))
  const reason = cue?.[1].exec(brief)?.[0]
  const task = { relation, cue: reason, compare: alternatives[relation] }
  if (relation === 'exception' && exchange.test(brief)) task.compare += ' ' + alternatives.exchange
  if (
    /(?:不要|不用|禁止)(?:画)?(?:流程图|图解)|(?:只|仅)用(?:照片|表格|图表)|\b(?:no diagrams?|photos? only|tables? only)\b/i.test(
      brief,
    )
  )
    return { status: 'skip', reason: 'Respect the requested medium.' }
  if (
    !explicit &&
    /同比|环比|查数|查表|销售额|趋势|\b(?:lookup|revenue|trend)\b/i.test(brief) &&
    (brief.match(/\d+(?:\.\d+)?/g) ?? []).length >= 2
  )
    return { status: 'skip', reason: 'Prefer a chart or table for numeric evidence.' }
  // A role description warrants a question, never a fabricated failure or policy.
  if (
    !explicit &&
    !hasPath &&
    !cue &&
    /值班|岗前|一天的工作|\b(?:on duty|daily duties|a day in the life)\b/i.test(brief)
  )
    return {
      status: 'needs-labels',
      reason: 'Is there a verified stop condition or handoff? Otherwise keep the routine overview.',
    }
  if (!explicit && !hasPath && !cue)
    return { status: 'skip', reason: 'No strong relationship cue. Prefer direct evidence.' }
  if (!path && !explicit)
    return {
      ...task,
      status: 'needs-labels',
      reason: 'Use verified steps only. Skip if direct evidence suffices.',
    }
  const steps = labels(path)
  if (steps.every((s) => /^[+-]?[\d,.]+\s*[%％万亿年月日元]*$/.test(s)))
    return { status: 'skip', reason: 'Use a quantitative axis.' }
  const diagram = { kind: 'process', steps }
  if (branch !== undefined) {
    const [from, ...other] = labels(branch)
    if (steps.filter((s) => s === from).length !== 1 || steps.at(-1) === from)
      throw Error('Branch from one unique nonfinal step in --trace')
    diagram.branches = [{ from, steps: other }]
    diagram.emphasis = [other[0]]
  }
  validateDiagram(diagram)
  if (relation === 'exception' && !diagram.branches)
    return {
      ...task,
      status: 'needs-labels',
      reason: 'Include the exception in --branch or use a decision table.',
    }
  if (!branch && steps.length < 3)
    return { ...task, status: 'skip', reason: 'A simple pair needs no extra render.' }
  return { ...task, status: 'candidate', diagram }
}

export function scoutRelation(args) {
  const start = performance.now()
  const task = discoverRelation(args)
  const catalog = JSON.parse(readFileSync(join(SKILL_ROOT, 'assets/deckkits/catalog.json'), 'utf8'))
  const kits = catalog.entries.filter((k) =>
    args.deckkit !== undefined
      ? k.id === args.deckkit
      : ['default', 'production'].includes(k.readiness) && hasCapabilityFit(k.id, 'native-diagram'),
  )
  if (!kits.length) throw Error('Choose a registered DeckKit')
  const report = { deliveryReady: false, rendered: false, ...task }
  const done = () => ({ ...report, elapsedMs: Math.round(performance.now() - start) })
  if (!task.diagram) return done()
  const { steps } = task.diagram
  const zh = /\p{Script=Han}/u.test(args.brief)
  const page = {
    pageId: 'trial',
    label: zh ? '试排' : 'Study',
    title: args.title ?? [steps[0], steps.at(-1)].join(' → '),
    body: zh ? '遮住说明，沿箭头检查每次交接。' : 'Trace each handoff without the explanation.',
    source: zh ? '构图试排' : 'Layout study',
    diagram: task.diagram,
  }
  report.fits = []
  report.rejected = []
  let selected
  // Keep every successful host visible. Default status breaks ties only for the preview.
  kits.sort((a, b) => Number(b.readiness === 'default') - Number(a.readiness === 'default'))
  for (const { id, bestFor, supportedSlideTypes } of kits) {
    try {
      const { plan, report: fit } = fitCapability(id, 'native-diagram', { slides: [page] })
      const { type, layoutId } = fit.pages[0]
      // The preview host only proves one diagram fits. Compare the rest of the
      // deck here before requesting the full guide for one host.
      report.fits.push({ id, type, layoutId, bestFor, supportedSlideTypes })
      selected ??= plan
    } catch (error) {
      report.rejected.push({ id, reason: error.message.split('\n')[0] })
    }
  }
  report.status = selected ? 'fit' : 'no-fit'
  if (!selected || !args.dir) return done()
  const dir = resolve(args.dir)
  mkdirSync(dir)
  // Reserve the directory for trials even if the runtime probe fails before audit.
  writeFileSync(
    join(dir, 'trial.json'),
    JSON.stringify({ purpose: 'scout', deliveryReady: false }) + '\n',
    { flag: 'wx' },
  )
  report.previewKit = selected.content.meta.deckkit
  try {
    const preview = renderDiagramTrial(
      { dir, xdocBin: args.xdocBin ?? 'xdoc', deadline: start + 8000 },
      selected,
    )
    report.rendered = true
    report.png = preview.pages[0].png
    report.decision = preview.decision
    report.status = preview.decision === 'proceed' ? 'preview' : 'review-required'
  } catch (error) {
    report.status = 'preview-unavailable'
    report.reason =
      error.code === 'ETIMEDOUT' || performance.now() - start >= 8000
        ? 'Preview budget exhausted.'
        : 'Check trial files and runtime before relying on this candidate.'
  }
  const result = done()
  writeFileSync(join(dir, 'scout.json'), JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  return result
}
