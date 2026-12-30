import { header } from '../images/raster.mjs'
import { pathToFileURL } from 'node:url'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import {
  evaluateVisualEvidence,
  captureVisualBinding,
  fileSha256,
} from '../review/canonical-visual-evidence.mjs'
import { semanticValidationEvidence } from '../review/semantic-evidence.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const text = (s) => typeof s === 'string' && s.trim().length > 0
const names = ['a', 'b']
function need(ok, msg) {
  if (!ok) throw Error('Pilot: ' + msg)
}
function distinct(items, count) {
  return (
    Array.isArray(items) &&
    items.length === count &&
    items.every(text) &&
    new Set(items.map((x) => x.trim())).size === count
  )
}
function sourcePages(input, kind) {
  return input.slides.map((page) => {
    if (kind === 'scene') return hash(page)
    const copy = { ...page }
    delete copy.pageId
    return hash({ page: copy, deckkit: input.meta.deckkit })
  })
}

// Quantize to roughly a quarter inch so a nudge, palette or renamed object alone
// cannot win a second direction. This is a veto, never an aesthetic rating.
export function geometry(shapes) {
  return hash(
    shapes
      .map(({ bbox, shapeType, freeform }) => {
        const frame = ['xEmu', 'yEmu', 'wEmu', 'hEmu'].map((k) => Math.round(bbox[k] / 228600))
        return JSON.stringify([shapeType, frame, freeform?.path ?? null])
      })
      .sort(),
  )
}

// Freeze the input and native readback together at render time. Otherwise a
// replacement scene and matching patch could be paired with an older render.
const pilotFiles = [
  'patch.json',
  'candidate.pptx',
  'design-inspect.json',
  'vision.json',
  'visual-evidence/manifest.json',
]
export function pilotReceipt(dir, input) {
  return hash({ input, files: pilotFiles.map((name) => fileSha256(join(dir, name))) })
}

function kitInput(dir, summary, record) {
  need(
    summary.machineGatesPassed === true &&
      record.schemaVersion === 'pptx-nova-create-binding/v1' &&
      summary.content === record.content &&
      summary.deckLock === record.lock,
    'invalid kit pilot run',
  )
  const required = [record.content, record.lock, ...pilotFiles.map((file) => join(dir, file))]
  const paths = new Set(record.files.map((file) => file.path))
  need(
    required.every((path) => paths.has(path)),
    'incomplete kit pilot binding',
  )
  for (const { path, sha256 } of record.files)
    need(fileSha256(path) === sha256, 'stale kit pilot input or evidence: ' + path)
  return read(record.content)
}

function candidate(dir) {
  const file = (n) => join(dir, n + '.json')
  const kind = existsSync(file('scene')) ? 'scene' : 'deckkit'
  const manifest = file('visual-evidence/manifest'),
    pptx = join(dir, 'candidate.pptx')
  const binding = captureVisualBinding(manifest, pptx)
  need(binding.slideCount === 3, 'exactly three canonical pages required')
  const gate = evaluateVisualEvidence(manifest, { candidate: pptx, requireCreate: true })
  const inspect = read(file('design-inspect'))
  const vision = read(file('vision'))
  need(
    inspect.status === 'success' &&
      inspect.slides.length === 3 &&
      vision.status === 'success' &&
      vision.slideCount === 3,
    'missing native evidence',
  )
  let input, receipt
  if (kind === 'scene') {
    input = read(file('scene'))
    receipt = read(file('pilot-receipt')).digest
    need(receipt === pilotReceipt(dir, input), 'stale pilot input or native evidence')
  } else {
    const record = read(file('create-binding'))
    input = kitInput(dir, read(file('create-run-summary')), record)
    receipt = hash(record)
  }
  need(input.slides.length === 3, 'wrong input length')
  const pictures = binding.artifacts
    .filter((x) => x.subjectId === 'candidate' && x.mimeType === 'image/png')
    .sort((a, b) => a.slide - b.slide)
  return {
    kind,
    receipt,
    sha256: binding.candidateSha256,
    manifest: binding.manifestSha256,
    input: sourcePages(input, kind),
    inspect: hash(inspect),
    vision: hash(vision),
    clear:
      gate.status === 'needs-visual-review' &&
      vision.summary.bySeverity.high === 0 &&
      vision.summary.bySeverity.medium === 0 &&
      semanticValidationEvidence(vision).passed === true,
    pages: pictures.map((p, i) => ({
      png: p.sha256,
      geometry: geometry(inspect.slides[i].shapes),
    })),
  }
}

function snapshot(path) {
  const brief = read(path),
    local = (p) => resolve(dirname(path), p)
  need(
    text(brief.subject) && distinct(brief.questions, 3),
    'subject and three different reader tasks required',
  )
  need(
    Array.isArray(brief.references) && brief.references.length === 2,
    'two reference images required',
  )
  const refs = brief.references.map((ref) => {
    need(
      text(ref.source) && distinct(ref.observations, 3),
      'identify source and three observable choices',
    )
    const file = local(ref.file)
    need(statSync(file).size <= 16 * 1024 ** 2, 'reference exceeds 16 MiB')
    const image = header(readFileSync(file))
    need(Math.max(image.width, image.height) >= 480, 'use a readable reference')
    return fileSha256(file)
  })
  need(
    distinct(refs, 2) &&
      distinct(
        brief.references.map((r) => r.source),
        2,
      ),
    'duplicate reference',
  )
  const runs = Object.fromEntries(names.map((k) => [k, candidate(local(brief[k]))]))
  need(
    !refs.some((digest) => names.some((k) => runs[k].pages.some((p) => p.png === digest))),
    'candidate reused as a reference',
  )
  return { brief: hash(brief), refs, ...runs }
}

export function pilotWorksheet(path) {
  const evidence = snapshot(path)
  const page = () => ({ firstSight: '', trace: '', gap: '', verdict: '' })
  const direction = () => ({ composition: '', pages: [page(), page(), page()] })
  return {
    brief: path,
    evidence,
    a: direction(),
    b: direction(),
    choice: '',
    reason: '',
    repair: '',
  }
}

export function decide(w) {
  need(
    ['a', 'b', 'neither'].includes(w.choice) && text(w.reason),
    'choose a, b or neither with reasons',
  )
  need(
    distinct(
      names.map((k) => w[k].composition),
      2,
    ),
    'explain competing compositions',
  )
  for (const k of names) {
    const pages = w[k].pages
    need(
      Array.isArray(pages) &&
        pages.length === 3 &&
        distinct(
          pages.map((p) => p.trace),
          3,
        ) &&
        pages.every(
          (p) => text(p.firstSight) && text(p.gap) && ['keep', 'redo'].includes(p.verdict),
        ),
      'record first sight, distinct trace, reference gap and keep/redo on each page',
    )
  }
  const { a, b } = w.evidence
  const different = a.pages.map(
    (p, i) => p.geometry !== b.pages[i].geometry && p.png !== b.pages[i].png,
  )
  const reasons = []
  for (const k of names)
    if (new Set(w.evidence[k].pages.map((p) => p.png)).size !== 3)
      reasons.push('Repeated page in ' + k)
  if (!different[1] || different.filter(Boolean).length < 2)
    reasons.push('Recompose explanation and one other page')
  if (w.choice === 'neither') reasons.push('Both directions declined')
  else {
    const selected = w.evidence[w.choice]
    if (!selected.clear) reasons.push('Resolve technical review findings')
    if (w[w.choice].pages.some((p) => p.verdict !== 'keep')) reasons.push('Repair weakest page')
  }
  if (reasons.length) need(text(w.repair), 'describe a change and how to retest it')
  return reasons
}

// Refusals belong to a local study, not to every copy of a design. Key by
// rendered pages so relabeling A/B or editing a worksheet cannot revive one.
export function rejectedFile(dir, evidence) {
  return join(dir, 'rejected-' + hash(evidence.pages.map((page) => page.png)) + '.json')
}

export function checkPilot(path, dir) {
  const w = read(path)
  need(hash(w.evidence) === hash(snapshot(w.brief)), 'stale worksheet, inspect new renders')
  const reasons = decide(w)
  if (w.choice !== 'neither')
    need(
      !existsSync(rejectedFile(dir, w.evidence[w.choice])),
      'rejected rendering, redraw before selecting it',
    )
  return {
    status: reasons.length ? 'revise' : 'expand',
    review: path,
    reviewSha256: fileSha256(path),
    choice: w.choice,
    reasons,
    deliveryReady: false,
  }
}

export function checkAnchors(selected, input, kind, pages) {
  need(selected.kind === kind, 'stay on the reviewed authoring path')
  need(
    Array.isArray(pages) &&
      pages.length === 3 &&
      pages.every(
        (n, i) => Number.isInteger(n) && n > (pages[i - 1] ?? 0) && n <= input.slides.length,
      ),
    'supply three ordered target page numbers',
  )
  const actual = sourcePages(input, kind)
  need(
    selected.input.every((v, i) => v === actual[pages[i] - 1]),
    'selected pages changed, repeat pilot',
  )
}

// Keep native order and exact EMUs. Only the generated slide prefix can change
// when a selected page is inserted into the longer deck.
export function anchorGeometry({ shapes }, index) {
  const prefix = index === undefined ? null : 'S' + index + '_'
  return hash(
    shapes.map(({ name, shapeType, bbox, freeform }) => [
      prefix && name?.startsWith(prefix) ? ['slide', name.slice(prefix.length)] : (name ?? null),
      shapeType,
      bbox,
      freeform?.path ?? null,
    ]),
  )
}

export function verifyExpansion(request, input, kind) {
  const saved = read(request.decision)
  const current = checkPilot(saved.review, dirname(request.decision))
  need(current.status === 'expand' && hash(saved) === hash(current), 'decision rejected or stale')
  const worksheet = read(current.review)
  const selected = worksheet.evidence[current.choice]
  const brief = read(worksheet.brief)
  const dir = resolve(dirname(worksheet.brief), brief[current.choice])
  const inspect = read(join(dir, 'design-inspect.json'))
  need(hash(inspect) === selected.inspect, 'selected inspect changed')
  checkAnchors(selected, input, kind, request.pages)
  return {
    digest: hash({ current, pages: request.pages }),
    anchors: request.pages.map((page, i) => ({
      page,
      png: selected.pages[i].png,
      geometry: anchorGeometry(inspect.slides[i], kind === 'deckkit' ? i : undefined),
    })),
  }
}

// Kit chrome may renumber pages. Native scenes have no such fields.
export function verifyRenderedAnchors(pilot, dir, kind) {
  const inspect = read(join(dir, 'design-inspect.json'))
  for (const { page, png, geometry: expected } of pilot.anchors) {
    need(
      anchorGeometry(inspect.slides[page - 1], kind === 'deckkit' ? page - 1 : undefined) ===
        expected,
      'expanded geometry changed at page ' + page,
    )
    if (kind === 'scene')
      need(
        fileSha256(join(dir, 'visual-evidence', 'candidate', 'slide-' + page + '.png')) === png,
        'expanded image changed at page ' + page,
      )
  }
}

export function pilotBoard(sheet) {
  const brief = read(sheet.brief)
  const local = (p) => resolve(dirname(sheet.brief), p)
  const image = (p) => '<img alt="Study image" src="' + pathToFileURL(p).href + '">'
  const row = (paths) => '<section>' + paths.map(image).join('') + '</section>'
  return (
    `<!doctype html><meta charset="utf-8"><title>Composition review</title>
  <style>body{background:#222;color:white;font:16px system-ui;margin:20px}
  section{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:10px 0}
  img{width:100%;aspect-ratio:16/9;object-fit:contain;background:#161616}
  input:checked~section{filter:grayscale(1)}section:first-of-type{justify-items:center}
  </style><input type="checkbox" id="gray"><label for="gray">Grayscale</label>
  <p>References</p>` +
    row(brief.references.map((r) => local(r.file))) +
    names
      .map(
        (k) =>
          '<p>' +
          k.toUpperCase() +
          '</p>' +
          row(
            [1, 2, 3].map((n) =>
              join(local(brief[k]), 'visual-evidence', 'candidate', 'slide-' + n + '.png'),
            ),
          ),
      )
      .join('')
  )
}
