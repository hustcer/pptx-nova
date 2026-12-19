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
import { localReport } from './local-edit.mjs'
import { decode } from './raster.mjs'
import { bytesOf } from './queue.mjs'
import { chosen, generationHash } from './candidates.mjs'
import { checkDecision } from './dependencies.mjs'
import { packageMedia } from './media.mjs'
import { calloutEnd } from './geometry.mjs'
import { checkCandidate } from './layout.mjs'
import { selectedPalette, paletteInk } from './art-direction.mjs'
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

export function imagePolicy(ctx) {
  const { studio, mediaBudget } = ctx.route ?? {}
  const repairs = ctx.state.repairs ?? []
  const mode = repairs.findLast((r) => r.renderedContrast)?.renderedContrast
  return studio || mediaBudget
    ? { studio, mediaBudget, repairs: hash(repairs), ...(mode ? { renderedContrast: mode } : {}) }
    : undefined
}
export function bind(ctx, out) {
  const { state, inputs, root } = ctx
  const tasks = chosen(state.tasks)
  ensure(
    tasks.every((t) => t.status === 'selected'),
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
  for (const task of tasks) {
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
          ...(p.crop ? { resolvedCrop: p.fit.crop } : {}),
          ...(p.callout ? { callout: p.callout } : {}),
        },
      })
      rows.push({
        ...p,
        ...(p.revisionChecks?.localEdit
          ? {
              localEditReport: localReport(
                p.revisionChecks,
                bytesOf(root, p.revisionChecks.beforeHash),
                bytes,
              ),
            }
          : {}),
        assetId: id,
        taskId: task.id,
        requestHash: generationHash(task),
        ...(task.references
          ? {
              references: task.references.map((ref, i) => ({
                ...ref,
                contentHash: task.referenceInputs[i].contentHash,
              })),
            }
          : {}),
        candidateId: task.candidateId,
        contentHash: file.contentHash,
        originalHash: file.originalHash,
        orientation: file.orientation,
        review: task.review,
      })
    }
  }
  if (inputs.plan.paletteSource === 'images') {
    const art = selectedPalette(ctx, rows)
    if (!art.pinned || art.frozen) content.meta.photoPalette = art.suggested
    for (const [i, { sample, warnings }] of art.pictures.entries())
      rows[i].palette = { name: art.suggested, sample, warnings }
    save(temp, 'palette.json', art)
  }
  const policy = imagePolicy(ctx)
  const marker = {
    ...(policy ? { policyHash: hash(policy) } : {}),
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
  const binding = { schemaVersion: version('binding'), snapshot: state.snapshot, rows, policy }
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
  if (inputs.plan.paletteSource) state.imagePalette = rows[0].palette.name
  else delete state.imagePalette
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
  ensure(marker.policyHash === (binding.policy && hash(binding.policy)), 'Image policy changed')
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
      !seen.has(r.index + ':' + r.slotId) &&
        slide.type === r.slideType &&
        slide.layoutId === r.layoutId &&
        slide.imageSlots?.[r.slotId] === r.assetId,
      'Image placement mismatch',
    )
    seen.add(r.index + ':' + r.slotId)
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
    if (r.revisionChecks?.localEdit) {
      const { localEdit, beforeHash } = r.revisionChecks
      ensure(
        binding.policy?.studio &&
          r.localEditReport?.evidence === hash([localEdit, beforeHash, r.contentHash]),
        'Stale local edit evidence',
      )
    } else ensure(!r.localEditReport, 'Unexpected local edit evidence')
    if (r.revisionChecks?.originalReference)
      checkDecision({ id: r.taskId, placements: [r] }, review)
    if (r.references) {
      checkDecision({ id: r.taskId, references: r.references }, review)
      for (const ref of r.references) {
        const source = binding.rows.find((row) => row.taskId === ref.taskId)
        ensure(source && source.contentHash === ref.contentHash, 'Missing reference picture')
        checkDecision({ id: ref.taskId, anchor: true }, source.review)
      }
    }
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
      'references',
      'palette',
      'localEditReport',
    ])
      delete placement[k]
    ensure(
      placementHash === hash([contentHash, placement, { fit, ppi, empty, cropped }]),
      'Stale image geometry',
    )
    ensure(
      asset.entry.licenseRisk === 'none' &&
        asset.fitPolicy === r.fitPolicy &&
        hash(asset.entry.pptxUse.resolvedCrop ?? null) === hash(r.crop ? fit.crop : null) &&
        hash(asset.entry.pptxUse.callout ?? null) === hash(r.callout ?? null) &&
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
function checkLayers(tree, r, picture) {
  if (!r.scrim && !r.layer && !r.callout) return
  const objects = nodes(tree, 'spTree')[0].children
  const find = (name, kind = 'sp') => {
    const matches = objects.filter(
      (o) => o.local === kind && attr(nodes(o, 'cNvPr')[0], 'name') === 'S' + r.index + '_' + name,
    )
    ensure(matches.length === 1, 'Missing or duplicate layer ' + name)
    return matches[0]
  }
  const before = (a, b) =>
    ensure(objects.indexOf(a) < objects.indexOf(b), 'Wrong picture stacking order')
  const text = (o) =>
    nodes(o, 't')
      .map((t) => t.text)
      .join('')
      .replace(/\s+/gu, '')
  const bounds = (o) => {
    const xf = nodes(o, 'xfrm')[0]
    return ['x', 'y', 'cx', 'cy'].map(
      (k, i) => Number(attr(nodes(xf, i < 2 ? 'off' : 'ext')[0], k)) / 914400,
    )
  }
  const close = (a, b) =>
    ensure(
      a.every((v, i) => Math.abs(v - b[i]) < 0.00002),
      'Changed layer geometry',
    )
  if (r.scrim) {
    const plate = find('Scrim'),
      title = find('Title')
    before(picture, plate)
    before(plate, title)
    before(plate, find('Caption1'))
    close(bounds(plate), r.scrim.frame)
    ensure(text(title) === r.title.replace(/\s+/gu, ''), 'Changed title or scrim')
    const { direction, color, angle, stops } = r.scrim
    const properties = nodes(plate, 'spPr')[0]
    if (direction === 'gradient') {
      const fill = nodes(properties, 'gradFill')[0]
      const line = fill && nodes(fill, 'lin')[0]
      const actual = fill && nodes(fill, 'gs')
      ensure(
        line &&
          attr(line, 'scaled') === '0' &&
          attr(line, 'ang') === String(angle * 60000) &&
          actual.length === stops.length &&
          stops.every(({ position, alpha }, i) => {
            const stop = actual[i],
              rgb = nodes(stop, 'srgbClr')[0]
            return (
              attr(stop, 'pos') === String(Math.round(position * 100000)) &&
              attr(rgb, 'val') === color &&
              rgb.children.length === 1 &&
              attr(nodes(rgb, 'alpha')[0], 'val') === String(Math.round(alpha * 100000))
            )
          }),
        'Changed gradient scrim',
      )
    } else {
      const fill = nodes(properties, 'solidFill')[0]
      ensure(
        fill && attr(nodes(fill, 'srgbClr')[0], 'val') === color && !nodes(fill, 'alpha').length,
        'Changed title or scrim',
      )
    }
  }
  if (r.layer) {
    const bg = find('Layer')
    before(bg, picture)
    close(bounds(bg), r.layer)
  }
  if (r.callout) {
    const line = find('Leader', 'cxnSp'),
      label = find('Part')
    before(picture, find('KeyPlate'))
    before(find('KeyPlate'), label)
    before(picture, line)
    ensure(text(label) === r.callout.label.replace(/\s+/gu, ''), 'Changed callout text')
    const [x, y, w, h] = bounds(line)
    const xf = nodes(line, 'xfrm')[0]
    const flip = (k) => ['true', '1'].includes(attr(xf, k))
    const dx = flip('flipH') ? w : 0,
      dy = flip('flipV') ? h : 0
    close([x + dx, y + dy], [r.frame[0] + 2.19, r.frame[1] + 0.62])
    close([x + w - dx, y + h - dy], calloutEnd(r.callout, r.frame, r.fit))
  }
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
    // The preflight scrim is a preview. Bind its final ink to the exact
    // content palette while preserving the approved crop and gradient stops.
    const ink = r.palette && paletteInk(content, r.palette.name)
    checkLayers(tree, ink && r.scrim ? { ...r, scrim: { ...r.scrim, color: ink } } : r, picture)
    const captions = nodes(tree, 'sp').filter(
      (n) =>
        attr(nodes(n, 'cNvPr')[0], 'name') === (r.captionName ?? 'S' + r.index + '_ImageLabel'),
    )
    const normalize = (s) => s.replace(/\s+/gu, '')
    ensure(
      captions.length === 1 &&
        normalize(
          nodes(captions[0], 't')
            .map((t) => t.text)
            .join(''),
        ) === normalize(required(r.captionText ?? slide.data.imageLabel, 'Image caption')),
      'Missing or altered editable image caption',
    )
    return { placementId: r.placementId, name: r.name, part, media, contentHash: r.contentHash }
  })
  return {
    rows,
    media: packageMedia(pkg, artifacts.candidate, rows, binding),
    studio: !!binding.policy?.studio,
    binding: fileSha256(args.imageBinding),
    candidate: fileSha256(artifacts.candidate),
  }
}
