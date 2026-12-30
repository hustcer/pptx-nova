#!/usr/bin/env node
import { parseArgs } from 'node:util'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cliPath, SKILL_ROOT } from '../../lib/runtime/skill-paths.mjs'
import { imageSlotConflicts, readAssetManifest } from '../../lib/assets/asset-manifest.mjs'
import { prepareExpressInputs, resolveExpressTargets } from '../../lib/create/express-inputs.mjs'
import { inspectExpressRhythm } from '../../lib/create/express-rhythm.mjs'
import { scoutRelation } from '../../lib/create/express-scout.mjs'
import {
  checkLockedPlan,
  SLIDE_RHYTHM_VALUES,
  VISUAL_DENSITIES,
} from '../../lib/create/visual-plan.mjs'
import { bindVisualDecisions, readerTaskTrials } from '../../lib/create/visual-decisions.mjs'
import { DESIGN_MODES } from '../../lib/review/design-quality.mjs'
import { deliveryPlan } from '../../lib/create/delivery-proof.mjs'
import {
  inspectTrialCopy,
  lastLinePages,
  autoTrialPages,
  inspectTrialGeometry,
  untestedLayoutPeers,
  inspectTrialCrops,
  relatedNumericFields,
  renderExpressTrial,
  revisionQueue,
} from '../../lib/create/express-trial.mjs'
import { finishExpress } from '../../lib/create/express-review.mjs'
import { composeChoreography } from '../../lib/animation/animation-choreography.mjs'

const usage = `express.mjs scout --brief TEXT [--trace "A→B→C"] [--branch "B→X→Y"]
  [--title TEXT] [--deckkit ID] [--dir FRESH] [--xdoc-bin PATH]
express.mjs guide --deckkit ID [--types TYPE,TYPE]
express.mjs prepare (--draft FILE | --content FILE --lock FILE) --dir FRESH
  [--assets FILE] [--proof-source FILE] [--choreography FILE] [--pages auto|2,4] [--xdoc-bin PATH]
express.mjs finish --dir RUN --review FILE --output FILE [--xdoc-bin PATH]
See references/create/create-express.md for input and review fields.`
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const write = (path, data) =>
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })

// Summarize common nested inputs without copying the full schema into every guide.
function fieldDetails(properties) {
  const details = {}
  for (const [name, field] of Object.entries(properties ?? {})) {
    const { minItems, maxItems, items } = field
    const required = (items ?? field).required
    if (minItems !== undefined || maxItems !== undefined || required?.length)
      details[name] = { minItems, maxItems, required, ...(items && { perItem: true }) }
  }
  return Object.keys(details).length ? details : undefined
}

const kitRoot = join(SKILL_ROOT, 'assets/deckkits')
const registeredKit = (id) =>
  read(join(kitRoot, 'catalog.json')).entries.find((kit) => kit.id === id)

function pageSchema(kit, type) {
  if (!kit.supportedSlideTypes.includes(type)) throw Error('Unsupported slide type ' + type)
  const path = join(kitRoot, kit.id, 'schemas', type + '.schema.json')
  return { path, schema: read(path) }
}

function guide(argv) {
  const {
    values: { deckkit, types },
  } = parseArgs({ args: argv, options: { deckkit: { type: 'string' }, types: { type: 'string' } } })
  const kit = registeredKit(deckkit)
  if (!kit) throw Error('Choose a registered DeckKit')
  const examples = read(join(kitRoot, deckkit, 'examples/content.json')).slides
  const gate = kit.diversityGate
  const pages = (types?.split(',') ?? kit.supportedSlideTypes).map((type) => {
    const { path, schema } = pageSchema(kit, type)
    const example = examples.find((page) => page.type === type)
    return {
      type,
      group: Object.keys(gate?.groups ?? {}).find((key) => gate.groups[key].includes(type)),
      required: schema.required ?? [],
      fields: Object.keys(schema.properties ?? {}),
      fieldDetails: fieldDetails(schema.properties),
      proofObject: schema['x-proofObject'],
      allowedLayoutIds: kit.layoutContract?.slideTypes?.[type]?.allowedLayoutIds,
      layoutId: example?.layoutId,
      ...(types ? { example, schema: path } : {}),
    }
  })
  const sample = join(SKILL_ROOT, 'assets/examples/deckkits', deckkit, 'contact-sheet.webp')
  return {
    deckkit,
    ...(existsSync(sample) && { sample }),
    version: kit.version,
    readiness: kit.readiness,
    layoutRequirements: gate && {
      severity: gate.deliverySeverity,
      maxConsecutiveSameGroup: gate.maxConsecutiveSameGroup,
      thresholds: gate.thresholds,
    },
    draft: {
      brief: 'Original request',
      outline: {
        visualPlan: ['audience', 'setting', 'question', 'answer', 'requirements'],
        slides: ['pageId', 'purpose', 'layoutIntent', 'proofObject', 'visualDensity', 'rhythm'],
      },
      lock: {
        deckkit: { id: deckkit },
        artDirection: ['mode', 'audience', 'idea', 'visualAnchor', 'intentionalRestraint'],
      },
      content: { slides: ['type', 'layoutId', 'data'] },
    },
    proofObject: ['readerTask', 'kind', 'proves', 'focus', 'alternative', 'reason'],
    readerTaskToTrialKinds: readerTaskTrials(),
    artDirectionMode: DESIGN_MODES,
    photos:
      'pptx-nova-assets-manifest/v1, status available, source, licenseRisk and pptxUse with sourcePixels {width,height} for upright JPEG/PNG or allowed ratio. For a new reusable photo omit slotId and bind the same id in each slide.imageSlots, e.g. {"photo.1":"pond"} then {"photo.2":"pond"}. Keep required slot restrictions. Use --pages auto and check cropChecks against preview PNGs before the full build.',
    requirements:
      'Use {id, quote, kind, scope, verify}. Reserve deck scope for constraint and deliverable. For all or a 1-based page list supply objects[{requirement,kind}]. For a single native table or chart include target:"unique" in the object. Otherwise supply targets[id] with actual patch names for named objects. Provide --choreography for declared motion. Its op.slide is 0-based (page 1 = slide 0), while scope and --pages are 1-based.',
    evidence:
      'Write an independent visible observation in proves. Do not copy the body or name a layout as intent.',
    numericReview:
      'Use native tables for lookup and charts for changes. Keep exact values, dates and units visible there or in large headings. In Chinese use short qualitative subtitles, verdicts, notes and action labels. Avoid repeating digits in small print, including phase ranges. For four or more actual/target pairs prefer aligned rows over crowded cards. Trial with --pages auto on first prepare.',
    rhythm: SLIDE_RHYTHM_VALUES,
    visualDensity: [...VISUAL_DENSITIES],
    pages,
    process:
      'Keep a single overview. For three or more neighboring process pages, test a distinct example, comparison or input/action/output on one page before repeating arrows.',
    next: 'express.mjs prepare --draft draft.json --dir prep1 --pages auto [--assets FILE] [--proof-source FILE] [--choreography FILE]. Continue to full Create only on prepared.',
  }
}

function prepare(args) {
  const { dir, draft, pages, assets } = args
  if (draft ? args.content || args.lock : !args.content || !args.lock) throw Error(usage)
  const result = draft
    ? prepareExpressInputs(read(draft))
    : {
        content: read(args.content),
        lock: read(args.lock),
        errors: [],
      }
  const { errors, lock, content } = result
  if (lock.mode !== 'express') throw Error('Use the standard workflow for non-Express locks')
  mkdirSync(dir)
  write(join(dir, 'trial.json'), { purpose: 'preparation-only', deliveryReady: false })
  const lockPath = draft ? join(dir, 'deck_lock.json') : resolve(args.lock)
  const contentPath = draft ? join(dir, 'content.json') : resolve(args.content)
  if (draft) write(contentPath, content)
  const patch = join(dir, 'static.patch.json')
  const kit = lock.deckkit.id
  const assetArgs = assets ? ['--assets', resolve(assets)] : []
  const launch = (script, argv) =>
    spawnSync(process.execPath, [cliPath('create/' + script), ...argv], {
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    })
  const build = launch('build.mjs', [
    '--deckkit',
    kit,
    contentPath,
    ...assetArgs,
    '-o',
    patch,
    '--quality-json',
    join(dir, 'quality.json'),
    '--fail-on-quality',
    'error',
  ])
  if (build.status !== 0) errors.push(build.stderr.trim() || build.error?.message || 'Patch failed')
  const base = build.status === 0 ? read(patch) : null
  if (draft) {
    if (base) resolveExpressTargets(result, base)
    write(join(dir, 'outline.json'), result.outline)
    write(lockPath, lock)
  }
  let checkPatch = patch,
    composition
  try {
    const planning = checkLockedPlan(lock, lockPath, content)
    const delivery = deliveryPlan(lock, content, planning)
    if (build.status === 0) {
      composition = read(join(dir, 'quality.json')).composition
      bindVisualDecisions(composition, planning?.decisions, base)
      if (draft) {
        let entry
        for (const choice of composition.decisions ?? []) {
          if (choice.evidenceCheck !== 'missing') continue
          const type = content.slides[choice.page - 1].type
          entry ??= registeredKit(kit)
          const hint = pageSchema(entry, type).schema['x-proofObject']
          const advice = hint
            ? `${type}: consider proofObject.kind="${hint.kind}". ${hint.description}`
            : 'Reconcile the plan with the actual object.'
          errors.push(`Slide ${choice.page}: missing ${choice.kind} in patch. ${advice}`)
        }
      }
    }
    if (build.status === 0 && (delivery?.notes.length || args.choreography)) {
      const withNotes = read(patch)
      if (delivery?.notes.length && withNotes.ops.some((op) => op.op === 'set-slide-notes'))
        throw Error('Multiple speaker note sources')
      withNotes.ops.push(...(delivery?.notes ?? []))
      let composed = withNotes
      if (args.choreography) {
        try {
          composed = composeChoreography({
            basePatch: withNotes,
            choreography: read(args.choreography),
            slideCount: content.slides.length,
          })
        } catch (error) {
          // Keep the notes in the patch checked below even when motion is invalid.
          errors.push(error.message)
        }
      }
      checkPatch = join(dir, 'composed.patch.json')
      write(checkPatch, composed)
    }
  } catch (error) {
    errors.push(error.message)
  }
  const check = launch('check-lock.mjs', [
    '--lock',
    lockPath,
    '--content',
    contentPath,
    ...assetArgs,
    ...(args['proof-source'] ? ['--proof-source', resolve(args['proof-source'])] : []),
    ...(build.status === 0 ? ['--patch', checkPatch] : []),
    '--json',
  ])
  if (check.stdout) {
    const report = JSON.parse(check.stdout)
    write(join(dir, 'check-lock.json'), report)
    errors.push(...report.errors.map((e) => e.message))
    if (check.status !== 0 && !report.errors.length) errors.push('Lock check failed')
  } else errors.push(check.stderr.trim() || 'Lock check failed')
  const report = {
    status: errors.length ? 'revise' : 'prepared',
    deliveryReady: false,
    content: contentPath,
    lock: lockPath,
    errors: [...new Set(errors)],
    ...inspectExpressRhythm(content, errors, { deckkit: kit, assets }),
    reminders: result.reminders,
  }
  if (assets && build.status !== 0 && build.stderr.includes('registered for slot')) {
    report.slotConflicts = imageSlotConflicts(readAssetManifest(assets), content.slides)
    report.slotAdvice =
      'Correct the imageSlots reference. For intentional cross-slot reuse in a new manifest, omit the optional slotId on that entry. Preserve required bindings and credits.'
  }
  if (build.status === 0) {
    report.staticPatch = patch
    const crops = inspectTrialCrops(base, content.slides)
    if (crops.length) report.cropChecks = crops
    if (errors.some((e) => e.includes('Delivery:'))) {
      const ops = read(patch).ops
      report.availableTargets = (lock.slides ?? []).flatMap((page, slide) => {
        const names = ops.filter((op) => op.slide === slide && op.name && op.op.startsWith('add-'))
        return names.length ? [{ pageId: page.pageId, names: names.map((op) => op.name) }] : []
      })
    }
  }
  if (!errors.length) {
    const geometry = inspectTrialGeometry(base)
    if (geometry.rows.length) report.rowChecks = geometry.rows
    if (geometry.dividers.length) report.dividerChecks = geometry.dividers
    report.copyChecks = inspectTrialCopy(base, content.slides)
    report.sequences = composition.prompts.filter((p) => p.requiresSequenceReview)
    report.inspect = composition.prompts
      .filter((p) => !p.requiresSequenceReview)
      .map(({ id, slides }) => ({ id, slides }))
    const endings = lastLinePages(report.inspect, report.copyChecks)
    if (pages !== undefined) {
      if (pages === 'auto')
        report.sampledPages = autoTrialPages(
          base,
          content.slides.length,
          report.cropChecks ?? [],
          geometry,
          endings,
        )
      if (pages !== 'auto' || report.sampledPages.length) {
        const selection = report.sampledPages?.join(',') ?? pages
        report.preview = renderExpressTrial({ ...args, pages: selection }, base, content.slides)
        if (report.preview.decision !== 'proceed') {
          report.status = 'review-required'
          const plan = join(dir, 'design-plan.json')
          if (existsSync(plan)) {
            const peers = untestedLayoutPeers(read(plan).layouts ?? [], report.preview)
            if (peers.length) report.untestedLayoutPeers = peers
          }
          report.relatedNumericFields = relatedNumericFields(
            base,
            content.slides,
            report.preview.findings,
          )
        }
      }
    }
    if (endings.length || report.status === 'review-required') {
      const findings = (report.preview?.findings ?? []).map((f) => ({ ...f, slide: f.page }))
      report.revisionQueue = revisionQueue({ findings }, content.slides.length, endings)
    }
  }
  if (report.status !== 'prepared')
    report.next =
      'Stop before full Create. Revise the source draft and rerun prepare in a fresh directory.'
  write(join(dir, 'preflight.json'), report)
  if (report.status !== 'prepared') process.exitCode = 1
  return report
}

try {
  const [action, ...argv] = process.argv.slice(2)
  if (!action || action === '--help') console.log(usage)
  else if (action === 'scout') {
    const flags = ['brief', 'trace', 'branch', 'title', 'deckkit', 'dir', 'xdoc-bin']
    const options = Object.fromEntries(flags.map((k) => [k, { type: 'string' }]))
    const { values } = parseArgs({ args: argv, options })
    console.log(JSON.stringify(scoutRelation({ ...values, xdocBin: values['xdoc-bin'] }), null, 2))
  } else if (action === 'guide') console.log(JSON.stringify(guide(argv), null, 2))
  else {
    const flags =
      action === 'finish'
        ? ['review', 'output']
        : ['draft', 'content', 'lock', 'assets', 'proof-source', 'pages', 'choreography']
    const options = Object.fromEntries(
      [...flags, 'dir', 'xdoc-bin'].map((k) => [k, { type: 'string' }]),
    )
    const { values } = parseArgs({ args: argv, options })
    if (!values.dir || !['prepare', 'finish'].includes(action)) throw Error(usage)
    const args = { ...values, dir: resolve(values.dir), xdocBin: values['xdoc-bin'] || 'xdoc' }
    console.log(JSON.stringify(action === 'prepare' ? prepare(args) : finishExpress(args), null, 2))
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
