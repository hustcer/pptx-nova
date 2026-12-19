import { assessContinuity, continuityLinks } from './continuity.mjs'
import { dirname, join } from 'node:path'
import { readBoundVisualEvidence } from '../review/canonical-visual-evidence.mjs'
import { contrastNote } from '../review/rendered-contrast.mjs'
import { ensure, fields, hash, json, regular, required, version } from './common.mjs'

const checks = ['subject', 'style', 'composition', 'rhythm', 'legibility']
const pageChecks = (rows) => [
  ...checks,
  ...rows.map((r) => 'meaning/' + r.placementId),
  ...rows.filter((r) => r.palette?.warnings.length).map((r) => 'palette/' + r.placementId),
]
const revisions = (rows) =>
  rows
    .filter((r) => r.revisionGoal)
    .map((r) => ({
      placementId: r.placementId,
      goal: r.revisionGoal,
      matches: null,
      observation: '',
    }))
const advice = {
  meaning:
    'Compare the visible subject and action with the claim, title and caption. Repair the picture or revise the copy.',
  subject: 'Compare invariants with the approved subject anchor or choose another candidate.',
  style: 'Compare lighting and palette with the style anchor.',
  composition: 'Check shot scale, framing and balance against the intended composition.',
  rhythm: 'Compare neighboring pages and vary the layout or shot.',
  legibility: 'Check the native title, scrim and caption against the rendered image.',
  crop: 'Try another legal crop or layout with the same bytes.',
  quality: 'Reject misleading imagery, artifacts or illegible marks. Verify the source.',
  media: 'Reuse an approved smaller file or request fewer pixels within the PPI limit.',
}

export function deckEvidence(artifacts, report, rows) {
  const manifest = artifacts.canonicalManifest
  const {
    manifest: raw,
    binding: visual,
    renderedContrast: contrast,
  } = readBoundVisualEvidence(manifest, artifacts.candidate)
  ensure(raw.policyId === 'pptx-visual-oracle-create/v1', 'Expected canonical Create evidence')
  const pages = visual.artifacts
    .filter((a) => a.mimeType === 'image/png' && a.subjectId === 'candidate')
    .sort((a, b) => a.slide - b.slide)
    .map((a) => ({
      slide: a.slide,
      png: a.sha256,
      path: join(dirname(manifest), a.path),
      rows: rows.filter((r) => r.index === a.slide - 1),
      contrast: contrast?.targets.filter((t) => t.slide === a.slide) ?? [],
    }))
  ensure(
    visual.candidateSha256 === report.candidate &&
      pages.flatMap((p) => p.rows).length === rows.length,
    'Candidate changed',
  )
  const evidence = hash([report, visual])
  return {
    evidence,
    pages,
    ...(contrast ? { contrastMode: contrast.mode } : {}),
    media: report.media,
    binding: report.binding,
    candidate: report.candidate,
    manifest: visual.manifestSha256,
  }
}

export function reviewForm(deck) {
  const continuity = continuityLinks(deck.pages)
  return {
    schemaVersion: version('deck-review'),
    evidence: deck.evidence,
    reviewer: null,
    overview: '',
    ...(continuity.length ? { continuity } : {}),
    pages: deck.pages.map(({ slide, png, rows }) => ({
      slide,
      png,
      checks: Object.fromEntries(pageChecks(rows).map((k) => [k, ''])),
      ...(rows.some((r) => r.revisionGoal) ? { revisions: revisions(rows) } : {}),
      findings: [],
    })),
  }
}

export function assessDeck(deck, review) {
  fields(review, 'schemaVersion evidence reviewer overview pages continuity')
  ensure(
    review.schemaVersion === version('deck-review') && review.evidence === deck.evidence,
    'Stale deck review',
  )
  ensure(['human', 'vision'].includes(review.reviewer), 'Invalid deck reviewer')
  required(review.overview, 'Whole deck observations')
  ensure(
    Array.isArray(review.pages) && review.pages.length === deck.pages.length,
    'Incomplete deck review',
  )
  const diagnostics = assessContinuity(deck.pages, review.continuity, advice)
  for (const [index, page] of review.pages.entries()) {
    const { slide, png, rows } = deck.pages[index]
    // Reconstruct these from the bound manifest on every review and repair
    // replay. A blank reviewer form cannot erase a machine finding.
    for (const target of deck.pages[index].contrast ?? []) {
      diagnostics.push({
        slide,
        code: 'legibility',
        disposition: 'repair',
        severity: target.risk === 'unknown' ? 'review' : target.risk,
        observation: contrastNote(target),
        suggestion: target.suggestion,
        renderedContrast: target,
      })
    }
    for (const { placementId, revisionChecks, localEditReport } of rows) {
      if (!revisionChecks?.localEdit) continue
      ensure(localEditReport, 'Missing local edit evidence')
      if (localEditReport.status !== 'stable')
        diagnostics.push({
          slide,
          placementId,
          code: 'meaning',
          severity: 'high',
          disposition: 'repair',
          observation:
            'Local edit ' + localEditReport.status + ' · ' + localEditReport.reasons.join(', '),
          suggestion:
            'Compare the marked regions. Restore the original canvas and fixed details, then edit only the target regions.',
          localEditReport,
        })
    }
    const goals = revisions(rows)
    fields(page, goals.length ? 'slide png checks findings revisions' : 'slide png checks findings')
    if (goals.length) {
      ensure(
        Array.isArray(page.revisions) && page.revisions.length === goals.length,
        'Missing revision checks',
      )
      for (const [j, { placementId, goal }] of goals.entries()) {
        const entry = page.revisions[j]
        fields(entry, 'placementId goal matches observation')
        ensure(
          entry.placementId === placementId &&
            entry.goal === goal &&
            typeof entry.matches === 'boolean',
          'Missing or stale revision decision',
        )
        required(entry.observation, 'revision observation')
        if (!entry.matches)
          diagnostics.push({
            slide,
            placementId,
            code: 'meaning',
            severity: 'high',
            disposition: 'repair',
            observation: entry.observation,
            suggestion: advice.meaning,
          })
      }
    }
    ensure(
      page.slide === slide && page.png === png && Array.isArray(page.findings),
      'Stale slide review',
    )
    const expected = pageChecks(rows)
    fields(page.checks, expected.join(' '))
    for (const k of expected) required(page.checks[k], k + ' on slide ' + slide)
    for (const issue of page.findings) {
      fields(issue, 'code severity placementId observation disposition')
      ensure(
        Object.hasOwn(advice, issue.code) &&
          typeof issue.code === 'string' &&
          ['high', 'medium', 'low'].includes(issue.severity),
        'Invalid finding',
      )
      required(issue.observation, 'Finding observation')
      if (issue.placementId !== undefined)
        ensure(
          rows.some((r) => r.placementId === issue.placementId),
          'Finding belongs to a different page',
        )
      ensure(
        issue.disposition === 'repair' ||
          (issue.severity === 'low' && issue.disposition === 'accept'),
        'Unresolved finding',
      )
      diagnostics.push({ ...issue, slide, suggestion: advice[issue.code] })
    }
  }
  for (const limit of deck.media.violations) {
    const files = deck.media.files.filter((f) => !limit.name || f.name === limit.name)
    const affected = files.flatMap((f) => f.placements)
    for (const { placementId } of affected.length ? affected : [{}])
      diagnostics.push({
        code: 'media',
        severity: 'high',
        disposition: 'repair',
        observation: limit.code,
        placementId,
        slide: deck.pages.find((p) => p.rows.some((r) => r.placementId === placementId))?.slide,
        suggestion: advice.media,
      })
  }
  return {
    status: diagnostics.some((d) => d.disposition === 'repair') ? 'needs-repair' : 'reviewed',
    diagnostics,
  }
}

export function verifyDeckDelivery(args, artifacts, report) {
  ensure(!report.media.violations.length, 'Media budget exceeded')
  if (!report.studio) return
  const deck = deckEvidence(artifacts, report, json(args.imageBinding).rows)
  const review = json(regular(join(dirname(artifacts.candidate), 'image-deck-review.json')))
  const result = assessDeck(deck, review)
  const decision = json(regular(join(dirname(artifacts.candidate), 'image-deck-decision.json')))
  ensure(
    hash(decision) === hash({ reviewHash: hash(review), ...result }),
    'Changed deck review decision',
  )
  ensure(result.status === 'reviewed', 'Unresolved deck review')
  return decision.reviewHash
}
