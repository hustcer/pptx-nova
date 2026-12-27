// Check facts independently from the layout adapter. Verify the package and
// rendered pages before comparing xdoc's bound shape observations.
import { join } from 'node:path'
import { checkBottleViews } from './transfer-exhibits.mjs'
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
function animated(page, ...keys) {
  same(
    page.animations.flatMap((a) => a.targets.map((target) => target.shapeName)),
    keys.map((key) => shape(page, key).name),
    'Wrong animation target on ' + page.index,
  )
}
function checkGrid(frame, role) {
  // The delivery gate checks separation, but a swap of whole labelled
  // groups would still leave four separate regions in the wrong order.
  const views = Array.from({ length: 4 }, (_, i) => shape(frame, role(i)).bbox)
  const [first, right, lower] = views
  need(
    first.xEmu + first.wEmu <= right.xEmu && first.yEmu + first.hEmu <= lower.yEmu,
    'Wrong framing order',
  )
  for (const [i, view] of views.entries()) {
    const column = views[i % 2]
    const row = views[i < 2 ? 0 : 2]
    need(
      Math.abs(view.xEmu - column.xEmu) < 3 &&
        Math.abs(view.yEmu - row.yEmu) < 3 &&
        Math.abs(view.wEmu - views[0].wEmu) < 3 &&
        Math.abs(view.hEmu - views[0].hEmu) < 3,
      'Wrong framing order or dimensions',
    )
  }
  return views
}

// Supplemental readback for the frozen experiment. The wide control has no
// strips: recover its two nominal columns from the full-width title.
export function checkProductFrame(frame, source, baseline) {
  if (!baseline) {
    checkGrid(frame, (i) => 'ExhibitNode' + (i + 8))
    const widths = checkBottleViews(frame.shapes, source)
    for (const [i, ratio] of [1, 1, 2 / 3, 1.3].entries())
      need(Math.abs(widths[i] - ratio * widths[0]) < 3, 'Changed framing scale')
    return
  }
  const title = shape(frame, 'Title').bbox
  const boxes = source.frames.map((_, i) => shape(frame, 'ExhibitNode' + i).bbox)
  for (const [i, b] of boxes.entries()) {
    const offset = ((center(b) - title.xEmu) / title.wEmu - (i % 2) * 0.52) / 0.48
    need(Math.abs(offset - (i === 1 ? source.offset : 0.5)) < 0.002, 'Wrong baseline offset')
    if (i >= 2) need(b.yEmu >= boxes[i - 2].yEmu + boxes[i - 2].hEmu, 'Wrong baseline row')
  }
  need(boxes[2].wEmu < boxes[0].wEmu && boxes[3].wEmu > boxes[0].wEmu, 'Wrong baseline scale')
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
  animated(frame, target, photo ? 'Art_door1' : 'ExhibitNode5')
  same(
    frame.animations.map((a) => [a.trigger, a.durationMs, a.delayMs, a.effect, a.phase]),
    [
      ['after-previous', 350, 0, 'fade', 'entrance'],
      ['with-previous', 350, 0, 'fade', 'entrance'],
    ],
    'Detached framing motion',
  )
  const box = shape(frame, target).bbox
  if (photo) {
    const view = checkGrid(frame, (i) => 'Art_view' + i)[1]
    need(
      Math.abs((center(box) - view.xEmu) / view.wEmu - source.offset) < 0.002,
      'Wrong framing offset',
    )
    need(
      Math.abs(center(shape(frame, 'Art_door1').bbox) - center(box)) < 3,
      'Door detached from subject',
    )
  } else {
    checkProductFrame(frame, source, false)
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
  if (id === 'cartesian')
    need(
      !load('quality').composition.prompts.some((p) => p.id.startsWith('sequence-')),
      'Repeated framing layout',
    )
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
