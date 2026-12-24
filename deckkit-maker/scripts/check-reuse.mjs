#!/usr/bin/env node
// Read the actual build products. Never import a candidate's generator or execute its patches.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { DECKKIT_ROOT } from '../../pptx-nova/assets/deckkits/shared/deckkit-paths.mjs'

const usage = `Usage: node check-reuse.mjs --patch <patch.json> [--plan <design-plan.json>]
  [--before <previous-patch.json> [--only 2,4]] [--picture-inspect <inspect.json>]
--picture-inspect requires --plan and an unfilled picture template (native pic
placeholders or transparent pictureFill rectangles).
For complete DeckKit create patches. --only expects exactly those 1-based pages to
change and no global changes. Exit 1 for a scope mismatch, 2 for invalid inputs.
Theme neighbors and rhythm are suggestions for review, never a visual score.`
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))

function partition(patch) {
  if (patch?.schemaVersion !== 'pptx-patch/v1' || !Array.isArray(patch.ops))
    throw Error('Expected pptx-patch/v1')
  const pages = patch.ops.filter((o) => o.op === 'add-slide').map(() => [])
  if (!pages.length) throw Error('Expected a full create patch with add-slide operations')
  const global = []
  let next = 0
  for (const op of patch.ops) {
    if (typeof op.op !== 'string') throw Error('Invalid operation')
    if (op.op === 'add-slide') pages[next++].push(op)
    else if (op.slide === undefined) global.push(op)
    else if (Number.isInteger(op.slide) && pages[op.slide]) pages[op.slide].push(op)
    else throw Error('Invalid slide index')
  }
  return { pages, global }
}

// Group named instructions to locate changes without misattributing a shifted
// op index to every subsequent object. Ordering still counts for page scope.
function owners(ops = []) {
  const groups = new Map()
  for (const op of ops) {
    const name = op.shape?.name ?? (op.op.startsWith('add-') ? op.name : null)
    const key = typeof name === 'string' && name ? name : null
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(op)
  }
  return groups
}

function compare(old, current, only) {
  const count = Math.max(old.pages.length, current.pages.length)
  const changed = []
  const details = []
  for (let i = 0; i < count; i++) {
    if (isDeepStrictEqual(old.pages[i], current.pages[i])) continue
    changed.push(i + 1)
    const a = owners(old.pages[i])
    const b = owners(current.pages[i])
    const keys = new Set([...a.keys(), ...b.keys()])
    const names = [...keys].filter(
      (name) => name !== null && !isDeepStrictEqual(a.get(name), b.get(name)),
    )
    details.push({
      slide: i + 1,
      names,
      unnamedChanged: !isDeepStrictEqual(a.get(null), b.get(null)),
    })
  }
  const globalChanged = !isDeepStrictEqual(old.global, current.global)
  const result = {
    changed,
    details,
    globalChanged,
    slideCountChanged: old.pages.length !== current.pages.length,
  }
  if (only !== undefined) {
    if (!/^[1-9]\d*(,[1-9]\d*)*$/.test(only)) throw Error('Expected comma-separated slide numbers')
    const expected = only
      .split(',')
      .map(Number)
      .sort((a, b) => a - b)
    if (new Set(expected).size !== expected.length || expected.some((i) => i > count))
      throw Error('Duplicate or unknown target slide')
    result.expected = expected
    result.matches =
      !globalChanged && !result.slideCountChanged && isDeepStrictEqual(expected, changed)
  }
  return result
}

// Compare the resolved theme with registered defaults.
// Channel distance is a coarse shortlist only. No claim of perceptual equivalence.
const roles = ['lt1', 'dk1', 'accent1', 'accent2']
function vector(colors) {
  if (!roles.every((key) => typeof colors?.[key] === 'string' && /^[a-f\d]{6}$/i.test(colors[key])))
    return null
  return roles.flatMap((key) => colors[key].match(/../g).map((hex) => parseInt(hex, 16)))
}
function neighbors(colors, id) {
  const actual = vector(colors)
  if (!actual) return []
  const entries = read(join(DECKKIT_ROOT, 'catalog.json')).entries
  const ranked = []
  for (const entry of entries) {
    if (entry.id === id || !entry.designContract) continue
    const design = read(join(DECKKIT_ROOT, entry.designContract))
    const palette = Object.fromEntries(
      roles.map((key) => [key, design.colors[design.theme.colors[key]]]),
    )
    const values = vector(palette)
    if (!values) continue
    const distance = Math.sqrt(
      values.reduce((n, v, i) => n + (v - actual[i]) ** 2, 0) / values.length,
    )
    ranked.push({ id: entry.id, palette, rgbRms: Number(distance.toFixed(2)) })
  }
  return ranked.sort((a, b) => a.rgbRms - b.rgbRms).slice(0, 3)
}

function sameFrame(bbox, frame) {
  return ['xEmu', 'yEmu', 'wEmu', 'hEmu'].every((k, j) => {
    const value = bbox?.[k]
    return Number.isFinite(value) && Math.abs(value / 914400 - frame[j]) <= 0.002
  })
}

function sameOpFrame(op, frame) {
  return ['x', 'y', 'w', 'h'].every((k, j) => {
    const raw = op?.[k]
    const value = typeof raw === 'string' && raw.endsWith('in') ? parseFloat(raw) : Number(raw)
    return Number.isFinite(value) && Math.abs(value - frame[j]) <= 0.002
  })
}

function checkExplicitOrder(slide, operations, shape, slotId, report) {
  const order = operations.findLast((o) => o.op === 'reorder-shape' && o.shape?.name === shape.name)
  if (!order?.anchor?.name || !['after', 'before'].includes(order.placement)) return
  const anchors = slide.shapes.filter((s) => s.name === order.anchor.name)
  const delta = slide.shapes.indexOf(shape) - slide.shapes.indexOf(anchors[0])
  if (anchors.length !== 1 || (order.placement === 'after' ? delta <= 0 : delta >= 0))
    report(slotId + ': expected ' + shape.name + ' ' + order.placement + ' ' + order.anchor.name)
}

// A layout can be reused by many slides. Count instances, not layout declarations.
// Supports both native picture placeholders (kind: "placeholder") and transparent
// fillable rectangles (kind: "pictureFill"). Plain decorative rectangles are ignored.
function pictureReadback(layouts, inspect, operations) {
  if (
    inspect?.schemaVersion !== 'pptx-inspect/v1' ||
    inspect.status !== 'success' ||
    !Array.isArray(inspect.slides) ||
    inspect.slides.length !== layouts?.length
  )
    throw Error('Expected a design plan and matching full picture template inspect')
  const issues = []
  const pages = []
  let count = 0
  for (const [i, layout] of layouts.entries()) {
    const placeholders = (layout.components ?? []).filter(
      (c) => c.kind === 'placeholder' && (Object.hasOwn(c, 'slotId') || Object.hasOwn(c, 'idx')),
    )
    const fills = (layout.components ?? []).filter(
      (c) => c.kind === 'pictureFill' && (Object.hasOwn(c, 'slotId') || Object.hasOwn(c, 'frame')),
    )
    const slide = inspect.slides[i]
    if (slide?.index !== i || !Array.isArray(slide.shapes))
      throw Error('Invalid inspect slide ' + (i + 1))
    const found = slide.shapes.filter((s) => s.placeholder?.type === 'pic')
    const report = (message) => issues.push({ slide: i + 1, message })
    if (found.length !== placeholders.length)
      report('Expected ' + placeholders.length + ' picture slots, found ' + found.length)
    const total = placeholders.length + fills.length
    if (!total) continue
    const indices = new Set()
    const ids = new Set()
    const validateSlot = (slot, requireIdx) => {
      const { idx, slotId, frame } = slot
      if (
        (requireIdx && (!Number.isInteger(idx) || idx < 0 || indices.has(idx))) ||
        typeof slotId !== 'string' ||
        !slotId.trim() ||
        ids.has(slotId) ||
        !Array.isArray(frame) ||
        frame.length !== 4 ||
        !frame.every(Number.isFinite) ||
        frame[2] <= 0 ||
        frame[3] <= 0
      )
        throw Error('Invalid picture slot plan on slide ' + (i + 1))
      if (requireIdx) indices.add(idx)
      ids.add(slotId)
    }
    for (const slot of placeholders) {
      validateSlot(slot, true)
      const { idx, slotId, frame } = slot
      const matches = found.filter((s) => s.placeholder.idx === idx)
      const [pic] = matches
      if (
        matches.length !== 1 ||
        pic.shapeType !== 'placeholder' ||
        pic.textPreview !== '' ||
        pic.fillType !== 'none'
      )
        report(slotId + ': expected one empty transparent picture placeholder at idx ' + idx)
      else if (!sameFrame(pic.bbox, frame)) report(slotId + ': picture frame changed')
      // Check explicit stacking instructions without assuming a kit naming scheme.
      const name = operations[i].findLast(
        (o) =>
          o.op === 'set-shape' && o.shape?.placeholder === 'pic' && o.shape.idx === idx && o.name,
      )?.name
      if (!pic || !name) continue
      if (pic.name !== name) {
        const order = operations[i].findLast(
          (o) => o.op === 'reorder-shape' && o.shape?.name === name,
        )
        if (order?.anchor?.name && ['after', 'before'].includes(order.placement))
          report(slotId + ': expected ' + name + ' ' + order.placement + ' ' + order.anchor.name)
        continue
      }
      checkExplicitOrder(slide, operations[i], pic, slotId, report)
    }
    if (fills.length) {
      const emptyRectNames = new Set(
        operations[i]
          .filter((o) => o.op === 'add-shape' && o.kind === 'rectangle' && o.name)
          .filter((o) => {
            const style = operations[i].findLast(
              (s) => s.op === 'set-shape' && s.shape?.name === o.name,
            )
            return style?.fill?.type === 'none' && style?.line?.noLine === true
          })
          .map((o) => o.name),
      )
      const used = new Set()
      for (const slot of fills) {
        validateSlot(slot, false)
        const { slotId, frame, name } = slot
        const plannedNames = new Set(
          operations[i]
            .filter(
              (o) =>
                o.op === 'add-shape' &&
                o.kind === 'rectangle' &&
                emptyRectNames.has(o.name) &&
                sameOpFrame(o, frame),
            )
            .map((o) => o.name),
        )
        const matches = slide.shapes.filter(
          (s) =>
            !used.has(s) &&
            plannedNames.has(s.name) &&
            s.shapeType === 'autoShape' &&
            s.textPreview === '' &&
            s.fillType === 'none',
        )
        const [rect] = matches
        if (matches.length !== 1) {
          report(slotId + ': expected one empty transparent pictureFill rectangle')
          continue
        }
        used.add(rect)
        if (!sameFrame(rect.bbox, frame)) report(slotId + ': picture frame changed')
        if (typeof name === 'string' && name) {
          const prefix = 'S' + i + '_' + name
          const art = slide.shapes.filter(
            (s) => s !== rect && typeof s.name === 'string' && s.name.startsWith(prefix),
          )
          const lastArt = art.reduce((max, s) => Math.max(max, slide.shapes.indexOf(s)), -1)
          if (lastArt >= 0 && slide.shapes.indexOf(rect) <= lastArt)
            report(slotId + ': expected ' + rect.name + ' after ' + slide.shapes[lastArt].name)
        }
        checkExplicitOrder(slide, operations[i], rect, slotId, report)
      }
    }
    count += total
    pages.push({ slide: i + 1, slots: total })
  }
  if (!count) throw Error('No planned native picture slots to check')
  return { expected: count, pages, issues, matches: issues.length === 0 }
}

export function checkReuse({ patch, plan, before, only, pictureInspect }) {
  if (only !== undefined && before === undefined) throw Error('--only requires --before')
  const { pages, global } = partition(patch)
  const warnings = []
  if (plan !== undefined) {
    const digest = createHash('sha256').update(JSON.stringify(patch)).digest('hex')
    if (
      plan?.schemaVersion !== 'pptx-nova-design-plan/v1' ||
      plan.patchHash !== digest ||
      !Array.isArray(plan.layouts) ||
      plan.layouts.length !== pages.length
    )
      throw Error('Stale or incomplete design plan')
    for (const [i, l] of plan.layouts.entries()) {
      if (
        typeof l?.layoutId !== 'string' ||
        !l.layoutId ||
        (l.slideIndex !== undefined && l.slideIndex !== i)
      )
        throw Error('Invalid layout at slide ' + (i + 1))
    }
  }
  const sequence = pages.map((ops, i) => {
    const layout = plan?.layouts[i]
    const native = ops
      .filter((op) => ['add-image', 'add-chart', 'add-table'].includes(op.op))
      .map((op) => op.op.slice(4))
    const headings = ops.filter(
      (o) =>
        o.op === 'set-text-frame' &&
        /title|heading|headline/i.test(o.shape?.name) &&
        typeof o.text === 'string',
    )
    for (const heading of headings) {
      const lines = heading.text.split(/\r?\n/)
      if (lines.length > 1)
        warnings.push({ code: 'heading-break', slide: i + 1, shape: heading.shape.name, lines })
    }
    return {
      slide: i + 1,
      layout: layout?.layoutId,
      role: layout?.role,
      headingsChecked: headings.length,
      native,
    }
  })
  if (plan) {
    for (let i = 1; i < sequence.length; i++) {
      const at = (n) => sequence[n].layout
      if (at(i) === at(i - 1)) warnings.push({ code: 'adjacent-layout', slides: [i, i + 1] })
      else if (i >= 3 && at(i) === at(i - 2) && at(i - 1) === at(i - 3))
        warnings.push({ code: 'layout-pair', slides: [i - 2, i - 1, i, i + 1] })
    }
  }
  const theme = global.filter((o) => o.op === 'set-theme').at(-1)?.colors
  return {
    schemaVersion: 'deckkit-reuse/v1',
    theme,
    nearestThemes: neighbors(theme, plan?.designId),
    layoutCoverage: plan ? 'design-plan' : 'unavailable',
    sequence,
    warnings,
    ...(pictureInspect === undefined
      ? {}
      : { pictures: pictureReadback(plan?.layouts, pictureInspect, pages) }),
    ...(before === undefined ? {} : { diff: compare(partition(before), { pages, global }, only) }),
    scope:
      'Patch operations and optional empty picture geometry only. Verify file provenance, rendering, media bytes and client editing separately.',
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values: a } = parseArgs({
      options: {
        ...Object.fromEntries(
          ['patch', 'plan', 'before', 'only', 'picture-inspect'].map((k) => [
            k,
            { type: 'string' },
          ]),
        ),
        help: { type: 'boolean' },
      },
    })
    if (a.help) console.log(usage)
    else {
      if (!a.patch) throw Error(usage)
      const result = checkReuse({
        patch: read(a.patch),
        plan: a.plan === undefined ? undefined : read(a.plan),
        before: a.before === undefined ? undefined : read(a.before),
        only: a.only,
        pictureInspect: a['picture-inspect'] === undefined ? undefined : read(a['picture-inspect']),
      })
      console.log(JSON.stringify(result, null, 2))
      if (result.diff?.matches === false || result.pictures?.matches === false) process.exitCode = 1
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
