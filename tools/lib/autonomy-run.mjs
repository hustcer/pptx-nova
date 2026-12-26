import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { buildInput } from './transfer-study.mjs'
import { studyRunner } from './study-runner.mjs'
import { evidence, read, save, need, same } from './study-evidence.mjs'
import { runtime } from './study-edits.mjs'
export const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/autonomy-' + name + '.json', import.meta.url))
export const cases = fixture('cases')
export function validateCopy(rows) {
  same(rows.length, cases.length, 'Incomplete draft')
  for (const [i, row] of rows.entries()) {
    need(
      Array.isArray(row) &&
        row.length === 4 &&
        row[0] === i + 1 &&
        row.slice(1).every((s) => typeof s === 'string' && s.trim() && !/[\r\n]/.test(s)),
      'Invalid draft',
    )
    need(row[1].length <= 14 && row[2].length <= 26, 'Copy exceeds budget ' + (i + 1))
  }
}
function book(i, row) {
  const [label, title, question, items] = cases[i]
  const input = buildInput(
    {
      label,
      title,
      question,
      items,
      body: question,
      heading: '现场记录',
      mark: '∴',
      audience: label + '负责人',
      A: { lead: question, takeaway: row[1], support: row[2] },
    },
    'A',
  )
  input.plan.lock.designStudy.topic = 'autonomy'
  return input
}
export function nativeCopy(inspect, i) {
  same(inspect.slides.length, 3, 'Unexpected slide count')
  const source = inspect.slides[1].shapes.filter((s) => s.name === 'S1_AgendaParagraphs')
  same(
    source.map((s) => s.textPreview),
    [cases[i][3].map((t, n) => '0' + (n + 1) + '  ' + t).join('\n')],
    'Source readback drift',
  )
  return ['S2_Quote', 'S2_Attribution'].map((name) => {
    const shapes = inspect.slides[2].shapes.filter((s) => s.name === name)
    need(shapes.length === 1 && shapes[0].shapeType === 'textBox', 'Expected one native statement')
    const shape = shapes[0]
    const runs = shape.fontFacts.filter((r) => r.scope === 'textRun')
    same(runs.map((r) => r.text).join(''), shape.textPreview, 'Native run drift')
    need(
      runs.every((r) => r.font.effectiveSizePt === (name === 'S2_Quote' ? 36 : 10)),
      'Unexpected type scale',
    )
    return shape.textPreview
  })
}
export function createArm(root, rows) {
  runtime()
  validateCopy(rows)
  mkdirSync(root)
  const records = rows.map((row, i) => {
    const dir = join(root, String(i + 1))
    mkdirSync(dir)
    const { source, plan } = book(i, row)
    const runner = studyRunner(dir)
    const folder = join(dir, 'draft')
    try {
      runner.create('draft', source, plan)
    } catch (error) {
      if (
        error.status !== 1 ||
        !error.stdout ||
        !String(error.stdout).includes('Canonical create gate:') ||
        read(join(folder, 'create-run-summary.json')).status !== 'failed'
      )
        throw error
    }
    const { deck, pages, blocked } = inspectDraft(folder)
    const text = nativeCopy(read(join(folder, 'design-inspect.json')), i)
    same(text, row.slice(1, 3), 'Native copy drift')
    return { deck, pages, blocked }
  })
  save(join(root, 'records.json'), records)
  return records
}
// Preserve blocked renders for diagnosis only. They never count as passing candidates.
export function inspectDraft(dir) {
  const summary = read(join(dir, 'create-run-summary.json'))
  if (summary.machineGatesPassed) {
    const { pptx: deck, pages } = evidence(dir)
    return { deck, pages, blocked: [] }
  }
  const m = read(join(dir, 'visual-evidence/manifest.json'))
  const blocked = m.findings.map((f) => f.kind)
  need(
    summary.status === 'failed' &&
      summary.error.message.startsWith('Canonical create gate:') &&
      summary.machineGatesPassed === false &&
      m.findings.length === 1 &&
      m.findings[0].slide === 3 &&
      m.findings[0].severity === 'review' &&
      blocked[0] === 'rendered-contrast-unverified',
    'Unexpected Create failure',
  )
  const deck = fileSha256(join(dir, 'candidate.pptx'))
  same(
    m.subjects.map((s) => s.sha256),
    [deck],
    'Unbound blocked deck',
  )
  const pages = [1, 2, 3].map((i) => {
    const path = 'candidate/slide-' + i + '.png'
    const sha = fileSha256(join(dir, 'visual-evidence', path))
    need(
      m.artifacts.some((a) => a.path === path && a.sha256 === sha),
      'Unbound page',
    )
    return sha
  })
  return { deck, pages, blocked }
}
