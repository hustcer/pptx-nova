import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { textRows } from './rendered-text.mjs'

const owner = (slide, id) => JSON.stringify([slide, id])
const attr = (node, key) => node?.attrs.find((a) => !a.uri && a.local === key)?.value
const child = (node, name) => node?.children.find((n) => n.local === name)

// Disambiguate forced title lines and detect explicit size edits that would
// leave normAutofit unchanged. Never infer an inherited size or a table cell ID.
function textProfiles(path, selected) {
  const profiles = new Map()
  if (!path || !selected.size) return profiles
  const deck = typeof path === 'string' ? readPptxPackage(path) : path
  for (const { slide, part } of deck.slides()) {
    if (!selected.has(slide)) continue
    const visit = (node) => {
      if (node.local !== 'sp') {
        for (const n of node.children) visit(n)
        return
      }
      const nv = child(node, 'nvSpPr')
      const id = attr(child(nv, 'cNvPr'), 'id')
      const body = child(node, 'txBody')
      if (!id || !body) return
      const title = ['title', 'ctrTitle'].includes(attr(child(child(nv, 'nvPr'), 'ph'), 'type'))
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
      const key = owner(slide, id)
      profiles.set(key, profiles.has(key) ? null : { title, lines, size: size > 0 ? size : null })
    }
    visit(deck.partTree(part))
  }
  return profiles
}

const fontKey = (f) =>
  JSON.stringify([f.requested.toLowerCase(), f.resolved.toLowerCase(), f.status, f.estimated])
const isTitle = (name) =>
  /(?:^|[^a-z]|slide|page|main)(?:title|headline|heading)(?:$|[^a-z])|标题/i.test(name ?? '')

function groupRows(rows, subject) {
  const groups = new Map()
  for (const row of rows) {
    if (row.subjectId !== subject || row.class === 'rendered-font-limit') continue
    // Element keys are local to this render. They cannot identify an object across decks.
    const key = owner(row.slide, row.metrics.shapeId || [subject, row.metrics.elementKey])
    if (!groups.has(key)) groups.set(key, { frames: [], fonts: [] })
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

export function inspectTextFit(manifest, { candidate, reference } = {}) {
  const rows = textRows(manifest)
  const before = groupRows(rows, 'reference')
  const after = groupRows(rows, 'candidate')
  const paired = manifest.subjects?.some((s) => s.id === 'reference')
  const selected = new Set(rows.filter((r) => r.metrics.textMeasurement).map((r) => r.slide))
  const current = textProfiles(candidate, selected)
  const source = textProfiles(reference, selected)
  const fontCounts = {}
  for (const row of rows) {
    const f = row.metrics.renderedFont
    if (f && row.subjectId === 'candidate') fontCounts[f.status] = (fontCounts[f.status] ?? 0) + 1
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
      ...details,
    })
  }
  for (const row of rows) {
    if (row.class === 'rendered-font-limit') add(row, 'font-evidence-truncated', {}, 'block')
  }
  let comparedFrames = 0
  for (const [key, group] of after) {
    const previous = before.get(key)
    // A table can own multiple frames. Match in render order only when
    // counts agree, and avoid joining unrelated elements with duplicate IDs.
    const ambiguous = (g) =>
      g && new Set([...g.frames, ...g.fonts].map((r) => r.metrics.elementKey)).size > 1
    const unique = !ambiguous(previous) && !ambiguous(group)
    const comparable = unique && previous?.frames.length === group.frames.length
    if (paired && !comparable && (group.frames.length || previous?.frames.length))
      add(group.frames[0] ?? group.fonts[0], 'frame-comparison-unavailable')
    for (const [index, row] of group.frames.entries()) {
      const baseline = comparable ? previous.frames[index] : null
      if (baseline) comparedFrames++
      compareFrame(row, baseline, current.get(key), source.get(key), add)
    }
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
    unmeasuredFrames,
    comparedFrames,
    renderedFonts,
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
  return [
    f.code,
    'slide ' + (f.slide ?? '?'),
    f.shapeName || f.shapeId,
    f.font && f.font.requested + ' → ' + f.font.resolved,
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
