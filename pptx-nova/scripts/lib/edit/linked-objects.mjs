import { readFileSync } from 'node:fs'
import { readPptxPackage, readZipEntries, readZipEntry } from '../pptx/pptx-package.mjs'
import {
  readNativeChartsFromPackage,
  nativeCategoryWorkbookMatches,
} from '../pptx/native-chart-readback.mjs'
import { openXdoc } from '../reconstruction/io.mjs'
import { runtimeReport } from './contract-runner.mjs'

function needsInspection(path) {
  const bytes = readFileSync(path)
  if (bytes.toString('ascii', 0, 2) !== 'PK') return false
  for (const [name, entry] of readZipEntries(bytes)) {
    if (
      /^ppt\/slides\/[^/]+\.xml$/.test(name) &&
      /DiagramIndex\d+|:morph\b|:chart\b/.test(readZipEntry(entry).toString())
    )
      return true
  }
  return false
}

function unique(page, name) {
  const matches = page.shapes.filter((s) => s.name === name)
  return matches.length === 1 ? matches[0] : null
}

// PowerPoint can rename an object without changing its slide-local ID.
function counterpart(page, original) {
  if (Number.isInteger(original.id)) {
    const byId = page.shapes.find((s) => s.id === original.id)
    if (byId) return byId
  }
  return unique(page, original.name)
}

function offset(label, node) {
  const a = label?.bbox,
    b = node?.bbox
  if (![a, b].every((box) => [box?.xEmu, box?.yEmu, box?.wEmu, box?.hEmu].every(Number.isFinite)))
    return null
  return [a.xEmu + a.wEmu / 2 - b.xEmu - b.wEmu / 2, a.yEmu + a.hEmu - b.yEmu]
}

// Infer a binding only from an exact, multi-row category + percentage list in the source.
function percentages(shape) {
  return (shape?.textPreview ?? '')
    .trim()
    .split(/\r?\n/)
    .map((line) => {
      const m = line.trim().match(/^(.+?)\s+(-?\d+(?:\.\d+)?)\s*[%％]$/u)
      return m && [m[1], Number(m[2])]
    })
}

function matches(rows, chart, scale) {
  const values = chart?.series?.[0]?.values
  return (
    chart?.series?.length === 1 &&
    rows.length >= 2 &&
    values?.length === rows.length &&
    rows.every(
      (row, i) =>
        row &&
        row[0] === chart.categories?.[i] &&
        Number.isFinite(values[i]) &&
        Math.abs(row[1] - values[i] * scale) < 1e-7,
    )
  )
}

export function linkedFindings(before, after, workbookMatches) {
  const issues = []
  for (const page of before) {
    const current = after.find((p) => p.slideId === page.slideId)
    if (!current) continue
    const issue = (code, shape, message) =>
      issues.push({ code, slide: current.index + 1, shape, message })
    for (const shape of page.shapes) {
      const label = shape.name?.match(/^(.*Diagram)Index(\d+)$/)
      if (label) {
        const node = label[1] + 'Step' + label[2]
        const step = unique(page, node)
        const a = offset(shape, step)
        if (!a) continue
        const b = offset(counterpart(current, shape), counterpart(current, step))
        // Half a point allows rounding during an Office save.
        if (!b || b.some((v, i) => Math.abs(v - a[i]) > 6350))
          issue('diagram-index-detached', shape.name, 'Restore the number relative to ' + node)
      }
      if (shape.chart?.series?.length !== 1) continue
      const bindings = page.shapes.flatMap((body) => {
        const rows = percentages(body)
        const scales = [1, 100].filter((k) => matches(rows, shape.chart, k))
        return scales.length ? [{ body, scales }] : []
      })
      if (!bindings.length && !/^S\d+_/.test(shape.name)) continue
      const target = counterpart(current, shape)
      for (const { body, scales } of bindings) {
        const rows = percentages(counterpart(current, body))
        if (!scales.some((scale) => matches(rows, target?.chart, scale)))
          issue(
            'chart-caption-mismatch',
            body.name,
            'Reconcile category percentages with ' + shape.name,
          )
      }
      if (
        workbookMatches?.(page, shape, true) &&
        (!target?.chart || !workbookMatches(current, target, false))
      )
        issue(
          'chart-workbook-mismatch',
          shape.name,
          'Reconcile the embedded worksheet and chart cache',
        )
    }
  }
  return issues
}

export function morphFindings(before, after, check) {
  const issues = []
  const changed =
    after.length !== before.length || after.some((p, i) => p.slideId !== before[i]?.slideId)
  if (!changed) return issues
  const targets = before.filter((p) => p.transition?.kind === 'morph')
  if (!targets.length && !after.some((p) => p.transition?.kind === 'morph')) return issues
  const report = check()
  const destinations = after.filter((p) => p.transition?.kind === 'morph')
  if (
    report.scope !== 'morph-transitions' ||
    !Array.isArray(report.pairs) ||
    report.slideCount !== after.length ||
    report.pairs.length !== report.pairCount ||
    report.pairCount !== destinations.length ||
    destinations.some(
      ({ index }) =>
        !report.pairs.some(
          (pair) =>
            index > 0 &&
            pair.toSlide?.slideIndex === index &&
            pair.fromSlide?.slideIndex === index - 1 &&
            pair.transition?.kind === 'morph' &&
            Array.isArray(pair.matched) &&
            Array.isArray(pair.findings),
        ),
    ) ||
    report.findingCount !== report.pairs.reduce((sum, pair) => sum + pair.findings.length, 0)
  )
    throw Error('Incomplete Morph inspection after slide order change')
  for (const old of targets) {
    const i = after.findIndex((p) => p.slideId === old.slideId)
    if (i < 0) continue
    const pair = report.pairs.find((p) => p.toSlide?.slideIndex === i)
    const names = old.shapes.map((s) => s.name).filter((n) => n?.startsWith('!!'))
    if (
      !pair ||
      i === 0 ||
      pair.fromSlide?.slideIndex !== i - 1 ||
      names.some((name) => !pair.matched?.some((m) => m.name === name)) ||
      before[old.index - 1]?.slideId !== after[i - 1]?.slideId
    )
      issues.push({
        code: 'morph-adjacency-lost',
        slide: i + 1,
        message: 'Restore the Morph predecessor and verify explicit object pairs',
        expectedFromSlideId: before[old.index - 1]?.slideId,
        actualFromSlideId: after[i - 1]?.slideId,
      })
  }
  if (report.findingCount)
    issues.push({
      code: 'morph-pair-invalid',
      message: 'Review Morph findings after slide order change',
      pairs: report.pairs.filter((p) => p.findings?.length),
    })
  return issues
}

export function checkLinkedObjects(source, candidate) {
  if (!needsInspection(source) && !needsInspection(candidate)) return []
  const runtime = openXdoc(process.env.XDOC_BIN || 'xdoc')
  const inspect = (path) => {
    const report = runtimeReport(runtime, ['pptx', 'inspect', path], 'pptx-inspect/v1')
    const slides = report.slides
    if (
      !Array.isArray(slides) ||
      slides.length !== report.presentation?.slideCount ||
      slides.some(
        (s, i) => s.index !== i || !Number.isInteger(s.slideId) || !Array.isArray(s.shapes),
      ) ||
      new Set(slides.map((s) => s.slideId)).size !== slides.length
    )
      throw Error('Expected complete ordered slide identities and shapes')
    return slides
  }
  const before = inspect(source),
    after = inspect(candidate)
  const packages = new Map()
  const matchesWorkbook = (page, shape, original) => {
    const include = (index, name) => index === page.index && name === shape.name
    try {
      const path = original ? source : candidate
      if (!packages.has(path)) packages.set(path, readPptxPackage(path))
      const charts = readNativeChartsFromPackage(packages.get(path), {
        include,
        verifyWorkbook: () => true,
      })
      return charts.length === 1 && nativeCategoryWorkbookMatches(shape.chart, charts[0])
    } catch (error) {
      if (!original) throw error
      return false // Some external charts have no embedded workbook.
    }
  }
  return [
    ...linkedFindings(before, after, matchesWorkbook),
    ...morphFindings(before, after, () =>
      runtimeReport(runtime, ['pptx', 'morph-check', '--input', candidate], 'pptx-morph-check/v1'),
    ),
  ]
}
