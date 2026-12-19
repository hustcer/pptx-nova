import { isDeepStrictEqual as equal } from 'node:util'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { composeChoreography } from '../animation/animation-choreography.mjs'
import { validateDeckkitContent } from '../../../assets/deckkits/shared/validate-deckkit.mjs'
import { createDeck, DESIGN } from '../../../assets/deckkits/clear-impact/clear-impact.kit.mjs'

import { bindStoryLinks, directedStyle, storyVersion as version } from './story-links.mjs'
const deckkit = 'clear-impact'
function requireValue(ok, message) {
  if (!ok) throw Error(message)
}
function fields(value, path, text, other = []) {
  requireValue(
    value && typeof value === 'object' && !Array.isArray(value),
    path + ' requires an object',
  )
  for (const key of Object.keys(value))
    requireValue([...text, ...other].includes(key), path + '.' + key + ' is unsupported')
  for (const key of text)
    requireValue(
      typeof value[key] === 'string' && value[key].trim(),
      path + '.' + key + ' requires text',
    )
}
function list(a, min, max, path) {
  requireValue(
    Array.isArray(a) && a.length >= min && a.length <= max,
    path + ' requires ' + min + ' to ' + max + ' entries',
  )
}
function distinct(labels, path) {
  requireValue(
    new Set(labels.map((s) => s.normalize('NFKC').replace(/\s/g, '').toLowerCase())).size ===
      labels.length,
    path + ' must be distinct',
  )
}
const page = ['section', 'title', 'bridge']
function checkSeries(s, id) {
  fields(s, id, [...page, 'series', 'unit', 'summary', 'direction'], ['points', 'notes'])
  list(s.points, 2, 6, id + '.points')
  list(s.notes, 2, 3, id + '.notes')
  for (const p of s.points) {
    fields(p, id + '.point', ['label'], ['value'])
    requireValue(
      Number.isFinite(p.value) && Math.abs(p.value) <= Number.MAX_SAFE_INTEGER,
      id + ' invalid numeric value',
    )
  }
  distinct(
    s.points.map((p) => p.label),
    id + ' categories',
  )
  const change = s.points.at(-1).value - s.points[0].value
  const actual = change > 0 ? 'increase' : change < 0 ? 'decrease' : 'flat'
  requireValue(
    s.direction === actual,
    id + ' direction disagrees with endpoints. Revisit the claim before continuing.',
  )
  for (const literal of [s.series, s.unit, ...s.points.map((p) => p.label)])
    requireValue(!/[{}]/.test(literal), 'Use literal series names, units and categories')
  for (const n of s.notes) fields(n, id + '.note', ['label', 'body'])
}
function validate(brief) {
  fields(
    brief,
    'brief',
    ['schemaVersion', 'document', 'audience', 'source'],
    ['opening', 'baseline', 'route', 'check', 'decision'],
  )
  requireValue(brief.schemaVersion === version, 'Unsupported decision story version')
  const { opening, baseline, route, check, decision } = brief
  fields(opening, 'opening', ['section', 'title', 'thesis', 'reason', 'scope'])
  checkSeries(baseline, 'baseline')
  if (check !== undefined) {
    checkSeries(check, 'check')
    requireValue(
      equal(
        check.points.map((p) => p.label),
        baseline.points.map((p) => p.label),
      ),
      'Check categories must match baseline in order',
    )
    distinct([baseline.series, check.series], 'Measure names')
  }
  fields(route, 'route', [...page, 'feedback', 'assurance'], ['steps', 'path'])
  list(route.steps, 3, 4, 'route.steps')
  list(route.path, route.steps.length, route.steps.length, 'route.path')
  for (const s of route.steps) fields(s, 'route.step', ['id', 'title', 'body'])
  distinct(
    route.steps.map((s) => s.id),
    'Step IDs',
  )
  const nodes = new Map(route.steps.map((s) => [s.id, s]))
  requireValue(
    new Set(route.path).size === nodes.size && route.path.every((id) => nodes.has(id)),
    'Route must visit each known step once',
  )
  fields(decision, 'decision', [...page, 'consequence'], ['items'])
  list(decision.items, 1, 3, 'decision.items')
  for (const a of decision.items) {
    fields(a, 'decision.item', ['step', 'ask', 'impact', 'owner', 'due'])
    requireValue(nodes.has(a.step), 'Action refers to unknown step ' + a.step)
  }
  return nodes
}

// Chart values have one owner. Text references include the unit and never
// interpret expressions. The opening previews the later page titles verbatim.
export function planStory(brief, { legacy = false } = {}) {
  const nodes = validate(brief)
  const { document, source, opening, baseline, route, check, decision } = brief
  const order = ['opening', 'baseline', 'route', ...(check ? ['check'] : []), 'decision']
  const slides = [],
    spine = []
  const metrics = [baseline.points[0], baseline.points.at(-1)].map((p, i) => ({
    label: baseline.series + ' · ' + p.label,
    value: String(p.value),
    unit: baseline.unit,
    focus: i === 1,
  }))
  function add(key, type, kind, rhythm, body) {
    const s = brief[key]
    function resolve(value) {
      if (typeof value === 'string') {
        const resolved = value.replace(/\{\{(baseline|check)\.(first|last)\}\}/g, (_, id, end) => {
          requireValue(
            brief[id] && (id === 'baseline' || ['opening', 'check', 'decision'].includes(key)),
            'Unavailable measure ' + id + ' on ' + key,
          )
          const series = brief[id]
          return series.points.at(end === 'first' ? 0 : -1).value + ' ' + series.unit
        })
        requireValue(!/[{}]/.test(resolved), 'Unknown measure reference on ' + key)
        return resolved
      }
      if (Array.isArray(value)) return value.map(resolve)
      if (value && typeof value === 'object')
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v)]))
      return value
    }
    const data = resolve({
      document,
      source,
      title: s.title,
      section: s.section,
      ...(s.bridge ? { subtitle: s.bridge } : {}),
      ...body,
    })
    // Different placeholders may collapse to the same visible label.
    if (key === 'route')
      distinct(
        data.steps.map((step) => step.title),
        'Step titles',
      )
    if (key === 'decision')
      distinct(
        data.items.map((item) => item.ask),
        'Decision requests',
      )
    slides.push({ type, data })
    spine.push({
      id: key,
      type,
      title: data.title,
      claimTitle: key === 'opening' ? resolve(opening.thesis) : data.title,
      purpose: key === 'opening' ? resolve(opening.reason) : data.subtitle,
      source: data.source,
      rhythm,
      layoutIntent: kind,
      proofObject: {
        kind,
        proves: data.summary ?? data.feedback ?? data.consequence ?? data.verdict,
      },
      ...(spine.length ? { from: spine.at(-1).id, bridge: data.subtitle } : {}),
    })
  }
  add('opening', 'impactReviewSlide', 'metric-rail', 'anchor', {
    subtitle: opening.thesis + ' · ' + opening.reason,
    verdict: opening.scope,
    metrics,
    findings: order.slice(1).map((key) => ({ label: brief[key].section, body: brief[key].title })),
  })
  function chart(id) {
    const s = brief[id]
    add(id, 'impactChartSlide', 'column-chart', 'dense', {
      seriesName: s.series,
      unit: s.unit,
      points: s.points.map((p, i) => ({ ...p, focus: i === s.points.length - 1 })),
      notes: s.notes,
      summary: s.summary,
    })
  }
  chart('baseline')
  add('route', 'impactProcessSlide', 'workflow', 'anchor', {
    metrics,
    steps: route.path.map((id) => {
      const { title, body } = nodes.get(id)
      return { title, body }
    }),
    feedback: route.feedback,
    assurance: route.assurance,
  })
  if (check) chart('check')
  add('decision', 'impactDecisionsSlide', 'decision-register', 'breathing', {
    items: decision.items.map(({ step, ask, ...a }) => ({
      ...a,
      ask: nodes.get(step).title + ' · ' + ask,
    })),
    consequence: decision.consequence,
  })
  distinct(
    spine.map((s) => s.title),
    'Slide titles',
  )
  distinct(
    slides.map((s) => s.data.section),
    'Section names',
  )
  distinct(
    spine.map((s) => s.purpose),
    'Page handoffs',
  )
  const content = {
    meta: { deckkit, style: (legacy ? version + '#' : directedStyle) + hash(brief) },
    slides,
  }
  const result = validateDeckkitContent(content, { deckkit, mode: 'delivery' })
  requireValue(result.valid, result.errors.map((e) => e.message).join('\n'))
  const { patch } = bindStoryLinks(content, createDeck(content))
  const visual = visualContract(patch, slides, legacy)
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: spine[0].claimTitle,
    artDirection: {
      mode: 'persuade',
      audience: brief.audience,
      idea: spine[0].claimTitle,
      restraint: slides[0].data.verdict,
    },
    deckProfile: { primary: 'strategy-leadership' },
    narrativeQuality: { required: true },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: deckkit },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    slides: spine,
    assumptions: [],
    decisionStory: { brief, visual },
  }
  return { content, lock, patch }
}

function visualContract(patch, slides, legacy) {
  const { ops } = patch
  requireValue(ops.filter((o) => o.op === 'set-theme').length === 1, 'Expected a single theme')
  const roles = {}
  for (const [i, s] of slides.entries()) {
    const pageOps = ops.filter((o) => o.slide === i)
    for (const name of ['Document', 'Section', 'Source', 'Page', 'Title', 'Subtitle']) {
      const frame = pageOps.find((o) => o.op === 'add-text-box' && o.name === 'S' + i + '_' + name)
      const font = pageOps.find(
        (o) => o.op === 'set-run' && o.shape.name === 'S' + i + '_' + name,
      )?.font
      const role = { font, x: frame?.x, y: frame?.y, w: frame?.w }
      requireValue(
        frame && font && (!roles[name] || equal(roles[name], role)),
        'Inconsistent ' + name + ' on slide ' + (i + 1),
      )
      roles[name] = role
    }
    if (s.type === 'impactChartSlide') {
      const charts = pageOps.filter((o) => o.op === 'add-chart')
      requireValue(
        charts.length === 1 &&
          charts[0].kind === 'column' &&
          equal(charts[0].data, {
            categories: s.data.points.map((p) => p.label),
            series: [{ name: s.data.seriesName, values: s.data.points.map((p) => p.value) }],
          }),
        'Missing native measure on slide ' + (i + 1),
      )
    }
    if (s.type === 'impactProcessSlide') {
      const arrows = pageOps.filter(
        (o) =>
          o.op === (legacy ? 'add-freeform' : 'add-connector') &&
          o.name.startsWith('S' + i + '_StepArrow'),
      )
      requireValue(arrows.length === s.data.steps.length - 1, 'Incomplete native route')
    }
  }
  const handoffs = slides.slice(1).map((s, i) => ({
    arrow: 'S0_Handoff' + i,
    targetSlide: i + 1,
    title: s.data.title,
    section: s.data.section,
  }))
  return {
    roles,
    patchHash: hash(JSON.parse(JSON.stringify(patch))),
    ...(!legacy ? { links: 'directed/v1', handoffs } : {}),
  }
}

export function checkStory(lock, content, patch) {
  if (!Object.hasOwn(lock, 'decisionStory') && !content?.meta?.style?.startsWith?.(version + '#'))
    return
  const expected = planStory(lock.decisionStory?.brief, {
    legacy: lock.decisionStory?.visual?.links === undefined,
  })
  requireValue(
    equal(expected.content, content),
    'Content diverged from decision story. Regenerate from the brief.',
  )
  for (const k of [
    'slides',
    'objective',
    'artDirection',
    'canvas',
    'deckkit',
    'deckProfile',
    'narrativeQuality',
    'colors',
    'fonts',
    'decisionStory',
  ]) {
    requireValue(equal(lock[k], expected.lock[k]), 'Decision story lock drift in ' + k)
  }
  requireValue(Array.isArray(patch?.ops), 'Decision story requires the built patch')
  const basePatch = JSON.parse(JSON.stringify(expected.patch))
  const tail = patch.ops.slice(basePatch.ops.length)
  const combined = tail.length
    ? composeChoreography({
        basePatch,
        choreography: { schemaVersion: 'pptx-patch/v1', ops: tail },
        slideCount: content.slides.length,
      })
    : basePatch
  const difference = combined.ops.findIndex((op, i) => !equal(op, patch.ops[i]))
  if (difference >= 0) {
    const op = combined.ops[difference]
    const target = op.shape?.name ?? op.name ?? op.op
    throw Error(
      'Decision story patch drift at ops[' +
        difference +
        '] (' +
        target +
        '). Rebuild from the brief.',
    )
  }
  requireValue(equal(patch, combined), 'Decision story patch metadata drift')
  return {
    handoffs: lock.slides.length - 1,
    nativeCharts: basePatch.ops.filter((o) => o.op === 'add-chart').length,
    routeSteps: lock.decisionStory.brief.route.path.length,
    actions: lock.decisionStory.brief.decision.items.length,
    sharedRoles: Object.keys(lock.decisionStory.visual.roles).length,
  }
}
