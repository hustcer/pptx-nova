import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { resolveInPlaceTarget } from '../reconstruction/in-place-target.mjs'
import { checkDirectedLinks, checkFreeformArrow, indexPage } from './link-readback.mjs'

// Standard design readback also checks object frames, editable text and all four crop edges.
export function verifyRouteStudy(candidate, inspect, patch, views) {
  const pkg = readPptxPackage(candidate)
  const pages = pkg.slides()
  if (pages.length !== views.length || pages.some((p) => p.hidden))
    throw Error('Missing or hidden route view')
  const counts = { paths: 0, links: 0, photos: 0 }
  for (const [i, { part }] of pages.entries()) {
    const ops = patch.ops.filter((o) => o.slide === i)
    const links = ops.filter((o) => o.op === 'add-connector')
    const paths = ops.filter((o) => o.op === 'add-freeform')
    const shapes = inspect.slides[i].shapes
    const view = views[i]
    for (const kind of ['logical', 'physical']) {
      const expected = view.panels
        .filter((p) => p.kind === kind)
        .reduce((n, p) => n + p.stations.length - 1, 0)
      if ((kind === 'logical' ? links : paths).length !== expected)
        throw Error('Missing route segments')
    }
    const tree = pkg.partTree(part)
    const find = indexPage(tree)
    for (const panel of view.panels) for (const station of panel.stations) find(station.name)
    checkDirectedLinks(tree, links, find)
    counts.links += links.length
    for (const op of paths) {
      const line = ops.find((o) => o.op === 'set-shape' && o.shape?.name === op.name)?.line
      if (!line) throw Error('Missing route stroke style: ' + op.name)
      checkFreeformArrow(find(op.name), line)
      const matches = shapes.filter((s) => s.name === op.name)
      const shape = matches[0]
      if (
        matches.length !== 1 ||
        shape.freeform?.status !== 'supported' ||
        !isDeepStrictEqual(shape.freeform.path, op.path) ||
        ['x', 'y', 'w', 'h'].some(
          (k) => !(Math.abs(Number(shape.bbox[k + 'Emu']) - parseFloat(op[k]) * 914400) <= 1),
        )
      )
        throw Error('Route stroke or direction changed: ' + op.name)
      counts.paths++
    }
    if (view.picture) {
      const name = 'S' + i + '_ExhibitPhoto'
      const picture = find(name, 'pic')
      const { media, identity } = resolveInPlaceTarget(pkg, i + 1, Number(picture.id))
      if (
        identity.name !== name ||
        createHash('sha256').update(pkg.partBytes(media.part)).digest('hex') !== view.picture.sha256
      )
        throw Error('Route picture mismatch on slide ' + (i + 1))
      counts.photos++
    }
  }
  return counts
}
