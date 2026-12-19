import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readPptxPackage } from '../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import {
  slideTree,
  directShapes,
} from '../../pptx-nova/scripts/lib/reconstruction/in-place-target.mjs'
import { hash, digest, ensure, regular } from '../../pptx-nova/scripts/lib/images/common.mjs'

// Compare the ordered visible objects, resolving relationship IDs to bytes.
// Keep crop, transforms, styling and text even when masking the replaced picture.
export function inspectDeck(bytes) {
  const pkg = readPptxPackage(bytes)
  return pkg.slides().map(({ part, hidden }) => {
    ensure(!hidden, 'Hidden slide in comparison')
    const root = pkg.partTree(part)
    const tree = slideTree(root)
    const background = root.children
      .find((n) => n.local === 'cSld')
      .children.find((n) => n.local === 'bg')
    const shapes = directShapes(tree)
    if (background) shapes.unshift(background)
    return shapes.map((shape) => {
      const pictures = []
      function visit(node) {
        const attrs = node.attrs
          .flatMap(({ uri, local, value }) => {
            if (node.local === 'cNvPr' && local === 'id') return []
            if (uri.endsWith('/relationships')) {
              const image = node.local === 'blip' && local === 'embed'
              const target = pkg.relatedPart(part, value, image ? { kind: 'image' } : {})
              value = digest(pkg.partBytes(target))
              if (image && shape.local === 'pic') {
                pictures.push(value)
                value = '[picture]'
              }
            }
            return [[uri, local, value]]
          })
          .sort(([a, b], [c, d]) => a.localeCompare(c) || b.localeCompare(d))
        return [node.uri, node.local, attrs, node.text, node.children.map(visit)]
      }
      const object = hash(visit(shape))
      if (shape.local === 'pic') ensure(pictures.length === 1, 'Ambiguous embedded picture')
      return { kind: shape.local, object, media: pictures[0] }
    })
  })
}

export function renderDeck(path, dir, date) {
  mkdirSync(dir, { mode: 0o700 })
  const bytes = readFileSync(regular(path))
  const pages = inspectDeck(bytes)
  ensure(pages.length > 0, 'No pages')
  const input = join(dir, 'deck.pptx')
  writeFileSync(input, bytes, { flag: 'wx', mode: 0o600 })
  execFileSync(
    'xdoc',
    [
      'pptx',
      'preview',
      input,
      '--field-date',
      date,
      '--output-dir',
      join(dir, 'shots'),
      '--dpi',
      '120',
      '--json',
    ],
    { timeout: 120000, maxBuffer: 8 * 1024 * 1024 },
  )
  return {
    sha256: digest(bytes),
    pages: pages.map((objects, i) => {
      const file = 'slide-' + String(i + 1).padStart(3, '0') + '.png'
      const png = readFileSync(regular(join(dir, 'shots', file)))
      // Keep render files in the private shots directory until the A/B export.
      return { objects, png: digest(png) }
    }),
  }
}

export function checkEdit(before, after, target) {
  const a = before.pages,
    b = after.pages
  ensure(a.length === b.length && a[target - 1], 'Different slide counts or missing target')
  const otherPages = a.flatMap((page, i) =>
    i !== target - 1 && hash(page) !== hash(b[i]) ? [i + 1] : [],
  )
  const first = a[target - 1],
    last = b[target - 1]
  const media = (page) => page.objects.filter((o) => o.media).map((o) => o.media)
  const left = media(first),
    right = media(last)
  const targetChanged =
    left.length === 1 && right.length === 1 && left[0] !== right[0] && first.png !== last.png
  const withoutPicture = (page) => page.objects.map((o) => ({ ...o, media: undefined }))
  const otherObjects = hash(withoutPicture(first)) !== hash(withoutPicture(last))
  return {
    targetChanged,
    otherPages,
    otherObjects,
    passed: targetChanged && !otherObjects && !otherPages.length,
  }
}
