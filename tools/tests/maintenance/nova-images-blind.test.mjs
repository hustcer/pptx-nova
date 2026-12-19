import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { fixture, png, rasterAvailable } from '../helpers/image-inputs.mjs'
import { writeJson } from '../helpers/common.mjs'
import { protocolFor, validateAttempt } from '../../nova-images-blind.mjs'
import { checkEdit, inspectDeck } from '../../lib/nova-image-evidence.mjs'
import { weights, summarize, interval, retest } from '../../lib/nova-image-scoring.mjs'
import { hash, json } from '../../../pptx-nova/scripts/lib/images/common.mjs'

const cli = fileURLToPath(new URL('../../nova-images-blind.mjs', import.meta.url))
const control = {
  track: 'same-budget',
  seed: 31,
  fieldDate: '2026-12-19',
  maxCostUSD: 2,
  editCostUSD: 1,
  maxInterventions: 1,
  novaCommit: '1234567',
  masterCommit: '0123456',
  makerModel: 'maker-v1',
  imageModel: 'image-v1',
  fonts: 'fixture',
  environment: 'test',
  exportPolicy: 'test',
  rights: 'synthetic',
}
const attempt = {
  delivered: true,
  path: 'deck.pptx',
  anonymousPath: 'reviewed.pptx',
  requests: 4,
  costUSD: 1,
  seconds: 10,
  redraws: 1,
  adopted: 3,
  interventions: 0,
  notes: 'fixture',
}
function experiment() {
  const pairs = Array.from({ length: 30 }, (_, i) => {
    const side = () => ({
      initial: { ...attempt },
      edit: { ...attempt, requests: 1, adopted: 1, redraws: 0 },
      change: { passed: true, otherPages: [] },
    })
    return {
      id: String(i),
      topic: String(Math.floor(i / 3)),
      nova: side(),
      master: side(),
      A: i % 2 ? 'master' : 'nova',
    }
  })
  const pack = { protocol: { ...control }, pairs }
  const grade = (n) => ({
    scores: Object.fromEntries(Object.keys(weights).map((k) => [k, n])),
    editMatches: true,
    inspectedEditable: true,
    notes: 'synthetic',
  })
  const ballots = ['one', 'two', 'three'].map((reviewer) => ({
    reviewer,
    pack: hash(pack),
    pairs: pairs.map(({ id, A }) => ({
      id,
      A: grade(A === 'nova' ? 4 : 3),
      B: grade(A === 'master' ? 4 : 3),
    })),
  }))
  return { pack, ballots }
}
test('blind scoring unmasks each pair and bootstraps whole topics without losing ties or costs', () => {
  const { pack, ballots } = experiment()
  const result = summarize(pack, ballots)
  assert.equal(result.numericGate, true)
  assert.equal(result.overall.wins, 30)
  assert.deepEqual(result.interval95, [20, 20])
  assert.equal(result.metrics.master.initial.knownCostUSD, 30)
  assert.equal(result.metrics.nova.editSuccess, 30)
  assert.deepEqual(interval([1, 2, 3], 1), interval([1, 2, 3], 1))
  for (const b of ballots)
    b.pairs[0].A.scores = Object.fromEntries(Object.keys(weights).map((k) => [k, 3.1]))
  assert.equal(summarize(pack, ballots).overall.ties, 1)
  pack.pairs[1].nova.initial.costUSD = null
  assert.throws(() => summarize(pack, ballots), /stale/)
  for (const b of ballots) b.pack = hash(pack)
  assert.equal(summarize(pack, ballots).numericGate, false)
})
test('blind review rejects invalid reviewers, incomplete scores and missing edit inspection', () => {
  const { pack, ballots } = experiment()
  assert.throws(() => summarize(pack, ballots.slice(0, 2)), /three/)
  assert.throws(() => summarize(pack, [ballots[0], ...ballots]), /Duplicate/)
  const a = ballots[0].pairs[0].A
  a.scores.rhythm = 6
  assert.throws(() => summarize(pack, ballots), /score/)
  a.scores.rhythm = 3
  delete a.editMatches
  assert.throws(() => summarize(pack, ballots), /requested/)
})
test('dimensions, crop, changes outside the target and identical renders invalidate a local edit', () => {
  const page = (media, object = 'crop', png = media) => ({ png, objects: [{ media, object }] })
  const before = { pages: [page('one'), page('two')] }
  const compare = (changed, other = page('one')) =>
    checkEdit(before, { pages: [other, changed] }, 2)
  assert.ok(compare(page('three')).passed)
  assert.ok(!compare(page('three', 'moved')).passed)
  assert.ok(!compare(page('three', 'crop', 'two')).passed)
  assert.deepEqual(compare(page('three'), page('other')).otherPages, [1])
  assert.ok(!compare(page('two')).passed)
})
test(
  'real formal template isolates 30 cold pairs, retains failures and binds anonymous ballots',
  { skip: !rasterAvailable },
  (t) => {
    const f = fixture(t)
    const run = (cmd, ...args) =>
      execFileSync(process.execPath, [cli, cmd, ...args], {
        cwd: f.root,
        encoding: 'utf8',
        stdio: 'pipe',
      })
    writeJson(f.file('config.json'), control)
    run('freeze', '--config', 'config.json', '--out', 'suite')
    const protocol = json(f.file('suite/protocol.json'))
    const results = json(f.file('suite/results.json'))
    assert.equal(results.pairs.length, 30)
    assert.equal(readdirSync(f.file('suite/briefs')).length, 10)
    assert.equal(validateAttempt({ ...attempt, costUSD: 3 }, protocol, false).delivered, false)
    assert.equal(validateAttempt(attempt, protocol, true).delivered, false)
    assert.throws(
      () => protocolFor({ ...control, track: 'same-images', maxCostUSD: 0, editCostUSD: 0 }),
      /hashes/,
    )
    for (const pair of results.pairs)
      for (const s of ['nova', 'master'])
        pair[s] = {
          initial: { ...attempt, adopted: 0, delivered: false, path: null, failure: 'timeout' },
          edit: null,
        }
    // One delivered side exercises real rendering, warm editing and automatic non-delivery loss.
    for (const [name, color] of [
      ['initial', 1],
      ['revised', 2],
    ]) {
      writeFileSync(f.file(name + '.png'), png(160, 120, color))
      const ops = Array.from({ length: 5 }, () => ({ op: 'add-slide' }))
      for (const slide of [0, 2, 4])
        ops.push({
          op: 'add-image',
          slide,
          x: '1in',
          y: '1in',
          w: '4in',
          h: '3in',
          assetSource: { mimeType: 'image/png', path: (slide === 4 ? name : 'initial') + '.png' },
        })
      writeJson(f.file(name + '.json'), { schemaVersion: 'pptx-patch/v1', ops })
      execFileSync('xdoc', [
        'pptx',
        'apply',
        '--patch',
        f.file(name + '.json'),
        '--asset-root',
        f.root,
        '--no-sidecar',
        '--output',
        f.file(name + '.pptx'),
        '--json',
      ])
    }
    const complete = (name) => ({
      ...attempt,
      adopted: 1,
      requests: 1,
      redraws: 0,
      path: name + '.pptx',
      anonymousPath: name + '.pptx',
    })
    results.pairs[0].nova = { initial: complete('initial'), edit: complete('revised') }
    const pack = () =>
      run(
        'pack',
        '--protocol',
        'suite/protocol.json',
        '--results',
        'filled.json',
        '--out',
        'packet',
      )
    writeJson(f.file('filled.json'), { ...results, freeze: 'stale' })
    assert.throws(pack, /Changed protocol/)
    writeJson(f.file('filled.json'), results)
    pack()
    const form = json(f.file('packet/blind/ballot.json'))
    assert.doesNotMatch(JSON.stringify(form), /master|nova|timeout/)
    const vote = form.pairs[0].A ?? form.pairs[0].B
    Object.assign(vote, {
      inspectedEditable: true,
      editMatches: true,
      notes: '<img src=x onerror=alert(1)>',
      scores: Object.fromEntries(Object.keys(weights).map((k) => [k, 0])),
    })
    const args = ['--record', 'packet/private/record.json', '--out', 'scores']
    for (const reviewer of ['one', 'two', 'three']) {
      writeJson(f.file(reviewer), { ...form, reviewer })
      args.push('--ballot', reviewer)
    }
    assert.throws(
      () => run('score', ...args.slice(0, 3), 'packet/blind/leak', ...args.slice(4)),
      /outside/,
    )
    run('score', ...args)
    const html = readFileSync(f.file('scores/index.html'), 'utf8')
    assert.match(html, /&lt;img src=x/)
    assert.doesNotMatch(html, /<img src=x/)
    assert.match(html, /packet\/blind\/energy-1\/[AB]-initial\/slide-003.png/)
    assert.match(html, /packet\/blind\/energy-1\/[AB]-edit\/deck.pptx/)
    const report = json(f.file('scores/report.json'))
    assert.equal(report.overall.ties, 29)
    assert.equal(report.overall.wins, 1)
    assert.equal(report.metrics.nova.editSuccess, 1)
    assert.equal(report.metrics.nova.skippedEdits, 29)
    assert.equal(report.metrics.nova.initial.knownCostUSD, 30)
    assert.equal(report.numericGate, false)
    const alias = form.pairs[0].A ? 'A' : 'B'
    const copy = f.file('packet/blind/energy-1/' + alias + '-initial/deck.pptx')
    assert.deepEqual(readFileSync(copy), readFileSync(f.file('initial.pptx')))
    assert.throws(
      () =>
        run(
          'compare',
          '--nova',
          'initial.pptx',
          '--master',
          'revised.pptx',
          '--date',
          control.fieldDate,
          '--out',
          'changed',
        ),
      /Originals differ/,
    )
    const path = f.file('packet/blind/energy-1/index.html')
    writeFileSync(path, readFileSync(path, 'utf8') + 'changed')
    args[3] = 'second'
    assert.throws(() => run('score', ...args), /Changed review/)
  },
)
test('package inspection reads actual editable objects', () => {
  const file = fileURLToPath(
    new URL(
      '../../../pptx-nova/assets/examples/deckkits/editorial-photo/deck.pptx',
      import.meta.url,
    ),
  )
  const pages = inspectDeck(file)
  assert.equal(pages.length, 15)
  assert.ok(pages.some((p) => p.some((o) => o.kind === 'graphicFrame')))
})

test('edit success requires both a majority and object isolation even after scoring a winning deck', () => {
  const { pack, ballots } = experiment()
  pack.pairs[0].nova.change = { passed: false, otherPages: [2] }
  for (const b of ballots) b.pack = hash(pack)
  for (const b of ballots.slice(0, 2)) b.pairs[1].B.editMatches = false
  const r = summarize(pack, ballots)
  assert.equal(r.metrics.nova.editSuccess, 28)
  assert.equal(r.metrics.nova.changedOtherPages, 1)
  assert.equal(r.metrics.nova.dimensions.composition, 4)
  assert.equal(r.overall.wins, 30)
  pack.protocol.track = 'same-images'
  for (const b of ballots) b.pack = hash(pack)
  assert.equal(summarize(pack, ballots).numericGate, false)
})

test(
  'same-image protocol requires four distinct originals for every topic and forbids generation',
  { skip: !rasterAvailable },
  () => {
    const topics = protocolFor(control).topics
    const assets = Object.fromEntries(
      topics.map(([id]) => [id, [1, 2, 3, 4].map((n) => hash([id, n]))]),
    )
    const config = { ...control, track: 'same-images', maxCostUSD: 0, editCostUSD: 0, assets }
    const p = protocolFor(config)
    assert.equal(validateAttempt(attempt, p, false).delivered, false)
    assert.equal(
      validateAttempt({ ...attempt, costUSD: 0, requests: 0, adopted: 0, redraws: 0 }, p, false)
        .delivered,
      true,
    )
    assets.energy[3] = assets.energy[2]
    assert.throws(() => protocolFor(config), /authorized hashes/)
  },
)

function renderedExperiment() {
  const { pack, ballots } = experiment()
  Object.assign(pack.protocol, { track: 'same-images', seed: 8 })
  for (const pair of pack.pairs)
    for (const side of ['nova', 'master'])
      for (const stage of ['initial', 'edit']) {
        pair[side][stage].deck = { pages: [{ png: side + stage + pair.topic, objects: [] }] }
      }
  for (const b of ballots) b.pack = hash(pack)
  return { pack, ballots }
}
test('panel diagnosis separates ties, opposing votes and repeated visual pairs', () => {
  const { pack, ballots } = renderedExperiment()
  ballots[1].pairs[0].A.scores = ballots[1].pairs[0].B.scores
  const { A, B } = ballots[2].pairs[0]
  ;[A.scores, B.scores] = [B.scores, A.scores]
  const report = summarize(pack, ballots)
  assert.equal(report.panel.distinctPairs, 10)
  assert.equal(report.panel.unanimous, 29)
  assert.deepEqual(report.panel.opposed, ['0'])
  assert.deepEqual(report.rows[0].votes, ['win', 'tie', 'loss'])
  assert.equal(report.rows[0].result, 'tie')
  assert.equal(report.panel.reviewers[2].losses, 1)
  assert.equal(report.panel.contributions.composition, (4 * 29) / 30)
})

test('same-images retest subtracts control drift and refuses a changed comparison', () => {
  const a = renderedExperiment(),
    b = renderedExperiment()
  const run = () => retest(a.pack, a.ballots, b.pack, b.ballots)
  for (const row of b.ballots.flatMap((b) => b.pairs)) {
    const left = b.pack.pairs.find((p) => p.id === row.id).A === 'nova'
    row[left ? 'A' : 'B'].scores.composition = 5
    row[left ? 'B' : 'A'].scores.composition = 3.5
  }
  b.pack.protocol.novaCommit = '123456789'
  const bind = () => {
    for (const v of b.ballots) v.pack = hash(b.pack)
  }
  bind()
  const r = run()
  assert.equal(r.controlDrift, 2)
  assert.equal(r.novaChange, 4)
  assert.deepEqual(r.interval95, [2, 2])
  assert.equal(r.dimensions.composition, 2)
  assert.equal(r.difference, 2)
  assert.equal(r.topics.length, 10)
  b.pack.protocol.fonts = 'different'
  bind()
  assert.throws(run, /protocol/)
  b.pack.protocol.fonts = a.pack.protocol.fonts
  b.pack.pairs[3].master.edit.deck.pages[0].png = 'changed'
  bind()
  assert.throws(run, /control/)
})
