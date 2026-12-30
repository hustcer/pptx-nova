// Bind planned claims to real slide identities. Human review still owns whether
// the visible evidence answers the question, including chart label visibility.
import { isDeepStrictEqual as equal } from 'node:util'
import { targetIdentity } from '../animation/animation-choreography.mjs'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import {
  nativeChartMatches,
  nativeCategoryWorkbookMatches,
  readNativeChartsFromPackage,
  nativeScatterWorkbookMatches,
} from '../pptx/native-chart-readback.mjs'

const text = (v) => typeof v === 'string' && v.trim().length > 0
function need(ok, msg) {
  if (!ok) throw Error('Delivery: ' + msg)
}
const manualKinds = new Set(['constraint', 'deliverable', 'speaker-notes', 'transition'])

// A license or attribution can occupy several lines after the spoken text.
function hasScript(body, title) {
  const credit =
    /^(?:(?:photos?|photograph(?:y|s)?|images?|sources?|credits?|licen[cs]es?|摄影(?:师|署名)?|图片(?:来源|署名)?|图源|署名|版权|来源)\s*(?:credits?|by)?\s*[:：©/／]|(?:photos?|photograph(?:y|s)?|images?)\s+by\b|摄影与授权|©|https?:\/\/)/i
  const license =
    /^(?:CC0\b|CC[\s-]+BY\b|Creative Commons\b|(?:授权(?:方式)?|许可协议|使用许可)\s*[:：])/i
  const compact = (s) => s.replace(/\s+/gu, '')
  const lines = body
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const spoken = []
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const prefix = line.match(credit) ?? line.match(license)
    if (!prefix) spoken.push(line)
    // A bare credit label can introduce a name on the following line.
    else if (prefix[0] === line && /[:：/／©]$|\bby$/i.test(line)) i++
  }
  const heading = compact(title)
  return spoken.some((line) => compact(line) !== heading) && compact(spoken.join('')) !== heading
}

export function deliveryPlan(lock, content, planning) {
  if (lock.delivery === undefined && !planning?.coverage?.length) return
  need(
    lock.delivery?.schemaVersion === 'pptx-nova-delivery/v1',
    'set deck_lock.delivery.schemaVersion to pptx-nova-delivery/v1 and bind planned objects',
  )
  need(
    planning && content?.slides?.length === lock.slides.length,
    'requires a bound visual plan and matching content',
  )
  const entries = lock.delivery.notes === undefined ? [] : lock.delivery.notes
  need(Array.isArray(entries), 'notes must be an array')
  const scripts = new Map(entries.map((n) => [n?.pageId, n]))
  need(scripts.size === entries.length, 'duplicate speaker script')
  const notes = [],
    checks = [],
    prompts = [],
    ids = new Set()
  for (const [slide, page] of lock.slides.entries()) {
    const { pageId, title } = page
    const n = slide + 1
    need(
      text(pageId) && pageId.trim() === pageId && !ids.has(pageId),
      'unique pageId required on slide ' + n,
    )
    ids.add(pageId)
    const actual = content.slides[slide]
    need(actual.pageId === pageId, 'pageId mismatch on slide ' + n)
    const heading = actual.data?.title ?? actual.title
    need(
      text(title) && (heading === undefined || heading === title),
      'title mismatch on slide ' + n,
    )
    const script = scripts.get(pageId)
    if (scripts.has(pageId)) {
      need(
        script?.title === title && text(script.text),
        'speaker script title or text mismatch on ' + pageId,
      )
      const body = script.text.replace(/\r\n?/g, '\n').trim()
      need(hasScript(body, title), 'speaker notes contain only a title or credit on ' + pageId)
      notes.push({ op: 'set-slide-notes', slide, text: body })
      scripts.delete(pageId)
    }
    const claimed = new Set()
    if (page.targets !== undefined)
      need(
        page.targets && typeof page.targets === 'object' && !Array.isArray(page.targets),
        'invalid targets on ' + pageId,
      )
    for (const item of planning.coverage) {
      const { id, kind, scope, count } = item
      if (scope === 'deck' || (scope !== 'all' && !scope.includes(n))) continue
      if (kind === 'speaker-notes') need(script, 'missing speaker notes on ' + pageId)
      const targets = Object.hasOwn(page.targets ?? {}, id) ? page.targets[id] : undefined
      if (!manualKinds.has(kind)) {
        need(
          Array.isArray(targets) &&
            targets.length > 0 &&
            targets.every(text) &&
            new Set(targets).size === targets.length &&
            (count === undefined || targets.length === count),
          id + ' needs distinct named targets on ' + pageId,
        )
        claimed.add(id)
      }
      checks.push({ id, kind, slide, pageId, targets: targets ?? [] })
    }
    for (const key of Object.keys(page.targets ?? {}))
      need(claimed.has(key), 'unexpected target ' + key + ' on ' + pageId)
  }
  need(scripts.size === 0, 'unknown speaker script pageId')
  for (const [i, item] of planning.coverage.entries()) {
    const slides =
      item.scope === 'deck' || item.scope === 'all' ? lock.slides.map((_, i) => i + 1) : item.scope
    prompts.push({
      id: 'requirement-' + (i + 1),
      slides,
      question:
        item.id +
        ' · ' +
        item.verify +
        (item.kind === 'native-chart'
          ? ' Check label visibility against marks at reading size.'
          : ''),
    })
  }
  return { notes, checks, prompts }
}

function boxes(items, readback) {
  return items.map((item) =>
    ['x', 'y', 'w', 'h'].map((key) => {
      const value = readback ? item.bbox?.[key + 'Emu'] : item[key]
      return readback
        ? /^-?\d+$/.test(value)
          ? Number(value) / 914400
          : NaN
        : /^-?(?:\d+\.?\d*|\.\d+)in$/.test(value)
          ? parseFloat(value)
          : NaN
    }),
  )
}
function verifyArrangement(check, items, readback) {
  const frames = boxes(items, readback)
  const { id, kind } = check
  need(
    frames.every(([x, y, w, h]) => [x, y, w, h].every(Number.isFinite) && w > 0 && h > 0),
    id + ' missing geometry',
  )
  const before = (a, b, k) => a[k] + a[k + 2] <= b[k] + 0.001
  if (kind === 'quadrants') {
    // A single horizontal or vertical strip cannot pass. Require a common
    // horizontal and vertical divider between the four editable regions.
    const rows = frames.sort((a, b) => a[1] - b[1])
    const top = rows.slice(0, 2).sort((a, b) => a[0] - b[0]),
      bottom = rows.slice(2).sort((a, b) => a[0] - b[0])
    need(
      rows.length === 4 &&
        top.every((a) => bottom.every((b) => before(a, b, 1))) &&
        [top[0], bottom[0]].every((a) => [top[1], bottom[1]].every((b) => before(a, b, 0))) &&
        [top, bottom].every(([a, b]) => !before(a, b, 1) && !before(b, a, 1)) &&
        top.every((a, i) => !before(a, bottom[i], 0) && !before(bottom[i], a, 0)),
      id + ' needs four quadrants',
    )
  }
  if (kind === 'sequence')
    need(
      frames.length > 1 &&
        [0, 1].some((k) => frames.slice(1).every((f, i) => before(frames[i], f, k))),
      id + ' needs ordered separate steps',
    )
}

export function checkTargets(checks, patch, inspect) {
  const charts = new Map()
  for (const check of checks) {
    const { id, kind, slide, targets } = check
    const page = inspect?.slides?.[slide]
    const ops = patch.ops.filter((op) => op.slide === slide)
    const fail = id + ' on slide ' + (slide + 1)
    if (kind === 'transition') {
      const transitions = ops.filter((o) => o.op === 'set-slide-transition')
      need(
        transitions.length === 1 && (!inspect || page?.transition?.kind === transitions[0].kind),
        'missing transition ' + fail,
      )
    }
    const items = targets.map((name) => {
      const found = ops.filter((o) => o.op.startsWith('add-') && o.name === name)
      need(found.length === 1, fail + ' missing or ambiguous ' + name)
      const op = found[0]
      const { name: finalName, animated } = targetIdentity(ops, op)
      const expected = {
        'native-chart': 'add-chart',
        'native-table': 'add-table',
        artwork: 'add-freeform',
      }[kind]
      need(!expected || op.op === expected, fail + ' expected ' + expected)
      if (['quadrants', 'palette', 'sequence'].includes(kind))
        need(
          ['add-shape', 'add-freeform', 'add-image', 'add-text-box'].includes(op.op),
          fail + ' expected region',
        )
      if (kind === 'animation') {
        need(animated, fail + ' missing animation target ' + name)
        if (inspect)
          need(
            page?.animations?.some((a) => a.targets?.some((t) => t.shapeName === finalName)),
            fail + ' lost animation target ' + name,
          )
      }
      if (kind === 'native-chart') {
        charts.set(op, finalName)
        return op // Follow chart relationships inside groups below.
      }
      if (!inspect) return op
      const matches = page?.shapes?.filter((s) => s.name === finalName) ?? []
      need(matches.length === 1, fail + ' missing native object ' + name)
      const shape = matches[0]
      const type = {
        'add-table': 'table',
        'add-image': 'picture',
        'add-freeform': 'freeform',
        'add-text-box': 'textBox',
        'add-shape': 'autoShape',
      }[op.op]
      need(!type || shape.shapeType === type, fail + ' lost ' + type + ' ' + name)
      return shape
    })
    if (['quadrants', 'sequence'].includes(kind)) verifyArrangement(check, items, Boolean(inspect))
    if (kind === 'palette' && inspect)
      need(
        items.every((s) => s.fillColor) &&
          new Set(items.map((s) => s.fillColor)).size === items.length,
        fail + ' needs distinct solid colors',
      )
  }
  return charts
}

export function checkDeliveryPatch(plan, patch) {
  if (!plan) return
  checkTargets(plan.checks, patch)
  const actual = patch.ops.filter((op) => op.op === 'set-slide-notes')
  if (plan.notes.length) need(equal(actual, plan.notes), 'speaker note order or text changed')
}

const all = (node) => [node, ...node.children.flatMap(all)]
const elements = (node, tag, ns) => all(node).filter((n) => n.local === tag && n.uri === ns)
const P = 'http://schemas.openxmlformats.org/presentationml/2006/main'
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main'
export function verifyDelivery(plan, patch, inspect, file) {
  checkDeliveryPatch(plan, patch)
  const charts = checkTargets(plan.checks, patch, inspect)
  const pkg = readPptxPackage(file)
  const slides = pkg.slides()
  need(
    slides.length === inspect.slides.length && slides.every((s) => !s.hidden),
    'hidden or missing slides',
  )
  const seen = new Set()
  for (const { slide, text: script } of plan.notes) {
    const part = pkg.relatedPart(slides[slide].part, undefined, { kind: 'notesSlide' })
    const fail = 'speaker notes missing or changed on slide ' + (slide + 1)
    need(part && !seen.has(part), fail)
    seen.add(part)
    const bodies = elements(pkg.partTree(part), 'sp', P).filter((sp) =>
      elements(sp, 'ph', P).some((ph) =>
        ph.attrs.some((a) => a.local === 'type' && a.value === 'body'),
      ),
    )
    need(bodies.length === 1, fail)
    const body = elements(bodies[0], 'p', A)
      .map((p) =>
        all(p)
          .filter((n) => n.uri === A && ['t', 'br'].includes(n.local))
          .map((n) => (n.local === 'br' ? '\n' : n.text))
          .join(''),
      )
      .join('\n')
    need(body === script, fail)
  }
  // A notes-only plan must not impose a classic workbook format on unrelated ChartEx objects.
  const targets = [...charts]
  const native = charts.size
    ? readNativeChartsFromPackage(pkg, {
        include: (slide, name) =>
          targets.some(([op, finalName]) => op.slide === slide && finalName === name),
        verifyWorkbook: () => true,
      })
    : []
  need(charts.size === native.length, 'native chart count mismatch')
  for (const [op, name] of charts) {
    const matches = native.filter((c) => c.slide === op.slide && c.name === name)
    const chart = matches[0]
    need(
      matches.length === 1 && nativeChartMatches(op, chart),
      'chart cache changed for ' + op.name,
    )
    need(
      op.kind === 'scatter'
        ? nativeScatterWorkbookMatches(op.data, chart)
        : op.data?.categories && nativeCategoryWorkbookMatches(op.data, chart),
      'unsupported or changed workbook for ' + op.name,
    )
  }
  return { notes: plan.notes.length, charts: charts.size, checks: plan.checks }
}
