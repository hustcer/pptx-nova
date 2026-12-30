import * as impact from '../../../assets/deckkits/clear-impact/clear-impact.kit.mjs'
import * as editorial from '../../../assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import * as cartesian from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import * as midnight from '../../../assets/deckkits/midnight-pulse/midnight-pulse.kit.mjs'
import * as skyCompass from '../../../assets/deckkits/sky-compass/sky-compass.kit.mjs'
import * as tealJournal from '../../../assets/deckkits/teal-journal/teal-journal.kit.mjs'
import * as paperScholar from '../../../assets/deckkits/paper-scholar/paper-scholar.kit.mjs'
import * as blueResearch from '../../../assets/deckkits/blue-research/blue-research.kit.mjs'
import * as mckinseyBlue from '../../../assets/deckkits/mckinsey-blue/mckinsey-blue.kit.mjs'
import * as consultingDark from '../../../assets/deckkits/consulting-dark/consulting-dark.kit.mjs'
import { diagramContent, diagramPages } from '../create/diagram-input.mjs'
import { validateDeckkitContent } from '../../../assets/deckkits/shared/validate-deckkit.mjs'
import { planStory } from '../create/decision-story.mjs'
import { storyVersion } from '../create/story-links.mjs'
import { createAssetContext } from '../assets/asset-manifest.mjs'
import { subjectCrop } from '../images/geometry.mjs'
import { routeEvidence } from '../create/route-evidence.mjs'
import { requestComparison } from '../create/request-comparison.mjs'
import { planRequestStory, proofSlide } from '../create/request-story.mjs'
import { buildRouteStudy, planRouteStudy, verifyStudyPhoto } from '../create/route-study.mjs'

function need(ok, message) {
  if (!ok) throw Error(message)
}

function excerpt(kit, slides, audience, restraint, assets) {
  const { id, colors, fonts } = kit.DESIGN
  const content = { meta: { deckkit: id, designScope: 'excerpt' }, slides }
  const objective = slides[0].data.title
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective,
    artDirection: { mode: 'read', audience, idea: objective, restraint },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id },
    colors,
    fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    assumptions: [restraint],
    slides: slides.map(({ type, layoutId, data }, i) => ({
      type,
      title: data.title,
      purpose: data.subtitle ?? data.body,
      layoutIntent: layoutId,
      rhythm: i ? 'dense' : 'anchor',
    })),
  }
  const { patch, designCheck } = kit.createDeck(content, { assets })
  need(designCheck.status === 'pass', 'Target design check failed')
  return { content, lock, patch }
}

function ordered(input) {
  const { categories, series, source, audience, opening, volume, rate, proof, formula, close } =
    requestComparison(input, { showDelta: true })
  const base = { document: opening.title, source }
  const quote = formula.terms.join(' ')
  const cells = categories.map((key, i) => [
    key,
    String(series.volume.values[i]),
    String(series.rate.values[i]),
    String(series.failures.values[i]),
  ])
  const table = {
    type: 'impactComparisonSlide',
    layoutId: 'side',
    data: {
      ...base,
      section: proof.label,
      title: proof.title,
      subtitle: proof.body,
      columns: ['季度', '请求量 · 千次', '成功率 · %', '估算失败 · 次'].map((label, i) => ({
        label,
        weight: i ? 1.3 : 0.8,
        kind: i ? 'number' : 'text',
      })),
      rows: cells.map((cells) => ({ cells })),
      metrics: [0, categories.length - 1].map((i) => ({
        value: String(series.failures.values[i]),
        unit: series.failures.unit,
        label: categories[i] + ' 估算失败',
      })),
      tableNote: formula.attribution,
      evidence: quote,
    },
  }
  const charts = [series.volume, series.failures].map(({ name, unit, values }, i) => ({
    type: 'impactChartSlide',
    layoutId: i ? 'chartRight' : 'chartLeft',
    data: {
      ...base,
      section: name,
      title: i ? proof.title : volume.title,
      subtitle: i ? rate.body : volume.body,
      seriesName: name,
      unit,
      points: categories.map((label, j) => ({
        label,
        value: values[j],
        focus: j === categories.length - 1,
      })),
      notes: i
        ? [
            { label: rate.label, body: quote },
            { label: close.label, body: formula.attribution },
          ]
        : [
            { label: rate.label, body: '按各季度全部请求计算，详见首页对照表。' },
            { label: '统计口径', body: close.contact },
          ],
      summary: i ? close.cta : opening.subtitle,
    },
  }))
  return {
    plan: excerpt(impact, [table, ...charts], audience, close.contact),
    chartSlides: [1, 2],
    scope: '同序双指标与成功率，首页原生对照表，随后两张可编辑柱图。',
    limits: ['两图分列相邻页面，不能满足同页双图要求。'],
  }
}

function handoff(task) {
  const { before, after, focus, byId, detail: path } = routeEvidence(task)
  need(!task.photo, 'Use a route without photos for the handoff comparison')
  const label = (id) => byId.get(id).label
  const list = (ids) => ids.map((id) => id + label(id)).join(' → ')
  const brief = {
    schemaVersion: storyVersion,
    document: '路线复核',
    audience: task.audience,
    source: task.caption,
    opening: {
      section: '提案',
      title: task.copy[2].title,
      thesis: task.copy[0].title,
      reason: task.copy[0].body,
      scope: '原路线经过 ' + focus + ' ' + label(focus) + '，提案绕过该站。',
    },
    baseline: {
      section: '站点对照',
      title: '提案比原路线少一站',
      bridge: '按经过的站点计数，包含起点和终点。',
      series: '经过站点',
      unit: '站',
      direction: 'decrease',
      points: [
        { label: '原路线', value: before.length },
        { label: '提案', value: after.length },
      ],
      notes: [
        { label: '原路线', body: list(before) },
        { label: '提案', body: list(after) },
      ],
      summary: '站数变化不能证明节省了时间。',
    },
    route: {
      section: '原路线',
      title: task.copy[1].title,
      bridge: '实线箭头表示原路线的交接顺序，不表示实际行走方向。',
      path,
      steps: path.map((id, i) => ({
        id,
        title: id + ' ' + label(id),
        body: ['上一站', '原交接点', '下一站'][i],
      })),
      feedback: '复核时沿虚线回看起点，虚线不表示返程。',
      assurance:
        '提案直连 ' + path[0] + ' 和 ' + path[2] + '，绕过 ' + focus + ' ' + label(focus) + '。',
    },
    decision: {
      section: '待确认',
      title: '绕过 ' + focus + ' 后，原职责由谁承担？',
      bridge: '以下问题需要在更改路线前确认。',
      items: [
        {
          step: focus,
          ask: '确认职责去向',
          impact: '提案不经过该站',
          owner: '待确认',
          due: '未指定',
        },
      ],
      consequence: '确认职责后再评估提案，不能用站数推算工时。',
    },
  }
  return {
    plan: planStory(brief),
    scope: '原路线的三站逻辑交接。原路线与提案另列站序。',
    limits: ['没有迁移物理轨迹、坐标或同尺度对照。反馈虚线只表示回看。'],
  }
}

function pictures(task, assets) {
  const { before, detail, byId } = routeEvidence(task)
  const { photo } = task
  need(
    photo?.anchor && photo.span < 1,
    'Overview/detail transfer requires a verified photo anchor and a tighter crop',
  )
  const { entry, path } = verifyStudyPhoto(photo, assets)
  const views = ['overview', 'detail']
  const { sourcePixels } = entry.pptxUse
  const { width, height } = sourcePixels
  const type = 'photoStorySlide'
  const layouts = ['editorial-left', 'editorial-right']
  const entries = layouts.map((layout, i) => {
    const [, , w, h] = editorial.DESIGN.photo.families[type].variants[layout].regions.image
    const use = { slotId: 'photo.1', sourcePixels, fitPolicy: i ? 'cover' : 'contain' }
    if (i)
      use.resolvedCrop = subjectCrop(width / height, w / h, {
        mode: 'focal',
        focalPoint: photo.anchor,
        zoom: 1 / photo.span,
      })
    // Replacing the slot metadata can discard pptxUse.path. Pin the verified
    // local file so neither view can fall back to a different source.path.
    return { ...entry, path, id: views[i], pptxUse: use }
  })
  const manifest = { schemaVersion: 'pptx-nova-assets-manifest/v1', entries }
  const slides = views.map((view, i) => {
    const { label, title, body } = task.copy[i]
    const sequence = (i ? detail : before).map((id) => id + ' ' + byId.get(id).label).join(' → ')
    return {
      type,
      layoutId: layouts[i],
      imageSlots: { 'photo.1': view },
      data: {
        label,
        title,
        body: body + '\n' + sequence,
        captions: [(i ? '局部' : '全貌') + '   /   ' + photo.credit + '   ·   ' + task.caption],
      },
    }
  })
  return {
    plan: excerpt(
      editorial,
      slides,
      task.audience,
      task.caption,
      createAssetContext(manifest, assets.manifestPath),
    ),
    manifest,
    scope: '同图全貌与局部。保留站点编号、顺序与署名。',
    limits: ['按目标画框重新取景。站序用文字标示，不提供绑定连接符。'],
  }
}

function paired(input) {
  return {
    plan: planRequestStory(input, { showDelta: true }),
    chartSlides: [proofSlide],
    scope: '同页两张原生柱图，各自保留单位和季度顺序。',
    limits: ['仅支持按 Q1–Q4 全部请求估算失败次数。'],
  }
}

function route(input, assets) {
  const { content, lock } = planRouteStudy(input)
  const { patch } = buildRouteStudy(content, lock, assets)
  return {
    plan: { content, lock, patch },
    scope:
      input.photo?.span < 1
        ? '全图与锚点裁切，局部交接使用绑定连接符。'
        : '保留原路线与提案，局部交接使用绑定连接符。',
    limits: [
      input.source.coordinates === 'topology'
        ? '只表达逻辑顺序。'
        : '物理路径是独立自由曲线，移动节点不会自动重连。',
      ...(input.source.coordinates === 'schematic' ? ['示意坐标不能用于测距。'] : []),
      ...(input.photo && !(input.photo.span < 1) ? ['保留全图，局部只展示交接顺序。'] : []),
    ],
  }
}

function regionStudy(content, assets) {
  need(
    content.meta?.deckkit === 'editorial-photo' && !content.photo,
    'Expected Editorial Photo content with registered drawing regions',
  )
  need(
    content.slides?.some((slide) => slide.data?.artwork?.length),
    'Supply at least one drawing in data.artwork',
  )
  const { patch } = editorial.createDeck(content, { assets })
  return {
    plan: { content, patch },
    scope: 'Editable contours in registered Editorial Photo regions.',
    limits: ['Check visible contact, occlusion and label placement on the actual render.'],
  }
}

const diagramAdapter = (kit) => (input, assets) => {
  const content = diagramContent(kit.DESIGN.id, input)
  const { patch, designPlan } = kit.createDeck(content, { assets })
  return {
    plan: { content, patch },
    diagrams: diagramPages(designPlan.layouts, content.slides),
    scope: 'Editable native diagrams with checked labels and layout capacity.',
    limits: ['Review reading order, links and actual type at presentation size.'],
  }
}

const adapters = {
  'native-diagram': {
    cartesian: diagramAdapter(cartesian),
    'editorial-photo': diagramAdapter(editorial),
    'midnight-pulse': diagramAdapter(midnight),
    'sky-compass': diagramAdapter(skyCompass),
    'teal-journal': diagramAdapter(tealJournal),
    'paper-scholar': diagramAdapter(paperScholar),
    'blue-research': diagramAdapter(blueResearch),
    'mckinsey-blue': diagramAdapter(mckinseyBlue),
    'consulting-dark': diagramAdapter(consultingDark),
  },
  'ordered-comparison': { cartesian: paired, 'clear-impact': ordered },
  'directed-path': { cartesian: route, 'clear-impact': handoff },
  'overview-detail': { cartesian: route, 'editorial-photo': pictures },
  'region-artwork': { 'editorial-photo': regionStudy },
}

export function hasCapabilityFit(id, query) {
  return Object.hasOwn(adapters, query) && Object.hasOwn(adapters[query], id)
}

// Both registered photo frames are at least as wide as the square source.
// Vertical trimming alone can come from cover fit, even with no focal zoom.
export function hasPhotoDetail(ops) {
  const images = ops.filter((o) => o.op === 'add-image')
  if (images.length !== 2 || images[0].assetSource.path !== images[1].assetSource.path) return false
  const cropOf = (image) =>
    ops.find((o) => o.op === 'set-image' && o.slide === image.slide && o.shape?.name === image.name)
      ?.crop
  const full = cropOf(images[0])
  const detail = cropOf(images[1])
  return (
    (!full || Object.values(full).every((v) => v === 0)) &&
    [detail?.left, detail?.right].some((v) => Math.trunc(v * 1e5) > 0)
  )
}

export function describeTrialPage({ entry, designCapacity }, { type, data }, i, ops) {
  const contract = entry.layoutContract.slideTypes[type]
  const capacity = designCapacity.find((c) => c.slideIndex === i)
  need(
    capacity && contract?.allowedLayoutIds.includes(capacity.layoutId),
    'No registered layout for ' + type,
  )
  const native = {}
  for (const { op } of ops)
    if (op.startsWith('add-') && op !== 'add-slide')
      native[op.slice(4)] = (native[op.slice(4)] ?? 0) + 1
  return {
    page: i + 1,
    type,
    title: data.title ?? data.quote?.replaceAll('\n', ' '),
    layoutId: capacity.layoutId,
    requiredSlots: contract.requiredSlots,
    fit: capacity.components,
    native,
  }
}

export function fitCapability(id, query, input, assets) {
  need(hasCapabilityFit(id, query), 'No registered fit for this capability')
  const target = adapters[query][id](input, assets)
  const { content, patch } = target.plan
  if (input.photo?.span < 1)
    need(hasPhotoDetail(patch.ops), 'Photo detail is too small to survive PPTX crop precision')
  const validation = validateDeckkitContent(content, { mode: 'delivery', assets })
  need(validation.valid, validation.errors.map((e) => e.message).join('\n'))
  const { version, readiness } = validation.entry
  need(validation.entry.id === id, 'Unexpected DeckKit identity')
  const pages = content.slides.map((slide, i) =>
    describeTrialPage(
      validation,
      slide,
      i,
      patch.ops.filter((o) => o.slide === i),
    ),
  )
  target.report = { deckkit: { id, version, readiness }, pages, warnings: validation.warnings }
  if (target.diagrams)
    for (const diagram of target.diagrams) pages[diagram.page - 1].diagram = diagram
  return target
}
