// Repository-only paired benchmark. Never invokes an image service.
import { execFileSync } from 'node:child_process'
import { randomInt } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  ensure,
  hash,
  json,
  required,
  save,
  digest,
  regular,
} from '../pptx-nova/scripts/lib/images/common.mjs'
import { weights, sides, summarize, retest } from './lib/nova-image-scoring.mjs'
import { coordinatorReport, reviewRoot } from './lib/nova-image-report.mjs'
import { renderDeck, checkEdit } from './lib/nova-image-evidence.mjs'

const topics = json(fileURLToPath(new URL('./fixtures/nova-images/formal.json', import.meta.url)))
const runs = topics.flatMap(([topic]) => [1, 2, 3].map((n) => ({ topic, id: topic + '-' + n })))
const mkdir = (path) => {
  mkdirSync(path, { mode: 0o700 })
  return path
}
const runtime = () => execFileSync('xdoc', ['--version'], { encoding: 'utf8' }).trim()
const integer = (n) => Number.isSafeInteger(n) && n >= 0
const money = (n) => Number.isFinite(n) && n >= 0
const imagePages = [1, 3, 5]

export function protocolFor(config) {
  const { track, seed, fieldDate, maxCostUSD, editCostUSD } = config
  ensure(['same-budget', 'same-images'].includes(track), 'Choose same-budget or same-images')
  for (const k of [
    'novaCommit',
    'masterCommit',
    'makerModel',
    'imageModel',
    'fonts',
    'environment',
    'exportPolicy',
    'rights',
  ])
    required(config[k], k)
  for (const k of ['novaCommit', 'masterCommit'])
    ensure(/^[a-f0-9]{7,40}$/.test(config[k]), 'Expected pinned commits')
  ensure(
    integer(seed) &&
      seed <= 0xffffffff &&
      /^\d{4}-\d\d-\d\d$/.test(fieldDate) &&
      new Date(fieldDate).toISOString().slice(0, 10) === fieldDate,
    'Invalid seed or field date',
  )
  ensure(
    money(maxCostUSD) && money(editCostUSD) && integer(config.maxInterventions),
    'Invalid limits',
  )
  if (track === 'same-images') {
    ensure(maxCostUSD === 0 && editCostUSD === 0, 'Originals only')
    for (const [id] of topics) {
      const files = config.assets?.[id]
      ensure(
        Array.isArray(files) &&
          files.length === 4 &&
          new Set(files).size === 4 &&
          files.every((f) => typeof f === 'string' && /^[a-f0-9]{64}$/.test(f)),
        'Expected four authorized hashes for ' + id,
      )
    }
  } else
    ensure(
      config.assets === undefined && maxCostUSD > 0 && editCostUSD > 0,
      'Use explicit cost ceilings without original assets',
    )
  return {
    ...config,
    schema: 'nova-images-blind/v1',
    weights,
    topics,
    runs,
    requests: track === 'same-images' ? [0, 0] : [4, 1],
    rules: {
      imagePages,
      coldCache: true,
      editPage: 5,
      editCache: 'warm',
      tiesWithin: 2,
      reviewers: 3,
      minimumWins: 21,
      minimumMargin: 10,
      minimumTopics: 7,
    },
    xdoc: runtime(),
  }
}

function freeze(config, out) {
  const protocol = protocolFor(config)
  const dir = mkdir(out),
    briefs = mkdir(join(dir, 'briefs')),
    edits = mkdir(join(dir, 'edits'))
  save(dir, 'protocol.json', protocol)
  for (const [id, title, claim, limit, cover, detail, closing, revision] of topics) {
    save(briefs, id + '.json', {
      title,
      claim,
      limit,
      slides: [title, claim, detail, limit, title],
      requiredPictures: { 1: cover, 3: detail, 5: closing },
      originals: protocol.assets?.[id]?.slice(0, 3),
      instructions:
        'Use five 16:9 slides. Keep the supplied copy editable. Use exactly one independent picture on each indicated slide. No other pictures, stock search, fabricated evidence or logos. Use only the supplied originals on the same-images track.',
      track: protocol.track,
      maxRequests: protocol.requests[0],
      maxCostUSD: protocol.maxCostUSD,
      maxInterventions: protocol.maxInterventions,
    })
    save(edits, id + '.json', {
      slide: 5,
      revision,
      original: protocol.assets?.[id]?.[3],
      instruction:
        'Replace only this picture. Keep its crop and geometry, all text and every other object unchanged.',
      maxRequests: protocol.requests[1],
      maxCostUSD: protocol.editCostUSD,
    })
  }
  const stage = () => ({
    delivered: null,
    path: null,
    anonymousPath: null,
    failure: null,
    requests: null,
    costUSD: null,
    seconds: null,
    redraws: null,
    adopted: null,
    interventions: null,
    notes: '',
  })
  const side = () => ({ initial: stage(), edit: stage() })
  save(dir, 'results.json', {
    freeze: hash(protocol),
    pairs: runs.map(({ id }) => ({ id, nova: side(), master: side() })),
  })
  return { freeze: hash(protocol), pairs: runs.length }
}

export function validateAttempt(stage, p, edit) {
  ensure(
    typeof stage.delivered === 'boolean' &&
      [stage.requests, stage.redraws, stage.interventions, stage.adopted].every(integer) &&
      money(stage.seconds) &&
      (stage.costUSD === null || money(stage.costUSD)),
    'Incomplete attempt',
  )
  required(stage.notes, 'Evidence or failure log')
  const cap = edit ? p.editCostUSD : p.maxCostUSD
  const over =
    stage.requests > p.requests[Number(edit)] ||
    stage.interventions > p.maxInterventions ||
    stage.costUSD > cap
  ensure(
    stage.redraws <= stage.requests &&
      stage.adopted <= stage.requests &&
      (stage.delivered || !stage.adopted),
    'Inconsistent request counts',
  )
  if (!stage.delivered) required(stage.failure, 'Failure reason')
  else {
    required(stage.path, 'Deck path')
    required(stage.anonymousPath, 'Metadata-reviewed anonymous copy')
  }
  return over
    ? { ...stage, delivered: false, failure: 'Exceeded frozen limits', adopted: 0 }
    : stage
}
const pictures = (page) => page.objects.flatMap((o) => (o.media ? [o.media] : []))
function inspectAttempt(stage, p, topic, edit, dir) {
  const result = validateAttempt(stage, p, edit)
  if (!result.delivered) return result
  const deck = renderDeck(result.path, dir, p.fieldDate)
  const hashes = deck.pages.flatMap(pictures)
  const expected = p.assets?.[topic]?.slice(0, 3)
  if (edit && expected) expected[2] = p.assets[topic][3]
  const adoptionMatches =
    p.track === 'same-images' ||
    (edit ? result.adopted <= 1 : result.adopted === new Set(hashes).size)
  const valid =
    deck.pages.length === 5 &&
    deck.pages.every((page, i) => pictures(page).length === Number(imagePages.includes(i + 1)))
  const reason = !adoptionMatches
    ? 'Adoption count does not match embedded media'
    : !valid
      ? 'Wrong slide or picture count'
      : p.track === 'same-images' && hash(hashes) !== hash(expected)
        ? 'Wrong originals'
        : null
  if (reason) return { ...result, deck, delivered: false, adopted: 0, failure: reason }
  // The coordinator screens metadata and visible identifiers before naming this file.
  const clean = readFileSync(regular(stage.anonymousPath))
  const anonymousHash = digest(clean)
  if (anonymousHash !== deck.sha256) {
    const anonymous = renderDeck(stage.anonymousPath, dir + '-anonymous', p.fieldDate)
    ensure(
      anonymousHash === anonymous.sha256 && hash(anonymous.pages) === hash(deck.pages),
      'Editable copy changes the reviewed slides',
    )
  }
  writeFileSync(join(dir, 'anonymous.pptx'), clean, { flag: 'wx', mode: 0o600 })
  return { ...result, deck, anonymousHash }
}

// The raw source and mapping stay outside the review directory.
function display(dir, privateDir, label, attempt) {
  const deck = attempt?.delivered ? attempt.deck : null
  if (!deck) return '<p>Unavailable</p>'
  const dest = mkdir(join(dir, label))
  const links = deck.pages.map((page, i) => {
    const file = 'slide-' + String(i + 1).padStart(3, '0') + '.png'
    const png = readFileSync(join(privateDir, 'shots', file))
    ensure(digest(png) === page.png, 'Changed page render')
    writeFileSync(join(dest, file), png, { flag: 'wx', mode: 0o600 })
    const src = label + '/' + file
    return '<a href="' + src + '"><img alt="Slide ' + (i + 1) + '" src="' + src + '"></a>'
  })
  if (attempt.anonymousHash) {
    const copy = join(privateDir, 'anonymous.pptx')
    ensure(digest(readFileSync(copy)) === attempt.anonymousHash, 'Changed editable copy')
    copyFileSync(copy, join(dest, 'deck.pptx'))
    links.unshift('<p><a href="' + label + '/deck.pptx">Check editable objects</a></p>')
  }
  return links.join('')
}
function present(out, pair) {
  const dir = mkdir(join(out, 'blind', pair.id))
  const labels = ['A', 'B']
  const ballot = { id: pair.id }
  const panels = labels.map((label) => {
    const side = label === 'A' ? pair.A : sides.find((s) => s !== pair.A)
    const { initial, edit } = pair[side]
    ballot[label] = initial.delivered
      ? {
          scores: Object.fromEntries(Object.keys(weights).map((k) => [k, null])),
          inspectedEditable: false,
          notes: '',
          ...(edit?.delivered ? { editMatches: null } : {}),
        }
      : null
    const show = (attempt, tag) =>
      display(dir, join(out, 'private', pair.id, side + '-' + tag), label + '-' + tag, attempt)
    return (
      '<section><h2>' +
      label +
      '</h2>' +
      show(initial, 'initial') +
      (edit ? '<h3>Revision</h3>' + show(edit, 'edit') : '') +
      '</section>'
    )
  })
  const brief = topics.find(([id]) => id === pair.topic)
  const text = brief
    ? '<p>' + brief.slice(1, 7).join(' · ') + '</p><p>Slide 5 revision · ' + brief[7] + '</p>'
    : ''
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Paired review</title><style>body{font:16px system-ui;margin:2vw}main{display:grid;grid-template-columns:1fr 1fr;gap:2vw}img{width:100%}</style>' +
      text +
      '<main>' +
      panels.join('') +
      '</main>',
    { flag: 'wx' },
  )
  return ballot
}
function directories(out) {
  mkdir(out)
  mkdir(join(out, 'private'))
  mkdir(join(out, 'blind'))
}
function reviewFiles(out) {
  const root = join(out, 'blind')
  const files = Object.create(null)
  function visit(dir) {
    for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
      const file = join(dir, entry.name)
      if (entry.isDirectory()) visit(file)
      else if (file !== 'ballot.json') files[file] = digest(readFileSync(regular(join(root, file))))
    }
  }
  visit('')
  return files
}
function pack(protocol, results, out) {
  ensure(
    hash(protocolFor(protocol)) === hash(protocol) &&
      results.freeze === hash(protocol) &&
      results.pairs.length === runs.length,
    'Changed protocol, runtime or sample count',
  )
  directories(out)
  const pairs = [],
    forms = []
  for (const [i, { topic, id }] of runs.entries()) {
    const row = results.pairs[i]
    ensure(row.id === id, 'Missing, reordered or duplicate run')
    const dir = mkdir(join(out, 'private', id))
    const pair = { topic, id, A: sides[randomInt(2)] }
    for (const side of sides) {
      const raw = row[side]
      const initial = inspectAttempt(
        raw.initial,
        protocol,
        topic,
        false,
        join(dir, side + '-initial'),
      )
      ensure(
        raw.initial.delivered || raw.edit === null,
        'Remove unattempted edit after non-delivery',
      )
      let edit =
        raw.edit === null
          ? null
          : inspectAttempt(raw.edit, protocol, topic, true, join(dir, side + '-edit'))
      if (!initial.delivered && edit?.delivered)
        edit = { ...edit, delivered: false, adopted: 0, failure: 'Invalid original delivery' }
      ensure(!initial.delivered || edit, 'Record the edit, including failed attempts')
      const change =
        initial.delivered && edit?.delivered ? checkEdit(initial.deck, edit.deck, 5) : null
      pair[side] = { initial, edit, change }
    }
    pairs.push(pair)
    forms.push(present(out, pair))
  }
  const index = pairs
    .map((p) => '<li><a href="' + p.id + '/index.html">' + p.id + '</a></li>')
    .join('')
  writeFileSync(
    join(out, 'blind', 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Independent review</title><h1>Independent review</h1><p>Review each full slide and the editable file. Score 0 (unusable), 3 (deliverable) to 5 (excellent). Judge the edit separately.</p><ol>' +
      index +
      '</ol>',
    { flag: 'wx' },
  )
  const record = { protocol, pairs, files: reviewFiles(out) }
  save(join(out, 'private'), 'record.json', record)
  save(join(out, 'blind'), 'ballot.json', { pack: hash(record), reviewer: '', pairs: forms })
  return { pairs: pairs.length, pack: hash(record) }
}
function compare(a, out) {
  directories(out)
  const dir = mkdir(join(out, 'private', 'sample'))
  const pair = { id: 'sample', A: sides[randomInt(2)] }
  for (const side of sides) {
    const deck = renderDeck(
      required(a[side], side),
      join(dir, side + '-initial'),
      required(a.date, '--date'),
    )
    pair[side] = { initial: { delivered: true, deck } }
  }
  const inventory = (s) => pair[s].initial.deck.pages.map((page) => pictures(page).sort())
  ensure(
    hash(inventory('nova')) === hash(inventory('master')) && inventory('nova').flat().length,
    'Originals differ by slide',
  )
  save(dir, 'mapping.json', pair)
  present(out, pair)
  return {
    developmentOnly: true,
    pages: inventory('nova').length,
    pictures: inventory('nova').flat().length,
  }
}

function reviewed(path, files) {
  const record = json(regular(path))
  ensure(
    hash(protocolFor(record.protocol)) === hash(record.protocol) &&
      hash(record.pairs.map(({ id, topic }) => ({ id, topic }))) === hash(runs),
    'Changed experiment or runtime',
  )
  ensure(
    hash(reviewFiles(dirname(dirname(resolve(path))))) === hash(record.files),
    'Changed review materials',
  )
  return [record, (files ?? []).map((file) => json(regular(file)))]
}

function main() {
  const {
    values: a,
    positionals: [action],
  } = parseArgs({
    allowPositionals: true,
    options: {
      ...Object.fromEntries(
        'config protocol results out record nova master date baseline-record'
          .split(' ')
          .map((k) => [k, { type: 'string' }]),
      ),
      ballot: { type: 'string', multiple: true },
      'baseline-ballot': { type: 'string', multiple: true },
    },
  })
  const out = resolve(required(a.out, '--out'))
  if (action === 'freeze') return freeze(json(a.config), out)
  if (action === 'pack') return pack(json(a.protocol), json(a.results), out)
  if (action === 'compare') return compare(a, out)
  ensure(action === 'score', 'Choose freeze, pack, compare or score')
  const [record, ballots] = reviewed(a.record, a.ballot)
  const report = summarize(record, ballots)
  const root = reviewRoot(a.record, out)
  let baseline
  if (a['baseline-record'] !== undefined || a['baseline-ballot']) {
    const [base, prior] = reviewed(
      required(a['baseline-record'], '--baseline-record'),
      a['baseline-ballot'],
    )
    baseline = { pack: base, root: reviewRoot(a['baseline-record'], out) }
    report.retest = retest(base, prior, record, ballots)
  }
  mkdir(out)
  save(out, 'report.json', { ...report, record: hash(record), ballots: ballots.map(hash) })
  writeFileSync(join(out, 'index.html'), coordinatorReport(report, record, root, baseline), {
    flag: 'wx',
    mode: 0o600,
  })
  return report.overall
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(JSON.stringify(main()))
