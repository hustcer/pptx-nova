import { directReferences } from './reference-strategy.mjs'
import { mkdirSync } from 'node:fs'
import { checkId, contract, ensure, hash, required, save, version } from './common.mjs'
import { routeFor } from './providers.mjs'
import { makeTasks } from './layout.mjs'
import { presets } from './prompt.mjs'
import { planSequence } from './sequence.mjs'
import { prompts } from './prompt-preview.mjs'
import { DESIGN } from '../../../assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import {
  photoColors,
  photoPalette,
  resolvePhoto,
} from '../../../assets/deckkits/editorial-photo/layouts.mjs'

const deckkit = 'editorial-photo'
const threshold = { 'native-only': Infinity, minimal: 5, balanced: 3, rich: 2, immersive: 1 }
const value = {
  establish: 4,
  explain: 3,
  demonstrate: 3,
  context: 2,
  atmosphere: 1,
  decoration: 0,
  unrelated: 0,
}
const normalize = (s) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, '')

// Suggest the job of a picture without copying page text into a prompt.
// The author still supplies an approved scene or an authorized original.
function suggestion(page, index, brief, density) {
  if (page.chart || page.rows) return { medium: page.chart ? 'chart' : 'table' }
  const text = page.title + ' ' + page.body
  if (/%|％|同比|环比|增长率|\bpercent\b/iu.test(text)) return { medium: 'chart' }
  if (density === 'native-only') return { medium: 'statement' }
  const explain = /步骤|原理|流程|如何|\b(mechanism|process|how)\b/iu.test(text)
  const action = /作业|检修|制作|操作|\b(repair|operation|making)\b/iu.test(text)
  const location = /现场|场景|旅|海岸|\b(scene|coast|travel)\b/iu.test(text)
  const role =
    index === 0
      ? 'establish'
      : explain
        ? 'explain'
        : action
          ? 'demonstrate'
          : location
            ? 'context'
            : null
  if (!role || value[role] + Number(index === 0) < threshold[density])
    return { medium: 'statement' }
  const story = /儿童|少儿|绘本|\b(children|kids)\b/iu.test(
    [brief.audience, brief.objective].join(' '),
  )
  return {
    medium: story || explain ? 'illustration' : 'photo',
    role,
    shot: index === 0 || location ? 'wide' : explain ? 'detail' : 'medium',
    kind: explain ? 'science' : story ? 'character' : 'documentary',
  }
}
function assess(page, index, density, brief) {
  const { id, title, body, chart, rows, visual: v } = page
  checkId(id)
  ensure(!(chart && rows), 'Separate chart and table pages')
  const decision = { id, slide: index + 1, selected: false, warnings: [] }
  if (!v)
    return {
      ...decision,
      reason: 'no-visual-brief',
      suggestion: suggestion(page, index, brief, density),
    }
  const { role, sourcePolicy, purpose, priority = 'optional' } = v
  const must = priority === 'required'
  const generate = sourcePolicy === 'generate'
  ensure(
    !v.evidence || ['user', 'licensed'].includes(sourcePolicy),
    'Evidence needs an authorized original: ' + id,
  )
  if (generate) required(v.prompt, 'Approved scene for ' + id)
  else
    ensure(
      !v.prompt && !v.guidance && !v.useSceneText && !v.useSubjectText,
      'Local pictures cannot send generation instructions',
    )
  const score = value[role] + Number(index === 0 && value[role] > 0)
  const repeats = [title, body].some((s) => normalize(s) === normalize(purpose))
  if (repeats) decision.warnings.push('repeats-copy')
  const reason =
    chart || rows
      ? 'native-data'
      : v.unavailable
        ? 'unavailable'
        : !value[role]
          ? role
          : density === 'native-only'
            ? 'native-only'
            : !must && repeats
              ? 'repeats-copy'
              : !must && score < threshold[density]
                ? 'density'
                : undefined
  ensure(!must || !reason, 'Cannot omit required picture ' + id + ': ' + reason)
  return { ...decision, role, purpose, priority, score, sourcePolicy, reason }
}

function allocate(brief, route, density) {
  const { budget, maxMicrosPerRequest } = route
  const money =
    budget.maxCostUSD === undefined
      ? Infinity
      : maxMicrosPerRequest
        ? Math.floor(Math.round(budget.maxCostUSD * 1e6) / maxMicrosPerRequest)
        : 0
  const limit = Math.min(
    brief.maxCandidates ?? Infinity,
    budget.maxImages,
    budget.maxRequests,
    money,
  )
  const pages = brief.pages.map((page, i) => assess(page, i, density, brief))
  ensure(new Set(pages.map((p) => p.id)).size === pages.length, 'Duplicate page ID')
  const ranked = pages
    .filter((p) => !p.reason)
    .sort(
      (a, b) =>
        Number(b.priority === 'required') - Number(a.priority === 'required') || b.score - a.score,
    )
  const seen = new Set()
  let candidates = 0
  for (const p of ranked) {
    const v = brief.pages[p.slide - 1].visual
    const generated = v.sourcePolicy === 'generate'
    const keys = ['purpose:' + normalize(v.purpose)]
    if (generated)
      keys.push(
        'prompt:' +
          hash([
            normalize(v.prompt),
            v.guidance,
            v.shot,
            v.viewpoint,
            v.subjectIds,
            v.continuityGroup,
          ]),
      )
    if (keys.some((k) => seen.has(k))) {
      p.warnings.push('repeated-visual')
      if (p.priority !== 'required') {
        p.reason = 'repeated-visual'
        continue
      }
    }
    if (generated && candidates >= limit) {
      ensure(
        p.priority !== 'required',
        'Insufficient candidate budget for required picture ' + p.id,
      )
      p.reason = 'budget'
      continue
    }
    keys.forEach((k) => seen.add(k))
    p.selected = true
    p.reason = p.priority === 'required' ? 'required' : 'visual-value'
    p.candidates = generated ? 1 : 0
    candidates += p.candidates
  }
  // Reserve one per selected scene first. Extra variants need an explicit
  // ceiling and are limited to the opening or high-value explanations.
  for (const p of ranked
    .filter((p) => p.selected && p.candidates && p.score >= 3)
    .sort((a, b) => b.score - a.score)) {
    if (brief.maxCandidates === undefined || candidates >= limit) break
    p.candidates++
    candidates++
  }
  return {
    schemaVersion: version('decisions'),
    density,
    limit,
    candidates,
    estimatedMaxMicros:
      candidates === 0 ? 0 : maxMicrosPerRequest ? candidates * maxMicrosPerRequest : null,
    pages,
  }
}

function inputs(brief, decisions) {
  const plan = {
    schemaVersion: version('plan'),
    deckkit,
    style: { preset: brief.preset ?? 'editorial-photography' },
    items: [],
    ...(brief.subjects ? { subjects: brief.subjects } : {}),
    ...(brief.scenes ? { scenes: brief.scenes } : {}),
    slideMap: {},
  }
  ensure(Object.hasOwn(presets, plan.style.preset), 'Unknown rendering preset')
  const slides = brief.pages.map(({ id, visual: v, ...data }, i) => {
    const d = decisions.pages[i]
    if (!d.selected)
      return {
        type: data.chart
          ? 'photoChartSlide'
          : data.rows
            ? 'photoTableSlide'
            : 'photoStatementSlide',
        data,
        layoutId: 'auto',
      }
    const type = i === 0 ? 'photoCoverSlide' : 'photoStorySlide'
    const { sourcePolicy, prompt, shot, viewpoint, guidance } = v
    plan.slideMap[id] = i
    const item = {
      id,
      priority: d.priority,
      purpose: v.purpose,
      sourcePolicy,
      ...(v.subjectIds ? { subjectIds: v.subjectIds } : {}),
      ...(v.useSubjectText ? { useSubjectText: true } : {}),
      ...(v.useSceneText ? { useSceneText: true } : {}),
      // Prefer a separate, near-square picture column when a large subject
      // would leave less than half of the cover for the title plate.
      requestRatio:
        v.requestRatio ?? (i !== 0 ? '4:3' : guidance?.widthPercent > 50 ? '1:1' : '16:9'),
      placements: [
        {
          placementId: id,
          slideKey: id,
          slideType: type,
          slotId: 'photo.1',
          layoutId: 'auto',
          visualRole: v.role,
          ...(v.continuityGroup ? { continuityGroup: v.continuityGroup } : {}),
          ...(shot ? { shot } : {}),
          ...(viewpoint ? { viewpoint } : {}),
        },
      ],
    }
    if (prompt)
      Object.assign(item, {
        prompt,
        candidateCount: d.candidates,
        ...(guidance ? { guidance } : {}),
      })
    plan.items.push(item)
    return { type, layoutId: 'auto', data: { ...data, captions: [v.caption] } }
  })
  return { plan, content: { meta: { deckkit }, slides } }
}

export function direct(brief, config, out, previous) {
  contract('brief', brief)
  const route = routeFor(config)
  const decisions = allocate(brief, route, brief.density ?? 'balanced')
  const draft = inputs(brief, decisions)
  directReferences(draft.plan, decisions, route, brief.referenceStrategy)
  const choices = new Map()
  const expected = new Map()
  for (const [i, { id, visual }] of brief.pages.entries()) {
    if (!visual?.expectedPixels) continue
    ensure(
      route.mode === 'host-native' && visual.sourcePolicy === 'generate' && visual.requestRatio,
      'expectedPixels requires host generation with an explicit requestRatio',
    )
    decisions.pages[i].expectedPixels = visual.expectedPixels
    expected.set(id, visual.expectedPixels)
  }
  const tasks = draft.plan.items.length
    ? makeTasks(draft.plan, draft.content, route, choices, expected)
    : []
  const { plan, content, report } = tasks.length
    ? planSequence({ inputs: draft, route, tasks }, choices, 'auto')
    : draft
  const final = tasks.length ? makeTasks(plan, content, route) : []
  const layouts = report?.pages ?? resolvePhoto(DESIGN, content).layouts
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: brief.objective,
    artDirection: { mode: 'read' },
    outlinePath: 'outline.json',
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    colors: Object.fromEntries(
      Object.entries(photoColors(DESIGN, photoPalette(content))).filter(
        ([key]) => !key.includes('_'),
      ),
    ),
    fonts: {
      title: [DESIGN.fonts.display.latin, DESIGN.fonts.display.eastAsian, 'SimSun'].join(', '),
      body: [DESIGN.fonts.body.latin, DESIGN.fonts.body.eastAsian, 'Arial', 'Microsoft YaHei'].join(
        ', ',
      ),
    },
    deckkit: { id: deckkit },
    slides: content.slides.map(({ type, data }, i) => {
      const d = decisions.pages[i]
      d.type = type
      d.layoutId = layouts[i].layoutId
      const rhythm =
        type === 'photoCoverSlide'
          ? 'anchor'
          : type === 'photoStatementSlide'
            ? 'breathing'
            : 'dense'
      return { type, title: data.title, purpose: data.body, rhythm, layoutIntent: d.layoutId }
    }),
  }
  const preview = prompts(final, previous)
  mkdirSync(out, { mode: 0o700 })
  save(out, 'outline.json', {
    objective: brief.objective,
    audience: brief.audience,
    slides: lock.slides,
  })
  save(out, 'deck_lock.json', lock)
  save(out, 'content.json', content)
  save(out, 'decisions.json', decisions)
  save(out, 'prompts.json', preview)
  if (report) {
    save(out, 'plan.json', plan)
    save(out, 'sequence.json', report)
  }
  return {
    status: report ? 'proposed' : 'native-only',
    submissions: 0,
    pages: content.slides.length,
    pictures: plan.items.length,
    candidates: decisions.candidates,
  }
}
