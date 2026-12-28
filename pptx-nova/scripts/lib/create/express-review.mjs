import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { cliPath } from '../runtime/skill-paths.mjs'
import {
  DESIGN_CRITERIA,
  validateDesignReview,
  verifyComparison,
} from '../review/design-quality.mjs'
import { REVIEW_CHECKS, fileSha256 } from '../review/canonical-visual-evidence.mjs'
import { SCORECARD_RUBRICS } from '../review/scorecard-rubrics.mjs'

const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const checks = [...REVIEW_CHECKS, 'textFit']
const rubric = SCORECARD_RUBRICS.create

// Only machine facts are prefilled. A fresh worksheet cannot authorize publication.
export function expressWorksheet(lock, composition, artifacts) {
  const decision = () => ({ slide: null, observation: '', decision: '', action: '', recheck: '' })
  const responses = {}
  for (const { id, slides, requiresSequenceReview } of composition.prompts) {
    if (composition.deliveryVersion !== 1) {
      responses[id] = ''
      continue
    }
    const answer = decision()
    if (slides.length === 1) answer.slide = slides[0]
    if (requiresSequenceReview) {
      answer.sequence = slides.map((slide) => ({ slide, observation: '' }))
      if (composition.decisions) answer.sharedReference = ''
    }
    responses[id] = answer
  }
  const mode = lock.artDirection?.mode
  return {
    pages: read(artifacts.canonicalManifest)
      .artifacts.filter((p) => p.subjectId === 'candidate' && p.mimeType === 'image/png')
      .sort((a, b) => a.slide - b.slide)
      .map((p) => 'visual-evidence/' + p.path),
    prompts: composition.prompts,
    instructions: {
      slidesReviewed:
        'After inspecting every PNG, enter the integer page count or the full ordered list of one-based page numbers.',
      responses:
        'Complete every design.comparison.responses entry, including requirements. For each decision choose one affected slide from the prompt and record observation, decision, action and recheck. Retain all sequence entries.',
      chooseSlideFor: Object.keys(responses).filter((id) => responses[id].slide === null),
    },
    slidesReviewed: null,
    checks: Object.fromEntries(checks.map((k) => [k, ''])),
    design: {
      schemaVersion: 'pptx-nova-design-review/v1',
      candidateSha256: fileSha256(artifacts.candidate),
      manifestSha256: fileSha256(artifacts.canonicalManifest),
      mode,
      direction: lock.artDirection,
      criteria: DESIGN_CRITERIA.map((id) => ({ id, slides: [], observation: '', verdict: '' })),
      comparison: {
        reviewId: composition.reviewId,
        reference: '',
        kept: '',
        departure: '',
        revision: '',
        responses,
      },
      weakestSlide: decision(),
      ...(['experience', 'persuade'].includes(mode)
        ? { signatureMoment: { ...decision(), description: '' } }
        : {}),
      unresolvedIssues: null,
    },
    scores: rubric.map(({ dimension }) => ({ dimension, score: null, evaluation: '' })),
  }
}

function scorecard(scores) {
  if (!Array.isArray(scores) || scores.length !== rubric.length)
    throw Error('Complete all seven scores')
  let sum = 0
  const rows = rubric.map(({ dimension, weight }, i) => {
    const item = scores[i]
    if (
      item?.dimension !== dimension ||
      !Number.isFinite(item.score) ||
      item.score < 0 ||
      item.score > 10 ||
      !item.evaluation?.trim() ||
      /[|\n\r]|\bTODO\b/i.test(item.evaluation)
    )
      throw Error('Supply score 0-10 and a single-line assessment for ' + dimension)
    sum += item.score * weight
    return (
      '| ' + dimension + '（' + weight + '%） | ' + item.score + ' / 10 | ' + item.evaluation + ' |'
    )
  })
  return [
    '## 执行过程评分',
    '',
    '| 维度 | 分数 | 评价 |',
    '| --- | ---: | --- |',
    ...rows,
    '',
    '加权综合评分：' + (Math.round((sum / 100 + Number.EPSILON) * 10) / 10).toFixed(1) + ' / 10',
    '',
  ].join('\n')
}

function run(script, args) {
  const r = spawnSync(process.execPath, [cliPath(script), ...args, '--json'], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  if (r.status !== 0)
    throw Error(
      r.error?.message || r.stderr?.trim() || r.stdout?.slice(-1800) || script + ' failed',
    )
  return JSON.parse(r.stdout)
}

export function reviewedSlideCount(slidesReviewed, count) {
  // Only normalize an explicit, complete enumeration. Never infer review from PNGs.
  const completeList =
    Array.isArray(slidesReviewed) &&
    slidesReviewed.length === count &&
    slidesReviewed.findIndex((page, index) => page !== index + 1) === -1
  if (!Number.isSafeInteger(count) || count < 1 || (slidesReviewed !== count && !completeList))
    throw Error(
      'After PNG review, set slidesReviewed to ' +
        count +
        ' or list every page in order from 1 to ' +
        count,
    )
  return count
}

export function finishExpress({ dir, review, output, xdocBin }) {
  const started = performance.now()
  if (!review || !output) throw Error('Specify --review and --output')
  const s = read(join(dir, 'create-run-summary.json'))
  const bound = read(join(dir, 'create-binding.json'))
  const lock = read(bound.lock)
  if (
    s.status !== 'needs-visual-review' ||
    s.runDir !== dir ||
    lock.mode !== 'express' ||
    lock.designStudy ||
    !s.review?.worksheet ||
    bound.requestSource ||
    s.imageBinding ||
    bound.output !== resolve(output) ||
    existsSync(output)
  )
    throw Error('Expected a pending Express run with the same unused output path')
  const { design, slidesReviewed, checks: answers, scores } = read(review)
  const candidate = join(dir, 'candidate.pptx')
  const previews = join(dir, 'visual-evidence')
  const manifest = join(previews, 'manifest.json')
  const { composition } = read(join(dir, 'quality.json'))
  const errors = validateDesignReview(
    design,
    {
      slideCount: s.slideCount,
      candidateSha256: fileSha256(candidate),
      manifestSha256: fileSha256(manifest),
    },
    lock.artDirection?.mode,
  )
  if (errors.length) throw Error(errors.join('; '))
  verifyComparison(composition, { designReview: design })
  const count = reviewedSlideCount(slidesReviewed, s.slideCount)
  if (
    !answers ||
    Object.keys(answers).length !== checks.length ||
    !checks.every((name) => ['pass', 'na'].includes(answers[name])) ||
    answers.textFit !== 'pass'
  )
    throw Error('Complete each visual check after PNG inspection. textFit must pass.')
  const feedback = join(dir, 'skill-feedback.md')
  const text = existsSync(feedback) ? null : scorecard(scores)
  const dest = mkdtempSync(join(dir, 'express-review-'))
  const designPath = join(dest, 'design_review.json')
  const visualPath = join(dest, 'visual_review.json')
  writeFileSync(designPath, JSON.stringify(design, null, 2) + '\n', { flag: 'wx' })
  const visual = run('review/visual-review.mjs', [
    '--mode',
    'create',
    '--run-dir',
    dir,
    '--output',
    visualPath,
    '--candidate',
    candidate,
    '--manifest',
    manifest,
    '--previews',
    previews,
    '--design-review',
    designPath,
    '--slides-reviewed',
    String(count),
    ...checks.flatMap((k) => ['--check', k + '=' + answers[k]]),
  ])
  if (visual.status !== 'pass') throw Error('Review failed: ' + visualPath)
  const reviewed = performance.now()
  if (text !== null) writeFileSync(feedback, text, { flag: 'wx' })
  const gate = run('review/feedback-gate.mjs', [
    '--run-dir',
    dir,
    '--workflow',
    'create',
    '--require-feedback',
    '--strict',
    '--output',
    existsSync(join(dir, 'feedback-gate.json'))
      ? join(dest, 'feedback-gate.json')
      : join(dir, 'feedback-gate.json'),
  ])
  const argv = [
    '--deckkit',
    s.deckkit,
    '--content',
    bound.content,
    '--lock',
    bound.lock,
    '--run-dir',
    dir,
    '--output',
    resolve(output),
    '--xdoc-bin',
    xdocBin,
    '--finalize',
    '--visual-review',
    visualPath,
    '--progress',
    'off',
    '--rendered-contrast',
    s.contrastMode ?? 'auto',
  ]
  for (const [key, flag] of [
    ['assets', '--assets'],
    ['choreography', '--choreography'],
    ['proofSource', '--proof-source'],
  ])
    if (bound[key]) argv.push(flag, bound[key])
  const validated = performance.now()
  run('create/run.mjs', argv)
  const final = read(join(dir, 'create-run-summary.json'))
  if (!final.deliveryReady || final.status !== 'delivered') throw Error('Publication incomplete')
  const elapsedMs = {
    review: Math.round(reviewed - started),
    feedback: Math.round(validated - reviewed),
    publish: Math.round(performance.now() - validated),
  }
  return {
    status: final.status,
    output: final.output,
    visualReview: visualPath,
    feedback,
    elapsedMs,
    processScorecard: gate.processScorecard,
  }
}
