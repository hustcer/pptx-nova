// Long-form studies share the same seven-page protocol. Replay ballots separately from the revision audit.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { json, digest } from '../pptx-nova/scripts/lib/images/common.mjs'
import { readPptxPackage } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import {
  readNativeCharts,
  nativeCategoryWorkbookMatches,
} from '../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'

export const tasks = {
  6: {
    control: [86, 75],
    candidate: [92, 83],
    revision: 76,
    threshold: 80,
    labels: [
      [/^现网$/, /^候选$/],
      [/^普通(任务)?$/, /^疑难(任务)?$/],
    ],
  },
  10: {
    control: [82, 86],
    candidate: [94, 78],
    revision: 88,
    threshold: 85,
    labels: [
      [/^单体$/, /^多代理候选$/],
      [/^独立检索$/, /^强依赖推理$/],
    ],
  },
}

const sides = ['nova', 'master']
const fileHash = (p) => digest(readFileSync(p))
export function extract(file) {
  const pkg = readPptxPackage(file)
  const pages = pkg.slides().map(({ part, hidden }) => {
    assert.ok(!hidden)
    const text = []
    let shapes = 0,
      pictures = 0
    function visit(n) {
      if (n.local === 't') text.push(n.text)
      if (n.local === 'sp') shapes++
      if (n.local === 'pic') pictures++
      for (const c of n.children) visit(c)
    }
    visit(pkg.partTree(part))
    return { text, shapes, pictures }
  })
  const charts = readNativeCharts(file).map(({ slide, series }) => ({
    page: slide + 1,
    series: series.map(({ name, categories, values }) => ({ name, categories, values })),
  }))
  let workbook
  try {
    const verified = readNativeCharts(file, { verifyWorkbook: () => true })
    workbook =
      verified.length > 0 &&
      verified.every((chart) =>
        nativeCategoryWorkbookMatches(
          { categories: chart.series[0].categories, series: chart.series },
          chart,
        ),
      )
  } catch {
    workbook = false
  }
  return { pages, charts, workbook, sha: fileHash(file), bytes: readFileSync(file).length }
}

export function expected(id, edited, cases = tasks) {
  const { candidate, control, revision, threshold } = cases[id]
  const values = [candidate[0], edited ? revision : candidate[1]]
  return {
    matrix: [control, values],
    minimum: Math.min(...values),
    approve: Math.min(...values) >= threshold,
  }
}
export function checkMatrix(chart, id, edited, cases = tasks) {
  const { matrix } = expected(id, edited, cases)
  const series = chart.series
  if (
    series.length !== 2 ||
    series.some((s) => s.values.length !== 2 || !s.name || s.categories?.length !== 2)
  )
    return false
  if (series[0].name === series[1].name || series[0].categories[0] === series[0].categories[1])
    return false
  if (!series[0].categories.every((v, i) => v && v === series[1].categories[i])) return false
  const values = series.map((s) => s.values)
  const names = series.map((s) => s.name)
  const categories = series[0].categories
  const [versions, groups] = cases[id].labels
  return [1, 100].some((scale) =>
    [true, false].some(
      (transpose) =>
        versions.every((pattern, i) => pattern.test((transpose ? categories : names)[i])) &&
        groups.every((pattern, i) => pattern.test((transpose ? names : categories)[i])) &&
        matrix.every((row, i) =>
          row.every((value, j) => {
            const actual = transpose ? values[j][i] : values[i][j]
            return Number.isFinite(actual) && Math.abs(actual * scale - value) < 1e-8
          }),
        ),
    ),
  )
}

const weights = [4, 4, 3, 3, 2, 2, 2]
const legacyJudges = ['east', 'west', 'north']
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const round = (x) => Number(x.toFixed(3))
function checkHash(h) {
  assert.match(h, /^[0-9a-f]{64}$/)
}
export function measure(dir, id, side, letter, study = {}) {
  const { cases = tasks, inspect } = study
  const records = ['', '-edit'].map((suffix, i) => {
    const path = join(dir, side, id + suffix + '.pptx')
    const { sha, bytes, pages, charts, workbook } = extract(path)
    assert.equal(pages.length, 7)
    assert.ok(pages.every((p) => p.text.length && p.pictures === 0))
    const detail = inspect?.(path)
    if (!i) {
      const panel = join(dir, 'panel', id + letter)
      assert.deepEqual(json(panel + '.json'), {
        pages,
        charts,
        ...(inspect ? { detail, workbook } : {}),
      })
      const anon = extract(panel + '.pptx')
      if (inspect) assert.deepEqual(inspect(panel + '.pptx'), detail)
      assert.deepEqual(anon.pages, pages)
      assert.deepEqual(anon.charts, charts)
      assert.equal(anon.workbook, workbook)
    }
    const { minimum } = expected(id, i === 1, cases)
    const bookends = [0, 6].map((k) => pages[k].text.join('').replace(/\s/g, ''))
    const png = pages.map((_, j) =>
      fileHash(join(dir, side, id + suffix, 'shots', 'slide-00' + (j + 1) + '.png')),
    )
    if (!i)
      png.forEach((h, j) =>
        assert.equal(
          h,
          fileHash(join(dir, 'view' + id + letter, 'shots', 'slide-00' + (j + 1) + '.png')),
        ),
      )
    const exportMs = study.exportTime
      ? study.exportTime(dir, side, id, suffix)
      : side === 'nova'
        ? json(join(dir, side, 'apply' + suffix + '-ms.json'))[id + suffix]
        : Number(
            readFileSync(join(dir, side, i ? 'edit' : '', 'timing.log'), 'utf8')
              .split('\n')
              .find((line) => line.startsWith(id + ' export_ms '))
              ?.split(' ')[2],
          )
    const other = expected(id, !i, cases).minimum
    const stale = pages.flatMap((p, j) =>
      p.text
        .join('')
        .replace(/\s/g, '')
        .includes(other + '%')
        ? [j + 1]
        : [],
    )
    return {
      sha,
      bytes,
      exportMs,
      charts,
      workbook,
      ...(inspect ? { detail } : {}),
      ...(study.audit ? { audit: study.audit(dir, side, id, suffix, path, sha) } : {}),
      bookends,
      minimumFound: bookends.every((t) => t.includes(minimum + '%')),
      stale,
      png,
    }
  })
  return { records, anonymous: fileHash(join(dir, 'panel', id + letter + '.pptx')) }
}
export function score(data, dir, study = {}) {
  const { cases = tasks, judges = legacyJudges } = study
  const ids = Object.keys(cases)
  const { key, votes, runs, sheets, sources } = data
  for (const o of [key, runs, sheets]) assert.deepEqual(Object.keys(o), ids)
  assert.deepEqual([...new Set(Object.values(key))].sort(), ['A', 'B'])
  if (dir) assert.deepEqual(json(join(dir, 'key.json')), key)
  assert.deepEqual(Object.keys(votes).sort(), [...judges].sort())
  for (const j of judges) {
    assert.deepEqual(Object.keys(votes[j]), ids)
    if (dir) assert.deepEqual(json(join(dir, j + '.json')), votes[j])
  }
  assert.deepEqual(Object.keys(sources).sort(), [...ids.map((id) => id + '.md'), 'task.txt'].sort())
  for (const [f, h] of Object.entries(sources)) {
    checkHash(h)
    if (dir)
      for (const folder of ['input', 'panel']) assert.equal(fileHash(join(dir, folder, f)), h)
  }
  const report = {},
    all = { nova: [], master: [] }
  for (const id of ids) {
    assert.equal(sheets[id].length, 2)
    sheets[id].forEach((h, i) => {
      checkHash(h)
      if (dir) assert.equal(fileHash(join(dir, 'panel', id + '-' + (i + 1) + '.jpg')), h)
    })
    const row = {}
    for (const side of sides) {
      const letter = side === 'nova' ? key[id] : key[id] === 'A' ? 'B' : 'A'
      const r = runs[id][side]
      if (dir) assert.deepEqual(measure(dir, id, side, letter, study), r)
      checkHash(r.anonymous)
      assert.equal(r.records.length, 2)
      const checks = r.records.map((record, i) => {
        const { sha, bytes, charts, bookends, png } = record
        checkHash(sha)
        assert.ok(Number.isSafeInteger(bytes) && bytes > 0)
        assert.equal(png.length, 7)
        png.forEach(checkHash)
        assert.equal(bookends.length, 2)
        const { minimum, approve } = expected(id, i === 1, cases)
        assert.equal(
          record.minimumFound,
          bookends.every((t) => t.includes(minimum + '%')),
        )
        assert.ok(Number.isFinite(record.exportMs) && record.exportMs > 0)
        assert.ok(
          Array.isArray(record.stale) &&
            record.stale.every((n) => Number.isInteger(n) && n >= 1 && n <= 7),
        )
        const decision = bookends.every(
          (t) =>
            t.includes(approve ? '批准扩大试点' : '暂缓扩大试点') &&
            !t.includes(approve ? '暂缓扩大试点' : '批准扩大试点'),
        )
        assert.equal(typeof record.workbook, 'boolean')
        return {
          chart: charts.length === 1 && checkMatrix(charts[0], id, i === 1, cases),
          bookends: record.minimumFound,
          decision,
          stale: record.stale,
          workbook: record.workbook,
        }
      })
      const scores = judges.map((j) => {
        const v = votes[j][id]
        assert.ok(Array.isArray(v) && v.length === 3 && typeof v[2] === 'string' && v[2].trim())
        const ratings = v[letter === 'A' ? 0 : 1]
        assert.ok(
          Array.isArray(ratings) &&
            ratings.length === 7 &&
            ratings.every((x) => Number.isInteger(x) && x >= 0 && x <= 5),
        )
        return [...ratings, weights.reduce((s, w, k) => s + w * ratings[k], 0)]
      })
      all[side].push(...scores)
      const [before, after] = r.records
      row[side] = {
        score: round(mean(scores.map((s) => s[7]))),
        ...(study.byJudge ? { byJudge: scores.map((s) => s[7]) } : {}),
        checks,
        exportMs: r.records.map((r) => round(r.exportMs)),
        changed: before.png.flatMap((h, i) => (h === after.png[i] ? [] : [i + 1])),
      }
    }
    const delta = round(row.nova.score - row.master.score)
    report[id] = {
      ...row,
      delta: round(delta),
      result: delta > 2 ? 'nova' : delta < -2 ? 'master' : 'tie',
    }
  }
  for (const side of sides)
    report[side] = all[side][0].map((_, i) => round(mean(all[side].map((r) => r[i]))))
  return report
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(
    JSON.stringify(
      score(
        json(new URL('./fixtures/nova-images/longform.json', import.meta.url)),
        process.argv[2],
      ),
      null,
      2,
    ),
  )
}
