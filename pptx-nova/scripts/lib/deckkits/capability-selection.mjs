import { existsSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import { createAssetContext, readAssetManifest } from '../assets/asset-manifest.mjs'
import { jsonFile } from '../reconstruction/io.mjs'
import { resolveFilesystemPath } from '../runtime/filesystem-paths.mjs'
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'
import { fitCapability, hasCapabilityFit, hasPhotoDetail } from './capability-fit.mjs'

const requirements = {
  'native-diagram': ['bound-links'],
  'ordered-comparison': ['same-page-charts', 'native-table'],
  'directed-path': ['physical-path', 'bound-links'],
  'overview-detail': ['photo-crop', 'bound-links'],
  'region-artwork': ['same-page-table'],
}

export const capabilityUsage = `  --capability <name>    Optional Create trial: ${Object.keys(requirements).join('|')}
  --input <path>         Required task JSON for the trial
  --require <list>       Comma-separated mandatory features: ${[...new Set(Object.values(requirements).flat())].join(', ')}
  --assets <path>        Asset manifest for a task with a photograph`

export const capabilityFlags = ['capability', 'input', 'require', 'assets']

export function readCapabilityOptions(args) {
  if (!capabilityFlags.some((k) => Object.hasOwn(args, k))) return undefined
  if (!args.capability || !args.input) throw Error('Use --capability and --input together')
  return {
    name: args.capability,
    input: jsonFile(resolveFilesystemPath(args.input)),
    require: args.require?.split(',').map((v) => v.trim()),
    assets: args.assets && resolveFilesystemPath(args.assets),
  }
}

function needsAssets(name, input) {
  if (name !== 'region-artwork' && name !== 'native-diagram') return Boolean(input.photo)
  return (
    Array.isArray(input.slides) &&
    input.slides.some((slide) => Object.keys(slide?.imageSlots ?? {}).length)
  )
}

export function describeCapability({ name, input, require: required = [], assets }) {
  if (typeof name !== 'string' || !Object.hasOwn(requirements, name))
    throw Error('Unknown capability. Expected ' + Object.keys(requirements).join(', '))
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Expected a capability input object')
  if (
    !Array.isArray(required) ||
    required.some((k) => !requirements[name].includes(k)) ||
    new Set(required).size !== required.length
  )
    throw Error(
      'Expected distinct requirements for ' + name + ' from ' + requirements[name].join(', '),
    )
  if (assets && (!needsAssets(name, input) || name === 'ordered-comparison'))
    throw Error('Unexpected --assets for this input')
  return { name, require: required, inputSha256: hash(input), rendered: false }
}

// Only count objects in the trial itself. In particular, opening handoffs and
// feedback curves do not establish a bound, directional chain on the detail page.
function features({ plan: { patch, lock }, chartSlides }, input, name) {
  const { ops } = patch
  if (name === 'native-diagram') {
    const links = ops.filter((o) => o.op === 'add-connector')
    return {
      'bound-links':
        links.length > 0 && links.every((o) => o.begin?.shape?.name && o.end?.shape?.name),
    }
  }
  if (name === 'region-artwork') {
    const tables = new Set(ops.filter((op) => op.op === 'add-table').map((op) => op.slide))
    const contours = new Set(ops.filter((op) => op.op === 'add-freeform').map((op) => op.name))
    let combined = false
    for (const [index, slide] of input.slides.entries()) {
      if (!slide.data.artwork) continue
      if (slide.data.artwork.some((item) => !contours.has('S' + index + '_Art_' + item.id)))
        throw Error('Missing native contour on slide ' + (index + 1))
      if (tables.has(index)) combined = true
    }
    return { 'same-page-table': combined }
  }
  if (name === 'ordered-comparison') {
    const charts = ops.filter((o) => o.op === 'add-chart' && chartSlides.includes(o.slide))
    if (
      charts.length !== 2 ||
      !charts.every((o) => isDeepStrictEqual(o.data.categories, input.keys))
    )
      throw Error('Missing ordered native charts')
    return {
      'same-page-charts': charts[0].slide === charts[1].slide,
      'native-table': ops.some(
        (o) =>
          o.op === 'add-table' &&
          isDeepStrictEqual(
            o.data.slice(1).map((row) => row[0]),
            input.keys,
          ),
      ),
    }
  }
  const views = lock.routeStudy?.views
  const detail = views ? (input.comparisonFirst ? 2 : 1) : 2
  const links = ops.filter((o) => o.slide === detail && o.op === 'add-connector')
  const bound =
    links.length === 2 &&
    links.every(
      (o) => o.begin?.shape?.name && o.end?.shape?.name && o.line?.tailEnd?.type === 'triangle',
    ) &&
    links[0].end.shape.name === links[1].begin.shape.name
  if (name === 'directed-path') {
    if (!bound) throw Error('Missing bound directional chain')
    return {
      'bound-links': bound,
      'physical-path': Boolean(
        views &&
        input.source.coordinates !== 'topology' &&
        views.every(({ panels }, slide) => {
          if (slide === detail) return true
          const segments = panels.reduce((n, p) => n + p.stations.length - 1, 0)
          return (
            segments > 0 &&
            panels.every((p) => p.kind === 'physical') &&
            ops.filter((o) => o.slide === slide && o.op === 'add-freeform').length === segments
          )
        }),
      ),
    }
  }
  return {
    'bound-links': bound,
    'photo-crop': input.photo?.span < 1 && hasPhotoDetail(ops),
  }
}

export function trialCapability(id, query, { input, assets }, bundled) {
  const { name } = query
  if (!bundled || !hasCapabilityFit(id, name))
    return {
      status: 'unknown',
      reason: 'No verified adapter for this catalog entry and capability',
    }
  if (needsAssets(name, input) && (!assets || !existsSync(assets)))
    return { status: 'missing', reason: 'Photo input needs an existing --assets manifest' }
  if (
    id === 'editorial-photo' &&
    name === 'overview-detail' &&
    !(input.photo?.anchor && input.photo.span < 1)
  )
    return {
      status: 'missing',
      reason: 'A photograph with a verified anchor and tighter crop is required',
    }
  if (id === 'clear-impact' && input.photo)
    return { status: 'missing', reason: 'This fit does not carry a photograph' }
  try {
    const context = assets && createAssetContext(readAssetManifest(assets), assets)
    const target = fitCapability(id, name, input, context)
    const { plan, scope, limits, report } = target
    const observed = features(target, input, name)
    const missing = query.require.filter((k) => !observed[k])
    return {
      status: missing.length ? 'missing' : 'matched',
      reason: missing.length ? 'Missing required features: ' + missing.join(', ') : scope,
      limits,
      features: observed,
      pages: report.pages,
      warnings: report.warnings,
      patchSha256: hash(JSON.parse(JSON.stringify(plan.patch))),
    }
  } catch (error) {
    return { status: 'unfit', reason: error.message }
  }
}
