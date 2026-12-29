// Static illustration / type studies. Never accept arbitrary patch operations from a scene.
const color = (value) => typeof value === 'string' && /^[0-9a-f]{6}$/i.test(value)
function check(condition, message) {
  if (!condition) throw Error('Pilot scene: ' + message)
}
function keys(value, names) {
  check(value && typeof value === 'object' && !Array.isArray(value), 'object required')
  for (const key of Object.keys(value)) check(names.includes(key), 'unknown field ' + key)
}
const text = (value) => typeof value === 'string' && value.trim() && !/[\r\n]/.test(value)
const inch = (value) => (value / 120).toFixed(5) + 'in'

function pathFor(commands, w, h) {
  check(Array.isArray(commands) && commands.length >= 3 && commands.length <= 128, 'path budget')
  const path = commands.map((row, i) => {
    check(Array.isArray(row), 'command array required')
    const [op, ...p] = row
    check(
      i === 0 ? op === 'M' : i === commands.length - 1 ? op === 'Z' : op === 'L' || op === 'C',
      'expected M, L/C, Z',
    )
    check(
      p.length === { M: 2, L: 2, C: 6, Z: 0 }[op] &&
        p.every((v, j) => Number.isInteger(v) && v >= 0 && v <= (j % 2 ? h : w)),
      'invalid path coordinates',
    )
    if (op === 'Z') return { type: 'close' }
    if (op === 'C')
      return { type: 'cubic', x1: p[0], y1: p[1], x2: p[2], y2: p[3], x: p[4], y: p[5] }
    return { type: op === 'M' ? 'move' : 'line', x: p[0], y: p[1] }
  })
  return { width: w, height: h, commands: path }
}

export function scenePatch(scene) {
  keys(scene, ['slides'])
  check(Array.isArray(scene.slides) && scene.slides.length > 0, 'missing slides')
  const ops = []
  for (const [slide, page] of scene.slides.entries()) {
    keys(page, ['background', 'objects'])
    check(
      color(page.background) &&
        Array.isArray(page.objects) &&
        page.objects.length > 0 &&
        page.objects.length <= 96,
      'background or object budget',
    )
    ops.push(
      { op: 'add-slide', layout: 'blank' },
      { op: 'set-slide-background', slide, fill: { type: 'solid', color: page.background } },
    )
    const names = new Set()
    let commands = 0,
      labels = 0
    for (const o of page.objects) {
      const isPath = Object.hasOwn(o, 'path')
      keys(o, [
        'name',
        'box',
        'color',
        ...(isPath ? ['path'] : ['text', 'font', 'eastAsian', 'size', 'bold']),
      ])
      const { name, box } = o
      check(text(name) && !names.has(name) && color(o.color), 'unique name and RGB required')
      names.add(name)
      check(Array.isArray(box) && box.length === 4 && box.every(Number.isInteger), name + ' box')
      const [x, y, w, h] = box
      check(x >= 0 && y >= 0 && w > 0 && h > 0 && x + w <= 1600 && y + h <= 900, name + ' bounds')
      const frame = { slide, name, x: inch(x), y: inch(y), w: inch(w), h: inch(h) }
      const target = { slide, shape: { name } }
      if (isPath) {
        const path = pathFor(o.path, w, h)
        commands += path.commands.length
        check(commands <= 1600, 'page path budget')
        ops.push(
          { op: 'add-freeform', ...frame, path },
          {
            op: 'set-shape',
            ...target,
            fill: { type: 'solid', color: o.color },
            line: { noLine: true },
            effect: { inherit: false },
          },
        )
      } else {
        check(
          text(o.text) &&
            text(o.font) &&
            text(o.eastAsian) &&
            Number.isFinite(o.size) &&
            o.size >= 10 &&
            o.size <= 180 &&
            typeof (o.bold ?? false) === 'boolean',
          name + ' type settings',
        )
        labels++
        ops.push(
          {
            op: 'add-text-box',
            ...frame,
            marginTop: '0in',
            marginBottom: '0in',
            marginLeft: '0in',
            marginRight: '0in',
          },
          { op: 'set-text-frame', ...target, text: o.text },
          {
            op: 'set-run',
            ...target,
            paragraph: 0,
            run: 0,
            font: {
              name: o.font,
              eastAsian: o.eastAsian,
              size: o.size + 'pt',
              color: o.color,
              bold: o.bold ?? false,
            },
          },
        )
      }
    }
    check(labels, 'editable text required')
  }
  return { schemaVersion: 'pptx-patch/v1', ops }
}
