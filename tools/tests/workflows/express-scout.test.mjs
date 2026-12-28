import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, existsSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'
import {
  discoverRelation,
  scoutRelation,
} from '../../../pptx-nova/scripts/lib/create/express-scout.mjs'
import { renderDiagramTrial } from '../../../pptx-nova/scripts/lib/create/express-trial.mjs'
import { fitCapability } from '../../../pptx-nova/scripts/lib/deckkits/capability-fit.mjs'

const entry = fileURLToPath(
  new URL('../../../pptx-nova/scripts/cli/create/express.mjs', import.meta.url),
)
const cli = (...args) =>
  spawnSync(process.execPath, [entry, 'scout', ...args], { encoding: 'utf8' })
const directory = () => join(mkdtempSync(join(tmpdir(), 'nova-scout-')), 'trial')
const handoff = {
  brief: '交接时，收件地址不符怎么办？',
  trace: '抵达→核对→相符交付',
  branch: '核对→地址不符→暂留→通知发件人',
}

test('Discovery uses only supplied labels and leaves incomplete claims for the author', () => {
  for (const [brief, steps] of [
    ['从入口经过滤网到水池。', ['入口', '滤网', '水池']],
    ['From intake via review to dispatch.', ['intake', 'review', 'dispatch']],
    ['Explain: source -> relay → sink', ['source', 'relay', 'sink']],
    ['解释：甲→乙→丙，做十页。', ['甲', '乙', '丙']],
    ['请求→处理→响应', ['请求', '处理', '响应']],
    ['Intake → review → dispatch. Use ten slides.', ['Intake', 'review', 'dispatch']],
  ]) {
    const task = discoverRelation({ brief })
    assert.equal(task.status, 'candidate')
    assert.deepEqual(task.diagram, { kind: 'process', steps })
  }
  for (const [brief, relation] of [
    ['解释机械传动原理', 'transfer'],
    ['A two-way conversation', 'exchange'],
    ['回复后若验证失败则退回', 'exception'],
    ['How a motor works', 'transfer'],
  ]) {
    const task = discoverRelation({ brief })
    assert.equal(task.relation, relation)
    assert.equal(task.status, 'needs-labels')
    assert.equal(task.diagram, undefined)
  }
  assert.equal(discoverRelation({ ...handoff, branch: undefined }).status, 'needs-labels')
  const turns = discoverRelation({ brief: '双向交流', trace: '甲发出邀请→乙回复时间→甲确认' })
  assert.equal(turns.relation, 'exchange')
  assert.match(turns.compare, /both senders/)
})

test('An arrow embedded in a request needs clean labels before fitting a diagram', () => {
  for (const brief of ['请用甲→乙→丙解释交接，做十页。', 'Show A -> B -> C in ten slides.']) {
    assert.equal(discoverRelation({ brief }).status, 'needs-labels')
    const task = discoverRelation({ brief, trace: 'A→B→C' })
    assert.deepEqual(task.diagram.steps, ['A', 'B', 'C'])
  }
})

test('Implicit roles raise questions without assigning an owner or fabricating an exception', () => {
  const role = discoverRelation({ brief: '介绍接待员一天的工作' })
  assert.equal(role.status, 'needs-labels')
  assert.equal(role.relation, undefined)
  assert.equal(role.diagram, undefined)
  const remote = discoverRelation({ brief: '如何在屏幕上看见家人并跟家人说话？' })
  assert.equal(remote.relation, 'exchange')
  assert.equal(remote.status, 'needs-labels')
  const both = discoverRelation({ ...handoff, brief: '交接时如何回复对方' })
  assert.equal(both.relation, 'exception')
  assert.match(both.compare, /next owner/)
  assert.match(both.compare, /both senders/)
})

test('Direct evidence and unresolved tasks do not create files or call a renderer', () => {
  const dir = directory()
  for (const brief of [
    '介绍海岸的颜色',
    '销售额从 33 增长到 48 万元',
    '10→15→20',
    '10.5% → 15% → 20%.',
    '甲→乙',
    '仅用照片，展示甲→乙→丙',
    'Tables only: A -> B -> C',
  ]) {
    const result = scoutRelation({ brief, dir, xdocBin: 'missing-xdoc' })
    assert.equal(result.status, 'skip', brief)
    assert.equal(result.rendered, false)
    assert.equal(result.deliveryReady, false)
  }
  assert.equal(scoutRelation({ brief: '交接时如何处理例外', dir }).status, 'needs-labels')
  assert.ok(!existsSync(dir))
})

test('Branch uses the exact fork, highlights the condition and never rejoins delivery', () => {
  const result = scoutRelation(handoff)
  assert.equal(result.status, 'fit')
  assert.equal(result.rendered, false)
  assert.deepEqual(result.diagram.branches, [
    { from: '核对', steps: ['地址不符', '暂留', '通知发件人'] },
  ])
  assert.deepEqual(result.diagram.emphasis, ['地址不符'])
  assert.ok(result.fits.length > 3)
  assert.ok(result.fits.some((f) => f.id === 'editorial-photo' && f.type === 'photoStorySlide'))
  assert.ok(result.fits.every((f) => f.type && f.layoutId))
  assert.ok(result.fits.every((f) => f.supportedSlideTypes.includes(f.type)))
  const catalog = JSON.parse(
    readFileSync(new URL('../../../pptx-nova/assets/deckkits/catalog.json', import.meta.url)),
  )
  for (const fit of result.fits) {
    const kit = catalog.entries.find((entry) => entry.id === fit.id)
    assert.deepEqual(fit.bestFor, kit.bestFor)
    assert.deepEqual(fit.supportedSlideTypes, kit.supportedSlideTypes)
  }
  for (const branch of ['错别字→异常', '相符交付→退回', '核对→A→B→C→D', '核对→']) {
    assert.throws(() => discoverRelation({ ...handoff, branch }))
  }
  assert.throws(() => discoverRelation({ ...handoff, trace: '核对→核对→交付' }))
  assert.throws(() => discoverRelation({ ...handoff, trace: undefined }))
  assert.throws(() => discoverRelation({ brief: '流程', trace: '1a→b→c→d→e→f→g' }))
})

test('Pinned host or capacity failure cannot silently select another kit or truncate a step', () => {
  const dir = directory()
  const fixed = scoutRelation({ ...handoff, deckkit: 'teal-journal' })
  assert.deepEqual(
    fixed.fits.map((f) => f.id),
    ['teal-journal'],
  )
  const failed = scoutRelation({ ...handoff, deckkit: 'swiss-grid', dir })
  assert.equal(failed.status, 'no-fit')
  assert.deepEqual(failed.fits, [])
  assert.equal(failed.rejected[0].id, 'swiss-grid')
  const step = '字'.repeat(100)
  const full = scoutRelation({ brief: '演示传递', trace: '入口→' + step + '→终点', dir })
  assert.equal(full.status, 'no-fit')
  assert.equal(full.diagram.steps[1], step)
  assert.ok(!existsSync(dir))
  assert.throws(() => scoutRelation({ ...handoff, deckkit: '../invalid' }), /registered/)
})

test('CLI allows in-memory discovery, rejects invalid input and protects an existing run', () => {
  const fit = cli('--brief', 'From start via inspection to finish')
  assert.equal(fit.status, 0, fit.stderr)
  assert.equal(JSON.parse(fit.stdout).status, 'fit')
  assert.notEqual(cli('--trace', 'A→B→C').status, 0)
  const existing = mkdtempSync(join(tmpdir(), 'nova-taken-'))
  assert.notEqual(cli('--brief', 'A→B→C', '--dir', existing).status, 0)
  assert.deepEqual(readdirSync(existing), [])
})

test('An expired selection budget cannot start another render or accept a whole draft', () => {
  const { diagram } = discoverRelation(handoff)
  const slide = {
    pageId: 'one',
    title: '寄件',
    label: '核对',
    body: '检查地址',
    source: '示例',
    diagram,
  }
  const { plan } = fitCapability('teal-journal', 'native-diagram', { slides: [slide] })
  const dir = mkdtempSync(join(tmpdir(), 'nova-expired-'))
  const args = { dir, deadline: performance.now() - 1, xdocBin: 'missing-xdoc' }
  assert.throws(() => renderDiagramTrial(args, plan), /budget exhausted/)
  assert.ok(!existsSync(join(dir, 'selection.pptx')))
  plan.content.slides.push(slide)
  assert.throws(() => renderDiagramTrial(args, plan), /one diagram excerpt/)
})

test('A failed preview leaves capacity evidence separate from any visual approval', () => {
  const dir = directory()
  const result = cli('--brief', 'A→B→C', '--dir', dir, '--xdoc-bin', join(dir, 'missing-xdoc'))
  assert.equal(result.status, 0, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.equal(report.status, 'preview-unavailable')
  assert.equal(report.deliveryReady, false)
  assert.equal(report.rendered, false)
  assert.ok(report.fits.length)
  assert.equal(report.png, undefined)
  assert.equal(JSON.parse(readFileSync(join(dir, 'trial.json'))).deliveryReady, false)
  assert.deepEqual(report, JSON.parse(readFileSync(join(dir, 'scout.json'))))
})

test(
  'One real selection PNG retains the branch and never authorizes delivery',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = directory()
    const result = cli(
      '--brief',
      handoff.brief,
      '--trace',
      handoff.trace,
      '--branch',
      handoff.branch,
      '--dir',
      dir,
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
    )
    assert.equal(result.status, 0, result.stderr)
    const report = JSON.parse(result.stdout)
    assert.equal(report.status, 'preview', JSON.stringify(report))
    assert.equal(report.deliveryReady, false)
    assert.ok(existsSync(report.png))
    const ops = JSON.parse(readFileSync(join(dir, 'selection.patch.json'))).ops
    assert.equal(ops.filter((o) => o.op === 'add-slide').length, 1)
    assert.ok(ops.some((o) => o.text === '地址不符'))
    assert.ok(!existsSync(join(dir, 'create-run-summary.json')))
  },
)
