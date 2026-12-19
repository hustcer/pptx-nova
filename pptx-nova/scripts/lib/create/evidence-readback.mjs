import { isDeepStrictEqual as equal } from 'node:util'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import {
  readNativeChartsFromPackage,
  nativeChartMatches,
  nativeCategoryWorkbookMatches,
} from '../pptx/native-chart-readback.mjs'
import { composeReview } from './review-evidence.mjs'
import { checkDirectedLinks } from './link-readback.mjs'

function need(ok, reason) {
  if (!ok) throw Error('Evidence readback: ' + reason)
}
const attr = (node, key) => node?.attrs.find((a) => a.local === key)?.value
const all = (n) => [n, ...n.children.flatMap(all)]
const find = (n, key) => all(n).find((v) => v.local === key)
const content = (n) =>
  all(n)
    .filter((v) => v.local === 't')
    .map((v) => v.text)
    .join('')
    .replace(/\s/g, '')

export function verifyReview(file, source, base, lock, patch) {
  const { reviewBinding, ...original } = lock
  const legacy = reviewBinding?.links === undefined
  const rebuilt = composeReview(original, base, source, { legacy })
  need(
    equal(reviewBinding, rebuilt.lock.reviewBinding) && equal(patch, rebuilt.patch),
    'stale source, lock or patch',
  )
  const pkg = readPptxPackage(file)
  const slides = pkg.slides()
  need(
    slides.length === lock.slides.length && slides.every((s) => !s.hidden),
    'slide count or hidden page',
  )
  const { flow, chart } = lock.reviewPlan
  const trees = slides.map((s) => pkg.partTree(s.part))
  const shape = (page, name, kind) => {
    const items = all(trees[page - 1]).filter(
      (n) => n.local === kind && attr(find(n, 'cNvPr'), 'name') === name,
    )
    need(items.length === 1, 'expected unique ' + name + ' on page ' + page)
    need(!['true', '1'].includes(attr(find(items[0], 'cNvPr'), 'hidden')), 'hidden ' + name)
    return items[0]
  }
  // A later text assignment replaces earlier copy. Frame-only formatting
  // operations preserve it, including the node margin and alignment pass.
  const frames = new Map()
  for (const op of patch.ops) {
    if (op.op === 'set-text-frame' && typeof op.text === 'string' && op.shape?.name)
      frames.set(JSON.stringify([op.slide, op.shape.name]), op)
  }
  for (const op of frames.values()) {
    const object = shape(op.slide + 1, op.shape.name, 'sp')
    need(content(object) === op.text.replace(/\s/g, ''), 'text differs on ' + op.shape.name)
  }
  if (!legacy) {
    const links = patch.ops.filter(
      (o) => o.op === 'add-connector' && o.name?.startsWith('review.link.'),
    )
    need(links.length === 3, 'missing flow arrows')
    checkDirectedLinks(trees[flow.page - 1], links)
  } else {
    const ids = flow.steps.map((_, i) =>
      attr(find(shape(flow.page, 'review.step.' + (i + 1), 'sp'), 'cNvPr'), 'id'),
    )
    need(ids.every(Boolean) && new Set(ids).size === 4, 'invalid node identities')
    for (let i = 0; i < 3; i++) {
      const link = shape(flow.page, 'review.link.' + (i + 1), 'cxnSp')
      for (const [key, id, index] of [
        ['stCxn', ids[i], '3'],
        ['endCxn', ids[i + 1], '1'],
      ]) {
        const end = find(link, key)
        need(
          attr(end, 'id') === id && attr(end, 'idx') === index,
          'unbound or misrouted link ' + (i + 1),
        )
      }
    }
  }
  const op = patch.ops.find((o) => o.op === 'add-chart' && o.name === 'review.comparison')
  const charts = readNativeChartsFromPackage(pkg, {
    include: (slide, name) => slide === chart.page - 1 && name === op.name,
    verifyWorkbook: () => true,
  })
  need(
    charts.length === 1 &&
      nativeChartMatches(op, charts[0]) &&
      nativeCategoryWorkbookMatches(op.data, charts[0]),
    'chart series or workbook drift',
  )
  const frame = shape(chart.page, op.name, 'graphicFrame')
  const part = pkg.relatedPart(slides[chart.page - 1].part, attr(find(frame, 'chart'), 'id'), {
    kind: 'chart',
  })
  const root = pkg.partTree(part)
  for (const role of ['catAx', 'valAx', 'legend', 'dLbls']) {
    const block = find(root, role)
    const style = block && block.children.find((n) => n.local === 'txPr')
    need(style && attr(find(style, 'defRPr'), 'sz') === '1400', 'expected 14pt defaults on ' + role)
    need(!['true', '1'].includes(attr(find(block, 'delete'), 'val')), 'hidden ' + role)
    if (role === 'dLbls' || role === 'valAx')
      need(attr(find(block, 'numFmt'), 'formatCode') === '0"%"', 'percentage format on ' + role)
    if (role === 'dLbls')
      need(['true', '1'].includes(attr(find(block, 'showVal'), 'val')), 'hidden values')
  }
  return {
    pages: slides.length,
    claims: lock.reviewPlan.citations.length,
    links: 3,
    arrows: legacy ? 0 : 3,
    chartDefaultsPt: 14,
    series: charts[0].series.length,
    workbook: true,
  }
}
