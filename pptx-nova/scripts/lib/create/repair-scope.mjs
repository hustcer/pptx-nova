import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { readInkPixels } from '../reconstruction/ink.mjs'

function need(ok, message) {
  if (!ok) throw Error(message)
}
export function pixelScope(a, b, size, boxes) {
  need(a && b && a.width === b.width && a.height === b.height, 'Incompatible slide images')
  const rects = boxes.map(({ xEmu, yEmu, wEmu, hEmu }) => [
    Math.floor((a.width * xEmu) / size.wEmu),
    Math.floor((a.height * yEmu) / size.hEmu),
    Math.ceil((a.width * (xEmu + wEmu)) / size.wEmu),
    Math.ceil((a.height * (yEmu + hEmu)) / size.hEmu),
  ])
  let changed = 0
  const bounds = [a.width, a.height, 0, 0]
  for (let y = 0; y < a.height; y++)
    for (let x = 0; x < a.width; x++) {
      if (a.pixel(x, y) === b.pixel(x, y) && a.alpha(x, y) === b.alpha(x, y)) continue
      need(
        rects.some(([l, t, r, d]) => x >= l && y >= t && x < r && y < d),
        'Pixel drift beyond target',
      )
      changed++
      bounds[0] = Math.min(bounds[0], x)
      bounds[1] = Math.min(bounds[1], y)
      bounds[2] = Math.max(bounds[2], x)
      bounds[3] = Math.max(bounds[3], y)
    }
  need(changed > 0, 'No visible change')
  return { changed, bounds }
}

// Only read fixed paths under each local run. The binding and manifest supply
// expected digests, never input paths for this verifier.
function snapshot(dir) {
  const binding = JSON.parse(readFileSync(join(dir, 'create-binding.json')))
  function bound(file) {
    const path = join(dir, file)
    need(
      binding.files.some((f) => f.path === path && f.sha256 === fileSha256(path)),
      'Unbound or changed ' + file,
    )
    return path
  }
  const read = (file) => JSON.parse(readFileSync(bound(file)))
  const manifest = read('visual-evidence/manifest.json')
  const deck = fileSha256(bound('candidate.pptx'))
  return {
    deck,
    inspect: read('design-inspect.json'),
    patch: read('patch.json'),
    proof: read('quality.json').decisionProof,
    image(n) {
      const name = 'candidate/slide-' + n + '.png'
      const path = join(dir, 'visual-evidence', name)
      const sha = fileSha256(path)
      need(
        manifest.artifacts.some((a) => a.path === name && a.slide === n && a.sha256 === sha),
        'Unbound render on slide ' + n,
      )
      return { sha, path }
    },
  }
}

// Certify the scope of one text-only revision. Reflow or layout changes need
// their own design review and must never be reported as a local text repair.
export function verifyRepair({ plan, changes }, before, after) {
  const a = snapshot(before),
    b = snapshot(after)
  const { objects, ...recorded } = b.proof ?? {}
  need(
    changes.length && objects && hash(recorded) === hash(plan),
    'Missing or changed decision plan',
  )
  const targets = new Map()
  for (const change of changes) {
    const { role, page, field, before, after } = change
    const name = objects.find((o) => o.role === role && o.page === page && o.field === field)?.name
    need(name && before !== after && after === plan.copy[role], 'Unexpected target for ' + role)
    const frames = a.patch.ops.filter(
      (o) =>
        o.op === 'set-text-frame' &&
        o.slide === page - 1 &&
        o.shape?.name === name &&
        Object.hasOwn(o, 'text'),
    )
    need(frames.length === 1 && frames[0].text === before, 'Original text drift for ' + role)
    frames[0].text = after
    if (!targets.has(page)) targets.set(page, [])
    targets.get(page).push(name)
  }
  need(hash(a.patch) === hash(b.patch), 'Patch changed beyond approved text')
  const size = a.inspect.presentation.slideSize
  need(
    hash(size) === hash(b.inspect.presentation.slideSize) &&
      a.inspect.slides.length === b.inspect.slides.length,
    'Deck size drift',
  )
  const pixels = {}
  for (const [i, slide] of a.inspect.slides.entries()) {
    const n = i + 1,
      next = b.inspect.slides[i]
    const old = a.image(n),
      current = b.image(n)
    if (!targets.has(n)) {
      need(
        old.sha === current.sha && hash(slide) === hash(next),
        'Unrelated slide drift on page ' + n,
      )
      continue
    }
    const names = targets.get(n)
    const boxes = names.map((name) => {
      const lhs = slide.shapes.filter((s) => s.name === name),
        rhs = next.shapes.filter((s) => s.name === name)
      need(
        lhs.length === 1 &&
          rhs.length === 1 &&
          lhs[0].id === rhs[0].id &&
          hash(lhs[0].bbox) === hash(rhs[0].bbox),
        'Target moved on slide ' + n,
      )
      return lhs[0].bbox
    })
    const rest = (s) => s.shapes.filter((o) => !names.includes(o.name))
    need(hash(rest(slide)) === hash(rest(next)), 'Unrelated object drift on page ' + n)
    pixels[n] = pixelScope(
      readInkPixels(readFileSync(old.path)),
      readInkPixels(readFileSync(current.path)),
      size,
      boxes,
    )
  }
  need(Object.keys(pixels).length === targets.size, 'Missing target slide')
  return { status: 'scope-verified', before: a.deck, after: b.deck, pixels }
}
