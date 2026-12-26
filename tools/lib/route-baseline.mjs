// Frozen A treatment. Deliberately uses only the pre-study Cartesian node vocabulary.
import { DESIGN } from '../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'

export function routeBaseline(task) {
  const { places, before, after, focus } = task.source
  function row(ids) {
    const step = 1 / ids.length
    const nodes = ids.map((id, i) => ({
      x: step * (i + 0.5) - 0.073,
      y: 0.3,
      w: 0.146,
      h: 0.4,
      shape: 'rectangle',
      fill: id === focus ? 'line' : 'card',
      text: id + '  ' + places.find((p) => p.id === id).label,
      size: 17,
    }))
    for (let i = 1; i < ids.length; i++)
      nodes.push({
        text: '→',
        x: i * step - 0.022,
        y: 0.42,
        w: 0.044,
        h: 0.16,
        shape: 'oval',
        size: 14,
        fill: 'bg',
      })
    return nodes
  }
  const overview = row(before)
  const local = row(before.slice(1, -1))
  const compare = (ids, offset, label) =>
    ids
      .map((id) => {
        const p = places.find((p) => p.id === id)
        return {
          x: offset + p.x * 0.032,
          y: 0.31 + (p.y * 0.032 * 12.2) / 3.5,
          w: 0.082,
          h: 0.31,
          text: p.id + '\n' + p.label,
          size: 13,
          shape: 'rectangle',
          fill: id === focus ? 'line' : 'card',
        }
      })
      .concat({
        text: label,
        x: offset + 0.155,
        y: 0.04,
        w: 0.15,
        h: 0.18,
        shape: 'rectangle',
        size: 14,
        fill: 'bg',
      })
  const panels = [
    overview,
    local,
    [...compare(before, 0, '原路线'), ...compare(after, 0.534, '提议路线')],
  ]
  const type = 'cartesianSceneSlide'
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: task.brief,
    artDirection: {
      mode: 'read',
      audience: task.audience,
      idea: '顺序、局部交接和原案对照',
      restraint: '不推断距离或时间',
    },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: 'cartesian' },
    colors: DESIGN.colors,
    fonts: DESIGN.fonts,
    outlinePath: 'outline.json',
    contentPath: 'content.json',
    patchPath: 'patch.json',
    assumptions: [task.caption],
    slides: task.copy.map((data, i) => ({
      type,
      title: data.title,
      purpose: data.body,
      layoutIntent: data.label,
      rhythm: ['anchor', 'breathing', 'dense'][i],
      proofObject: { kind: '路线顺序', proves: data.body },
    })),
  }
  const slides = lock.slides.map(({ layoutIntent: label, title, purpose: body }, i) => ({
    type,
    layoutId: 'wide',
    data: {
      label,
      title,
      body,
      source: task.caption,
      specimen: { kind: 'nodes', nodes: panels[i] },
    },
  }))
  const content = { meta: { deckkit: 'cartesian', designScope: 'excerpt' }, slides }
  return { content, lock }
}
