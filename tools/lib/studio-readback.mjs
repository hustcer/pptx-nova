// Check facts independently from the layout adapter. Verify the package and
// rendered pages before comparing xdoc's bound shape observations.
import { join } from 'node:path'
import { read, need, same, evidence } from './study-evidence.mjs'
import {
  readNativeCharts,
  nativeCategoryWorkbookMatches,
  nativeChartMatches,
} from '../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { deliveryPlan, verifyDelivery } from '../../pptx-nova/scripts/lib/create/delivery-proof.mjs'
import { checkLockedPlan } from '../../pptx-nova/scripts/lib/create/visual-plan.mjs'

const tidy = (s) => s.replace(/\s+/gu, '')
const center = (box) => box.xEmu + box.wEmu / 2
function captionFor(page, object, photo, id) {
  if (!photo) return object
  const label = shape(page, 'ArtLabel_' + id)
  need(Math.abs(center(label.bbox) - center(object.bbox)) < 3, 'Misaligned label: ' + id)
  return label
}
function shape(page, key) {
  const name = 'S' + page.index + '_' + key
  const matches = page.shapes.filter((s) => s.name === name)
  need(matches.length === 1, 'Missing or ambiguous ' + name)
  return matches[0]
}
function animated(page, key) {
  same(
    page.animations.flatMap((a) => a.targets.map((target) => target.shapeName)),
    [shape(page, key).name],
    'Wrong animation target on ' + page.index,
  )
}
export function studioFacts(source, id, slides, chart) {
  const page = (key) => slides[source.order.indexOf(key)]
  const photo = id === 'editorial-photo'
  const stores = page('stores'),
    sales = page('sales'),
    paper = page('paper'),
    proof = page('proof')
  const rates = source.stores.map((s) => s.sales / s.area)
  const leader = rates.indexOf(Math.max(...rates))
  const expected = {
    categories: source.stores.map((s) => s.name),
    series: [{ name: '每平方米百元', values: rates.map((n) => n / 100) }],
  }
  same(chart.slide, sales.index, 'Chart moved to wrong page')
  need(
    nativeChartMatches({ kind: 'column', data: expected }, chart) &&
      nativeCategoryWorkbookMatches(expected, chart),
    'Chart or workbook differs from monthly sales',
  )
  same(
    tidy(shape(sales, 'Body').textPreview),
    source.stores.map((s, i) => s.name + rates[i] + '元').join(''),
    'Changed sales labels or units',
  )
  same(
    tidy(shape(sales, 'Source').textPreview),
    '模拟月报/图中以百元为单位',
    'Wrong source or chart scale',
  )
  same(
    tidy(shape(stores, 'Title').textPreview),
    source.stores[leader].name + '店的坪效最高',
    'Stale leader',
  )
  need(shape(page('opening'), 'Label').textPreview.includes(source.brand), 'Missing wordmark')
  const exhibit = (i, key) => (photo ? 'Art_' + key : 'ExhibitNode' + i)
  const role = (i) => exhibit(i, source.stores[i].id)
  animated(stores, role(leader))
  if (photo) {
    const cells = shape(stores, 'Log').fontFacts.filter((f) => f.scope === 'tableCell')
    const rows = [
      ['门店', '面积（㎡）', '坪效（元/㎡）'],
      ...source.stores.map((s, i) => [s.name, String(s.area), String(rates[i])]),
    ]
    same(cells.length, rows.flat().length, 'Wrong table size')
    rows.forEach((row, r) =>
      row.forEach((value, c) =>
        same(cells.find((f) => f.row === r && f.column === c)?.text, value, 'Table cell mismatch'),
      ),
    )
  }
  const colors = []
  for (const [i, s] of source.stores.entries()) {
    const bar = shape(stores, role(i))
    if (i) need(bar.bbox.xEmu > shape(stores, role(i - 1)).bbox.xEmu, 'Wrong store order')
    colors.push(bar.fillColor)
    if (photo) {
      same(
        tidy(captionFor(stores, bar, photo, s.id).textPreview),
        s.name + rates[i],
        'Wrong bar label',
      )
      need(
        Math.abs(bar.bbox.hEmu / shape(stores, role(leader)).bbox.hEmu - rates[i] / rates[leader]) <
          0.002,
        'Wrong bar ratio',
      )
    } else
      same(tidy(bar.textPreview), s.name + s.area + '㎡' + rates[i] + '元/㎡', 'Wrong store panel')
  }
  need(
    colors[leader] && colors.filter((c) => c === colors[leader]).length === 1,
    'Leader lost emphasis',
  )
  const swatchColors = {}
  let previous
  for (const [i, s] of source.samples.entries()) {
    const obj = shape(paper, exhibit(i, s.id))
    same(captionFor(paper, obj, photo, s.id).textPreview, s.name, 'Detached swatch label')
    if (previous) {
      need(obj.bbox.xEmu >= previous.xEmu + previous.wEmu, 'Wrong swatch order')
      need(
        Math.abs(obj.bbox.wEmu - previous.wEmu) < 3 && Math.abs(obj.bbox.hEmu - previous.hEmu) < 3,
        'Unequal swatch sizes',
      )
    }
    previous = obj.bbox
    need(obj.fillColor, 'Missing swatch color')
    swatchColors[s.id] = obj.fillColor
  }
  same(
    new Set(Object.values(swatchColors)).size,
    source.samples.length,
    'Indistinguishable swatches',
  )
  need(shape(paper, 'Body').textPreview.includes('未提供用量比例'), 'Unsubstantiated share')
  animated(
    paper,
    exhibit(
      source.samples.findIndex((s) => s.id === 'grain'),
      'grain',
    ),
  )
  const step = source.steps.indexOf(source.proof)
  const stepName = (i) => exhibit(i, 'step' + i)
  animated(proof, stepName(step))
  const focus = shape(proof, stepName(step))
  for (const [i, name] of source.steps.entries()) {
    const obj = shape(proof, stepName(i))
    const caption = captionFor(proof, obj, photo, 'step' + i)
    const axis = photo ? 'xEmu' : 'yEmu'
    if (i) need(obj.bbox[axis] > shape(proof, stepName(i - 1)).bbox[axis], 'Wrong step order')
    same(tidy(caption.textPreview), photo ? name : String(i + 1) + name, 'Changed step label')
    if (i !== step) need(obj.fillColor !== focus.fillColor, 'Step lost emphasis')
  }
  const frame = page('framing'),
    target = exhibit(1, 'house1')
  animated(frame, target)
  const box = shape(frame, target).bbox
  if (photo) {
    const view = shape(frame, 'Art_view1').bbox
    need(
      Math.abs((center(box) - view.xEmu) / view.wEmu - source.offset) < 0.002,
      'Wrong framing offset',
    )
    need(
      Math.abs(center(shape(frame, 'Art_door1').bbox) - center(box)) < 3,
      'Door detached from subject',
    )
  } else {
    // The lower-right subject stays centered. The title spans the full exhibit.
    const width = shape(frame, 'Title').bbox.wEmu * 0.486
    const anchor = center(shape(frame, 'ExhibitNode3').bbox)
    need(
      Math.abs(0.5 + (center(box) - anchor) / width - source.offset) < 0.002,
      'Wrong framing offset',
    )
    source.frames.forEach((label, i) =>
      same(shape(frame, 'ExhibitNode' + i).textPreview, label, 'Changed framing label'),
    )
  }
  return {
    leader: source.stores[leader].id,
    swatchColors,
    step: step + 1,
    centerEmu: center(box),
    order: source.order,
  }
}

export function inspectStudio(dir, id, source) {
  const bound = evidence(dir)
  const load = (name) => read(join(dir, name + '.json'))
  const lock = load('deck_lock'),
    content = load('content'),
    inspect = load('design-inspect')
  same(content.meta.deckkit, id, 'Wrong design')
  same(read(dir + '.json'), source, 'Changed input')
  same(
    content.slides.map((s) => s.pageId),
    source.order,
    'Changed slide order',
  )
  const planning = checkLockedPlan(lock, join(dir, 'deck_lock.json'), content)
  const file = join(dir, 'candidate.pptx')
  const proof = verifyDelivery(deliveryPlan(lock, content, planning), load('patch'), inspect, file)
  same(proof.notes, source.order.length, 'Missing speaker notes')
  const charts = readNativeCharts(file, { verifyWorkbook: () => true })
  same(charts.length, 1, 'Unexpected chart count')
  const facts = studioFacts(source, id, inspect.slides, charts[0])
  const notes = new Map(lock.delivery.notes.map((n) => [n.pageId, n.text]))
  need(notes.get('proof').includes('第 ' + facts.step + ' 步'), 'Wrong step in script')
  need(
    notes.get('framing').includes(source.offset < 0.5 ? '左边' : '右边'),
    'Wrong framing in script',
  )
  return { facts, proof, bound, elapsedMs: load('study').elapsedMs }
}

export function compareStudio(base, edit) {
  same(base.bound.pages[0], edit.bound.pages[0], 'Unrelated opening drifted')
  same(base.facts.leader, edit.facts.leader, 'Leader changed on reorder')
  same(base.facts.swatchColors, edit.facts.swatchColors, 'Swatch color changed on reorder')
  need(edit.facts.centerEmu > base.facts.centerEmu, 'Subject failed to move right')
  same([base.facts.step, edit.facts.step], [2, 4], 'Wrong proofing positions')
}
