import { DESIGN } from '../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { need } from './study-evidence.mjs'

// Deliberately independent of topic names, prior decks and reference copy.
export const method = {
  version: 1,
  sample:
    'Six unseen briefs. Four intended misses and two satisfactory controls, mixed order. One isolated visual diagnosis context. Two bookends, unchanged middle evidence. No tuning after seeing results.',
  instructions:
    '只看分配给你的三页演示图像与受众任务。检查开场是否交代读者的决定条件，收尾能否把结论与依据接起来，文字是否因过小而妨碍决定。仅修复妨碍判断的真实缺陷。整体已足够清楚时保留，勿为统一版式而改稿。可用 lead（开场副标题）、takeaway（末页主句）、support（末页注释）三种职责。每稿最多改两处。仅使用本稿已给出的事实，沿用语言、单位及关键限制，不推测缺失信息。每项给出 role、reason（中文指出哪页有何问题）、text（完整新文案，短于一行，纯字号修改可省略）、enlarge（是否需要放大，布尔值）。主句不可放大。返回按题号排列的 JSON 数组，每行 {number,changes:[],assessment}，assessment 用中文说明选择。不要猜测版本或其他稿件。',
  limits: { lead: 18, support: 15, takeaway: null },
  review:
    '只看图。逐组比较视觉吸引力与正式使用意愿，分别给 L 左、R 右或 T 持平。视觉关注版式、排版、主次和跨页连续，不直接用文案优劣代替。使用关注事实、适用限制、判断成本及受众任务。左右可能相同。按顺序返回 JSON 数组，每行 [题号,视觉,使用,证据页码1至3,中文理由]，理由指出具体元素、影响和仍存问题。',
  roles: ['艺术指导', '平面设计', '信息设计', '演示策划', '目标受众', '委托人'],
  scoring:
    'Six isolated contexts. A original, C independent narrative reference, T diagnosis output. Equal decks permitted. Four votes for strict win. Per intended positive require >=4 votes for T or tie vs A aesthetics, >=4 for T or tie vs C use, AND >=4 strict T use votes vs A. Report joint support and any control edits separately. A failed repair retains A and counts as a failure. No release decisions.',
}
export function buildInput(brief, arm) {
  need(['A', 'C'].includes(arm), 'Bad arm')
  const { label, title, body, items, heading, mark, audience, question } = brief
  const { lead, takeaway, support } = brief[arm]
  const alt = arm === 'C'
  const slides = [
    {
      type: 'cartesianCoverSlide',
      layoutId: alt ? 'wide' : 'hero',
      data: { label, title, subtitle: lead },
    },
    {
      type: 'cartesianAgendaSlide',
      layoutId: alt ? 'split' : 'stacked',
      data: {
        label,
        title: heading,
        body,
        textLayout: 'paragraphs',
        items: items.map((text) => ({ text })),
      },
    },
    {
      type: 'cartesianStatementSlide',
      layoutId: alt ? 'reading' : 'centered',
      data: { quoteMark: mark, quote: takeaway, attribution: support },
    },
  ]
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: question,
    artDirection: {
      mode: 'read',
      audience,
      idea: question,
      restraint: 'Preserve all conditions and units.',
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    assumptions: [question],
    designStudy: { topic: 'transfer', name: arm, stage: 'trial' },
    slides: slides.map(({ type, layoutId, data }, i) => ({
      type,
      title: data.title ?? data.quote,
      purpose: data.body ?? data.subtitle ?? data.attribution,
      layoutIntent: layoutId,
      rhythm: ['anchor', 'dense', 'breathing'][i],
    })),
  }
  return {
    source: { audience, question },
    plan: { lock, content: { meta: { deckkit: 'cartesian', designScope: 'excerpt' }, slides } },
  }
}

const numbers = (text) => text.match(/\d+(?:[.,]\d+)?%?/g) ?? []
export function transferPlan(original, diagnosis) {
  const { changes, assessment } = diagnosis
  need(
    typeof assessment === 'string' &&
      assessment.trim() &&
      Array.isArray(changes) &&
      changes.length <= 2 &&
      new Set(changes.map((c) => c.role)).size === changes.length,
    'Invalid diagnosis',
  )
  const expected = structuredClone(original.slides.map((s) => s.shapes))
  need(expected.length === 3, 'Unexpected length')
  const sourceNumbers = expected
    .flat(1)
    .flatMap((s) => s.fontFacts.flatMap((r) => numbers(r.text ?? '')))
  const targets = [],
    ops = []
  for (const change of changes) {
    const { role, reason, enlarge, text } = change
    need(
      Object.hasOwn(method.limits, role) &&
        typeof reason === 'string' &&
        reason.trim() &&
        typeof enlarge === 'boolean' &&
        Object.keys(change).every((k) => ['role', 'reason', 'text', 'enlarge'].includes(k)),
      'Invalid instruction',
    )
    const slide = role === 'lead' ? 0 : expected.length - 1
    const suffix = { lead: 'Description', takeaway: 'Quote', support: 'Attribution' }[role]
    const matches = expected[slide].filter((t) => t.name === 'S' + slide + '_' + suffix)
    const t = matches[0],
      r = t?.fontFacts?.[0]
    need(
      matches.length === 1 &&
        t.shapeType === 'textBox' &&
        t.fontFacts.length === 1 &&
        r.scope === 'textRun' &&
        r.paragraph === 0 &&
        r.run === 0 &&
        r.text === t.textPreview,
      'Ambiguous target',
    )
    const old = r.text
    need(
      text === undefined ||
        (typeof text === 'string' &&
          text.trim() &&
          !/[\r\n]/.test(text) &&
          numbers(text).every((n) => sourceNumbers.includes(n))),
      'Invalid copy or new number',
    )
    const value = role === 'support' ? (text ?? old).toUpperCase() : (text ?? old)
    const pt = method.limits[role]
    need(!enlarge || (pt && pt > r.font.effectiveSizePt), 'Unsupported emphasis')
    need(old !== value || enlarge, 'Empty change')
    const shape = { id: t.id }
    const categories = [...(value !== old ? ['text'] : []), ...(enlarge ? ['style'] : [])]
    targets.push({
      id: role,
      slide,
      opIndexes: [ops.length],
      selector: { shape },
      resolvedIdentity: { slide, id: t.id, name: t.name },
      expected: { beforeText: old, afterText: value, changeCategories: categories },
    })
    ops.push({
      op: 'set-run',
      slide,
      shape,
      paragraph: 0,
      run: 0,
      sourceText: old,
      ...(old === value ? {} : { text: value }),
      ...(enlarge ? { font: { size: pt + 'pt' } } : {}),
    })
    t.textPreview = r.text = value
    if (enlarge) r.font.sizePt = r.font.effectiveSizePt = pt
  }
  const pages = [...new Set(targets.map((t) => t.slide + 1))].sort()
  return {
    targets,
    pages,
    expected,
    patch: { schemaVersion: 'pptx-patch/v1', ops },
    request: assessment,
    operationKind: 'text-edit',
    scope: pages.length > 1 ? 'multi-slide' : targets.length > 1 ? 'single-slide' : 'single-object',
  }
}

export function tallyTransfer(rows) {
  need(rows.length === 6 && new Set(rows.map((r) => r.reader)).size === 6, 'Need six reviews')
  const count = (pair, key) =>
    Object.fromEntries(
      [pair, 'T', 'tie'].map((a) => [a, rows.filter((r) => r[pair][key] === a).length]),
    )
  const visual = rows.filter((r) => r.A.beauty !== 'A')
  const use = rows.filter((r) => r.C.use !== 'C')
  const improved = rows.filter((r) => r.A.use === 'T').length
  return {
    A: { beauty: count('A', 'beauty'), use: count('A', 'use') },
    C: { beauty: count('C', 'beauty'), use: count('C', 'use') },
    joint: visual.filter((r) => use.includes(r)).length,
    passed: visual.length >= 4 && use.length >= 4 && improved >= 4,
  }
}
