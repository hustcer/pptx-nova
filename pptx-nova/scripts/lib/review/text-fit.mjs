import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { textRows } from './rendered-text.mjs'

const owner = (slide, id, cell) => JSON.stringify([slide, id, cell?.row, cell?.column])
const attr = (node, key) => node?.attrs.find((a) => !a.uri && a.local === key)?.value
const child = (node, name) => node?.children.find((n) => n.local === name)

// A cell address comes from the renderer. Use the package only to verify
// the grid and read explicit sizes which can change without changing autofit.
function textProfiles(path, selected) {
  const profiles = new Map()
  if (!path || !selected.size) return profiles
  const deck = typeof path === 'string' ? readPptxPackage(path) : path
  for (const { slide, part } of deck.slides()) {
    if (!selected.has(slide)) continue
    const record = (id, body, title, cell) => {
      if (!id || !body) return
      const sizes = new Set()
      let lines = 0
      for (const p of body.children.filter((n) => n.local === 'p')) {
        lines++
        for (const run of p.children) {
          if (run.local === 'br') lines++
          if (!['r', 'fld'].includes(run.local)) continue
          const text = child(run, 't')?.text
          if (!text) continue
          lines += text.split(/\r\n?|\n/).length - 1
          if (text.trim())
            sizes.add(
              Number(
                attr(child(run, 'rPr'), 'sz') ?? attr(child(child(p, 'pPr'), 'defRPr'), 'sz'),
              ) / 100,
            )
        }
      }
      const size = sizes.size === 1 ? [...sizes][0] : undefined
      const key = owner(slide, id, cell)
      profiles.set(
        key,
        profiles.has(key)
          ? null
          : { title, lines, size: size > 0 ? size : null, cell, hasText: sizes.size > 0 },
      )
    }
    const visit = (node) => {
      if (node.local === 'sp') {
        const nv = child(node, 'nvSpPr')
        const title = ['title', 'ctrTitle'].includes(attr(child(child(nv, 'nvPr'), 'ph'), 'type'))
        record(attr(child(nv, 'cNvPr'), 'id'), child(node, 'txBody'), title)
        return
      }
      if (node.local === 'graphicFrame') {
        const table = child(child(child(node, 'graphic'), 'graphicData'), 'tbl')
        const id = attr(child(child(node, 'nvGraphicFramePr'), 'cNvPr'), 'id')
        if (!table || !id) return
        profiles.set(owner(slide, id), { table: true })
        const rows = table.children.filter((n) => n.local === 'tr')
        for (const [row, tr] of rows.entries()) {
          const cells = tr.children.filter((n) => n.local === 'tc')
          for (const [column, tc] of cells.entries()) {
            if (['vMerge', 'hMerge'].some((k) => ['1', 'true', 'on'].includes(attr(tc, k))))
              continue
            record(id, child(tc, 'txBody'), false, {
              row,
              column,
              rowSpan: Math.min(Number(attr(tc, 'rowSpan') ?? 1), rows.length - row),
              columnSpan: Math.min(Number(attr(tc, 'gridSpan') ?? 1), cells.length - column),
            })
          }
        }
        return
      }
      for (const n of node.children) visit(n)
    }
    visit(deck.partTree(part))
  }
  return profiles
}

const fontKey = (f) =>
  JSON.stringify([f.requested.toLowerCase(), f.resolved.toLowerCase(), f.status, f.estimated])
const isTitle = (name) =>
  /(?:^|[^a-z]|slide|page|main)(?:title|headline|heading)(?:$|[^a-z])|标题/i.test(name ?? '')

const first = (group) => group.frames[0] ?? group.fonts[0]
const sameSpan = (a, b) => a?.rowSpan === b?.rowSpan && a?.columnSpan === b?.columnSpan

function groupRows(rows, subject, profiles) {
  const groups = new Map()
  const elements = new Map()
  for (const row of rows) {
    if (row.subjectId !== subject || row.class === 'rendered-font-limit') continue
    // Element keys are local to this render. They cannot identify an object across decks.
    const { shapeId, elementKey, tableCell } = row.metrics
    const id = shapeId || [subject, elementKey]
    const object = owner(row.slide, id)
    if (!elements.has(object)) elements.set(object, new Set())
    elements.get(object).add(elementKey)
    const key = owner(row.slide, id, tableCell)
    if (!groups.has(key))
      groups.set(key, {
        frames: [],
        fonts: [],
        elements: elements.get(object),
        cell: tableCell,
        unlocated: !tableCell && profiles.get(object)?.table,
      })
    const group = groups.get(key)
    if (row.metrics.textMeasurement) group.frames.push(row)
    else group.fonts.push(row)
  }
  return groups
}

function compareFrame(row, baseline, profile, original, add) {
  const m = row.metrics.textMeasurement
  const b = baseline?.metrics.textMeasurement
  const finding = (code, detail) => add(row, code, { referenceId: baseline?.id ?? null, ...detail })
  // Aligned advances may legitimately cross an inset. Neither this nor the
  // line stack establishes painted clipping. Check the actual PNG.
  if (Math.max(m.overflowLeft, m.overflowRight, -m.remainingHeight) > 0.5)
    finding('frame-overflow', {
      leftPt: m.overflowLeft,
      rightPt: m.overflowRight,
      bottomPt: Math.max(0, -m.remainingHeight),
    })
  if (b && m.lineCount > b.lineCount) {
    finding('line-count-increased', { before: b.lineCount, after: m.lineCount })
  } else if (
    !b &&
    !row.metrics.tableCell &&
    !profile?.table &&
    (profile?.title || isTitle(row.metrics.shapeName)) &&
    m.lineCount > (profile?.lines || 1)
  ) {
    finding('title-wrap', { lines: m.lineCount, authoredLines: profile?.lines ?? null })
  }
  const before = b && original?.size ? b.fontScale * original.size : null
  const after = profile?.size ? m.fontScale * profile.size : null
  if (
    m.fontScale < 0.85 ||
    (b && m.fontScale <= b.fontScale * 0.9) ||
    (before && after && after <= before * 0.9)
  ) {
    finding('font-shrink', {
      scale: m.fontScale,
      previousScale: b?.fontScale ?? null,
      beforePt: before,
      afterPt: after,
    })
  }
}

const verified = (f) =>
  !f.estimated && Number.isInteger(f.resolvedWeight) && f.status !== 'missing-glyph'

// Rendered font uses are aggregated. Compare the distinct face/weight pairs,
// never the number or order of runs (both can change on a simple reflow).
function compareWeights(group, previous, add) {
  const selections = (rows) => {
    const byFamily = new Map()
    for (const row of rows) {
      const f = row.metrics.renderedFont
      if (f.status === 'missing-glyph') continue
      const key = JSON.stringify([f.requested.toLowerCase(), f.resolved.toLowerCase()])
      if (!byFamily.has(key)) byFamily.set(key, new Map())
      const weight = verified(f) ? f.resolvedWeight : null
      byFamily.get(key).set(JSON.stringify([f.requestedWeight, weight]), row)
    }
    return byFamily
  }
  const original = selections(previous?.fonts ?? [])
  for (const [key, now] of selections(group.fonts)) {
    const prior = original.get(key)
    const added = [...now].filter(([key]) => !prior?.has(key)).map(([, r]) => r)
    const removed = [...(prior ?? [])].filter(([key]) => !now.has(key)).map(([, r]) => r)
    if (prior && (added.length || removed.length)) {
      const weights = (uses) =>
        [...uses.values()].map((r) => {
          const f = r.metrics.renderedFont
          return {
            requested: f.requestedWeight ?? null,
            resolved: verified(f) ? f.resolvedWeight : null,
          }
        })
      const beforeWeights = weights(prior),
        afterWeights = weights(now)
      if (![...beforeWeights, ...afterWeights].some((w) => w.resolved !== null)) continue
      const changed = added[0] ?? now.values().next().value
      const incomplete = [...added, ...removed].some((r) => !verified(r.metrics.renderedFont))
      add(changed, incomplete ? 'font-weight-unverified' : 'font-weight-changed', {
        family: changed.metrics.renderedFont.resolved,
        beforeWeights,
        afterWeights,
        referenceId: (removed[0] ?? prior.values().next().value).id,
      })
    } else if (!prior) {
      for (const row of added) {
        const f = row.metrics.renderedFont
        if (!f.estimated && f.requestedWeight && f.requestedWeight !== f.resolvedWeight)
          add(row, verified(f) ? 'font-weight-mismatch' : 'font-weight-unverified', { font: f })
      }
    }
  }
}

export function inspectTextFit(manifest, { candidate, reference } = {}) {
  const rows = textRows(manifest)
  const paired = manifest.subjects?.some((s) => s.id === 'reference')
  // Font-only or legacy audits have no final layout to bind to a PPTX grid.
  const hasLayout = rows.some((r) => r.metrics.textMeasurement || r.metrics.tableCell)
  const selected = (id) =>
    new Set(hasLayout ? manifest.subjects?.find((s) => s.id === id)?.selectedSlides : [])
  const current = textProfiles(candidate, selected('candidate'))
  const source = textProfiles(reference, selected('reference'))
  const before = groupRows(rows, 'reference', source)
  const after = groupRows(rows, 'candidate', current)
  const fontCounts = {}
  let verifiedWeights = 0
  for (const row of rows) {
    const f = row.metrics.renderedFont
    if (f && row.subjectId === 'candidate') fontCounts[f.status] = (fontCounts[f.status] ?? 0) + 1
    if (f && row.subjectId === 'candidate' && verified(f)) verifiedWeights++
  }
  const findings = []
  const add = (row, code, details = {}, severity = 'review') => {
    const { shapeId, shapeName, elementKey } = row.metrics
    findings.push({
      code,
      severity,
      slide: row.slide,
      shapeId,
      shapeName,
      elementKey,
      evidenceId: row.id,
      subjectId: row.subjectId,
      ...(row.metrics.tableCell && { tableCell: row.metrics.tableCell }),
      ...details,
    })
  }
  for (const row of rows) {
    if (row.class === 'rendered-font-limit') add(row, 'font-evidence-truncated', {}, 'block')
  }
  for (const [groups, profiles, path] of [
    [after, current, candidate],
    [before, source, reference],
  ]) {
    if (!path) continue
    for (const [key, group] of groups) {
      if (
        group.cell &&
        (!sameSpan(group.cell, profiles.get(key)?.cell) || group.elements.size !== 1)
      )
        throw Error('text-fit: table cell does not match the PPTX grid at ' + key)
    }
    for (const [key, profile] of profiles) {
      if (!profile?.cell || !profile.hasText || groups.get(key)?.frames.length) continue
      const [slide, id] = JSON.parse(key)
      const table = groups.get(owner(slide, id))
      if (table?.unlocated) continue
      add(
        {
          id: null,
          slide,
          subjectId: groups === after ? 'candidate' : 'reference',
          metrics: { shapeId: id, shapeName: null, elementKey: null, tableCell: profile.cell },
        },
        'table-cell-unmeasured',
      )
    }
  }
  let comparedFrames = 0,
    comparedCells = 0,
    measuredCells = 0
  for (const [key, group] of after) {
    const previous = before.get(key)
    const spanChanged = previous && !sameSpan(previous.cell, group.cell)
    const unique =
      group.elements.size === 1 &&
      (!previous || previous.elements.size === 1) &&
      !group.unlocated &&
      !previous?.unlocated &&
      !spanChanged
    if (group.cell && group.frames.length) measuredCells++
    const comparable = unique && previous?.frames.length === group.frames.length
    if (spanChanged) add(first(group), 'table-cell-span-changed', { previousCell: previous.cell })
    else if (group.unlocated) add(first(group), 'table-cell-unlocated')
    else if (paired && !comparable && (group.frames.length || previous?.frames.length))
      add(group.frames[0] ?? group.fonts[0], 'frame-comparison-unavailable')
    for (const [index, row] of group.frames.entries()) {
      const baseline = comparable ? previous.frames[index] : null
      if (baseline) comparedFrames++
      if (baseline && group.cell) comparedCells++
      compareFrame(row, baseline, current.get(key), source.get(key), add)
    }
    compareWeights(group, unique ? previous : null, add)
    const oldFonts = new Set(
      unique ? previous?.fonts.map((r) => fontKey(r.metrics.renderedFont)) : [],
    )
    for (const row of group.fonts) {
      const f = row.metrics.renderedFont
      if (f.status === 'missing-glyph') {
        add(row, 'missing-glyph', { font: f }, 'block')
      } else if (!oldFonts.has(fontKey(f))) {
        if (f.status !== 'matched') add(row, 'font-' + f.status, { font: f })
        else if (oldFonts.size) add(row, 'rendered-font-changed', { font: f })
      }
    }
    if (previous?.fonts.length && !group.fonts.length)
      add(group.frames[0], 'font-comparison-unavailable')
  }
  for (const [key, group] of before) {
    if (!after.has(key)) add(group.frames[0] ?? group.fonts[0], 'text-owner-unmatched')
  }
  const measuredFrames = rows.filter(
    (r) => r.subjectId === 'candidate' && r.metrics.textMeasurement,
  ).length
  const renderedFonts = rows.filter(
    (r) => r.subjectId === 'candidate' && r.metrics.renderedFont,
  ).length
  const unmeasuredFrames = (manifest.evidence ?? []).filter(
    (r) =>
      r?.subjectId === 'candidate' &&
      r.class === 'rendered-frame-fit' &&
      !r.metrics?.textMeasurement,
  ).length
  const blockers = findings.filter((f) => f.severity === 'block').length
  return {
    outcome: blockers
      ? 'blocked'
      : findings.length
        ? 'review'
        : !measuredFrames && !renderedFonts
          ? 'unavailable'
          : 'observed',
    measuredFrames,
    measuredCells,
    comparedCells,
    unmeasuredFrames,
    comparedFrames,
    renderedFonts,
    verifiedWeights,
    fontCounts,
    blockers,
    affectedSlides: [...new Set(findings.map((f) => f.slide).filter(Boolean))].sort(
      (a, b) => a - b,
    ),
    findings,
  }
}

export function textFitSummary(report) {
  if (!report) return undefined
  const { findings, ...summary } = report
  return { ...summary, findingCount: findings.length }
}

export function textFitNote(f) {
  const weights = (list) => list.map((w) => w.resolved ?? '?').join(',')
  return [
    f.code,
    'slide ' + (f.slide ?? '?'),
    f.shapeName || f.shapeId,
    f.tableCell &&
      `row ${f.tableCell.row}, column ${f.tableCell.column} (${f.tableCell.rowSpan}×${f.tableCell.columnSpan})`,
    f.font && f.font.requested + ' → ' + f.font.resolved,
    f.font?.requestedWeight &&
      'weight ' +
        f.font.requestedWeight +
        ' → ' +
        (f.font.estimated ? 'estimated' : (f.font.resolvedWeight ?? '?')),
    f.beforeWeights &&
      `${f.family} weight ${weights(f.beforeWeights)} → ${weights(f.afterWeights)} (requested ${f.beforeWeights.map((w) => w.requested ?? '?')} → ${f.afterWeights.map((w) => w.requested ?? '?')})`,
    f.before && f.before + ' → ' + f.after + ' lines',
    f.lines && f.lines + ' lines',
    f.beforePt && f.afterPt && f.beforePt + ' → ' + f.afterPt + ' pt',
    f.scale && 'scale ' + f.scale,
    f.bottomPt !== undefined &&
      'left/right/bottom pt ' +
        [f.leftPt, f.rightPt, f.bottomPt].map((n) => n.toFixed(2)).join('/'),
  ]
    .filter(Boolean)
    .join(' / ')
}

export function requireTextFitReview(textFit, review) {
  if (textFit?.blockers)
    throw Error(
      'Unresolved text evidence: ' +
        textFit.findings
          .filter((f) => f.severity === 'block')
          .slice(0, 3)
          .map(textFitNote)
          .join('; '),
    )
  if (textFit?.outcome !== 'review') return
  const checks = review.checks.filter((c) => c.name === 'textFit')
  if (checks.length !== 1 || checks[0].status !== 'pass')
    throw Error(
      'Inspect text fit and record --check textFit=pass: ' +
        textFit.findings.slice(0, 3).map(textFitNote).join('; '),
    )
}
