// A station ID belongs to the source. A shape ID belongs to one slide. The
// proposed route is a parallel instance, never a substitute for the original.
import { isDeepStrictEqual as same } from 'node:util'
import { DESIGN } from '../../../assets/deckkits/cartesian/cartesian.kit.mjs'
import { checkStation } from './link-readback.mjs'
import { planRouteStudy, routeViewOrder } from './route-study.mjs'

function locate(shapes, item) {
  const matches = shapes.filter((s) => s.name === item.name || String(s.id) === item.id)
  const shape = matches[0]
  if (matches.length !== 1 || shape.name !== item.name || String(shape.id) !== item.id)
    throw Error('Missing or ambiguous route object: ' + item.name)
  return shape
}

function checkPosition(shape, { cx, cy, w, h }) {
  const expected = [cx - w / 2, cy - h / 2, w, h]
  // The planner emits fractional inches. xdoc converts to integer EMUs.
  if (
    !['xEmu', 'yEmu', 'wEmu', 'hEmu'].every(
      (key, i) => Math.abs(shape.bbox[key] - Math.round(expected[i] * 914400)) <= 1,
    )
  )
    throw Error('Unexpected station position or size: ' + shape.name)
}

function adjacent(from, to) {
  // Only the original panel continues across pages. A change of coordinate
  // basis (physical path to logical order) does not imply a physical move.
  const a = from.panels[0],
    b = to.panels[0]
  const prior = a.stations.map((s) => s.id),
    next = b.stations.map((s) => s.id)
  return {
    from: from.slide,
    to: to.slide,
    role: 'original',
    retained: prior.filter((id) => next.includes(id)),
    leaving: prior.filter((id) => !next.includes(id)),
    entering: next.filter((id) => !prior.includes(id)),
    allowedChanges: ['position', 'size', ...(a.kind === b.kind ? [] : ['geometry', 'pathKind'])],
  }
}

export function planRouteContinuity({ task, views }) {
  const { lock } = planRouteStudy(task)
  if (!same(views, lock.routeStudy.views))
    throw Error('Route continuity differs from the planned views')
  const { focus, places, coordinates } = task.source
  const order = routeViewOrder(task)
  const pages = views.map(({ panels, picture }, i) => ({
    slide: i + 1,
    view: order[i].view,
    panels: panels.map(({ kind, stations }, j) => ({
      role: j ? 'proposal' : 'original',
      kind,
      stations: stations.map(({ id, name }) => ({ id, name })),
    })),
    ...(picture ? { picture: { ...picture, name: 'S' + i + '_ExhibitPhoto' } } : {}),
  }))
  return {
    schemaVersion: 'pptx-nova-route-continuity/v1',
    coordinates,
    focus,
    subjects: places,
    pages,
    adjacent: pages.slice(1).map((page, i) => adjacent(pages[i], page)),
  }
}

export function routeContinuity(study, inspect, indexes) {
  const report = planRouteContinuity(study)
  const { focus, subjects, pages } = report
  const labels = new Map(subjects.map((p) => [p.id, p.label]))
  if (inspect.slides.length !== pages.length) throw Error('Missing or extra route view')
  for (const [i, page] of pages.entries()) {
    const shapes = inspect.slides[i].shapes
    const find = indexes[i]
    const expected = study.views[i].panels
    const nodes = shapes.filter(
      (s) => s.name?.startsWith('S' + i + '_ExhibitNode') || s.name?.startsWith('!!'),
    )
    const nodeCount = expected.reduce((n, p) => n + p.stations.length + Number(!!p.heading), 0)
    if (nodes.length !== nodeCount)
      throw Error('Missing or extra route node on slide ' + page.slide)
    for (const [j, panel] of page.panels.entries()) {
      for (const [k, station] of panel.stations.entries()) {
        const { id, name } = station
        const item = find(name)
        const shape = locate(shapes, item)
        const preset = panel.kind === 'physical' ? 'ellipse' : 'rect'
        checkPosition(shape, expected[j].stations[k])
        const fill = id === focus ? DESIGN.colors.ink : DESIGN.colors.card
        checkStation(item, shape, id + labels.get(id), preset, fill)
        if (name !== item.name) {
          station.originalName = name
          station.name = item.name
        }
        station.objectId = shape.id
        station.bbox = shape.bbox
      }
    }
    if (page.view === 'comparison') {
      const [original, proposal] = page.panels
      const { bbox } = original.stations.find((s) => s.id === focus)
      const dx = proposal.stations[0].bbox.xEmu - original.stations[0].bbox.xEmu
      proposal.bypassed = { id: focus, reservedBox: { ...bbox, xEmu: bbox.xEmu + dx } }
    }
    if (page.picture) {
      const shape = locate(shapes, find(page.picture.name, 'pic'))
      page.picture.objectId = shape.id
      page.picture.bbox = shape.bbox
    }
  }
  return report
}
