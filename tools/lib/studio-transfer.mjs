// A fixed, non-production transfer study. Both designs take the same source;
// only documented slide inputs go through Create. No generated patch edits.
import { assessVisualPlan } from '../../pptx-nova/scripts/lib/create/visual-plan.mjs'
import { need, same } from './study-evidence.mjs'

export function reviseStudio(input) {
  const { revision, ...source } = input
  for (const key of ['stores', 'samples']) {
    const byId = new Map(source[key].map((row) => [row.id, row]))
    same(revision[key].toSorted(), [...byId.keys()].sort(), 'Invalid ' + key + ' reorder')
    source[key] = revision[key].map((id) => byId.get(id))
  }
  same(revision.order.toSorted(), source.order.toSorted(), 'Invalid page reorder')
  return { ...source, order: revision.order, steps: revision.steps, offset: revision.offset }
}

function rect(id, tone, x, y, w, h, label) {
  return {
    id,
    tone,
    points: [
      [x, y],
      [x + w, y],
      [x + w, y + h],
      [x, y + h],
    ],
    ...(label ? { label } : {}),
  }
}
const node = (text, x, y, w, h, fill = 'card', size = 18) => ({
  text,
  x,
  y,
  w,
  h,
  fill,
  size,
  shape: 'rectangle',
})

function framing({ frames, offset }) {
  const artwork = [],
    nodes = []
  for (const [i, caption] of frames.entries()) {
    const x = (i % 2) * 514,
      y = Math.floor(i / 2) * 535
    const center = x + Math.round(486 * (i === 1 ? offset : 0.5))
    const w = [76, 76, 34, 152][i],
      h = [300, 300, 130, 438][i]
    artwork.push(rect('view' + i, 'mist', x, y, 486, 465))
    // One gabled studio, with its door and roof moving together.
    const l = center - w / 2,
      r = center + w / 2,
      b = y + 465,
      t = b - h
    artwork.push(
      {
        id: 'house' + i,
        tone: 'sea',
        points: [
          [l, b],
          [l, t + Math.round(h / 4)],
          [center, t],
          [r, t + Math.round(h / 4)],
          [r, b],
        ],
      },
      rect(
        'door' + i,
        'signal',
        center - Math.round(w / 11),
        b - Math.round(h / 3),
        2 * Math.round(w / 11),
        Math.round(h / 3),
      ),
    )
    const width = [0.19, 0.19, 0.115, 0.36][i],
      height = [0.33, 0.33, 0.18, 0.45][i]
    nodes.push(
      node(
        caption,
        center / 1000 - width / 2,
        b / 1000 - height,
        width,
        height,
        i === 1 ? 'line' : 'card',
        i === 2 ? 13 : 18,
      ),
    )
  }
  return { artwork, nodes }
}
function processStudy({ steps, proof }) {
  const artwork = [],
    nodes = []
  const width = 1000 / steps.length
  for (const [i, name] of steps.entries()) {
    const x = Math.round(i * width),
      end = Math.round((i + 1) * width) - 11
    const y = name === proof ? 30 : 330
    artwork.push({
      id: 'step' + i,
      label: name,
      tone: name === proof ? 'accent' : 'sea',
      points: [
        [x, y],
        [end - 24, y],
        [end, (y + 970) / 2],
        [end - 24, 970],
        [x, 970],
        [x + 24, (y + 970) / 2],
      ],
    })
    const pitch = 1 / steps.length
    nodes.push(
      node(
        String(i + 1) + '  ' + name,
        name === proof ? 0.23 : 0.31,
        i * pitch,
        name === proof ? 0.54 : 0.38,
        pitch - 0.027,
        name === proof ? 'line' : 'card',
        14,
      ),
    )
  }
  return { artwork, nodes }
}
function swatches(samples) {
  return {
    artwork: samples.map((s, i) => rect(s.id, s.tone, 10 + 250 * i, 70, 230, 860, s.name)),
    nodes: samples.map((s, i) => node(s.name, 0.01 + i * 0.25, 0.1, 0.23, 0.8, s.fill)),
  }
}
export function studioPlan(input, deckkit) {
  need(['editorial-photo', 'cartesian'].includes(deckkit), 'Unknown study design')
  const photo = deckkit === 'editorial-photo'
  const { stores, frames, steps, proof, samples, brand, brief, order } = input
  const rates = stores.map((s) => {
    need(s.area > 0 && Number.isFinite(s.sales), 'Missing sales or area')
    return s.sales / s.area
  })
  need(
    rates.every((r) => Number.isFinite(r) && r > 0),
    'Missing sales or area',
  )
  const peak = rates.indexOf(Math.max(...rates))
  need(rates.filter((n) => n === rates[peak]).length === 1, 'Ambiguous store leader')
  const leaderName = stores[peak].name
  const rows = [
    ['门店', '面积（㎡）', '坪效（元/㎡）'],
    ...stores.map((s, i) => [s.name, String(s.area), String(rates[i])]),
  ]
  const chart = {
    categories: stores.map((s) => s.name),
    series: [{ name: '每平方米百元', values: rates.map((n) => n / 100) }],
  }
  const dataSource = '模拟月报　/　坪效为月销售额除以面积'
  const opening = {
    label: brand + '   /   STUDIO NOTES',
    title: '从门店到样张',
    body: '先看每平方米的销售额，再走进工坊，看看一张照片如何定稿。',
  }
  const store = {
    label: '01   /   STORES',
    title: leaderName + '店的坪效最高',
    body: '三家店按相同月份比较。面积以平方米计，坪效以每平方米的销售额计。',
  }
  const sales = {
    label: '02   /   SALES',
    title: leaderName + '店每平方米售出 ' + rates[peak] + ' 元',
    body: stores.map((s, i) => s.name + '  ' + rates[i] + ' 元').join('\n'),
    source: '模拟月报　/　图中以百元为单位',
  }
  const proofIndex = steps.indexOf(proof)
  need(
    proofIndex > 0 && proofIndex < steps.length - 1 && new Set(steps).size === steps.length,
    'Missing or ambiguous proof step',
  )
  const exhibits = {
    framing: {
      label: 'FRAMING',
      title: '同一间工坊，四种取景',
      body: '上排比较居中和偏置，下排比较远景和近景。注意主体与边界的距离。',
      source: photo ? '取景示意　/　按行阅读' : '矩形代表主体　/　按行阅读',
      kind: 'quadrants',
      items: frames,
      focus: 1,
      ...framing(input),
    },
    proof: {
      label: 'WORKFLOW',
      title: '第 ' + (proofIndex + 1) + ' 步，先看纸上效果',
      body:
        (photo ? '从左向右读。' : '从上向下读。') + '到' + proof + '时，先确认明暗和纸纹，再继续。',
      source: '工序示意　/　突出显示打样环节',
      kind: 'sequence',
      items: steps,
      focus: proofIndex,
      ...processStudy(input),
    },
    paper: {
      label: 'PAPER',
      title: '四种纸样，按标签找实物',
      body: '请对照实物观察纸面纹理。色块只区分纸种，未提供用量比例。',
      source: '分类示意　/　非实物色值',
      kind: 'palette',
      items: samples.map((s) => s.name),
      focus: samples.findIndex((s) => s.id === 'grain'),
      ...swatches(samples),
    },
  }
  const deliveryRequirements = [
    ['talk', 'speaker-notes', '讲稿', '逐页核对讲述内容'],
    ['fade', 'transition', '转场', '核对淡入'],
    ['build', 'animation', '元素动画', '确认焦点身份'],
  ]
  const slides = [],
    outlineSlides = [],
    pages = [],
    notes = [],
    ops = [],
    requirements = []
  function requireObject(id, kind, quote, scope, verify, count) {
    requirements.push({ id, kind, quote, scope, verify, ...(count ? { count } : {}) })
  }
  for (const [index, pageId] of order.entries()) {
    const shape = (role) => 'S' + index + '_' + role
    const targets = {},
      objects = []
    const bind = (id, kind, quote, names, items) => {
      requireObject(
        id,
        kind,
        quote,
        [index + 1],
        '核对' + quote + '与原稿的对应关系',
        items?.length,
      )
      targets[id] = names.map(shape)
      objects.push({ requirement: id, kind, ...(items ? { items } : {}) })
    }
    let slide,
      action = 'Body'
    const make = (type, layoutId, data) => ({ type, layoutId, data, pageId })
    const exhibit = (data, nodes) =>
      make('cartesianExhibitSlide', 'wide', { ...data, specimen: { kind: 'nodes', nodes } })
    if (pageId === 'opening') {
      slide = photo
        ? make('photoStatementSlide', 'statement', opening)
        : make('cartesianCoverSlide', 'hero', {
            label: opening.label,
            title: opening.title,
            subtitle: opening.body,
          })
      action = 'Title'
    } else if (pageId === 'stores') {
      if (photo) {
        slide = make('photoTableSlide', 'illustrated-table', {
          ...store,
          rows: rows.map(([item, start, duration]) => ({ item, start, duration })),
          artwork: stores.map((s, i) => {
            const h = Math.round((940 * rates[i]) / rates[peak])
            return rect(
              s.id,
              i === peak ? 'accent' : 'sea',
              50 + 334 * i,
              970 - h,
              232,
              h,
              s.name + ' ' + rates[i],
            )
          }),
        })
        bind('table', 'native-table', '门店面积', ['Log'])
        action = 'Art_' + stores[peak].id
      } else {
        slide = exhibit(
          { ...store, source: dataSource },
          stores.map((s, i) =>
            node(
              s.name + '\n' + s.area + ' ㎡\n' + rates[i] + ' 元/㎡',
              i * 0.34,
              0.12,
              0.32,
              0.76,
              i === peak ? 'line' : 'card',
            ),
          ),
        )
        action = 'ExhibitNode' + peak
      }
    } else if (pageId === 'sales') {
      slide = photo
        ? make('photoChartSlide', 'chart', { ...sales, chart })
        : make('cartesianAnalyticalSlide', 'rail', {
            ...sales,
            specimen: {
              kind: 'charts',
              charts: [
                {
                  kind: 'column',
                  caption: '月坪效（百元/平方米）',
                  yScale: { min: 0, max: Math.ceil(rates[peak] / 500) * 5, majorUnit: 5 },
                  data: chart,
                },
              ],
            },
          })
      bind('chart', 'native-chart', '坪效', [photo ? 'Time' : 'ExhibitChart0'])
    } else {
      const { label, title, body, source, kind, items, focus, artwork, nodes } = exhibits[pageId]
      slide = photo
        ? make('photoStorySlide', 'panoramic-band', {
            label,
            title,
            body,
            captions: [source],
            artwork,
          })
        : exhibit({ label, title, body, source }, nodes)
      const roles = items.map((_, i) =>
        !photo ? 'ExhibitNode' + i : 'Art_' + (pageId === 'framing' ? 'view' + i : artwork[i].id),
      )
      bind(
        pageId,
        kind,
        { framing: '取景四象限', proof: '打样顺序', paper: '纸样色谱' }[pageId],
        roles,
        items,
      )
      action = photo && pageId === 'framing' ? 'Art_house1' : roles[focus]
    }
    slides.push(slide)
    for (const [id, kind] of deliveryRequirements) objects.push({ requirement: id, kind })
    targets.build = [shape(action)]
    const title = slide.data.title
    const text = {
      opening: '请先想一个问题，最大的店每平方米卖得也最多吗？接下来再看工作室怎样检查样张。',
      framing:
        '先遮住下排，比较上排第二个主体的位置。它靠近' +
        (input.offset < 0.5 ? '左' : '右') +
        '边。再看下排，主体占画面的大小有什么变化？',
      paper: '先找到粗纹纸，再对照哑光纸。我们手头只有纸种清单，不能从图中推算消耗比例。',
      proof:
        '请在第 ' +
        (proofIndex + 1) +
        ' 步停下来。' +
        steps[proofIndex - 1] +
        '之后先' +
        proof +
        '，看清纸纹和暗部细节，再' +
        steps[proofIndex + 1] +
        '。',
      sales: '从同一月份的销售额和面积出发，逐店核对。' + sales.body + '。图中以百元为单位。',
      stores: '请先找到' + leaderName + '店，比较它与另外两家的面积和坪效。',
    }[pageId]
    notes.push({ pageId, title, text })
    const outlineSlide = {
      pageId,
      purpose: title,
      layoutIntent: text,
      proofObject: { kind: slide.type, proves: title },
      rhythm: index ? 'dense' : 'anchor',
      visualDensity: 'medium',
      objects,
    }
    outlineSlides.push(outlineSlide)
    pages.push({
      ...outlineSlide,
      index,
      title,
      slideType: slide.type,
      macroLayout: slide.layoutId,
      targets,
    })
    ops.push(
      { op: 'set-slide-transition', slide: index, kind: 'fade', duration: 450 },
      {
        op: 'set-slide-animations',
        slide: index,
        mode: 'replace',
        animations: [
          {
            shape: { name: shape(action) },
            trigger: 'after-previous',
            effect: 'fade',
            duration: 350,
          },
        ],
      },
    )
  }
  for (const [id, kind, quote, verify] of deliveryRequirements)
    requireObject(id, kind, quote, 'all', verify)
  const visualPlan = {
    schemaVersion: 'pptx-nova-visual-plan/v1',
    audience: '摄影工坊店长',
    setting: '月会',
    question: '如何从销售比较转到打样检查？',
    answer: '先核对坪效，再检查取景、打样与纸种。',
    requirements,
  }
  const outline = { visualPlan, slides: outlineSlides }
  const planning = assessVisualPlan(outline, brief)
  need(!planning.errors.length, planning.errors.join(', '))
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'studio',
    objective: brief,
    canvas: { format: 'ppt169' },
    deckkit: { id: deckkit },
    artDirection: {
      mode: 'read',
      audience: visualPlan.audience,
      idea: visualPlan.answer,
      visualAnchor: '门店比较与打样位置',
      intentionalRestraint: '不推断纸样用量',
    },
    slides: pages,
    outline,
    visualPlanSha256: planning.planSha256,
    delivery: { schemaVersion: 'pptx-nova-delivery/v1', notes },
  }
  return {
    lock,
    content: {
      meta: { deckkit, designScope: 'excerpt', ...(photo ? { photoPalette: 'graphite' } : {}) },
      slides,
    },
    choreography: { schemaVersion: 'pptx-patch/v1', ops },
  }
}
