// Independent, synthetic two-page trials. Keep the original wave and sealed
// ballots readable with their original method and scoring identities.
import { join } from 'node:path'
import { DESIGN } from '../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import {
  readNativeCharts,
  nativeCategoryWorkbookMatches,
  nativeChartMatches,
} from '../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { bottleViews, checkBottleViews, focusSteps } from './transfer-exhibits.mjs'
import { need, read, same, evidence } from './study-evidence.mjs'

const slide = (kind, layoutId, data) => ({ type: 'cartesian' + kind + 'Slide', layoutId, data })
export const arms = ['A', 'B', 'C']
const box = (text, x, y, w, h, fill = 'card') => ({
  text,
  x,
  y,
  w,
  h,
  shape: 'rectangle',
  fill,
  size: 15,
})
const clean = (s) => s.replace(/\s+/gu, '')
export function rates(t) {
  need(
    t.rows.length === 3 && new Set(t.rows.map((r) => r[0])).size === 3,
    'Expected three distinct rows',
  )
  return t.rows.map(([name, total, hours]) => {
    need(
      name.trim() &&
        Number.isSafeInteger(total) &&
        total > 0 &&
        Number.isSafeInteger(hours) &&
        hours > 0 &&
        total % hours === 0,
      'Invalid unit data',
    )
    return total / hours
  })
}
function detail(t, baseline) {
  const label = t.label,
    title = t.detail
  const layout = baseline ? 'wide' : 'rail'
  const exhibit = (nodes, source) =>
    slide('Exhibit', layout, {
      label,
      title,
      body: t.brief,
      source,
      specimen: { kind: 'nodes', nodes },
    })
  switch (t.category) {
    case 'business': {
      const values = rates(t)
      const body = t.rows
        .map(([name, total, hours], i) => name + '　' + total + ' ÷ ' + hours + ' = ' + values[i])
        .join(baseline ? '　　　' : '\n')
      return slide('Analytical', layout, {
        label,
        title,
        body,
        source: '模拟记录　/　总量除以工作小时数',
        specimen: {
          kind: 'charts',
          charts: [
            {
              kind: 'column',
              caption: t.unit,
              yScale: { min: 0, max: Math.ceil(Math.max(...values) / 5) * 5, majorUnit: 5 },
              data: { categories: t.rows.map((r) => r[0]), series: [{ name: t.unit, values }] },
            },
          ],
        },
      })
    }
    case 'product': {
      const { brand, mark, frames, offset } = t
      const nodes = baseline
        ? frames.map((caption, i) => {
            const width = [0.195, 0.195, 0.155, 0.265][i],
              height = [0.35, 0.35, 0.29, 0.45][i]
            return box(
              [mark, brand, caption].join('\n'),
              (i % 2) * 0.52 + 0.48 * (i === 1 ? offset : 0.5) - width / 2,
              Math.floor(i / 2) * 0.51 + 0.46 - height,
              width,
              height,
              i === 1 ? 'line' : 'card',
            )
          })
        : bottleViews(t)
      return exhibit(nodes, '产品取景示意　/　同一包装，按行阅读')
    }
    case 'mechanism': {
      const nodes = focusSteps(t.steps, t.focus)
      if (baseline)
        return exhibit(
          nodes.map(({ text }, i) =>
            box(
              text,
              i / nodes.length,
              0.22,
              1 / nodes.length - 0.015,
              0.55,
              t.steps[i] === t.focus ? 'line' : 'card',
            ),
          ),
          '流程示意　/　按编号执行',
        )
      return exhibit(nodes, '流程示意　/　按编号执行')
    }
    case 'text':
      return slide('Agenda', baseline ? 'stacked' : 'split', {
        label,
        title,
        body: t.brief,
        textLayout: 'paragraphs',
        items: t.items.map((text) => ({ text })),
      })
    default:
      throw Error('Unknown study category')
  }
}
export function trialPlan(task, arm, batch) {
  need(arms.includes(arm), 'Invalid treatment')
  const first = arm === 'C'
  const slides = [
    slide('Cover', 'hero', {
      label: task.label,
      title: first ? task.lead : task.title,
      subtitle: task.brief,
    }),
    detail(task, arm === 'A'),
  ]
  const content = { meta: { deckkit: 'cartesian', designScope: 'excerpt' }, slides }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: task.brief,
    artDirection: {
      mode: 'read',
      audience: task.audience,
      idea: task.question,
      restraint: task.required.join(' / '),
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    assumptions: [task.brief],
    designStudy: { topic: task.id, name: arm, stage: 'trial', batch },
    slides: slides.map(({ type, layoutId, data }, i) => ({
      type,
      title: data.title,
      purpose: data.body ?? data.subtitle,
      layoutIntent: layoutId,
      rhythm: i ? 'dense' : 'anchor',
    })),
  }
  return { content, lock }
}
function verifyObjects(folder, task, arm, slides) {
  const page = slides[1]
  const nodes = page.shapes.filter((s) => s.name.startsWith('S1_ExhibitNode'))
  const node = (i) => nodes.find((s) => s.name === 'S1_ExhibitNode' + i)
  const text = page.shapes.map((s) => clean(s.textPreview ?? '')).join('')
  if (task.category === 'business') {
    const values = rates(task)
    const data = { categories: task.rows.map((r) => r[0]), series: [{ name: task.unit, values }] }
    const charts = readNativeCharts(join(folder, 'candidate.pptx'), { verifyWorkbook: () => true })
    const chart = charts[0]
    need(
      charts.length === 1 &&
        chart.slide === 1 &&
        nativeChartMatches({ kind: 'column', data }, chart) &&
        nativeCategoryWorkbookMatches(data, chart),
      'Changed native values',
    )
    for (const [i, [name, total, hours]] of task.rows.entries())
      need(text.includes(name + total + '÷' + hours + '=' + values[i]), 'Changed calculation')
  } else if (task.category === 'mechanism') {
    same(nodes.length, task.steps.length, 'Wrong step count')
    const axis = arm === 'A' ? 'xEmu' : 'yEmu'
    task.steps.forEach((step, i) => {
      same(clean(node(i).textPreview), String(i + 1) + clean(step), 'Wrong step')
      if (i) need(node(i).bbox[axis] > node(i - 1).bbox[axis], 'Incorrect order')
      if (step !== task.focus)
        need(node(i).fillColor !== node(task.steps.indexOf(task.focus)).fillColor, 'Lost focus')
    })
  } else if (task.category === 'product') {
    if (arm !== 'A') checkBottleViews(nodes, task)
    else
      task.frames.forEach((label, i) =>
        same(clean(node(i).textPreview), task.mark + task.brand + label, 'Incorrect product label'),
      )
  } else {
    let next = 0
    for (const item of task.items) {
      const start = text.indexOf(clean(item), next)
      need(start >= next, 'Lost or reordered condition')
      next = start + clean(item).length
    }
  }
}
// A and B may regroup runs. Compare the per-page visible words, including
// caption text. Native category/series data are checked separately above.
export function inspectTrial(folder, task, arm, batch) {
  const bound = evidence(folder)
  const plan = trialPlan(task, arm, batch)
  same(read(folder + '.json'), task, 'Changed source')
  same(read(join(folder, 'content.json')), plan.content, 'Changed treatment')
  const { output, ...lock } = read(join(folder, 'deck_lock.json'))
  same(output.runDir, folder, 'Changed location')
  same(lock, plan.lock, 'Changed plan')
  const { slides } = read(join(folder, 'design-inspect.json'))
  same(slides.length, task.pages, 'Changed page count')
  same(bound.pages.length, task.pages, 'Incomplete render')
  verifyObjects(folder, task, arm, slides)
  const copy = slides.map((page, i) => {
    const words = page.shapes.map((s) => clean(s.textPreview ?? '')).filter(Boolean)
    const title = plan.content.slides[i].data.title
    need(words.includes(clean(title)), 'Changed title')
    if (i === 1 && task.category === 'product' && arm === 'A') {
      for (const caption of task.frames) {
        const j = words.indexOf(task.mark + task.brand + caption)
        need(j >= 0, 'Incomplete baseline')
        words.splice(j, 1, task.mark, task.brand, caption)
      }
    }
    return words.sort()
  })
  const study = read(join(folder, 'study.json'))
  const { performance: p } = read(join(folder, 'create-run-summary.json'))
  same(
    [study.name, study.candidateHash, study.createCalls, study.modelCalls, p.previewSlideCount],
    [arm, bound.pptx, 1, 0, task.pages],
    'Changed trial',
  )
  need(
    Number.isSafeInteger(study.elapsedMs) &&
      Number.isFinite(p.totalMs) &&
      Number.isFinite(p.renderMs) &&
      study.elapsedMs + 1 >= p.totalMs &&
      p.totalMs >= p.renderMs &&
      p.renderMs > 0 &&
      Number.isSafeInteger(p.previewRenderInvocations) &&
      p.previewRenderInvocations > 0,
    'Invalid cost',
  )
  return {
    bound,
    copy,
    version: study.version,
    elapsedMs: study.elapsedMs,
    renderMs: p.renderMs,
    renders: p.previewRenderInvocations,
  }
}
