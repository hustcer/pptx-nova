// Predeclared development wave. Keep all four holdouts out of this workflow.
import { DESIGN } from '../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { planRequestStory } from '../../pptx-nova/scripts/lib/create/request-story.mjs'
import { productStyle, heightLabelY } from '../../pptx-nova/scripts/lib/create/product-study.mjs'
import { operationsSource } from '../tests/helpers/operations-pilot.mjs'
import { directionPlan } from './design-directions.mjs'
import { need, read } from './study-evidence.mjs'

const briefs = read(new URL('../tests/fixtures/design-roadmap/briefs.json', import.meta.url))
export const waveIds = ['returns', 'route', 'queue', 'earth', 'library', 'minutes']
export const developmentIds = [...waveIds, 'operations', 'lamp']
const slide = (role, layoutId, data) => ({ type: 'cartesian' + role + 'Slide', layoutId, data })
const cover = (layout, label, title, subtitle) => slide('Cover', layout, { label, title, subtitle })
const list = (layout, label, title, body, items) =>
  slide('Agenda', layout, {
    label,
    title,
    body,
    textLayout: 'paragraphs',
    items: items.map((text) => ({ text })),
  })
const line = (layout, quoteMark, quote, attribution) =>
  slide('Statement', layout, { quoteMark, quote, attribution })
function returns(arm) {
  const rate = (n, d) => (100 * n) / d
  const a = rate(24, 400),
    b = rate(30, 600)
  const chart = (layout, label, title, body, caption, values, kind) =>
    slide('Analytical', layout, {
      label,
      title,
      body,
      source: 'Synthetic data   /   30 days per order cohort',
      specimen: {
        kind: 'charts',
        charts: [
          {
            kind,
            caption,
            data: { categories: ['April', 'May'], series: [{ name: label, values }] },
          },
        ],
      },
    })
  const counts = chart(
    arm === 'B' ? 'rail' : 'wide',
    'Returns',
    'Six more returns',
    'April had 24 returns on 400 orders. May had 30 on 600.',
    'Returned orders',
    [24, 30],
    'column',
  )
  const rates = chart(
    arm === 'A' ? 'wide' : 'rail',
    'Return rate',
    'A lower rate',
    'April was ' + a + '%. May was ' + b + '%. Both cohorts had 30 days to return orders.',
    'Returns per 100 orders',
    [a, b],
    'line',
  )
  if (arm === 'C')
    return [
      slide('Comparison', 'wide', {
        label: 'April to May',
        title: 'More returns, a lower rate',
        body: 'Orders rose from 400 to 600. Returns rose from 24 to 30, a smaller proportional change.',
        source: counts.data.source,
        specimen: {
          kind: 'charts',
          charts: [counts.data.specimen.charts[0], rates.data.specimen.charts[0]],
        },
      }),
      rates,
      line('reading', '↓', 'One percentage point lower', '30-day return rate   /   6% to 5%'),
    ]
  return [
    cover(
      arm === 'A' ? 'hero' : 'wide',
      'Retail   /   April to May',
      'Order returns',
      'Compare the first 30 days of each monthly order cohort.',
    ),
    counts,
    rates,
  ]
}
function queue(arm) {
  const outcome = list(
    arm === 'A' ? 'stacked' : 'split',
    'Worker   /   消息处理',
    '处理结果',
    '每条消息最多重试一次。',
    ['成功后发送 ACK', '首次失败后等待 30 秒再重试', '再次失败后转入 DLQ'],
  )
  const stop = line(
    arm === 'A' ? 'reading' : 'centered',
    '×',
    '禁止从 DLQ 自动回流',
    '第二次失败后停止重试',
  )
  if (arm === 'C')
    return [
      line('reading', '02', '第二次失败，转入 DLQ', '停止自动重试，禁止自动回流'),
      outcome,
      cover(
        'wide',
        'Worker   /   重试边界',
        '30 秒后只重试一次',
        'Worker 从队列读取消息。只有处理成功才发送 ACK。',
      ),
    ]
  return [
    cover(
      arm === 'A' ? 'hero' : 'wide',
      '消息队列   /   模拟流程',
      '一次重试的边界',
      'Worker 从队列读取消息，处理结果决定下一步。',
    ),
    outcome,
    stop,
  ]
}
function earth(arm) {
  const photo = (id, layoutId, title, caption, description, stats) => ({
    ...slide('ImageStats', layoutId, {
      imageLabel: caption,
      label: '摄影编辑   /   取景',
      title,
      paragraphs: [description],
      stats: stats.map(([value, label]) => ({ value, label })),
    }),
    imageSlots: { 'image.editorial': id },
  })
  const disk = photo(
    'earth',
    arm === 'A' ? 'image-left' : 'image-right',
    '地球占据画面中心',
    'NASA   /   Apollo 17',
    '完整的地球轮廓被黑色天空包围。目光停留在云层与陆地上。',
    [
      ['地球', '主体'],
      ['黑色天空', '背景'],
    ],
  )
  const rise = photo(
    'rise',
    'image-left',
    '远处的地球',
    'NASA   /   Apollo 8',
    '月面横在前景。地球悬在地平线上方，两个物体的相对大小拉开了距离。',
    [
      ['月面', '前景'],
      ['地球', '远景'],
    ],
  )
  if (arm === 'C')
    return [
      rise,
      disk,
      line('reading', '↗', '要保留月面地平线，选 Apollo 8', 'NASA   /   Apollo 17 展示地球全貌'),
    ]
  return [
    cover(
      arm === 'A' ? 'hero' : 'wide',
      'NASA   /   两次飞行',
      '两种地球肖像',
      '比较 Apollo 17 与 Apollo 8 的照片，观察前景如何改变取景。',
    ),
    disk,
    rise,
  ]
}
function library(arm) {
  const rules = list(
    arm === 'A' ? 'split' : 'stacked',
    '读者服务',
    '预约自提',
    '周一仍可在室外还书。',
    ['自提开放时间为周二至周五', '请在预约期限内取书', '逾期的预约将取消'],
  )
  if (arm === 'C')
    return [line('reading', '一', '周一可以还书，不能进馆', '闭馆整理期间请用室外还书箱'), rules]
  return [
    cover(arm === 'A' ? 'hero' : 'wide', '馆务通知', '周一闭馆整理', '室外还书箱照常开放。'),
    rules,
  ]
}
function minutes(arm) {
  const approval = list(
    arm === 'A' ? 'stacked' : 'split',
    '项目纪要',
    '发布条件',
    '负责人为 Lin。',
    ['Pilot 已获准内部试用', '公开发布须经验收会批准', '发布日期尚未确定'],
  )
  if (arm === 'C')
    return [line('reading', '✓', 'Pilot 只获准内部试用', 'Owner   /   Lin'), approval]
  return [
    cover(
      arm === 'A' ? 'wide' : 'hero',
      '项目组   /   Pilot',
      '试用决议',
      '本次会议批准内部试用。公开发布仍需单独审批。',
    ),
    approval,
  ]
}
function lamp(arm) {
  const label = 'Folding desk lamp'
  const product = { wordmark: 'Luma', color: '143B38', heightsCm: [18, 42] }
  const opening = cover(
    arm === 'A' ? 'hero' : 'wide',
    label,
    product.wordmark,
    arm === 'C'
      ? 'Only the folded lamp fits a 20 cm shelf.'
      : 'Two heights for storage and use. Cable power only.',
  )
  const diagram = slide('Scene', arm === 'A' ? 'wide' : 'rail', {
    label: 'Height   /   centimetres',
    title: 'Folded and open',
    body: 'Left, folded. Right, fully open. Both heights start at the base.',
    source: 'Height to scale   /   Schematic only   /   Cable power required',
    specimen: {
      kind: 'nodes',
      nodes: product.heightsCm.map((cm, i) => ({
        text: cm + ' cm',
        x: i * 0.5 + 0.32,
        y: heightLabelY(cm, product.heightsCm[1]),
        w: 0.16,
        h: 0.22,
        shape: 'rectangle',
        fill: 'card',
        size: 17,
      })),
    },
  })
  const end =
    arm === 'C'
      ? line(
          'reading',
          '+',
          '2 cm to spare when folded',
          '18 cm folded   /   20 cm shelf   /   Cable power only',
        )
      : line(
          arm === 'A' ? 'centered' : 'reading',
          '↕',
          '18 cm folded, 42 cm open',
          'Check the height of the shelf before storing',
        )
  return { slides: [opening, diagram, end], product }
}
export function wavePlan(id, arm) {
  const task = briefs.find((b) => b.id === id)
  need(
    waveIds.includes(id) && task.split === 'development' && ['A', 'B', 'C'].includes(arm),
    'Unknown wave treatment',
  )
  if (id === 'route')
    return directionPlan(id, { A: 'baseline', B: 'path', C: 'compare' }[arm], arm === 'C')
  const slides = { returns, queue, earth, library, minutes }[id](arm)
  return assemble(task, slides)
}
export function developmentPlan(id, arm) {
  need(
    developmentIds.includes(id) && ['A', 'B', 'C'].includes(arm),
    'Unknown development treatment',
  )
  if (waveIds.includes(id)) return wavePlan(id, arm)
  if (id === 'operations') {
    const source = operationsSource()
    return {
      source,
      plan: planRequestStory(source, { trend: arm === 'B', showDelta: arm === 'C' }),
    }
  }
  const { slides, product } = lamp(arm)
  return assemble(
    briefs.find((t) => t.id === id),
    slides,
    product,
  )
}
function assemble(task, slides, product) {
  const { id } = task
  need(slides.length === task.pages, 'Wrong wave length')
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
    slides: slides.map(({ type, layoutId, data }, i) => ({
      type,
      title: data.title ?? data.quote,
      purpose: data.body ?? data.subtitle ?? data.attribution ?? data.paragraphs[0],
      layoutIntent: layoutId,
      rhythm: i === 0 ? 'anchor' : i === 1 ? 'dense' : 'breathing',
    })),
  }
  if (product) {
    lock.productStudy = product
    lock.brand = { colors: { wordmark: product.color } }
    content.meta.style = productStyle(product)
  }
  return {
    source: { ...task, ...(id === 'earth' ? { photo: true } : {}) },
    plan: { content, lock },
  }
}

// Held-out authoring supplies copy and data only. Layout choices are fixed here.
export function formalPlan(id, arm, inputs) {
  if (developmentIds.includes(id)) return developmentPlan(id, arm)
  const task = briefs.find((t) => t.id === id)
  need(task?.split === 'holdout' && ['A', 'B', 'C'].includes(arm), 'Unknown held-out topic')
  const item = inputs[id]
  const copy = arm === 'C' ? item.conclusion : item.base
  const product =
    task.category === 'product' ? { wordmark: item.wordmark, color: item.color } : undefined
  if (product)
    need(
      task.required.some((r) => r.includes(item.wordmark) && r.includes('#' + item.color)),
      'Unverified brand',
    )
  const slides = [
    cover(
      arm === 'A' ? 'hero' : 'wide',
      item.label,
      product?.wordmark ?? copy.title,
      copy.subtitle,
    ),
  ]
  if (task.category === 'business') {
    const charts = item.charts.map(({ caption, name, values }) => ({
      kind: 'column',
      caption,
      data: { categories: item.categories, series: [{ name, values }] },
    }))
    need(
      charts.length === 2 &&
        charts.every((c) => c.data.series[0].values.length === item.categories.length),
      'Incomplete comparison',
    )
    slides.push(
      slide('Comparison', arm === 'B' ? 'rail' : 'wide', {
        label: item.detail,
        title: copy.heading,
        body: copy.body,
        source: item.source,
        specimen: { kind: 'charts', charts },
      }),
    )
  } else {
    slides.push(
      list(arm === 'A' ? 'stacked' : 'split', item.detail, copy.heading, copy.body, copy.items),
    )
  }
  if (task.pages === 3)
    slides.push(line(arm === 'A' ? 'centered' : 'reading', item.mark, copy.close, copy.note))
  return assemble(task, slides, product)
}
