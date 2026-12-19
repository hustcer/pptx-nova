import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chosen } from './candidates.mjs'
import { ensure, hash, version } from './common.mjs'
import { sceneForm, readScenes, compareScene } from './scene-options.mjs'
import { directions, artDirection, directSequence, selectedPalette } from './art-direction.mjs'
import { storyboard } from './storyboard.mjs'

function recommend(ctx, row, preview, write, index) {
  const best = row.recommended
  if (row.decision === 'skip') return 'manual'
  if (!best) {
    row.reason = row.fixedReason ?? 'No safe window. Compare another candidate or replan the slide.'
    return row.fixedReason ? 'blocked' : 'compare-candidates'
  }
  if (best.keep) return 'keep'
  const item = ctx.inputs.plan.items.find((i) => i.id === row.task)
  if (item.candidateCount > 1) {
    row.reason = 'Compare variants before selection. Alternative crops are previews only.'
    return 'compare-candidates'
  }
  const plan = structuredClone(ctx.inputs.plan)
  const next = plan.items
    .find((i) => i.id === row.task)
    .placements.find((p) => p.placementId === row.placementId)
  next.layoutId = best.layoutId
  next.fitPolicy = best.fitPolicy
  if (best.crop) next.crop = best.crop
  let result
  try {
    const { report, tasks } = preview(ctx, plan, 'placement', row.placementId)
    ensure(
      report.changed.length === 1 &&
        report.changed[0] === row.placementId &&
        !report.submissions &&
        !report.cascade.length,
      'Requires additional work',
    )
    const actual = tasks
      .find((t) => t.id === row.task && t.candidate?.contentHash === row.contentHash)
      ?.actual?.find((p) => p.placementId === row.placementId)
    ensure(
      actual &&
        actual.layoutId === best.layoutId &&
        actual.fitPolicy === best.fitPolicy &&
        hash([actual.fit, actual.quietZone]) === hash([best.fit, best.quietZone]),
      'Cannot reuse this framing',
    )
    result = actual
  } catch (error) {
    row.reason = error.message
    return 'blocked'
  }
  row.plan = 'placement-' + (index + 1) + '.json'
  write(row.plan, plan)
  row.proposed = result
  return 'reframe'
}

export function exportDirection(ctx, out, mode, input, preview, framing) {
  ensure(
    ctx.inputs.plan.deckkit === 'editorial-photo' && directions.includes(mode),
    'Expected an Editorial Photo direction',
  )
  const targets = ctx.state.tasks.flatMap((t) =>
    t.candidate && !t.waitingFor ? t.actual.map((p) => ({ t, p })) : [],
  )
  ensure(targets.length, 'Import a picture before scene review')
  const form = sceneForm(ctx, targets)
  const write = (name, data) =>
    writeFileSync(join(out, name), JSON.stringify(data, null, 2) + '\n', {
      flag: 'wx',
      mode: 0o600,
    })
  if (input === undefined) {
    write('scenes.json', form)
    if (mode === 'images') {
      const palette = selectedPalette(
        ctx,
        targets
          .filter(({ t }) => t.status === 'selected')
          .map(({ t, p }) => ({
            taskId: t.id,
            placementId: p.placementId,
            contentHash: t.candidate.contentHash,
          })),
      )
      write('palette.json', palette)
      return { ...form, palette }
    }
    return form
  }
  const scenes = readScenes(form, input)
  const rows = targets.map(({ t, p }, i) => ({
    ...compareScene(ctx, { t, p }, scenes[i]),
    echoOf: p.echoOf,
    cover: p.slideType === 'photoCoverSlide',
    closing: p.index === ctx.inputs.content.slides.length - 1,
    shot: p.shot,
  }))
  const art = artDirection(ctx, rows, mode)
  const ranking = directSequence(rows, art.intent)
  const pages = storyboard(ctx.inputs.content, chosen(ctx.state.tasks))
  const sequence = pages.map((page, i) => {
    const slide = ctx.inputs.content.slides[i]
    const warnings = [...page.warnings]
    if (slide.type === 'photoStatementSlide') {
      const normalize = (s) => s?.replace(/[\p{P}\s]/gu, '').toLowerCase()
      const title = normalize(slide.data.title),
        body = normalize(slide.data.body)
      if (
        title === body ||
        [i - 1, i + 1].some((j) => normalize(ctx.inputs.content.slides[j]?.data?.body) === title)
      )
        warnings.push('Restated copy. Verify that this page adds a claim or a deliberate pause.')
    }
    return {
      slide: i + 1,
      current: page.layout,
      warnings,
      pictures: [],
      tone: [
        'statement',
        'chapter-scene',
        'hero-full',
        'hero-wide',
        'hero-right',
        'hero-fade',
        'scene-fade',
      ].includes(page.layout)
        ? 'dark'
        : 'light',
    }
  })
  for (const [i, row] of rows.entries()) {
    const { t, p } = targets[i]
    row.action = recommend(ctx, row, preview, write, i)
    const best = row.recommended
    framing.set(p, { ...row, after: best?.coverage })
    delete row.proposed
    if (
      !best ||
      (ctx.inputs.plan.items.find((item) => item.id === t.id).candidateCount > 1 &&
        t.status !== 'selected')
    )
      continue
    const page = sequence[p.index]
    if (page.pictures.length === 0) page.tone = best.tone
    page.pictures.push({
      placementId: p.placementId,
      layout: best.layoutId,
      side: best.side,
      area: best.area,
      center: best.center,
      shot: p.shot,
      echoOf: p.echoOf,
      action: row.action,
    })
  }
  let previous
  for (const [i, page] of sequence.entries()) {
    if (
      i >= 2 &&
      sequence[i - 1].tone === page.tone &&
      sequence[i - 2].tone === page.tone &&
      !page.pictures.some((p) => p.echoOf)
    )
      page.warnings.push(
        'Three similar page tones. Check the contrast and placement of a reading pause.',
      )
    if (!page.pictures.length) continue
    for (const pic of page.pictures) {
      if (pic.echoOf) continue
      if (
        previous?.pictures.some(
          (other) => other.side === pic.side && Math.abs(other.center[0] - pic.center[0]) < 0.12,
        )
      )
        page.warnings.push(
          'Repeated visual center since slide ' + previous.slide + '. Try another side or scale.',
        )
    }
    previous = page
  }
  const report = {
    schemaVersion: version('direction'),
    snapshot: form.snapshot,
    art,
    ranking,
    sequence,
    entries: rows,
  }
  if (!art.pinned && art.suggested !== art.current && mode !== 'images') {
    const next = structuredClone(ctx.inputs.content)
    next.meta.photoPalette = art.suggested
    write('palette-content.json', next)
    report.paletteContent = 'palette-content.json'
  }
  write('direction.json', report)
  return report
}
