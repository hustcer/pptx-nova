import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { readPptxPackage } from '../pptx/pptx-package.mjs'
import { embeddedPicture } from '../reconstruction/in-place-target.mjs'
import { openXdoc, limits } from '../reconstruction/io.mjs'
import { runtimeReport, nodeCli, gateContract } from '../edit/contract-runner.mjs'
import { fileSha256, captureVisualBinding } from '../review/canonical-visual-evidence.mjs'
import { pictureAssets } from '../edit/picture-evidence.mjs'
import { decode, header } from './raster.mjs'
import { digest, readBounded, regular, save, hash, ensure, required } from './common.mjs'

function inventory(pkg, inspect) {
  const slides = pkg.slides()
  ensure(slides.length === inspect.slides.length, 'Inconsistent slide count')
  return inspect.slides.flatMap((s, i) => {
    ensure(s.index === i && s.partName === slides[i].part, 'Inconsistent inspected slide')
    return s.shapes
      .filter((shape) => shape.shapeType === 'picture')
      .map((shape) => {
        const { id, name, bbox, image } = shape
        const base = { slide: i + 1, shapeId: id, name, bbox, ...image }
        try {
          const pic = embeddedPicture(pkg, i, id)
          const bytes = pkg.partBytes(pic.media.part)
          const { width, height, exif } = header(bytes)
          ensure(!exif || exif === 1, 'Source picture orientation requires review')
          ensure(
            shape.patchSelector?.id === id && bbox.wEmu > 0 && bbox.hEmu > 0,
            'Ambiguous picture geometry or identity',
          )
          return {
            ...base,
            order: pic.order,
            media: pic.media.part,
            contentHash: digest(bytes),
            width,
            height,
          }
        } catch (error) {
          return { ...base, blocked: error.message }
        }
      })
  })
}

const evidence = [
  ['apply', 'apply'],
  ['assets-manifest', 'assets_manifest'],
  ['semantic-diff', 'pptx-diff'],
  ['vision-diff', 'vision-diff'],
  ['png-preview', 'preview'],
  ['final-inspect', 'final-inspect'],
]

function replaceDraft(target, approval) {
  const slide = target.slide - 1
  return {
    schemaVersion: 'pptx-nova-edit-contract/v1',
    scope: 'single-object',
    operationKind: 'picture-replacement',
    request: 'Replace one reviewed picture in place and preserve all other objects',
    source: { inspectPath: 'source-inspect.json' },
    coverage: { required: true, expectedTargetCount: 1 },
    allowedChanges: ['media'],
    preserve: [
      'slide-count',
      'non-target-shapes',
      'non-target-relationships',
      'timing',
      'crop',
      'mask',
      'geometry',
    ],
    targets: [
      {
        id: 'picture',
        slide,
        opIndexes: [0],
        selector: { shape: { id: target.shapeId } },
        resolvedIdentity: { slide, id: target.shapeId, name: target.name },
        expected: { changeCategories: ['media'], beforeHash: target.contentHash, ...approval },
      },
    ],
    requiredEvidence: ['dry-run', ...evidence.map(([kind]) => kind)],
  }
}

export function replacePicture(a) {
  const source = regular(resolve(required(a.source, '--source')))
  const xdoc = openXdoc('xdoc')
  const schema = xdoc.json(['schema'])
  const op = schema.commands?.pptx?.patchSchema?.operations?.find((item) => item.op === 'set-image')
  ensure(op?.optional?.includes('assetSource'), 'Runtime lacks set-image.assetSource')
  const input = readBounded(source, limits.outputBytes)
  const sourceHash = digest(input)
  const call = (args, schema) => runtimeReport(xdoc, ['pptx', ...args], schema)
  const inspect = call(['inspect', source], 'pptx-inspect/v1')
  const pictures = inventory(readPptxPackage(input), inspect)
  ensure(sourceHash === fileSha256(source), 'Changed source')
  if (!a.slide && !a['shape-id'] && !a.file && !a.change)
    return { status: 'inspected', sourceHash, pictures }
  const target = pictures.find(
    (p) => p.slide === Number(a.slide) && p.shapeId === Number(a['shape-id']),
  )
  ensure(
    target && !target.blocked,
    target?.blocked ?? 'Expected one inspected --slide and --shape-id',
  )
  const file = regular(resolve(required(a.file, '--file')))
  const replacement = decode(readBounded(file))
  const { width, height } = replacement.sourcePixels
  ensure(
    Math.abs(width / height / (target.width / target.height) - 1) <= 0.02,
    'Replacement must preserve the source aspect ratio',
  )
  const { left = 0, right = 0, top = 0, bottom = 0 } = target.crop ?? {}
  const ppi = Math.min(
    (width * (1 - left - right) * 914400) / target.bbox.wEmu,
    (height * (1 - top - bottom) * 914400) / target.bbox.hEmu,
  )
  ensure(ppi >= 150, 'Replacement below 150 effective PPI')
  ensure(replacement.contentHash !== target.contentHash, 'Picture already uses these bytes')
  ensure(['human', 'vision'].includes(a.reviewer), 'Expected --reviewer human or vision')
  const approval = {
    afterHash: replacement.contentHash,
    sourceKind: a['source-kind'],
    licenseRisk: a['license-risk'],
    reviewer: a.reviewer,
    observations: required(a.observations, '--observations'),
    rightsBasis: required(a['rights-basis'], '--rights-basis'),
  }
  const draft = replaceDraft(target, approval)
  const assets = pictureAssets(draft.targets[0], replacement.data)
  const change = hash([xdoc.identity, source, sourceHash, file, draft])
  if (!a.change)
    return {
      status: 'preview',
      target,
      change,
      sourceHash,
      approval,
      ppi,
      submissions: 0,
      shared: pictures.filter((p) => p.media === target.media && p !== target),
    }
  ensure(change === a.change, 'Stale replacement preview')
  const dir = resolve(required(a['run-dir'], '--run-dir'))
  mkdirSync(dir, { mode: 0o700 })
  const path = (name) => join(dir, name)
  const write = (name, data) => save(dir, name + '.json', data)
  write('source-inspect', inspect)
  write('edit-contract-draft', draft)
  const contract = nodeCli('edit/contract.mjs', [
    '--draft',
    path('edit-contract-draft.json'),
    '--source',
    source,
    '--output',
    path('edit-contract.json'),
  ])
  ensure(contract.source.sha256 === sourceHash, 'Source changed before patch')
  const asset = 'replacement.' + replacement.format
  writeFileSync(path(asset), replacement.data, { flag: 'wx', mode: 0o600 })
  write('patch', {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      {
        op: 'set-image',
        slide: target.slide - 1,
        shape: { id: target.shapeId },
        assetSource: { path: asset, mimeType: 'image/' + replacement.format },
      },
    ],
  })
  const apply = [
    'apply',
    '--input',
    source,
    '--patch',
    path('patch.json'),
    '--asset-root',
    dir,
    '--no-sidecar',
  ]
  const candidate = path('candidate.pptx'),
    slides = String(target.slide)
  write('dry-run', call([...apply, '--dry-run'], 'pptx-dry-run/v1'))
  write('apply', call([...apply, '--output', candidate], 'pptx-apply/v1'))
  write('assets_manifest', assets)
  write('final-inspect', call(['inspect', candidate], 'pptx-inspect/v1'))
  write('pptx-diff', call(['diff', source, candidate, '--detail', 'full'], 'pptx-diff/v1'))
  write(
    'vision-diff',
    call(
      ['vision-diff', '--source', source, '--candidate', candidate, '--slides', slides],
      'pptx-vision-diff/v1',
    ),
  )
  write(
    'preview',
    call(
      [
        'preview',
        candidate,
        '--slides',
        slides,
        '--require-unwatermarked',
        '--output-dir',
        path('preview'),
      ],
      'pptx-preview/v1',
    ),
  )
  nodeCli('edit/evidence-manifest.mjs', [
    '--candidate',
    candidate,
    '--output',
    path('evidence-manifest.json'),
    ...evidence.flatMap(([kind, name]) => ['--evidence', kind + '=' + path(name + '.json')]),
  ])
  const gate = gateContract(dir, candidate)
  const manifest = path('visual-evidence/manifest.json')
  xdoc.json([
    'pptx',
    'visual-audit',
    '--candidate',
    candidate,
    '--reference',
    source,
    '--slides',
    slides,
    '--output-dir',
    path('visual-evidence'),
    '--json',
  ])
  const binding = captureVisualBinding(manifest, candidate)
  ensure(
    binding.candidateSha256 === gate.candidate.sha256 && fileSha256(source) === sourceHash,
    'Replacement evidence changed',
  )
  const result = {
    status: 'needs-visual-review',
    change,
    sourceHash,
    candidate,
    manifest,
    contract: path('edit-contract.json'),
    readback: gate.checks.find((c) => c.name === 'picture-replacement'),
    runtime: xdoc.identity,
    binding,
  }
  write('replacement', result)
  return result
}
