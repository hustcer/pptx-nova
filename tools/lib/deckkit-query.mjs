// Maintainer probes only. A successful study does not register a production layout.
import { isDeepStrictEqual as same } from 'node:util'
import { loadCatalog } from '../../pptx-nova/assets/deckkits/shared/core-primitives.kit.mjs'
import { validateDeckkitContent } from '../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import { planRequestStory, proofSlide } from '../../pptx-nova/scripts/lib/create/request-story.mjs'
import { planRouteStudy, buildRouteStudy } from '../../pptx-nova/scripts/lib/create/route-study.mjs'
import { canonicalSha256V1 } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import {
  describeTrialPage,
  hasPhotoDetail,
} from '../../pptx-nova/scripts/lib/deckkits/capability-fit.mjs'
import { directionPlan } from './design-directions.mjs'

const routeInputs = [
  'audience',
  'brief',
  'pages',
  'assets',
  'caption',
  'copy',
  'copyFor',
  'source.kind',
  'source.coordinates',
  'source.direction',
  'source.focus',
  'source.places',
  'source.before',
  'source.after',
]
const routeLimits = [
  '三页，3–5 站，提案移除一个内部焦点站。示意坐标不能用于测距。',
  '实测平面图须提供 source.reference，非拓扑站点须提供 x、y。',
  '可选照片仅限试验槽 route.subject，需已核验的近正方形 subject.jpg。无锚点不裁切。',
]
const queries = {
  'ordered-comparison': {
    role: '按同一季度顺序对照请求量和估算失败次数',
    required: ['sourceLabel', 'keys', 'requests', 'success', 'statements'],
    limits: [
      '仅支持 Q1–Q4，各季度以全部请求为分母。两图单位独立，不能直接比较柱高。',
      '估算次数不能推出受影响人数或因果关系。',
    ],
  },
  'directed-path': {
    role: '沿有向路径核对原路线与提案，区分物理路径和逻辑交接',
    required: routeInputs,
    limits: [...routeLimits, '物理箭头为独立自由曲线，移动节点不会自动跟随。逻辑连接符绑定节点。'],
  },
  'overview-detail': {
    role: '从全貌定位同一焦点及其前后两站',
    required: routeInputs,
    limits: [...routeLimits, '局部只表达交接顺序，不保留空间比例。'],
  },
}

function comparison(ops, source, specimen) {
  const charts = ops.filter((o) => o.op === 'add-chart')
  if (charts.length !== 2 || !charts.every((o) => same(o.data.categories, source.keys)))
    throw Error('Expected two native charts in source order')
  return {
    categories: source.keys,
    series: charts.map((o, i) => ({
      ...o.data.series[0],
      caption: specimen.charts[i].caption,
    })),
  }
}

function route(view, ops) {
  const panels = view.panels.map(({ kind, stations }) => ({
    kind,
    stations: stations.map((s) => s.id),
  }))
  for (const kind of ['logical', 'physical']) {
    const op = kind === 'logical' ? 'add-connector' : 'add-freeform'
    const count = panels
      .filter((p) => p.kind === kind)
      .reduce((n, p) => n + p.stations.length - 1, 0)
    if (ops.filter((o) => o.op === op).length !== count) throw Error('Missing ' + kind + ' path')
  }
  return { panels, picture: view.picture ?? null }
}

function preparePlan(data, input) {
  if (input !== undefined)
    return data ? planRequestStory(input, { showDelta: true }) : planRouteStudy(input)
  return data
    ? directionPlan('operations', 'paired', true).plan
    : directionPlan('route', 'compare', true).plan
}

export function queryDeckkit(query, input, assets) {
  if (!Object.hasOwn(queries, query))
    throw Error('Expected one of ' + Object.keys(queries).join(', '))
  const data = query === 'ordered-comparison'
  const plan = preparePlan(data, input)
  const { content, lock } = plan
  const source = data ? lock.requestStory.input : lock.routeStudy.task
  if ((data && source.photo) || (assets && !source.photo))
    throw Error('Unexpected assets for this input')
  const validation = validateDeckkitContent(content)
  const { valid, errors, warnings, entry } = validation
  if (!valid) throw Error(errors.map((e) => e.message).join('\n'))
  const patch = data ? plan.patch : buildRouteStudy(content, lock, assets).patch
  if (source.photo?.span < 1 && !hasPhotoDetail(patch.ops))
    throw Error('Photo detail is too small to survive PPTX crop precision')
  const overview = source.comparisonFirst ? 1 : 0
  const detail = overview + 1
  const views = data ? { paired: proofSlide } : { overview, detail }
  if (query === 'directed-path') views.comparison = source.comparisonFirst ? 0 : 2
  const pages = Object.entries(views).map(([view, i]) => {
    const slide = content.slides[i]
    const ops = patch.ops.filter((op) => op.slide === i)
    return {
      ...describeTrialPage(validation, slide, i, ops),
      view,
      ...(data
        ? comparison(ops, source, slide.data.specimen)
        : route(lock.routeStudy.views[i], ops)),
    }
  })
  const { id, version, readiness } = entry
  const report = {
    schemaVersion: 'deckkit-study-query/v1',
    query,
    ...queries[query],
    scope: 'study-only',
    deckkit: { id, version, readiness },
    unknown: loadCatalog()
      .entries.map((k) => k.id)
      .filter((k) => k !== id),
    sourceHash: canonicalSha256V1(source),
    ...(data ? {} : { focus: source.source.focus, coordinates: source.source.coordinates }),
    capacity: { status: 'pass', checkedPages: content.slides.length, warnings },
    evidence: 'patch',
    pages,
  }
  return { report, source, plan, patch }
}
