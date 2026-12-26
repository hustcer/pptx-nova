// Maintainer workflow. A comparison never authorizes publication.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { preview, verifyRebuild } from './lib/study-preview.mjs'
import { directions, directionPlan } from './lib/design-directions.mjs'
import { need, same, save, read, evidence, pagePath } from './lib/study-evidence.mjs'
const [mode, topic, path, decisionFile, prior] = process.argv.slice(2)
need(
  Object.hasOwn(directions, topic) &&
    path &&
    ['trials', 'explore', 'revise', 'rebuild', 'reuse'].includes(mode) &&
    Boolean(prior) === (mode === 'reuse'),
  'Usage: node tools/design-study.mjs trials|explore|revise|rebuild|reuse operations|route <study-dir> [decision.json] [prior-study-for-reuse]',
)
const root = resolveFilesystemPath(path)
const previous = prior ? resolveFilesystemPath(prior) : root
const names = Object.keys(directions[topic])
const choices = names.filter((n) => n !== 'baseline')
const file = (name) => join(root, name + '.json')
const get = (name) => read(join(previous, name + '.json'))
const write = (name, value) => save(file(name), value)
function stamp(folder, name, revision = false, fast = false, parent, runner) {
  const base = folder === 'final' ? root : previous
  const dir = join(base, folder, name)
  const { source, plan } = directionPlan(topic, name, revision)
  if (fast) {
    plan.lock.designStudy = { stage: folder, topic, name }
    return {
      ...preview(topic, folder, name, revision, dir, source, plan, parent, runner),
      intent: directions[topic][name],
    }
  }
  const input = read(join(base, folder, name + '.json'))
  same(input, source, 'Source changed')
  const lock = read(join(dir, 'deck_lock.json'))
  delete lock.output
  same(lock.designStudy, { stage: folder, topic, name }, 'Wrong study stage')
  delete lock.designStudy
  same(lock, plan.lock, 'Direction or source changed')
  same(read(join(dir, 'content.json')), plan.content, 'Layout changed')
  const record = read(join(dir, 'study.json'))
  same(record.version, read(join(dir, 'xdoc-capabilities.json')).xdoc.version, 'Runtime mismatch')
  const proof = evidence(dir)
  same(record.candidateHash, proof.pptx, 'Stale study')
  same(record.date, proof.date, 'Field date changed')
  return {
    folder,
    name,
    revision,
    source: hash(source),
    intent: directions[topic][name],
    version: record.version,
    elapsedMs: record.elapsedMs,
    phaseCalls: record.phaseCalls,
    ...proof,
  }
}
function render(folder, list, revision, parent) {
  const out = join(root, folder)
  mkdirSync(out)
  const runner = studyRunner(out)
  const results = []
  for (const name of list) {
    try {
      const fast = mode === 'explore' || Boolean(parent?.preview)
      if (!fast) {
        const { source, plan } = directionPlan(topic, name, revision)
        plan.lock.designStudy = { stage: folder, topic, name }
        runner.create(name, source, plan)
      }
      const row = stamp(folder, name, revision, fast, parent ?? results.at(-1), runner)
      results.push(row)
      console.log(name, row.elapsedMs, row.pptx)
    } catch (error) {
      save(join(out, name + '-failure.json'), { message: error.message })
      console.error(name, error.message)
    }
  }
  need(
    results.length === list.length,
    'Incomplete study. Inspect the failed direction before comparing.',
  )
  return results
}
function board(records, name) {
  const esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
  const png = (r, p) => (r.preview ? 'gallery/slide-' + p + '.png' : pagePath(p))
  const images = (r, p) =>
    '<a target="_blank" href="' +
    r.folder +
    '/' +
    r.name +
    '/' +
    png(r, p) +
    '"><img src="' +
    r.folder +
    '/' +
    r.name +
    '/' +
    png(r, p) +
    '" alt="第 ' +
    p +
    ' 页"></a>'
  const html =
    '<!doctype html><meta charset="utf-8"><title>选稿 · ' +
    topic +
    '</title><style>body{font:16px/1.6 system-ui;background:#182024;color:white;margin:3vw}main{display:grid;grid-template-columns:repeat(' +
    records.length +
    ',1fr);gap:2vw}img{display:block;width:100%;margin-bottom:12px}h2{color:#9ad6bf}small{color:#bcc9cd}section{min-width:0}summary{cursor:pointer}</style><h1>整稿与关键页 · ' +
    topic +
    '</h1><p>先看整组节奏，再打开原图核对图例、端点与限定语。判断无一成立时记录缺口。</p><main>' +
    records
      .map((r) => {
        const { focus, anchor, action, risk } = r.intent
        return (
          '<section><h2>' +
          r.name +
          (r.revision ? ' · 修订' : '') +
          '</h2>' +
          (r.preview
            ? '仅供选稿 · 本次渲染第 ' + r.rendered.join('、') + ' 页，其余复用<br>'
            : '') +
          anchor +
          ' · ' +
          action +
          '<br><small>风险　' +
          risk +
          '</small>' +
          images(r, focus) +
          '<details><summary>字体与生成耗时 · ' +
          r.elapsedMs +
          ' ms</summary>' +
          esc(JSON.stringify(r.declared)) +
          '<br>' +
          r.fonts.map(esc).join('<br>') +
          '</details><hr>' +
          r.pages.map((_, i) => images(r, i + 1)).join('') +
          '</section>'
        )
      })
      .join('') +
    '</main>'
  writeFileSync(join(root, name + '.html'), html, { flag: 'wx' })
}
function consistent(rows) {
  for (const row of rows)
    for (const key of ['version', 'date', 'source', 'declared'])
      same(row[key], rows[0][key], 'Mixed conditions: ' + key)
}
function trials() {
  mkdirSync(root)
  const rows = render('trial', names, false)
  consistent(rows)
  need(new Set(rows.map((r) => r.pptx)).size === rows.length, 'Duplicate directions')
  write('trials', rows)
  board(rows, 'compare')
  write('selection-template', {
    study: hash(rows),
    winner: null,
    overview: '',
    reading: '',
    detail: '',
    tradeoff: '',
    hypothesis: '',
    change: '',
    gap: '',
  })
}
function decide() {
  const rows = get('trials')
  const fast = rows[0].preview === true
  const verified = []
  for (const n of names) verified.push(stamp('trial', n, false, fast, verified.at(-1)))
  same(rows, verified, 'Changed trial evidence')
  const decision = read(resolveFilesystemPath(decisionFile))
  const nonempty = (k) => typeof decision[k] === 'string' && decision[k].trim().length > 0
  if (mode === 'revise') {
    same(decision.study, hash(rows), 'Selection belongs to another study')
    if (decision.winner === null) {
      need(nonempty('gap'), 'Explain why neither direction works')
      return write('selection', decision)
    }
    need(
      choices.includes(decision.winner) &&
        ['overview', 'reading', 'detail', 'tradeoff', 'hypothesis', 'change'].every(nonempty),
      'Incomplete design feedback',
    )
    const [repair] = render(
      'revision',
      [decision.winner],
      true,
      rows.find((r) => r.name === decision.winner),
    )
    consistent([...rows, repair])
    const prior = rows.find((r) => r.name === repair.name)
    const changed = repair.pages.flatMap((p, i) => (p === prior.pages[i] ? [] : [i + 1]))
    same(
      changed,
      [topic === 'operations' ? 4 : repair.name === 'compare' ? 3 : 2],
      'Unexpected revision scope',
    )
    write('selection', decision)
    write('repair', { repair, changed })
    board([prior, repair], 'feedback')
    write('confirmation-template', {
      study: hash({ decision, repair }),
      use: null,
      observation: '',
    })
    return
  }
  const selection = get('selection')
  need(!existsSync(join(previous, 'rejected.json')), 'Rejected study needs a fresh comparison')
  need(
    choices.includes(selection.winner) && selection.study === hash(rows),
    'No selected direction',
  )
  const { repair } = get('repair')
  same(
    repair,
    stamp(
      'revision',
      selection.winner,
      true,
      fast,
      rows.find((r) => r.name === selection.winner),
    ),
    'Changed revision evidence',
  )
  same(
    decision.study,
    hash({ decision: selection, repair }),
    'Confirmation belongs to another study',
  )
  need(
    nonempty('observation') && ['original', 'revision', 'neither'].includes(decision.use),
    'Record the observed result',
  )
  if (prior) mkdirSync(root)
  if (decision.use === 'neither') return write('rejected', decision)
  const revised = decision.use === 'revision'
  const chosen = revised ? repair : rows.find((r) => r.name === selection.winner)
  const [final] = render('final', [selection.winner], revised)
  consistent([...rows, repair, final])
  for (const k of ['content', 'patch', 'pages', 'pptx'])
    same(final[k], chosen[k], 'Rebuild drift: ' + k)
  verifyRebuild(join(root, 'final', final.name), chosen, previous)
  const all = prior ? [final] : [...rows, repair, final]
  write('decision', {
    selection,
    confirmation: decision,
    chosen,
    final,
    requiresNewReview: true,
    reused: prior ? rows.length + 1 : 0,
    createCalls: all.filter((r) => !r.preview).length,
    previewCalls: all.filter((r) => r.preview).length,
    renderedPages: all.reduce((s, r) => s + (r.rendered ?? r.pages).length, 0),
    reusedPages: all.reduce((s, r) => s + r.pages.length - (r.rendered ?? r.pages).length, 0),
    elapsedMs: all.reduce((s, r) => s + r.elapsedMs, 0),
  })
}
if (mode === 'trials' || mode === 'explore') trials()
else decide()
