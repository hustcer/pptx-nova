import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { digest, openXdoc, writeJson, pngSize } from '../reconstruction/io.mjs'
import { buildLayoutSnapshot } from '../review/layout-snapshot.mjs'
import { validateInspect, targetForId } from './object-query.mjs'

function readVerified(file, expected) {
  const bytes = readFileSync(file)
  if (digest(bytes) !== expected) throw Error('Snapshot evidence changed: ' + file)
  return JSON.parse(bytes)
}

export function requireCurrent(file, sha256) {
  if (digest(readFileSync(file)) !== sha256)
    throw Error('Stale source. Inspect the current deck in a fresh directory.')
}

export function snapshot({ source, dir, inspect, xdocBin }) {
  if (inspect) {
    const bytes = readFileSync(inspect)
    const report = JSON.parse(bytes)
    validateInspect(report)
    return {
      report,
      layout: buildLayoutSnapshot(report, { sourceLabel: inspect }),
      evidence: { bound: false, inspectPath: inspect, inspectSha256: digest(bytes) },
    }
  }
  const xdoc = openXdoc(xdocBin)
  const sha256 = digest(readFileSync(source))
  const binding = join(dir, 'binding.json'),
    inspectPath = join(dir, 'inspect.json'),
    layoutPath = join(dir, 'layout.json')
  if (existsSync(binding)) {
    const saved = JSON.parse(readFileSync(binding))
    if (
      saved.schemaVersion !== 'pptx-nova-query-snapshot/v1' ||
      saved.bound !== true ||
      saved.inspectPath !== inspectPath ||
      saved.layoutPath !== layoutPath ||
      saved.sha256 !== sha256 ||
      saved.pptx !== source ||
      saved.runtime?.sha256 !== xdoc.identity.sha256
    )
      throw Error('Stale source or runtime. Use a fresh query directory.')
    const report = readVerified(inspectPath, saved.inspectSha256)
    validateInspect(report)
    if (report.input !== source) throw Error('Unexpected inspect input')
    return { report, layout: readVerified(layoutPath, saved.layoutSha256), xdoc, evidence: saved }
  }
  mkdirSync(dir, { mode: 0o700 })
  const raw = xdoc.run(['pptx', 'inspect', source, '--json'], { maxBuffer: 256 * 1024 * 1024 })
  const report = JSON.parse(raw)
  validateInspect(report)
  if (report.input !== source) throw Error('Unexpected inspect input')
  requireCurrent(source, sha256)
  const layout = buildLayoutSnapshot(report, { sourceLabel: inspectPath })
  const layoutBytes = JSON.stringify(layout)
  const evidence = {
    schemaVersion: 'pptx-nova-query-snapshot/v1',
    bound: true,
    pptx: source,
    sha256,
    runtime: xdoc.identity,
    inspectPath,
    inspectSha256: digest(raw),
    layoutPath,
    layoutSha256: digest(layoutBytes),
  }
  writeFileSync(inspectPath, raw, { flag: 'wx', mode: 0o600 })
  writeFileSync(layoutPath, layoutBytes, { flag: 'wx', mode: 0o600 })
  writeJson(binding, evidence)
  return { report, layout, xdoc, evidence }
}

export function verifyQueryTarget(query, source, sourceSha256, targets) {
  const { sha256, inspectPath, inspectSha256, slide, id } = query
  if (sha256 !== sourceSha256) throw Error('Query source changed. Refresh inspect before editing.')
  const binding = JSON.parse(readFileSync(join(dirname(inspectPath), 'binding.json')))
  if (
    binding.schemaVersion !== 'pptx-nova-query-snapshot/v1' ||
    binding.bound !== true ||
    binding.pptx !== source ||
    binding.sha256 !== sha256 ||
    binding.inspectPath !== inspectPath ||
    binding.inspectSha256 !== inspectSha256
  )
    throw Error('Query does not match its source snapshot')
  const report = readVerified(inspectPath, inspectSha256)
  validateInspect(report)
  if (report.input !== source || !Number.isSafeInteger(id) || !Number.isSafeInteger(slide))
    throw Error('Invalid query identity')
  const expected = targetForId(report.slides[slide], id)
  const [target] = targets
  if (
    target.kind !== 'object' ||
    targets.length !== 1 ||
    target.slide !== slide ||
    !isDeepStrictEqual(target.selector, expected.selector) ||
    !isDeepStrictEqual(target.resolvedIdentity, expected.resolvedIdentity)
  )
    throw Error('Draft target differs from the queried object')
}

export function previewTarget(xdoc, source, result, dir) {
  const box = result.matches.items[0]?.bboxPt
  if (!result.target || !box) throw Error('Preview requires a unique top-level object with a frame')
  mkdirSync(dir, { mode: 0o700 })
  const slide = result.slide.index + 1
  const preview = xdoc.json([
    'pptx',
    'preview',
    source,
    '--slides',
    String(slide),
    '--dpi',
    '192',
    '--output-dir',
    join(dir, 'page'),
    '--json',
  ])
  const page = preview.pages?.[0]
  if (preview.status !== 'success' || preview.pages?.length !== 1 || page.slide !== slide)
    throw Error('Expected one matching preview page')
  const { width, height } = pngSize(readFileSync(page.path))
  const sx = (width * 12700) / Number(result.slideSize.wEmu),
    sy = (height * 12700) / Number(result.slideSize.hEmu)
  const [x, y, w, h] = box
  const left = Math.max(0, Math.floor((x - 12) * sx)),
    top = Math.max(0, Math.floor((y - 12) * sy))
  const right = Math.min(width, Math.ceil((x + w + 12) * sx)),
    bottom = Math.min(height, Math.ceil((y + h + 12) * sy))
  if (!(right > left && bottom > top)) throw Error('Object frame outside preview')
  const rect = [left, top, right - left, bottom - top],
    crop = join(dir, 'detail.png')
  xdoc.run(['image', 'crop', page.path, '--rect', rect.join(','), '--output', crop])
  const size = pngSize(readFileSync(crop))
  if (size.width !== rect[2] || size.height !== rect[3]) throw Error('Unexpected crop dimensions')
  return {
    page: page.path,
    width,
    height,
    dpi: 192,
    crop,
    rectPx: rect,
    originPt: [left / sx, top / sy],
    ptPerPixel: [1 / sx, 1 / sy],
  }
}
