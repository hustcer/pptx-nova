import { pageKeys, preview, fontMetrics } from '../../lib/study-preview.mjs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { directionPlan } from '../../lib/design-directions.mjs'
import { evidence, read } from '../../lib/study-evidence.mjs'
import { planRequestStory } from '../../../pptx-nova/scripts/lib/create/request-story.mjs'
import {
  planRouteStudy,
  buildRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { verifyStudyReview } from '../../../pptx-nova/scripts/lib/create/create-delivery.mjs'
import { operationsSource } from '../helpers/operations-pilot.mjs'
import { runNode, runNodeStatus, writeJson, fileIdentity, skillPath } from '../helpers/common.mjs'
import {
  checkTrialPair,
  compareArtwork,
} from '../../../pptx-nova/scripts/lib/create/trial-render.mjs'
import { prepareDesignContext } from '../../../pptx-nova/scripts/lib/design/context.mjs'
import {
  artworkReadback,
  regionArtwork,
} from '../../../pptx-nova/scripts/lib/create/region-artwork.mjs'

const temp = () => mkdtempSync(join(tmpdir(), 'design-study-'))
test('same facts support two proof directions and a reversible headline tied to notes', () => {
  const paired = directionPlan('operations', 'paired').plan
  const single = directionPlan('operations', 'single').plan
  assert.deepEqual(paired.evidence, single.evidence)
  assert.equal(single.content.slides[3].data.specimen.charts.length, 1)
  assert.equal(paired.content.slides[3].data.specimen.charts.length, 2)
  for (const [revision, expected] of [
    [false, '减少 4410 次'],
    [true, '增加 2100 次'],
  ]) {
    const plan = planRequestStory(operationsSource(revision), { showDelta: true })
    assert.ok(plan.content.slides[3].data.title.endsWith(expected))
    assert.ok(
      plan.patch.ops
        .find((o) => o.op === 'set-slide-notes' && o.slide === 3)
        .text.includes(expected),
    )
  }
})
test('comparison-first rebinds local connectors, coordinates and photo crops to the actual page', () => {
  for (const name of ['path', 'compare']) {
    const { content, lock } = directionPlan('route', name, true).plan
    const local = name === 'path' ? 1 : 2
    assert.match(content.slides[local].data.title, /谁来复核/)
    const links = buildRouteStudy(content, lock).patch.ops.filter((o) => o.op === 'add-connector')
    assert.equal(links.length, 2)
    for (const l of links) {
      assert.equal(l.slide, local)
      assert.ok(l.begin.shape.name.startsWith('S' + local + '_'))
    }
  }
  const task = read(new URL('../fixtures/design-roadmap/photo-route.json', import.meta.url))
  task.comparisonFirst = true
  task.photo = {
    id: 'subject',
    sha256: 'a'.repeat(64),
    credit: 'fixture',
    span: 0.5,
    anchor: [0.5, 0.5],
  }
  const { views } = planRouteStudy(task).lock.routeStudy
  assert.deepEqual(
    views.map((v) => v.picture?.crop.left),
    [undefined, 0, 0.25],
  )
})
test('an identical PPTX cannot transfer a trial judgment to final delivery', () => {
  const dir = temp(),
    args = { lock: join(dir, 'lock.json'), visualReview: join(dir, 'review.json') }
  const files = { candidate: 'final', canonicalManifest: 'manifest' }
  const lock = { designStudy: { stage: 'trial' } }
  assert.throws(() => verifyStudyReview(lock, args, files), /trial/)
  lock.designStudy.stage = 'final'
  writeJson(args.lock, lock)
  const review = {
    designReview: { studyLockSha256: fileIdentity(args.lock).sha256 },
    artifacts: { candidate: 'trial', manifest: 'manifest' },
  }
  writeJson(args.visualReview, review)
  assert.throws(() => verifyStudyReview(lock, args, files), /own lock/)
  review.artifacts.candidate = 'final'
  writeJson(args.visualReview, review)
  verifyStudyReview(lock, args, files)
  writeJson(args.lock, { ...lock, changed: true })
  assert.throws(() => verifyStudyReview(lock, args, files), /own lock/)
})
test(
  'live trials, feedback and fresh full rebuild reject evidence drift',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = temp()
    for (const topic of ['route', 'operations']) {
      const dir = join(root, topic),
        file = (k) => join(dir, k + '.json')
      const cmd = (mode) => ['tools/design-study.mjs', mode, topic, dir]
      runNode(cmd('trials'))
      const form = read(file('selection-template'))
      const winner = topic === 'route' ? 'path' : 'single'
      writeJson(file('choice'), { ...form, winner })
      assert.match(
        runNodeStatus([...cmd('revise'), file('choice')], 1).stderr,
        /Incomplete design feedback/,
      )
      writeJson(file('choice'), {
        ...form,
        winner,
        overview: 'sequence',
        reading: 'primary',
        detail: 'axis',
        tradeoff: 'density',
        change: 'caption',
        hypothesis: 'readability',
      })
      runNode([...cmd('revise'), file('choice')])
      writeJson(file('review'), {
        ...read(file('confirmation-template')),
        use: 'revision',
        observation: 'test only',
      })
      runNode([...cmd('rebuild'), file('review')])
      const { final, chosen } = read(file('decision'))
      assert.equal(final.pptx, chosen.pptx)
      assert.notEqual(final.lock, chosen.lock)
      const candidate = join(dir, 'final', winner)
      const png = join(candidate, 'visual-evidence/candidate/slide-1.png')
      writeFileSync(png, readFileSync(png).subarray(0, 10))
      assert.throws(() => evidence(candidate), /Visual checks|Changed page/)
    }
  },
)

test('preview reuse binds page position, theme, native objects and render context', () => {
  const { patch } = directionPlan('operations', 'paired').plan
  const slides = Array.from({ length: 6 }, (_, i) => ({ index: i }))
  const context = { date: '2026-12-26', binary: 'one', declared: 'Inter', source: 'fixed' }
  const a = pageKeys(context, patch, slides)
  const b = pageKeys(context, directionPlan('operations', 'single').plan.patch, slides)
  assert.deepEqual(
    a.flatMap((k, i) => (k === b[i] ? [] : [i + 1])),
    [4],
  )
  for (const key of Object.keys(context)) {
    const changed = pageKeys({ ...context, [key]: 'changed' }, patch, slides)
    assert.ok(a.every((k, i) => changed[i] !== k))
  }
  const edited = structuredClone(patch)
  edited.ops[0].colors.lt1 = 'FFFFFF'
  assert.ok(pageKeys(context, edited, slides).every((k, i) => k !== a[i]))
  slides[0].x = 100
  assert.notEqual(pageKeys(context, patch, slides)[0], a[0])
  edited.ops.push({ op: 'add-image', slide: 0 })
  assert.throws(() => pageKeys(context, edited, slides), /Unsupported preview/)
})

test(
  'scoped trials bind reused pages and force a new canonical rebuild',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = join(temp(), 'ops')
    const cmd = (mode, ...args) => ['tools/design-study.mjs', mode, 'operations', dir, ...args]
    const file = (k) => join(dir, k + '.json')
    runNode(cmd('explore'))
    const [paired, single] = read(file('trials'))
    assert.deepEqual(single.rendered, [4])
    assert.equal(single.pages[1], paired.pages[1])
    assert.throws(() => evidence(join(dir, 'trial', 'single')))
    const { selection, confirmation } = read(
      new URL('../fixtures/design-roadmap/design-observations.json', import.meta.url),
    ).topics.operations
    writeJson(file('choice'), { ...selection, study: read(file('selection-template')).study })
    runNode(cmd('revise', file('choice')))
    writeJson(file('confirm'), {
      ...confirmation,
      study: read(file('confirmation-template')).study,
    })
    runNode(cmd('rebuild', file('confirm')))
    const result = read(file('decision'))
    assert.equal(result.createCalls, 1)
    assert.equal(result.previewCalls, 3)
    assert.equal(result.renderedPages, 14)
    assert.equal(result.reusedPages, 10)
    assert.deepEqual(result.final.pages, result.chosen.pages)
    evidence(join(dir, 'final', 'paired'))
    writeFileSync(join(dir, 'trial', 'single', 'gallery', 'slide-2.png'), 'changed')
    assert.match(runNodeStatus(cmd('rebuild', file('confirm')), 1).stderr, /Changed preview page/)
  },
)

test('preview stops before apply or render when semantic evidence is unsafe', (t) => {
  const previous = process.env.XDOC_TEST_BIN
  t.after(() => {
    if (previous === undefined) delete process.env.XDOC_TEST_BIN
    else process.env.XDOC_TEST_BIN = previous
  })
  process.env.XDOC_TEST_BIN = process.execPath
  const { source, plan } = directionPlan('operations', 'paired')
  const ok = { status: 'success', semanticIssues: [], visualRisks: [] }
  const vision = { ...ok, summary: { bySeverity: { high: 0, medium: 0 } } }
  const summary = { passed: true, issueCount: 0, sourceRuleCount: 82, normalizedRuleCount: 81 }
  for (const [at, invalid, message] of [
    [0, { ...ok, semanticIssues: [{}] }, /Unsafe preview dry-run/],
    [1, { ...ok, visualRisks: [{ severity: 'medium' }] }, /Unsafe preview apply/],
    [3, vision, /vision blockers/],
    ...[{ passed: false }, { issueCount: 1 }, { sourceRuleCount: 81 }].map((delta) => [
      3,
      { ...vision, semanticSummary: { ...summary, ...delta } },
      /vision blockers/,
    ]),
  ]) {
    const reports = [ok, ok, { slides: plan.content.slides.map(() => ({})) }]
    reports[at] = invalid
    let calls = 0
    const runner = { xdoc: () => JSON.stringify(reports[calls++]) }
    assert.throws(
      () =>
        preview(
          'operations',
          'trial',
          'paired',
          false,
          join(temp(), 'candidate'),
          source,
          plan,
          null,
          runner,
        ),
      message,
    )
    assert.equal(calls, at + 1)
  }
})

test(
  'full and scoped trials reproduce the same native decks, slides and font metrics',
  { skip: process.env.DESIGN_REPLAY_LIVE !== '1' },
  () => {
    const root = temp()
    const { topics } = read(
      new URL('../fixtures/design-roadmap/design-observations.json', import.meta.url),
    )
    for (const [topic, data] of Object.entries(topics)) {
      const [full, scoped] = ['trials', 'explore'].map((mode) => {
        const dir = join(root, topic + '-' + mode)
        const file = (name) => join(dir, name + '.json')
        const run = (action, ...args) =>
          runNode(['tools/design-study.mjs', action, topic, dir, ...args])
        run(mode)
        for (const [action, field] of [
          ['revise', 'selection'],
          ['rebuild', 'confirmation'],
        ]) {
          writeJson(file(field + '-input'), {
            ...data[field],
            study: read(file(field + '-template')).study,
          })
          run(action, file(field + '-input'))
        }
        const decision = read(file('decision'))
        return {
          dir,
          rows: [...read(file('trials')), read(file('repair')).repair, decision.final],
          decision,
        }
      })
      assert.equal(full.rows[0].source, data.source)
      assert.equal(full.rows.length, scoped.rows.length)
      assert.ok(scoped.decision.renderedPages < full.decision.renderedPages)
      for (const [i, row] of full.rows.entries()) {
        const other = scoped.rows[i]
        for (const key of ['version', 'date', 'content', 'patch', 'pages', 'pptx'])
          assert.deepEqual(row[key], other[key], topic + ' ' + key)
        if (!other.preview) continue
        const dir = join(full.dir, row.folder, row.name)
        const manifest = read(join(dir, 'visual-evidence/manifest.json'))
        assert.deepEqual(
          other.metrics,
          row.pages.map((_, i) => fontMetrics(manifest, i + 1)),
        )
        assert.deepEqual(
          read(join(dir, 'design-inspect.json')).slides,
          read(join(scoped.dir, row.folder, row.name, 'inspect.json')).slides,
        )
      }
    }
  },
)

function loadStudy(width) {
  const slide = {
    type: 'photoTableSlide',
    layoutId: 'illustrated-table',
    data: {
      title: 'Load placement',
      label: '装配 / Assembly',
      body: 'Center the load on the platform.',
      rows: [
        { item: 'Part', start: 'Material', duration: 'Check' },
        { item: 'Platform', start: 'Steel', duration: 'Level' },
        { item: 'Load', start: 'Wood', duration: 'Centered' },
      ],
      artwork: [
        {
          id: 'platform',
          tone: 'ink',
          points: [
            [50, 750],
            [950, 750],
            [950, 950],
            [50, 950],
          ],
        },
        {
          id: 'load',
          tone: 'accent',
          label: 'Load',
          restsOn: 'platform',
          points: [
            [500 - width, 750],
            [500 - width, 100],
            [500 + width, 100],
            [500 + width, 750],
          ],
        },
      ],
    },
  }
  const content = { meta: { deckkit: 'editorial-photo' }, slides: [slide] }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'studio',
    canvas: { format: 'ppt169' },
    deckkit: { id: 'editorial-photo' },
    artDirection: { mode: 'read' },
    slides: [
      {
        slideType: slide.type,
        title: slide.data.title,
        rhythm: 'dense',
        layoutIntent: 'Locate the load then check the table',
      },
    ],
  }
  return { content, lock }
}

test('artwork selection verifies native contours and tables on the same page', () => {
  const { content } = loadStudy(100)
  const select = () =>
    prepareDesignContext({
      workflow: 'create',
      capability: { name: 'region-artwork', input: content, require: ['same-page-table'] },
    })
  const [candidate] = select().candidates
  assert.equal(candidate.id, 'editorial-photo')
  assert.equal(candidate.capability.pages[0].native.freeform, 2)
  assert.equal(candidate.capability.pages[0].native.table, 1)
  assert.equal(candidate.capability.features['same-page-table'], true)
  const table = content.slides[0]
  const { artwork } = table.data
  delete table.data.artwork
  table.layoutId = 'table'
  content.slides.unshift({
    type: 'photoStorySlide',
    layoutId: 'panoramic-band',
    data: {
      title: 'Load',
      label: 'Parts',
      body: 'Check position.',
      captions: ['Side view'],
      artwork,
    },
  })
  assert.throws(select, /same-page-table/)
})

test('a same-layout trial freezes labels, object identity, relationships, copy and table cells', () => {
  const a = loadStudy(80)
  const b = loadStudy(150)
  const compare = (other) => checkTrialPair(a.content, other.content, a.lock, other.lock)
  assert.deepEqual(compare(b), [{ slide: 1, objects: ['load'] }])
  assert.throws(
    () => checkTrialPair(a.content, b.content, a.lock, b.lock, 'consulting-dark'),
    /unregistered artwork trial/,
  )
  for (const mutate of [
    (s) => {
      s.data.artwork[1].label = 'Changed'
    },
    (s) => {
      s.data.artwork[1].id = 'replacement'
    },
    (s) => {
      delete s.data.artwork[1].restsOn
    },
    (s) => {
      s.layoutId = 'auto'
    },
    (s) => {
      s.data.rows[1].item = 'Other'
    },
    (s) => {
      s.data.title = 'New claim'
    },
    (s) => {
      s.data.artwork.reverse()
    },
  ]) {
    const other = structuredClone(b)
    mutate(other.content.slides[0])
    assert.throws(() => compare(other), /Hold content/)
  }
  b.lock.slides[0].layoutIntent = 'Different question'
  assert.throws(() => compare(b), /Hold content/)
})

function stackedStudy(front) {
  const study = loadStudy(100)
  const objects = study.content.slides[0].data.artwork
  objects.splice(front ? 2 : 1, 0, {
    id: 'rail',
    tone: 'sea',
    points: [
      [100, 410],
      [900, 410],
      [900, 520],
      [100, 520],
    ],
  })
  return study
}

test('a stacking trial moves intact objects and keeps supports behind the same subjects', () => {
  const a = stackedStudy(false)
  const b = stackedStudy(true)
  const compare = () => checkTrialPair(a.content, b.content, a.lock, b.lock)
  assert.deepEqual(compare(), [
    {
      slide: 1,
      objects: ['rail', 'load'],
      stacking: { a: ['platform', 'rail', 'load'], b: ['platform', 'load', 'rail'] },
    },
  ])
  const objects = b.content.slides[0].data.artwork
  objects[2].tone = 'ink'
  assert.throws(compare, /Hold content/)
  objects[2].tone = 'sea'
  objects[1].points[0][0] += 1
  assert.throws(compare, /Hold content/)
  objects[1].points[0][0] -= 1
  objects.reverse()
  assert.throws(compare, /supports behind/)
})

test('artwork readback checks the actual contour, native order and foot positions', () => {
  const { content } = stackedStudy(true)
  content.slides[0].data.artwork[1].points[1][1] = 0
  const artworkRegion = [1, 0, 10, 3]
  const plan = { layouts: [{ artworkRegion }] }
  const shapes = regionArtwork(content.slides[0].data.artwork, artworkRegion)
    .filter((o) => o.kind === 'contour')
    .map(({ name, frame, pathData }) => {
      const [xEmu, yEmu, wEmu, hEmu] = frame.map((v) => Math.round(v * 914400))
      return {
        name: 'S0_' + name,
        shapeType: 'freeform',
        freeform: { status: 'supported', path: pathData },
        bbox: { xEmu, yEmu, wEmu, hEmu },
      }
    })
  const ops = shapes.map(({ name }) => ({ op: 'add-freeform', slide: 0, name }))
  const check = (items, patch = { ops }) =>
    artworkReadback(content, plan, { slides: [{ shapes: items }] }, patch)
  const [page] = check(shapes)
  const renamed = structuredClone(shapes)
  renamed[1].name = '!!load'
  const patch = {
    ops: [
      ...ops,
      { op: 'set-shape', slide: 0, shape: { name: 'S0_Art_load' }, name: '!!first' },
      { op: 'set-shape', slide: 0, shape: { name: '!!first' }, name: '!!load' },
      { op: 'set-shape', slide: 1, shape: { name: '!!load' }, name: '!!other' },
    ],
  }
  assert.deepEqual(check(renamed, patch), [page])
  assert.throws(() => check(shapes, patch), /stacking order|count changed/)
  assert.throws(() => check([...renamed].reverse(), patch), /stacking order/)
  assert.throws(() => check([...renamed, renamed[1]], patch), /count changed/)
  const [foot] = page.contacts
  assert.equal(foot.id, 'load')
  assert.equal(foot.restsOn, 'platform')
  assert.equal(foot.bottomEmu, shapes[0].bbox.yEmu)
  assert.equal(foot.leftEmu, shapes[1].bbox.xEmu)
  assert.equal(foot.rightEmu, shapes[1].bbox.xEmu + shapes[1].bbox.wEmu)
  assert.throws(() => check(shapes.slice(1)), /count changed/)
  assert.throws(() => check([...shapes].reverse()), /stacking order/)
  const shifted = structuredClone(shapes)
  assert.equal(shifted[1].bbox.yEmu, 0)
  shifted[1].bbox.yEmu = null
  assert.throws(() => check(shifted), /contour moved/)
  shifted[1].bbox.yEmu = -500
  assert.throws(() => check(shifted), /contour moved/)
  shapes[1].freeform.path.commands[0].y -= 5
  assert.throws(() => check(shapes), /contour changed/)
})

test('Create follows artwork across a two-page Morph', { skip: !process.env.XDOC_TEST_BIN }, () => {
  const root = temp()
  const { content, lock } = loadStudy(80)
  const next = loadStudy(150)
  content.slides.push(...next.content.slides)
  lock.slides.push(...next.lock.slides)
  const choreography = {
    schemaVersion: 'pptx-patch/v1',
    ops: [
      ...[0, 1].map((slide) => ({
        op: 'set-shape',
        slide,
        shape: { name: 'S' + slide + '_Art_load' },
        name: '!!load',
      })),
      {
        op: 'set-slide-transition',
        slide: 1,
        kind: 'morph',
        morphMode: 'by-object',
        duration: 900,
      },
    ],
  }
  const args = [skillPath('scripts/cli/create/run.mjs'), '--deckkit', 'editorial-photo']
  for (const [key, value] of Object.entries({ content, lock, choreography })) {
    const path = join(root, key + '.json')
    writeJson(path, value)
    args.push('--' + key, path)
  }
  const dir = join(root, 'run')
  args.push('--run-dir', dir, '--output', join(root, 'result.pptx'), '--json')
  args.push('--xdoc-bin', process.env.XDOC_TEST_BIN, '--progress', 'off')
  assert.equal(JSON.parse(runNode(args).stdout).machineGatesPassed, true)
  const { slides } = read(join(dir, 'design-inspect.json'))
  assert.equal(slides[1].transition.kind, 'morph')
  for (const slide of slides)
    assert.equal(slide.shapes.filter((s) => s.name === '!!load').length, 1)
})

test(
  'native table trials render independently, reject stale selection and rebuild the winner',
  {
    skip: !process.env.XDOC_TEST_BIN,
  },
  () => {
    const root = temp()
    const pair = join(root, 'pair')
    const input = (id, { content, lock }) => {
      const folder = join(root, id)
      mkdirSync(folder)
      writeJson(join(folder, 'content.json'), content)
      writeJson(join(folder, 'deck_lock.json'), lock)
      return folder
    }
    const a = input('narrow', loadStudy(80))
    const b = input('wide', loadStudy(150))
    const build = (folder, target) => [
      skillPath('scripts/cli/create/run.mjs'),
      '--deckkit',
      'editorial-photo',
      '--content',
      join(folder, 'content.json'),
      '--lock',
      join(folder, 'deck_lock.json'),
      '--run-dir',
      join(root, target),
      '--output',
      join(root, 'output.pptx'),
      '--progress',
      'off',
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--json',
    ]
    const report = JSON.parse(runNode([...build(a, 'pair'), '--explore-with', b]).stdout)
    assert.deepEqual(report.rendered, { a: [1], b: [1] })
    assert.deepEqual(report.reused, [])
    assert.ok(report.artwork[0].changedPixels > 0)
    assert.match(readFileSync(report.gallery, 'utf8'), /viewBox/)
    const [contact] = report.artwork[0].contacts
    assert.deepEqual(contact.a.slice(2), contact.b.slice(2))
    assert.match(readFileSync(report.gallery, 'utf8'), /load on platform/)
    const winner = join(pair, 'b')
    assert.equal(existsSync(join(winner, 'create-binding.json')), false)
    const selected = ['--selected-trial', winner]
    const result = JSON.parse(runNode([...build(b, 'chosen'), ...selected]).stdout)
    assert.equal(result.status, 'needs-visual-review')
    assert.equal(result.machineGatesPassed, true)
    const first = read(join(pair, 'a', 'trial.json'))
    const second = read(join(winner, 'trial.json'))
    const altered = structuredClone(second)
    altered.artworkReadback[0].contacts[0].bottomEmu += 914400
    writeJson(join(winner, 'trial.json'), altered)
    const drift = runNodeStatus([...build(b, 'altered-contact'), ...selected], 1)
    assert.match(drift.stdout + drift.stderr, /rebuild changed artworkReadback/)
    writeJson(join(winner, 'trial.json'), second)
    const preview = join(winner, 'gallery', 'slide-1.png')
    const original = readFileSync(preview)
    writeFileSync(preview, readFileSync(join(pair, 'a', 'gallery', 'slide-1.png')))
    assert.throws(() => compareArtwork(pair, report.artwork, first, second), /preview drift/)
    const identical = { ...second, pages: first.pages }
    assert.throws(() => compareArtwork(pair, report.artwork, first, identical), /no visible change/)
    writeFileSync(preview, original)
    assert.throws(
      () => compareArtwork(pair, report.artwork, first, { ...second, patch: first.patch }),
      /patch drift/,
    )
    const stale = runNodeStatus([...build(a, 'stale'), ...selected], 1)
    assert.match(stale.stdout + stale.stderr, /rebuild changed/)
    writeFileSync(join(winner, 'gallery', 'slide-1.png'), 'stale')
    const changed = runNodeStatus([...build(b, 'changed'), ...selected], 1)
    assert.match(changed.stdout + changed.stderr, /rebuild drift/)
    const behind = input('behind', stackedStudy(false))
    const front = input('front', stackedStudy(true))
    const layers = JSON.parse(runNode([...build(behind, 'layers'), '--explore-with', front]).stdout)
    assert.deepEqual(layers.artwork[0].stacking.b, ['platform', 'load', 'rail'])
    assert.ok(layers.artwork[0].changedPixels > 0)
    assert.match(readFileSync(layers.gallery, 'utf8'), /Back to front/)
    // Preserve the per-object operations but move a contour over the table.
    const layerDir = join(root, 'layers')
    const before = read(join(layerDir, 'a', 'trial.json'))
    const after = read(join(layerDir, 'b', 'trial.json'))
    const patchPath = join(layerDir, 'b', 'patch.json')
    const patch = read(patchPath)
    const rail = (op) => (op.name ?? op.shape?.name) === 'S0_Art_rail'
    assert.ok(patch.ops.some(rail))
    patch.ops = [...patch.ops.filter((op) => !rail(op)), ...patch.ops.filter(rail)]
    writeJson(patchPath, patch)
    after.patch = fileIdentity(patchPath).sha256
    assert.throws(
      () => compareArtwork(layerDir, layers.artwork, before, after),
      /outside the declared artwork/,
    )
  },
)
