import { join } from 'node:path'
import { readFileSync, mkdirSync } from 'node:fs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { readInkPixels } from '../../pptx-nova/scripts/lib/reconstruction/ink.mjs'
import { read, save, need, same, evidence, pagePath } from './study-evidence.mjs'
import { runtime, applyScoped, auditScope, pixelScope } from './study-edits.mjs'
import { topics, combine } from './design-combine.mjs'

export const diagnoses = read(
  new URL('../tests/fixtures/design-roadmap/diagnoses.json', import.meta.url),
)

export function compileRepair(id, diagnosis, proof, slides) {
  const { page, name, text, sizePt, targetPt, issue } = diagnosis
  const slide = page - 1
  need(
    topics.includes(id) && diagnosis.deck === proof.pptx && diagnosis.png === proof.pages[slide],
    'Stale visual diagnosis',
  )
  // An observer can propose a new size and rationale, never a new target or op.
  const { observation } = diagnosis
  same(diagnosis, { ...diagnoses[id], targetPt, observation }, 'Unknown or altered diagnosis')
  need(
    typeof observation === 'string' &&
      observation.trim() &&
      Number.isSafeInteger(targetPt) &&
      targetPt > sizePt &&
      targetPt <= sizePt * 1.5,
    'Invalid repair proposal',
  )
  const matches = slides[slide].shapes.filter((s) => s.name === name)
  const t = matches[0],
    fact = t?.fontFacts?.[0]
  need(
    matches.length === 1 &&
      t.id === diagnosis.id &&
      t.shapeType === 'textBox' &&
      t.textFrame?.paragraphCount === 1 &&
      t.fontFacts.length === 1 &&
      fact.scope === 'textRun' &&
      fact.paragraph === 0 &&
      fact.run === 0 &&
      fact.text === text &&
      fact.font.effectiveSizePt === sizePt,
    'Missing or ambiguous native evidence',
  )
  const shape = { id: t.id }
  const ops = [
    {
      op: 'set-run',
      slide,
      shape,
      paragraph: 0,
      run: 0,
      sourceText: text,
      font: { size: targetPt + 'pt' },
    },
  ]
  const after = structuredClone(t)
  const font = after.fontFacts[0].font
  font.sizePt = font.effectiveSizePt = targetPt
  if (issue === 'small-detached-evidence') {
    const quote = slides[slide].shapes.find((s) => s.name === 'S2_Quote').bbox
    const y = quote.yEmu + quote.hEmu + 45720
    need(y < t.bbox.yEmu, 'No gap to close')
    after.bbox.yEmu = y
    ops.push({ op: 'set-shape', slide, shape, y: y / 914400 + 'in' })
  } else {
    need(issue === 'weak-lead', 'Unsupported diagnosis')
    const w = Math.round((t.bbox.wEmu * targetPt) / sizePt)
    need(w <= slides[slide].shapes.find((s) => s.name === 'S0_Title').bbox.wEmu, 'Lead too wide')
    after.bbox.wEmu = w
    ops.push({ op: 'set-shape', slide, shape, w: w + 'emu' })
  }
  return { before: t, after, patch: { schemaVersion: 'pptx-patch/v1', ops } }
}

function repair(dir, root, id, data) {
  const sourceDir = join(root, id, 'D'),
    source = join(sourceDir, 'candidate.pptx')
  const page = data.page,
    slide = page - 1
  const proof = evidence(sourceDir)
  same(read(join(sourceDir, 'content.json')), combine(id).plan.content, 'Changed composition')
  let compiled
  const result = applyScoped(dir, source, proof.pptx, [page], (original) => {
    compiled = compileRepair(id, data, proof, original.slides)
    const { before, patch } = compiled
    const target = {
      id: 'evidence',
      slide,
      opIndexes: [0, 1],
      selector: { shape: { id: before.id } },
      resolvedIdentity: { slide, id: before.id, name: before.name },
      expected: { changeCategories: ['style', 'shape'] },
    }
    return {
      patch,
      targets: [target],
      scope: 'single-object',
      operationKind: 'style-edit',
      request: data.observation,
    }
  })
  return verify({ dir, sourceDir, source, page, proof, ...compiled, ...result })
}

export function repairAll(root, out, proposals = diagnoses) {
  const identity = runtime()
  same(Object.keys(proposals).sort(), [...topics].sort(), 'Incomplete diagnosis set')
  mkdirSync(out)
  save(join(out, 'diagnoses.json'), proposals)
  const records = {}
  for (const id of topics) {
    const dir = join(out, id)
    mkdirSync(dir)
    records[id] = repair(dir, root, id, proposals[id])
    save(join(dir, 'result.json'), records[id])
  }
  save(join(out, 'repairs.json'), { identity, records })
}

export function verifyObjects(original, final, page, before, after) {
  const expected = structuredClone(original.slides)
  const shapes = expected[page - 1].shapes
  shapes[shapes.findIndex((s) => s.id === before.id)] = after
  // Widening a text frame changes the two derived density metrics on that page.
  if (before.bbox.wEmu !== after.bbox.wEmu) {
    const size = original.presentation.slideSize
    const density = expected[page - 1].semantic.textDensity
    const next = final.slides[page - 1].semantic.textDensity
    const area = size.wEmu * size.hEmu
    const newArea =
      density.textAreaRatio * area + (after.bbox.wEmu - before.bbox.wEmu) * before.bbox.hEmu
    for (const [key, value] of Object.entries({
      textAreaRatio: newArea / area,
      charsPerTextArea: density.textLength / newArea,
    })) {
      need(Math.abs(next[key] / value - 1) < 1e-10, 'Unexpected text density')
      density[key] = next[key]
    }
  }
  same(final.slides, expected, 'Unexpected text, style, geometry or unrelated object change')
  same(original.presentation, final.presentation, 'Presentation drift')
}

function verify({
  dir,
  sourceDir,
  source,
  out,
  page,
  proof,
  before,
  after,
  original,
  final,
  step,
}) {
  verifyObjects(original, final, page, before, after)
  const gate = auditScope({ dir, source, out, step }, [page])
  const pages = proof.pages.map((_, i) =>
    fileSha256(join(dir, 'preview', 'slide-' + String(i + 1).padStart(3, '0') + '.png')),
  )
  same(
    pages.flatMap((v, i) => (v !== proof.pages[i] ? [i + 1] : [])),
    [page],
    'Unexpected slide change',
  )
  const changed = join(dir, pagePath(page)),
    baseline = join(sourceDir, pagePath(page))
  same(fileSha256(changed), pages[page - 1], 'Full and scoped render disagree')
  same(
    fileSha256(join(dir, 'visual-evidence', 'reference', 'slide-' + page + '.png')),
    proof.pages[page - 1],
    'Reference drift',
  )
  const pixels = pixelScope(
    readInkPixels(readFileSync(baseline)),
    readInkPixels(readFileSync(changed)),
    original.presentation.slideSize,
    [before.bbox, after.bbox],
  )
  const metrics = (dir) =>
    read(join(dir, 'visual-evidence/manifest.json')).evidence.find(
      (e) =>
        e.subjectId === 'candidate' &&
        e.slide === page &&
        e.metrics?.renderedContrast?.source?.shapeId === String(before.id) &&
        e.metrics.renderedContrast.source.shapeName === before.name,
    )?.metrics.renderedContrast
  const sizes = [metrics(sourceDir)?.fontSizePt, metrics(dir)?.fontSizePt]
  same(
    sizes,
    [before, after].map((s) => s.fontFacts[0].font.effectiveSizePt),
    'Rendered font mismatch',
  )
  return {
    page,
    name: before.name,
    id: before.id,
    sizes,
    boxes: [before.bbox, after.bbox],
    pixels,
    contrast: metrics(dir).minimum,
    deck: fileSha256(out),
    source: proof.pptx,
    pages,
    visualStatus: gate.status,
  }
}
