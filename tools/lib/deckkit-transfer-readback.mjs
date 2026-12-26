// Check the shared facts in both actual packages after their individual Create gates.
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { header } from '../../pptx-nova/scripts/lib/images/raster.mjs'
import {
  readNativeCharts,
  nativeChartMatches,
  nativeCategoryWorkbookMatches,
} from '../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { readPptxPackage } from '../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { resolveInPlaceTarget } from '../../pptx-nova/scripts/lib/reconstruction/in-place-target.mjs'
import { need, same, read } from './study-evidence.mjs'

function text(slide, role) {
  const name = 'S' + slide.index + '_' + role
  const runs = slide.shapes.filter((s) => s.name === name)
  need(runs.length === 1 && runs[0].textPreview, 'Missing text: ' + name)
  return runs[0].textPreview.replace(/\s+/gu, '')
}

function charts(file, pages, expected) {
  const actual = readNativeCharts(file, { verifyWorkbook: () => true }).filter((c) =>
    pages.includes(c.slide + 1),
  )
  same(
    actual.map((c) => c.slide + 1),
    pages,
    'Unexpected chart pages',
  )
  for (const [i, chart] of actual.entries()) {
    const { name, values } = expected.series[i]
    const data = { categories: expected.categories, series: [{ name, values }] }
    need(
      nativeChartMatches({ kind: 'column', data }, chart) &&
        nativeCategoryWorkbookMatches(data, chart),
      'Native series or workbook differs from source: ' + name,
    )
  }
}

function ordered(reference, a, b) {
  const [p] = reference.report.pages
  const { rows } = reference.plan.evidence
  same(
    p.categories,
    rows.map((r) => r.key),
    'Changed quarter order',
  )
  same(
    p.series.map((s) => s.values),
    [rows.map((r) => r.requests / 1000), rows.map((r) => r.estimatedFailures)],
    'Changed source series',
  )
  charts(a.file, [p.page, p.page], p)
  charts(b.file, [2, 3], p)
  same(text(b.slides[0], 'Title'), p.title.replace(/\s+/gu, ''), 'Changed comparison claim')
  same(
    b.slides.slice(1).map((s) => text(s, 'ChartLabel')),
    ['请求量·千次', '估算失败请求·次'],
    'Changed chart units',
  )
  const table = b.slides[0].shapes.filter((s) => s.shapeType === 'table')
  need(table.length === 1, 'Missing comparison table')
  const facts = table[0].fontFacts.filter((f) => f.scope === 'tableCell')
  const expected = [
    ['季度', '请求量 · 千次', '成功率 · %', '估算失败 · 次'],
    ...rows.map((r) => [
      r.key,
      String(r.requests / 1000),
      String(Number((100 * r.success).toFixed(7))),
      String(r.estimatedFailures),
    ]),
  ]
  same(facts.length, expected.flat().length, 'Unexpected table cell count')
  for (const [i, row] of expected.entries())
    for (const [j, text] of row.entries()) {
      same(
        facts.find((f) => f.row === i && f.column === j)?.text,
        text,
        'Changed comparison cell ' + i + ',' + j,
      )
    }
  return { categories: p.categories, series: p.series, table: expected }
}

function logical(reference, a, b) {
  const { page, panels } = reference.report.pages.find((p) => p.view === 'detail')
  const stations = panels[0].stations.map(
    (id) => id + ' ' + reference.source.source.places.find((p) => p.id === id).label,
  )
  const expected = stations.slice(1).map((s, i) => [stations[i], s])
  for (const { shapes } of [a.slides[page - 1], b.slides[2]]) {
    const label = (end) =>
      shapes.find((s) => s.id === end.shapeId)?.textPreview?.replace(/\s+/gu, ' ')
    const edges = shapes
      .filter((s) => s.shapeType === 'connector')
      .map(({ connector: c }) => {
        need(c.headEnd.type === 'none' && c.tailEnd.type === 'triangle', 'Changed arrow direction')
        return [label(c.begin), label(c.end)]
      })
    same(edges, expected, 'Changed logical handoff')
  }
  const { before, after, places } = reference.source.source
  for (const [i, ids] of [before, after].entries()) {
    const sequence = ids.map((id) => id + places.find((p) => p.id === id).label).join('→')
    same(text(b.slides[1], 'notesBody' + i), sequence.replace(/\s+/gu, ''), 'Changed route order')
  }
  return { edges: expected, before, after }
}

function pictures(reference, a, b) {
  const { sha256, anchor, span, credit } = reference.source.photo
  const { places } = reference.source.source
  for (const [i, { panels, page }] of reference.report.pages.entries()) {
    const sequence = panels[0].stations
      .map((id) => id + places.find((p) => p.id === id).label)
      .join('→')
    need(
      text(b.slides[i], 'Body').endsWith(sequence.replace(/\s+/gu, '')),
      'Changed station sequence',
    )
    const label = reference.source.copy[i].label + ' · ' + credit
    const caption = (i ? '局部' : '全貌') + ' / ' + credit + ' · ' + reference.source.caption
    same(
      text(a.slides[page - 1], 'Label'),
      label.toUpperCase().replace(/\s+/gu, ''),
      'Changed route photo credit',
    )
    same(
      text(b.slides[i], 'Caption1'),
      caption.replace(/\s+/gu, ''),
      'Changed editorial photo credit',
    )
  }
  function crops({ file, slides }, pages, reframe) {
    const pkg = readPptxPackage(file)
    return pages.map((page, i) => {
      const pictures = slides[page - 1].shapes.filter((s) => s.shapeType === 'picture')
      need(pictures.length === 1, 'Expected exactly one picture')
      const { media } = resolveInPlaceTarget(pkg, page, Number(pictures[0].id))
      const bytes = pkg.partBytes(media.part)
      same(createHash('sha256').update(bytes).digest('hex'), sha256, 'Changed photo')
      if (!i) same(media.crop, [0, 0, 0, 0], 'Overview is cropped')
      else {
        // Recompute from the embedded source, actual frame and original anchor.
        // Cartesian deliberately treats a near-square source as square.
        const { width, height } = header(bytes)
        const { wEmu, hEmu } = pictures[0].bbox
        const ratio = reframe ? (wEmu * height) / (hEmu * width) : 1
        const w = span * Math.min(1, ratio),
          h = span * Math.min(1, 1 / ratio)
        const left = Math.min(1 - w, Math.max(0, anchor[0] - w / 2))
        const top = Math.min(1 - h, Math.max(0, anchor[1] - h / 2))
        const expected = [left, top, 1 - w - left, 1 - h - top]
        need(media.crop[0] + media.crop[2] > 0, 'Lost focal zoom')
        need(
          expected.every((v, j) => Math.abs(Math.round(v * 1e5) - media.crop[j]) <= 1),
          'Changed focal crop',
        )
      }
      return media.crop
    })
  }
  return {
    sha256,
    anchor,
    span,
    referenceCrop: crops(
      a,
      reference.report.pages.map((p) => p.page),
      false,
    ),
    targetCrop: crops(b, [1, 2], true),
  }
}

export function verifyTransfer(reference, root, targetId) {
  const arm = (id) => {
    const dir = join(root, id)
    return {
      file: join(dir, 'candidate.pptx'),
      slides: read(join(dir, 'design-inspect.json')).slides,
    }
  }
  const verify = {
    'ordered-comparison': ordered,
    'directed-path': logical,
    'overview-detail': pictures,
  }[reference.report.query]
  return verify(reference, arm(reference.report.deckkit.id), arm(targetId))
}
