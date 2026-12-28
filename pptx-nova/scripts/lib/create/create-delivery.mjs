import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { designHash, loadDesignContract } from '../../../assets/deckkits/shared/design-contract.mjs'
import { dirname, join, resolve } from 'node:path'
import { inside } from '../images/common.mjs'
import { checkSelection } from './trial-render.mjs'
import { verifyRequestPages } from './request-delivery.mjs'
import { planDecision } from './decision-proof.mjs'
import { compositionNote, photoReviewNote } from './composition.mjs'
import { decisionNote } from './visual-decisions.mjs'
import { renderChanges } from './express-changes.mjs'
import { verifyRenderContext } from '../review/render-context.mjs'
import { contrastArgs, contrastNote } from '../review/rendered-contrast.mjs'
import { auditReceiptArgs } from '../review/audit-detail.mjs'
import { textFitNote } from '../review/text-fit.mjs'
import {
  captureVisualBinding,
  canonicalFindingNotes,
  evaluateVisualEvidence,
  fileSha256,
} from '../review/canonical-visual-evidence.mjs'

function requestInputs(args) {
  if (!args.requestSource) return {}
  return {
    requestSource: args.requestSource,
    previousDeck: args.previousDeck,
    previousBinding: args.previousBinding,
    sourceSnapshot: join(args.runDir, 'request-source.json'),
    outline: join(args.runDir, 'outline.json'),
    requestMapping: join(args.runDir, 'request-evidence.json'),
  }
}

export function pictureInputs(args, artifacts) {
  if (!args.assets || !artifacts.patch) return []
  const root = dirname(args.assets)
  const paths = new Set()
  for (const { assetSource } of JSON.parse(readFileSync(artifacts.patch, 'utf8')).ops) {
    if (assetSource?.path) paths.add(inside(root, resolve(root, assetSource.path)))
  }
  return [...paths].map((path) => ({ path, sha256: fileSha256(path) }))
}

export function recordCreateInputs(args, artifacts, pictures = pictureInputs(args, artifacts)) {
  const expectsRouteMorph =
    artifacts.routeMorph &&
    JSON.parse(readFileSync(args.choreography, 'utf8')).ops.some(
      (op) => op.op === 'set-slide-transition' && op.kind === 'morph',
    )
  const paths = [
    ...Object.values(requestInputs(args)),
    args.proofSource,
    args.content,
    args.lock,
    args.assets,
    args.imageBinding,
    args.imageBinding && artifacts.imageReadback,
    args.choreography,
    args.choreography || (artifacts.deckkitPatch && existsSync(artifacts.deckkitPatch))
      ? artifacts.deckkitPatch
      : null,
    artifacts.patch,
    artifacts.quality,
    artifacts.validation,
    artifacts.lockCheck,
    artifacts.dryRun,
    artifacts.apply,
    artifacts.vision,
    artifacts.candidate,
    artifacts.routeContinuity,
    artifacts.routeMotionSchema,
    expectsRouteMorph && artifacts.routeMorph,
    artifacts.canonicalManifest,
    artifacts.renderContext,
    ...[artifacts.designContext].filter((p) => p && existsSync(p)),
    ...[
      artifacts.designContract,
      artifacts.designPlan,
      artifacts.designCheck,
      artifacts.designReadback,
      artifacts.designSemantic,
      artifacts.designInspect,
      artifacts.designModel,
    ].filter((p) => p && existsSync(p)),
  ].filter(Boolean)
  return {
    schemaVersion: 'pptx-nova-create-binding/v1',
    output: args.output,
    ...requestInputs(args),
    ...(args.proofSource ? { proofSource: args.proofSource } : {}),
    content: args.content,
    lock: args.lock,
    assets: args.assets,
    ...(args.choreography ? { choreography: args.choreography } : {}),
    files: [...paths.map((path) => ({ path, sha256: fileSha256(path) })), ...pictures],
  }
}

export function verifyCreateInputs(args, artifacts) {
  const before = JSON.parse(readFileSync(artifacts.binding, 'utf8'))
  if (JSON.stringify(before) !== JSON.stringify(recordCreateInputs(args, artifacts)))
    throw new Error(
      'Create inputs or machine evidence changed; generate and review a new candidate',
    )
  if (artifacts.designPlan && existsSync(artifacts.designPlan)) {
    const plan = JSON.parse(readFileSync(artifacts.designPlan, 'utf8'))
    if (plan.contractHash !== designHash(loadDesignContract(plan.designId)))
      throw new Error('Design contract changed; generate and review a new candidate')
  }
}

export function canonicalCreatePreview(summary, args, artifacts, runJsonPhase, revision, pictures) {
  runJsonPhase(summary, {
    name: 'preview-render',
    bin: args.xdocBin,
    args: [
      'pptx',
      'visual-audit',
      '--candidate',
      artifacts.candidate,
      '--visual-mode',
      'create',
      ...contrastArgs(summary.contrastMode),
      ...auditReceiptArgs(summary.auditDetailModes),
      '--output-dir',
      artifacts.canonicalDir,
      '--json',
    ],
    artifact: artifacts.previewReport,
  })
  const manifest = JSON.parse(readFileSync(artifacts.canonicalManifest, 'utf8'))
  verifyRenderContext(manifest)
  const gate = evaluateVisualEvidence(artifacts.canonicalManifest, {
    candidate: artifacts.candidate,
    requireCreate: true,
    expectedMode: summary.contrastMode,
  })
  writeFileSync(artifacts.visualGate, JSON.stringify(gate, null, 2) + '\n')
  if (gate.textFit) summary.textFit = gate.textFit
  if (gate.decision?.watermarkedSubjects?.includes('candidate'))
    summary.warnings.push(
      'The candidate audit render carries a runtime watermark. Disclose it and verify any unwatermarked delivery requirement.',
    )
  const failGate = () => {
    const findings = canonicalFindingNotes(manifest)
    throw new Error(
      `Canonical create gate: ${gate.status}; ${gate.errors.join('; ')} ${gate.decision?.reasons?.join('; ') ?? ''}` +
        (findings.length ? ` Findings: ${findings.join('; ')}.` : '') +
        ` Inspect ${artifacts.canonicalManifest} and its candidate PNGs; repair authoritative inputs before retrying.`,
    )
  }
  if (gate.status === 'invalid') failGate()
  const binding = captureVisualBinding(
    artifacts.canonicalManifest,
    artifacts.candidate,
    summary.contrastMode,
  )
  if (binding.slideCount !== summary.slideCount)
    throw new Error('canonical slide count does not match content')
  if (args.selectedTrial) checkSelection(summary, args, artifacts, manifest)
  if (args.proofSource) {
    const source = planDecision(JSON.parse(readFileSync(args.proofSource, 'utf8')))
    const bound = JSON.parse(readFileSync(artifacts.quality, 'utf8')).decisionProof
    if (source.sourceHash !== bound.sourceHash)
      throw Error('Decision proof source changed during Create')
  }
  if (summary.imageBinding) summary.imageBinding.manifest = binding.manifestSha256
  const { targets = [], ...counts } = gate.renderedContrast ?? { mode: 'off' }
  summary.renderedContrast = {
    ...counts,
    affectedSlides: [...new Set(targets.map((t) => t.slide))],
  }
  const pages = binding.artifacts
    .filter((a) => a.mimeType === 'image/png' && a.subjectId === 'candidate')
    .sort((a, b) => a.slide - b.slide)
  const imagePath = (p) => p.path.split('/').map(encodeURIComponent).join('/')
  const photoNote = photoReviewNote(summary.composition?.forms)
  if (args.compareRun) {
    const prior = join(args.compareRun, 'visual-evidence', 'manifest.json')
    summary.review.changes = renderChanges(JSON.parse(readFileSync(prior, 'utf8')), manifest)
  }
  const changes = summary.review.changes
  const overview =
    photoNote ||
    summary.composition?.decisions ||
    summary.composition?.prompts?.some((p) => p.requiresSequenceReview)
      ? '<p>' +
        (photoNote ||
          'Compare the full sequence at thumbnail size. Recheck the boundaries after each revision.') +
        '</p><nav style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:8px">' +
        pages
          .map(
            (p) =>
              `<a href="#page-${p.slide}"><img src="${imagePath(p)}" alt="Slide ${p.slide}">${p.slide}</a>`,
          )
          .join('') +
        '</nav>'
      : ''
  const escape = (s) =>
    String(s)
      .replaceAll('&', '&amp;')
      .replaceAll('"', '&quot;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
  // Keep the original PNG unobscured. Show locations only on request.
  const bySlide = new Map()
  for (const target of targets) {
    if (!bySlide.has(target.slide)) bySlide.set(target.slide, [])
    bySlide.get(target.slide).push(target)
  }
  const location = ({ region: r }) => {
    if (!r || ![r.x, r.y, r.width, r.height].every(Number.isFinite)) return ''
    return `<span style="left:${100 * r.x}%;top:${100 * r.y}%;width:${100 * r.width}%;height:${100 * r.height}%"></span>`
  }
  const gallery =
    '<!doctype html><meta charset="utf-8"><title>Candidate review</title><style>body{background:#ddd;font:16px sans-serif}figure{margin:20px auto;max-width:1200px}img{display:block;width:100%;height:auto}div{position:relative}span{position:absolute;display:none;outline:2px solid #db2350;box-shadow:0 0 0 4px white;pointer-events:none}input:checked~div span{display:block}</style>' +
    (summary.composition?.reviewId
      ? '<p>Record comparison.reviewId = <code>' +
        escape(summary.composition.reviewId) +
        '</code> with the new answers.</p>'
      : '') +
    overview +
    (changes
      ? '<p>Compared by position with ' +
        changes.previousCount +
        ' previous pages. PNG bytes changed on ' +
        (changes.changed.join(', ') || 'none') +
        '. Check neighbors ' +
        (changes.neighbors.join(', ') || 'none') +
        '. Review every page again.</p>'
      : '') +
    pages
      .map((p) => {
        const issues = bySlide.get(p.slide) ?? []
        const marks = issues.map(location).join('')
        const toggle = marks
          ? `<input type="checkbox" id="s${p.slide}"><label for="s${p.slide}">Show contrast regions</label>`
          : ''
        const notes = [
          ...(changes?.previousFindings ?? [])
            .filter((f) => f.slide === p.slide)
            .map((f) => 'Previous render: ' + f.message),
          ...(summary.composition?.decisions
            ? [decisionNote(summary.composition.decisions[p.slide - 1])]
            : []),
          ...(summary.composition?.prompts ?? [])
            .filter((item) => item.slides.includes(p.slide))
            .map((item) => compositionNote(item, p.slide)),
          ...issues.map(contrastNote),
          ...(gate.textFit?.findings ?? []).filter((f) => f.slide === p.slide).map(textFitNote),
        ]
          .map((note) => '<p>' + escape(note) + '</p>')
          .join('')
        return `<figure id="page-${p.slide}"><figcaption>Slide ${p.slide}</figcaption>${toggle}<div><img src="${imagePath(p)}" alt="Slide ${p.slide}">${marks}</div>${notes}</figure>`
      })
      .join('\n')
  writeFileSync(artifacts.reviewGallery, gallery)
  summary.artifacts.previews = artifacts.canonicalDir
  summary.artifacts.contactSheet = null
  summary.review.instructions = gate.machineChecksPassed
    ? 'Compare review.html or every canonical PNG with the visual reference. Record slide-specific observations and comparison in design_review.json, answering quality.json composition prompts. Record --candidate/--manifest/--design-review visual review, then rerun with --finalize --visual-review. No final output exists yet.'
    : 'Open review.html or every canonical PNG to diagnose findings; repair authoritative inputs and regenerate in a fresh run directory. This failed candidate cannot be finalized or published.'
  const phase = summary.phases.findLast((p) => p.name === 'preview-render')
  if (gate.machineChecksPassed && summary.composition?.reviewId)
    summary.review.instructions +=
      ' Record quality.json composition.reviewId as comparison.reviewId in the fresh design review.'
  if (summary.composition?.deliveryVersion === 1)
    summary.review.instructions +=
      ' Record slide, observation, decision (keep or revised), action and recheck in every comparison response, weakestSlide and required signatureMoment. Retain rejected reviews and rebuild after changes.'
  if (
    summary.composition?.deliveryVersion === 1 &&
    summary.composition.prompts.some((p) => p.requiresSequenceReview)
  )
    summary.review.instructions +=
      ' For requiresSequenceReview prompts add sequence: [{slide, observation}, ...] covering the full run in order. With visual decisions, name the sharedReference and recheck the neighboring slides.'
  if (gate.machineChecksPassed && gate.textFit?.outcome === 'review')
    summary.review.instructions +=
      ' Inspect highlighted text fit findings before recording --check textFit=pass.'
  phase.slideCount = binding.slideCount
  phase.estimatedRenderedPixels = pages.reduce((sum, p) => {
    const bytes = readFileSync(join(artifacts.canonicalDir, p.path))
    return sum + bytes.readUInt32BE(16) * bytes.readUInt32BE(20)
  }, 0)
  // Successful rendering remains useful diagnosis even when acceptance is blocked.
  // Retain the gallery and actual render cost, but never create a finalizable binding.
  if (!gate.machineChecksPassed) failGate()
  if (revision) verifyRequestPages(summary, revision, binding)
  const current = pictureInputs(args, artifacts)
  if (pictures && JSON.stringify(pictures) !== JSON.stringify(current))
    throw Error('Picture inputs changed during creation. Rebuild before review.')
  writeFileSync(
    artifacts.binding,
    JSON.stringify(recordCreateInputs(args, artifacts, current), null, 2) + '\n',
  )
  return gate
}

// A deterministic study can reproduce identical candidate and manifest bytes.
// Only a review of this final build's lock may release it.
export function verifyStudyReview(lock, args, artifacts, composition) {
  const study = Object.hasOwn(lock, 'designStudy')
  if (!study && !composition?.reviewId) return
  if (study && lock.designStudy?.stage !== 'final')
    throw Error('A design trial cannot be finalized')
  const review = JSON.parse(readFileSync(args.visualReview, 'utf8'))
  if (
    (study && review.designReview?.studyLockSha256 !== fileSha256(args.lock)) ||
    review.artifacts?.candidate !== artifacts.candidate ||
    review.artifacts?.manifest !== artifacts.canonicalManifest
  )
    throw Error(
      study
        ? 'Review the final design study and bind its own lock'
        : 'Review the full rebuild and its decision questions in this run directory',
    )
}
export function validateCreateDelivery(summary, args, artifacts) {
  if (
    summary.mode !== 'create' ||
    summary.status !== 'needs-visual-review' ||
    summary.machineGatesPassed !== true
  )
    throw new Error('only a completed canonical create candidate can be finalized')
  if (
    resolve(summary.runDir) !== args.runDir ||
    resolve(summary.artifacts.candidate) !== artifacts.candidate
  )
    throw new Error('candidate does not belong to this run')
  if (
    args.renderedContrast &&
    args.renderedContrast !== 'auto' &&
    args.renderedContrast !== (summary.contrastMode ?? 'off')
  )
    throw new Error('Cannot change rendered contrast mode on finalize')
  verifyCreateInputs(args, artifacts)
  verifyRenderContext(JSON.parse(readFileSync(artifacts.canonicalManifest, 'utf8')))
  const lock = JSON.parse(readFileSync(args.lock, 'utf8'))
  const { composition, delivery } = JSON.parse(readFileSync(artifacts.quality, 'utf8'))
  if (
    lock.delivery &&
    (delivery?.schemaVersion !== 'pptx-nova-delivery-proof/v1' ||
      composition?.deliveryVersion !== 1 ||
      !composition.reviewId)
  )
    throw Error('Missing delivery proof or revision questions. Rebuild and review this candidate.')
  verifyStudyReview(lock, args, artifacts, composition)
  const gate = evaluateVisualEvidence(artifacts.canonicalManifest, {
    candidate: artifacts.candidate,
    requireCreate: true,
    review: args.visualReview,
    expectedMode: summary.contrastMode,
    expectedDesignMode: lock.artDirection?.mode ?? '',
    expectedComposition: composition,
  })
  writeFileSync(artifacts.visualGate, JSON.stringify(gate, null, 2) + '\n')
  if (!gate.deliveryAuthorized)
    throw new Error(`Create delivery gate: ${gate.status}; ${gate.errors.join('; ')}`)
  return gate
}
