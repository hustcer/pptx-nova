import { checkRect, checkedAsset, limits, pngSize, requireRecord } from './io.mjs'

const validId = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/
const color = /^[0-9a-fA-F]{6}$/

export function xmlText(value, label, { empty = false } = {}) {
  if (typeof value !== 'string' || (!empty && !value.trim()) || value.length > 4096)
    throw new Error(`Invalid ${label}`)
  for (const char of value) {
    const point = char.codePointAt(0)
    if (!(
      point === 9 ||
      point === 10 ||
      (point >= 32 && point <= 0xd7ff) ||
      (point >= 0xe000 && point <= 0xfffd) ||
      point >= 0x10000
    ))
      throw new Error(
        `${label} contains an invalid XML character U+${point.toString(16).toUpperCase()}`,
      )
  }
  return value
}

function values(value, max, label) {
  if (!Array.isArray(value) || value.length > max) throw new Error(`Invalid ${label}`)
  return value
}

function asset(root, value, width, height, assets) {
  requireRecord(value, ['path', 'sha256'], 'plan asset')
  const actual = checkedAsset(root, value)
  const grid = pngSize(actual.bytes)
  if (grid.width !== width || grid.height !== height)
    throw new Error(`Wrong asset grid: ${value.path}`)
  assets.set(value.path, value)
  return actual.path
}

function points(value) {
  return `${value.toFixed(6)}pt`
}

function nativeBackground(value) {
  if (typeof value === 'string' && color.test(value)) return { type: 'solid', color: value }
  requireRecord(value, ['type', 'angle', 'stops'], 'native background')
  if (
    value.type !== 'gradient' ||
    !Number.isFinite(value.angle) ||
    value.angle < 0 ||
    value.angle >= 360 ||
    !Array.isArray(value.stops) ||
    value.stops.length < 2 ||
    value.stops.length > 32
  )
    throw new Error('Invalid linear background gradient')
  let previous = -1
  for (const stop of value.stops) {
    requireRecord(stop, ['position', 'color'], 'linear gradient stop')
    if (
      !Number.isFinite(stop.position) ||
      stop.position < 0 ||
      stop.position > 1 ||
      stop.position <= previous ||
      typeof stop.color !== 'string' ||
      !color.test(stop.color)
    )
      throw new Error('Linear gradient stops require distinct ascending positions and RGB colors')
    previous = stop.position
  }
  return value
}

function validateText(item) {
  if (item.paragraphs === undefined) {
    xmlText(item.text, 'native text')
    return
  }
  if (item.text !== undefined) throw new Error('A native text object uses text or paragraphs')
  const paragraphs = values(item.paragraphs, 64, 'rich text paragraphs')
  let length = 0
  for (const paragraph of paragraphs) {
    requireRecord(paragraph, ['runs', 'format', 'bullet'], 'rich text paragraph')
    for (const run of values(paragraph.runs, 128, 'rich text runs')) {
      requireRecord(run, ['text', 'font'], 'rich text run')
      const text = xmlText(run.text, 'rich text run', { empty: true })
      if (!text || text.includes('\n'))
        throw new Error('Each rich text run must contain single-paragraph text')
      length += text.length
    }
  }
  if (length < 1 || length > 4096) throw new Error('Rich text is outside the text box budget')
}

function patchBox(rect, placement) {
  const [x, y, w, h] = rect
  return {
    x: points(placement.xPt + x * placement.scale),
    y: points(placement.yPt + y * placement.scale),
    w: points(w * placement.scale),
    h: points(h * placement.scale),
  }
}

function relationToRegion(observation, rect) {
  const bounds = observation.pixelBounds
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every(Number.isFinite)) return false
  const [x, y, w, h] = rect
  return bounds[0] < x + w && bounds[2] > x && bounds[1] < y + h && bounds[3] > y
}

function reviewedSourceEdits(item, refs, observations) {
  const editById = new Map()
  for (const value of values(item.sourceEdits ?? [], 512, 'source edits')) {
    requireRecord(value, ['sourceId', 'action', 'replacement', 'basis'], 'source edit')
    const observation = observations.get(value.sourceId)
    if (!observation || !refs.has(value.sourceId) || editById.has(value.sourceId))
      throw new Error(`Invalid source edit observation: ${value.sourceId}`)
    xmlText(value.basis, 'source edit basis')
    xmlText(value.replacement, 'source edit replacement', { empty: true })
    if (
      observation.hyphenHint
        ? !(
            (value.action === 'keep-hyphen' && /^[-\u2010\u2011]$/u.test(value.replacement)) ||
            (value.action === 'remove-discretionary' && value.replacement === '')
          )
        : value.action !== 'replace'
    )
      throw new Error(`Invalid source character disposition: ${value.sourceId}`)
    editById.set(value.sourceId, value)
  }
  for (const ref of refs) {
    const observation = observations.get(ref)
    if ((observation.hyphenHint || observation.unicodeMapError) && !editById.has(ref))
      throw new Error(`Source character needs a recorded disposition: ${ref}`)
  }
  return [...editById.values()]
}

function objectOps(item, slide, rect, placement, name, imageSource) {
  const position = { slide, name, ...patchBox(rect, placement) }
  switch (item.kind) {
    case 'text': {
      const [marginLeft, marginTop, marginRight, marginBottom] = (item.insets ?? [0, 0, 0, 0]).map(
        (pixels) => points(pixels * placement.scale),
      )
      return [
        {
          op: 'add-text-box',
          ...position,
          marginLeft,
          marginRight,
          marginTop,
          marginBottom,
          ...(item.paragraphs ? { paragraphs: item.paragraphs } : { text: item.text }),
          ...(item.font ? { font: item.font } : {}),
          ...(item.format ? { format: item.format } : {}),
        },
        ...(item.wordWrap === undefined
          ? []
          : [
              {
                op: 'set-text-frame',
                slide,
                shape: { name },
                frame: { wordWrap: item.wordWrap, autofit: { mode: 'none' } },
              },
            ]),
      ]
    }
    case 'table': {
      const first = { op: 'add-table', ...position, data: item.data }
      if (!item.tableStyle) return [first]
      requireRecord(item.tableStyle, ['cells', 'rows', 'columns'], 'table style')
      return [first, { op: 'set-table', slide, shape: { name }, ...item.tableStyle }]
    }
    case 'shape':
      return [
        {
          op: 'add-shape',
          ...position,
          kind: item.preset,
          ...(item.fill ? { fill: item.fill } : {}),
          ...(item.line ? { line: item.line } : {}),
        },
      ]
    case 'image':
      return [{ op: 'add-image', ...position, assetSource: imageSource }]
    case 'connector': {
      const endpoint = ([x, y]) => ({
        x: points(placement.xPt + x * placement.scale),
        y: points(placement.yPt + y * placement.scale),
      })
      return [
        {
          op: 'add-connector',
          slide,
          name,
          kind: 'straight',
          begin: endpoint(item.begin),
          end: endpoint(item.end),
        },
        ...(item.line ? [{ op: 'set-shape', slide, shape: { name }, line: item.line }] : []),
      ]
    }
    default:
      throw new Error(`Unknown object type: ${item.kind}`)
  }
}

export function validatePlan(root, manifest, sourcePagesSha256, plan) {
  requireRecord(plan, ['schemaVersion', 'sourcePagesSha256', 'pages'], 'reconstruction plan')
  if (
    plan.schemaVersion !== 'reconstruction-plan/v1' ||
    plan.sourcePagesSha256 !== sourcePagesSha256 ||
    !Array.isArray(plan.pages) ||
    plan.pages.length !== manifest.pages.length
  )
    throw new Error('Plan must identify the exact prepared input and all selected pages')
  const objectIds = new Set()
  const assets = new Map()
  const pages = plan.pages.map((page, index) => {
    requireRecord(
      page,
      ['pageId', 'surface', 'background', 'objects', 'limits', 'office'],
      'planned page',
    )
    const source = manifest.pages[index]
    if (page.pageId !== source.pageId || !['native', 'source-raster'].includes(page.surface))
      throw new Error('Plan page order, identity or surface differs from the prepared manifest')
    const limitations = values(page.limits ?? [], 64, 'page limitations').map((value) =>
      xmlText(value, 'page limitation'),
    )
    const office = page.office ?? []
    if (
      !Array.isArray(office) ||
      new Set(office).size !== office.length ||
      office.some((check) => !['open', 'edit-and-reopen'].includes(check))
    )
      throw new Error('Invalid Office verification scope')
    if (page.surface === 'source-raster' && page.background !== undefined)
      throw new Error('Use the prepared source as the raster background')
    const background = page.surface === 'native' ? nativeBackground(page.background) : null
    const evidence = JSON.parse(
      checkedAsset(root, source.text, limits.jsonBytes).bytes.toString('utf8'),
    )
    if (evidence.pageId !== source.pageId || evidence.imageSha256 !== source.frame.sha256)
      throw new Error('Text evidence is not bound to the prepared page')
    const observations = new Map(
      [
        ...(evidence.pdf?.observations ?? []),
        ...evidence.ocr.regions.flatMap((region) => region.observations),
      ].map((observation) => [observation.id, observation]),
    )
    const inputs = values(page.objects, 500, 'page objects')
    if (!inputs.length && !limitations.length)
      throw new Error('An empty page plan needs a limitation')
    const objects = inputs.map((item) => {
      requireRecord(
        item,
        [
          'objectId',
          'kind',
          'box',
          'sourceIds',
          'sourceEdits',
          'basis',
          'text',
          'paragraphs',
          'font',
          'format',
          'wordWrap',
          'insets',
          'data',
          'tableStyle',
          'preset',
          'fill',
          'line',
          'begin',
          'end',
          'asset',
          'repair',
          'critical',
        ],
        'planned object',
      )
      const id = item.objectId
      if (typeof id !== 'string' || !validId.test(id) || objectIds.has(id))
        throw new Error(`Duplicate or invalid objectId: ${id}`)
      objectIds.add(id)
      const rect = checkRect(item.box, source.frame, id)
      const refs = values(item.sourceIds ?? [], 10000, 'observation IDs')
      const linked = new Set(refs)
      const belongs = (ref) => {
        const observation = observations.get(ref)
        if (!observation) return false
        if (relationToRegion(observation, rect)) return true
        if (!observation.hyphenHint && !observation.unicodeMapError) return false
        const adjacent = /^p(\d+)-c(\d+)$/.exec(ref)
        return Boolean(
          adjacent &&
          [-1, 1].some((step) => {
            const id = `p${adjacent[1]}-c${Number(adjacent[2]) + step}`
            return linked.has(id) && relationToRegion(observations.get(id) ?? {}, rect)
          }),
        )
      }
      if (linked.size !== refs.length || refs.some((ref) => !belongs(ref)))
        throw new Error(`Invalid region observations: ${id}`)
      const edits = reviewedSourceEdits(item, linked, observations)
      const basis = xmlText(item.basis, 'review basis')
      if (item.critical !== undefined && typeof item.critical !== 'boolean')
        throw new Error(`Invalid critical flag: ${id}`)
      if (
        item.wordWrap !== undefined &&
        (item.kind !== 'text' || typeof item.wordWrap !== 'boolean')
      )
        throw new Error(`Invalid word wrap setting: ${id}`)
      const insets = item.insets
      if (
        insets !== undefined &&
        (item.kind !== 'text' ||
          !Array.isArray(insets) ||
          insets.length !== 4 ||
          insets.some((value) => !Number.isFinite(value) || value < 0) ||
          insets[0] + insets[2] >= rect[2] ||
          insets[1] + insets[3] >= rect[3])
      )
        throw new Error(`Invalid text insets: ${id}`)
      if (item.kind === 'text') validateText(item)
      if (item.kind === 'table') {
        const grid = values(item.data, 100, 'native table data')
        const columns = grid[0]?.length
        if (
          !columns ||
          columns > 100 ||
          grid.length * columns > 2000 ||
          grid.some((row) => !Array.isArray(row) || row.length !== columns)
        )
          throw new Error(`Native table grid must be rectangular: ${id}`)
        grid.flat().forEach((cell) => xmlText(cell, 'table text', { empty: true }))
      }
      if (item.kind === 'shape' && (typeof item.preset !== 'string' || !validId.test(item.preset)))
        throw new Error(`Invalid preset shape: ${id}`)
      if (item.kind === 'connector') {
        const [x, y, w, h] = rect
        const inBox = (point) =>
          Array.isArray(point) &&
          point.length === 2 &&
          point.every(Number.isFinite) &&
          point[0] >= x &&
          point[0] <= x + w &&
          point[1] >= y &&
          point[1] <= y + h
        if (
          !inBox(item.begin) ||
          !inBox(item.end) ||
          (item.begin[0] === item.end[0] && item.begin[1] === item.end[1])
        )
          throw new Error(`Connector endpoints must be distinct points in the object box: ${id}`)
      } else if (item.begin !== undefined || item.end !== undefined) {
        throw new Error(`Unexpected connector endpoints: ${id}`)
      }
      if (item.kind === 'image' && item.asset) asset(root, item.asset, rect[2], rect[3], assets)
      if (item.kind !== 'image' && item.asset) throw new Error(`Unexpected asset: ${id}`)
      let repair
      if (page.surface === 'source-raster') {
        repair = requireRecord(
          item.repair,
          ['method', 'rect', 'mask', 'protect', 'crop', 'tolerance', 'basis'],
          'background repair',
        )
        const area = checkRect(repair.rect, source.frame, 'repair')
        if (
          area[0] < rect[0] ||
          area[1] < rect[1] ||
          area[0] + area[2] > rect[0] + rect[2] ||
          area[1] + area[3] > rect[1] + rect[3]
        )
          throw new Error(`Repair escapes its object region: ${id}`)
        xmlText(repair.basis, 'repair basis')
        if (
          !['repair', 'compose'].includes(repair.method) ||
          (repair.method === 'compose') !== Boolean(repair.crop) ||
          (repair.tolerance !== undefined &&
            (repair.method !== 'repair' ||
              !Number.isInteger(repair.tolerance) ||
              repair.tolerance < 0 ||
              repair.tolerance > 8))
        )
          throw new Error(`Invalid repair method or tolerance: ${id}`)
        for (const mask of [repair.mask, repair.protect]) {
          if (mask) asset(root, mask, source.frame.width, source.frame.height, assets)
        }
        if (repair.crop) asset(root, repair.crop, area[2], area[3], assets)
      } else if (item.repair !== undefined)
        throw new Error(`Repair requires a raster background: ${id}`)
      const name = `reconstruction:${id}`
      return {
        id,
        name,
        rect,
        item,
        repair,
        basis,
        observationIds: refs,
        sourceEdits: edits,
        ops: (imageSource) => objectOps(item, index, rect, source.placement, name, imageSource),
      }
    })
    return {
      source,
      surface: page.surface,
      background,
      limitations,
      office,
      objects,
    }
  })
  return { pages, assets: [...assets.values()] }
}
