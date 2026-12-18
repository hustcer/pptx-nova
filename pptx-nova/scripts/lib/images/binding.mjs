import { mkdirSync, writeFileSync, renameSync, mkdtempSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  contract,
  json,
  ensure,
  hash,
  digest,
  save,
  version,
  readBounded,
  inside,
  required,
} from './common.mjs'
import { createAssetContext, ASSETS_MANIFEST_SCHEMA_VERSION } from '../assets/asset-manifest.mjs'
import { decode } from './raster.mjs'
import { bytesOf } from './queue.mjs'
import { checkCandidate } from './layout.mjs'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { fileSha256 } from '../review/canonical-visual-evidence.mjs'

function copyExisting(ctx, dir) {
  const manifest = ctx.inputs.assets
  if (!manifest) return []
  ensure(
    manifest.schemaVersion === ASSETS_MANIFEST_SCHEMA_VERSION && !manifest.imageBinding,
    'Expected original assets manifest',
  )
  const base = dirname(ctx.paths.assets)
  const root = resolve(base, manifest.assetRoot || '.')
  if (base !== root) inside(base, root)
  return (manifest.entries ?? manifest.assets).map((e) => {
    const path = e.path ?? e.source?.path
    if (!path || /^(https?:|data:)/.test(path)) return e
    const src = resolve(
      base,
      manifest.assetRoot && path.startsWith(manifest.assetRoot + '/')
        ? path
        : join(manifest.assetRoot || '.', path),
    )
    const data = readBounded(inside(root, src))
    const name = digest(data) + '-' + src.split(/[\\/]/).at(-1)
    writeFileSync(join(dir, name), data)
    return { ...e, path: name }
  })
}

export function bind(ctx, out) {
  const { state, inputs, root } = ctx
  ensure(
    state.tasks.every((t) => t.status === 'selected'),
    'All image tasks must be approved and selected',
  )
  const { content, lock } = structuredClone(inputs)
  ensure(!lock.assetsManifestPath || inputs.assets, 'Supply existing --assets')
  mkdirSync(dirname(out), { recursive: true })
  const temp = mkdtempSync(join(dirname(out), '.binding-')),
    dir = join(temp, 'assets')
  mkdirSync(dir)
  const entries = copyExisting(ctx, dir),
    rows = []
  const decoded = new Map()
  for (const task of state.tasks) {
    const file = task.candidate
    const bytes = bytesOf(root, file.contentHash)
    // Re-establish the file facts before trusting a persisted candidate or deriving a filename.
    const transparent = task.request.background === 'transparent'
    const key = file.originalHash + ':' + transparent
    if (!decoded.has(key)) {
      const { data: _data, ...facts } = decode(bytesOf(root, file.originalHash), {
        transparent,
        allowNormalize: file.orientation > 1,
      })
      decoded.set(key, facts)
    }
    const { source, ...recorded } = file
    ensure(hash(decoded.get(key)) === hash(recorded), 'Candidate file metadata changed')
    ensure(
      task.request.sourcePolicy === 'manual'
        ? ['user', 'licensed', 'ai'].includes(source.kind)
        : source.kind ===
            (task.request.sourcePolicy === 'generate' ? 'ai' : task.request.sourcePolicy),
      'Candidate source changed',
    )
    const filename = file.contentHash + '.' + file.format
    writeFileSync(join(dir, filename), bytes)
    const actual = checkCandidate(task, file)
    ensure(
      hash(actual) === hash(task.actual) &&
        task.review?.decision === 'approved' &&
        task.review.candidateId === task.candidateId,
      'Stale selection',
    )
    for (const p of actual) {
      const id = 'nova-' + p.placementId
      ensure(!entries.some((e) => e.id === id), 'Existing asset ID conflict')
      const slide = content.slides[p.index]
      slide.layoutId = p.layoutId
      slide.imageSlots = { ...slide.imageSlots, [p.slotId]: id }
      const ls = lock.slides?.[p.index]
      if (ls) {
        ensure(!ls.imageSlots?.[p.slotId], 'Locked image conflict')
        ls.imageSlots = { ...ls.imageSlots, [p.slotId]: id }
      }
      const ai = file.source.kind === 'ai'
      entries.push({
        id,
        kind: 'image',
        status: ai ? 'generated' : 'available',
        licenseRisk: 'none',
        source: {
          kind: file.source.kind,
          licenseNote: task.review.rightsBasis,
          ...(ai ? { generator: 'nova-images' } : {}),
        },
        path: filename,
        pptxUse: {
          slotId: p.slotId,
          sourcePixels: file.sourcePixels,
          fitPolicy: p.fitPolicy,
          noSlideChrome: true,
        },
      })
      rows.push({
        ...p,
        assetId: id,
        taskId: task.id,
        requestHash: task.requestHash,
        candidateId: task.candidateId,
        contentHash: file.contentHash,
        originalHash: file.originalHash,
        orientation: file.orientation,
        review: task.review,
      })
    }
  }
  const marker = {
    rowsHash: hash(rows),
    snapshot: state.snapshot,
    required: inputs.plan.items.flatMap((i) => i.placements.map((p) => p.placementId)),
    path: 'image_binding.json',
  }
  Object.assign(lock, {
    imageBinding: marker,
    assetsManifestPath: 'assets_manifest.json',
    contentPath: 'content.json',
  })
  const assets = {
    schemaVersion: ASSETS_MANIFEST_SCHEMA_VERSION,
    assetRoot: 'assets',
    imageBinding: marker,
    entries,
  }
  const binding = { schemaVersion: version('binding'), snapshot: state.snapshot, rows }
  for (const [name, value] of Object.entries({
    content,
    deck_lock: lock,
    assets_manifest: assets,
  })) {
    const file = name + '.json'
    save(temp, file, value)
    binding[name] = fileSha256(join(temp, file))
  }
  save(temp, marker.path, binding)
  verifyInputs({
    content: join(temp, 'content.json'),
    lock: join(temp, 'deck_lock.json'),
    assets: join(temp, 'assets_manifest.json'),
    imageBinding: join(temp, marker.path),
  })
  renameSync(temp, out)
  return out
}

export function verifyInputs(args) {
  const marker = json(args.lock).imageBinding
  const manifest = args.assets ? json(args.assets) : null
  const entries = manifest?.entries ?? manifest?.assets ?? []
  if (
    !marker &&
    !args.imageBinding &&
    !manifest?.imageBinding &&
    !entries.some((e) => e.source?.generator === 'nova-images')
  )
    return null
  ensure(
    marker && args.imageBinding && args.assets && hash(marker) === hash(manifest.imageBinding),
    'Missing or inconsistent --image-binding',
  )
  const binding = contract('binding', json(args.imageBinding)),
    content = json(args.content)
  ensure(
    binding.schemaVersion === version('binding') &&
      binding.snapshot === marker.snapshot &&
      binding.rows.length > 0 &&
      hash(binding.rows.map((r) => r.placementId)) === hash(marker.required),
    'Incomplete image binding',
  )
  ensure(
    binding.content === fileSha256(args.content) &&
      binding.deck_lock === fileSha256(args.lock) &&
      binding.assets_manifest === fileSha256(args.assets),
    'Image inputs changed',
  )
  ensure(marker.rowsHash === hash(binding.rows), 'Image binding changed')
  contract('review', {
    schemaVersion: version('review'),
    snapshot: binding.snapshot,
    entries: binding.rows.map((r) => r.review),
  })
  const assets = createAssetContext(manifest, args.assets)
  const seen = new Set()
  for (const r of binding.rows) {
    const slide = content.slides[r.index],
      review = r.review
    ensure(
      !seen.has(r.index) &&
        slide.type === r.slideType &&
        slide.layoutId === r.layoutId &&
        slide.imageSlots?.[r.slotId] === r.assetId,
      'Image placement mismatch',
    )
    seen.add(r.index)
    ensure(
      review.decision === 'approved' &&
        review.taskId === r.taskId &&
        review.contentHash === r.contentHash &&
        review.candidateId === r.candidateId &&
        review.placements.includes(r.placementHash) &&
        hash([r.requestHash, r.contentHash, review.placements]) === r.candidateId,
      'Image review mismatch',
    )
    required(review.observations, 'Visual observations')
    required(review.rightsBasis, 'Rights basis')
    const asset = assets.resolveImageSlot(slide, r.slotId)
    const { fit, ppi, empty, cropped, placementHash, contentHash, ...placement } = r
    for (const k of [
      'assetId',
      'taskId',
      'requestHash',
      'candidateId',
      'originalHash',
      'orientation',
      'review',
    ])
      delete placement[k]
    ensure(
      placementHash === hash([contentHash, placement, { fit, ppi, empty, cropped }]),
      'Stale image geometry',
    )
    ensure(
      asset.entry.licenseRisk === 'none' &&
        asset.fitPolicy === r.fitPolicy &&
        digest(readBounded(asset.absolutePath)) === r.contentHash,
      'Image bytes or policy changed',
    )
  }
  return binding
}

const attr = (node, name) => node?.attrs.find((a) => a.local === name)?.value
function nodes(root, tag) {
  return [...(root.local === tag ? [root] : []), ...root.children.flatMap((c) => nodes(c, tag))]
}
export function verifyPictures(args, artifacts) {
  const binding = verifyInputs(args)
  if (!binding) return
  const content = json(args.content),
    assets = createAssetContext(json(args.assets), args.assets)
  const pkg = readPptxPackage(artifacts.candidate),
    slides = pkg.slides(),
    ops = json(artifacts.patch).ops
  const plan = artifacts.designPlan ? json(artifacts.designPlan) : null
  const rows = binding.rows.map((r) => {
    const part = slides[r.index].part
    const tree = pkg.partTree(part)
    const [picture, ...extra] = nodes(tree, 'pic').filter(
      (pic) => attr(nodes(pic, 'cNvPr')[0], 'name') === r.name,
    )
    const matches = ops.filter(
      (o) => o.op === 'add-image' && o.name === r.name && o.slide === r.index,
    )
    ensure(
      picture && !extra.length && matches.length === 1,
      'Missing or duplicate picture ' + r.name,
    )
    if (plan) {
      ensure(
        plan.contractHash === r.designHash && plan.designVersion === r.designVersion,
        'Image design changed',
      )
    }
    const slide = content.slides[r.index],
      asset = assets.resolveImageSlot(slide, r.slotId)
    ensure(
      matches[0].assetSource?.path === asset.path &&
        matches[0].assetSource?.mimeType === asset.mime,
      'Wrong patch asset ' + r.name,
    )
    const media = pkg.relatedPart(part, attr(nodes(picture, 'blip')[0], 'embed'), { kind: 'image' })
    ensure(digest(pkg.partBytes(media)) === r.contentHash, 'Wrong embedded image ' + r.name)
    const transform = nodes(picture, 'xfrm')[0]
    for (const [key, tag, name] of [
      ['x', 'off', 'x'],
      ['y', 'off', 'y'],
      ['w', 'ext', 'cx'],
      ['h', 'ext', 'cy'],
    ]) {
      const actual = Number(attr(nodes(transform, tag)[0], name)) / 914400
      ensure(Math.abs(actual - r.fit[key]) < 0.00001, 'Picture geometry mismatch ' + r.name)
    }
    const crop = nodes(picture, 'srcRect')[0]
    for (const side of ['left', 'top', 'right', 'bottom'])
      ensure(
        Math.abs(Number(attr(crop, side[0]) ?? 0) / 100000 - (r.fit.crop?.[side] ?? 0)) <= 0.000011,
        'Picture crop mismatch ' + r.name,
      )
    const captions = nodes(tree, 'sp').filter(
      (n) => attr(nodes(n, 'cNvPr')[0], 'name') === 'S' + r.index + '_ImageLabel',
    )
    const normalize = (s) => s.replace(/\s+/gu, '')
    ensure(
      captions.length === 1 &&
        normalize(
          nodes(captions[0], 't')
            .map((t) => t.text)
            .join(''),
        ) === normalize(required(slide.data.imageLabel, 'Image caption')),
      'Missing or altered editable image caption',
    )
    return { placementId: r.placementId, name: r.name, part, media, contentHash: r.contentHash }
  })
  return {
    rows,
    binding: fileSha256(args.imageBinding),
    candidate: fileSha256(artifacts.candidate),
  }
}
