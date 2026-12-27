// M6.3: exercise the frozen operations update on a working copy. Never publish it.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { cliPath } from '../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { readPptxPackage } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import {
  nativeCategoryWorkbookMatches,
  nativeChartMatches,
  readNativeChartsFromPackage,
} from '../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  changedRequestBindings,
  planRequestStory,
} from '../pptx-nova/scripts/lib/create/request-story.mjs'
import {
  requestTargetResolution,
  verifyRequestObjects,
  verifyStableObjects,
} from '../pptx-nova/scripts/lib/create/request-readback.mjs'
import { operationsSource } from './tests/helpers/operations-pilot.mjs'
import { runNode, runNodeStatus, writeJson } from './tests/helpers/common.mjs'

const [input, directory, binding, ...extra] = process.argv.slice(2)
if (!input || !directory || extra.length)
  throw Error(
    'Usage: node tools/request-edit-study.mjs <working-copy.pptx> <fresh-dir> [prior-create-binding.json]',
  )
const source = resolve(input)
const root = resolve(directory)
const bin = process.env.XDOC_TEST_BIN || 'xdoc'
const env = { ...process.env, XDOC_FIELD_DATE: process.env.XDOC_FIELD_DATE || '2026-12-27' }
const options = { env, maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' }
const file = (name) => join(root, name + '.json')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const hash = fileSha256(source)
mkdirSync(root)
const version = execFileSync(bin, ['--version'], options).trim()
function checkSource() {
  assert.equal(fileSha256(source), hash, 'Working copy changed. Refresh inspect.')
}
function xdoc(name, ...args) {
  const result = JSON.parse(execFileSync(bin, ['pptx', ...args, '--json'], options))
  writeJson(file(name), result)
  return result
}
function edit(action, ...args) {
  return JSON.parse(
    runNode([cliPath('edit/' + action + '.mjs'), ...args, '--json'], options).stdout,
  )
}

function handoff() {
  const dir = join(root, 'create')
  const revised = file('revision')
  writeJson(revised, operationsSource(true))
  runNode([cliPath('create/story.mjs'), '--requests', revised, dir], options)
  const result = runNodeStatus(
    [
      cliPath('create/run.mjs'),
      '--request-source',
      revised,
      '--content',
      join(dir, 'content.json'),
      '--lock',
      join(dir, 'deck_lock.json'),
      '--run-dir',
      dir,
      '--output',
      join(dir, 'output.pptx'),
      '--xdoc-bin',
      bin,
      '--previous-deck',
      source,
      ...(binding ? ['--previous-binding', resolve(binding)] : []),
      '--json-full',
    ],
    1,
    options,
  )
  assert.match(result.stdout, /Use Edit/)
  assert.ok(!existsSync(join(dir, 'candidate.pptx')) && !existsSync(join(dir, 'output.pptx')))
  const dirs = readdirSync(dir).filter((name) => name.startsWith('edit-handoff-'))
  assert.equal(dirs.length, 1)
  const next = read(join(dir, dirs[0], 'edit-handoff.json'))
  assert.equal(next.sha256, hash)
  assert.equal(next.source, source)
  return next
}

const prior = planRequestStory(operationsSource())
const revised = planRequestStory(operationsSource(true))
const changes = changedRequestBindings(revised, prior.patch)
const reports = {
  'semantic-diff': 'pptx-diff',
  'png-preview': 'preview',
  'vision-diff': 'vision-diff',
  'final-inspect': 'final-inspect',
}

function checkValues(doc, plan) {
  for (const { slide, name, kind, expected } of plan.bindings) {
    if (kind !== 'text' && kind !== 'chart') continue
    const shape = doc.slides[slide].shapes.find((s) => s.name === name)
    if (kind === 'text') assert.equal(shape.textPreview, expected, name)
    else {
      assert.deepEqual(shape.chart.categories, expected.categories, name)
      assert.deepEqual(shape.chart.series, expected.series, name)
    }
  }
}

// The fixed brief changes five text boxes, two notes and two charts.
// The failure chart owns both its series data and the point emphasis operation.
function resolveChanges(next, doc, stage, changes) {
  const targets = []
  const selectPaths = []
  for (const [index, change] of changes.entries()) {
    const { slide, name, kind } = change
    if (kind === 'emphasis') {
      const chart = targets.find((t) => t.id + '.emphasis' === name && t.slide === slide)
      chart.opIndexes.push(index)
      chart.expected.changeCategories.push('style')
      continue
    }
    const target = {
      id: name,
      slide,
      opIndexes: [index],
      expected: { changeCategories: kind === 'chart' ? ['chartData', 'chart'] : ['text'] },
    }
    targets.push(target)
    if (kind === 'notes') {
      assert.ok(next.targets.some((t) => t.slide === slide && t.kind === kind))
      target.kind = 'slide'
      continue
    }
    const fresh = next.targets.find((t) => t.slide === slide && t.name === name && t.kind === kind)
    const query = JSON.stringify({ nameRegex: '^' + name + '$' })
    const key = 'select-' + name
    const { matches } = xdoc(
      key,
      'select',
      stage.source,
      '--slides',
      String(slide + 1),
      '--query',
      query,
    )
    assert.equal(matches.length, 1)
    const [hit] = matches
    assert.deepEqual(hit.patchSelector, { slide, shape: { id: fresh.id } })
    assert.equal(hit.name, name)
    selectPaths.push(file(key))
    target.selector = { shape: hit.patchSelector.shape }
    target.resolvedIdentity = { slide, name, id: fresh.id }
    if (kind === 'text') {
      const shape = doc.slides[slide].shapes.find((s) => s.id === fresh.id)
      const first = shape.fontFacts[0]
      assert.equal(first.paragraph, 0)
      assert.equal(first.run, 0)
      assert.equal(first.text, shape.textPreview.split('\n')[0])
      target.expected.beforeText = shape.textPreview
      target.expected.afterText = revised.bindings.find((b) => b.name === name).expected
    }
  }
  return { targets, selectPaths }
}

function contract(next, doc, stage, changes) {
  const { file, source, text, reports } = stage
  const { targets, selectPaths } = resolveChanges(next, doc, stage, changes)
  checkSource()
  writeJson(file('draft'), {
    schemaVersion: 'pptx-nova-edit-contract/v1',
    request: 'Correct Q4 success to 97% and update the dependent comparison and notes',
    scope: text ? 'structural' : 'multi-slide',
    operationKind: text ? 'request-text-and-notes' : 'request-chart-update',
    source: { inspectPath: next.inspectPath, selectPaths },
    targets,
    coverage: { required: true, expectedTargetCount: targets.length },
    allowedChanges: text ? ['text'] : ['chartData', 'chart', 'style'],
    preserve: ['slide-count', 'non-target-shapes', ...(text ? ['target-text-style'] : [])],
    requiredEvidence: ['dry-run', ...Object.keys(reports)],
    ...(text
      ? {
          expectedStructure: {
            slideCountDelta: 0,
            changedSlides: [2, 3, 5],
            objectTypes: ['textBox'],
          },
        }
      : {}),
  })
  edit('contract', '--draft', file('draft'), '--source', source, '--output', file('edit-contract'))
  return read(file('edit-contract'))
}

function patchFor(contract, changes) {
  const ops = changes.map(({ slide, kind }, index) => {
    const target = contract.targets.find((t) => t.opIndexes.includes(index))
    const value = revised.bindings.find(
      (b) => b.slide === slide && b.kind === kind && (kind === 'notes' || b.name === target.id),
    ).expected
    if (kind === 'notes') return { op: 'set-slide-notes', slide, text: value }
    const { shape } = target.selector
    if (kind === 'chart')
      return { op: 'set-chart-data', slide, shape, data: value, preserveFormatting: true }
    if (kind === 'emphasis')
      return { op: 'set-chart', slide, shape, series: [{ series: 0, points: value[0].points }] }
    if (target.expected.beforeText.includes('\n'))
      return { op: 'set-text-frame', slide, shape, preserveFormatting: true, text: value }
    return {
      op: 'set-run',
      slide,
      shape,
      paragraph: 0,
      run: 0,
      sourceText: target.expected.beforeText,
      text: target.expected.afterText,
    }
  })
  return { schemaVersion: 'pptx-patch/v1', ops }
}

function runStage(stage, next, doc) {
  const { source, candidate, text, file, reports, dir } = stage
  const updates = changes.filter(({ kind }) => text === ['text', 'notes'].includes(kind))
  const normalized = contract(next, doc, stage, updates)
  writeJson(file('edit'), patchFor(normalized, updates))
  const apply = ['apply', '-i', source, '-p', file('edit'), '-o', candidate]
  const report = (key, ...args) => xdoc(stage.name + '/' + key, ...args)
  checkSource()
  assert.equal(fileSha256(source), next.sha256)
  report('dry-run', ...apply, '--dry-run')
  checkSource()
  assert.equal(fileSha256(source), next.sha256)
  report('apply', ...apply)
  const pair = ['--source', source, '--candidate', candidate]
  report('pptx-diff', 'diff', ...pair, '--detail', 'full')
  if (text) report('style-diff', 'i18n-style-diff', ...pair)
  report('vision-diff', 'vision-diff', ...pair, '--slides', text ? '3,4,6' : '3,4')
  const after = report('final-inspect', 'inspect', candidate)
  const preview = report(
    'preview',
    'preview',
    candidate,
    '--output-dir',
    join(dir, 'preview'),
    '--dpi',
    '96',
  )
  edit(
    'evidence-manifest',
    '--candidate',
    candidate,
    ...Object.entries(reports).flatMap(([kind, key]) => ['--evidence', kind + '=' + file(key)]),
    '--output',
    file('evidence-manifest'),
  )
  const gate = edit(
    'contract-gate',
    '--contract',
    file('edit-contract'),
    '--candidate',
    candidate,
    '--strict',
  )
  assert.equal(gate.agentGate.passed, true)
  verifyStableObjects(
    doc,
    after,
    updates.map((c) => c.name),
  )
  return { after, preview, sha256: fileSha256(candidate) }
}

function stage(name, source) {
  const dir = join(root, name)
  mkdirSync(dir)
  const text = name === 'text'
  return {
    name,
    dir,
    source,
    text,
    candidate: join(dir, 'candidate.pptx'),
    file: (key) => join(dir, key + '.json'),
    reports: text ? { ...reports, 'style-diff': 'style-diff' } : reports,
  }
}

// M6.4: a correct preview alone cannot prove that Edit Data will see the new values.
function checkNativeData(path, plan) {
  const { notes } = verifyRequestObjects(path, plan.patch)
  const expected = plan.patch.ops.filter((op) => op.op === 'add-chart')
  const charts = readNativeChartsFromPackage(readPptxPackage(path), {
    include: (slide, name) => expected.some((op) => op.slide === slide && op.name === name),
    verifyWorkbook: () => true,
  })
  assert.equal(charts.length, expected.length)
  const workbooks = expected.map((op) => {
    const matches = charts.filter((c) => c.slide === op.slide && c.name === op.name)
    assert.equal(matches.length, 1, op.name)
    const [chart] = matches
    assert.ok(nativeChartMatches(op, chart), 'Chart cache mismatch: ' + op.name)
    assert.ok(nativeCategoryWorkbookMatches(op.data, chart), 'Workbook mismatch: ' + op.name)
    return { slide: op.slide + 1, name: op.name, cells: Object.fromEntries(chart.workbook.cells) }
  })
  return { notes, workbooks }
}

function runEdit(next) {
  assert.equal(next.nextAction, 'verify-targets-and-prepare-edit-contract')
  const doc = read(next.inspectPath)
  checkValues(doc, prior)
  const originalData = checkNativeData(source, prior)
  const text = stage('text', source)
  const first = runStage(text, next, doc)
  const charts = stage('charts', text.candidate)
  const resolution = requestTargetResolution(first.after, revised.lock.requestStory)
  assert.ok(resolution.targets)
  const updated = { ...resolution, inspectPath: text.file('final-inspect'), sha256: first.sha256 }
  const { after, preview: afterPages } = runStage(charts, updated, first.after)
  const candidate = charts.candidate
  verifyStableObjects(
    doc,
    after,
    changes.map((c) => c.name),
  )
  checkValues(after, revised)
  const revisedData = checkNativeData(candidate, revised)
  const beforePages = xdoc(
    'before',
    'preview',
    source,
    '--output-dir',
    join(root, 'before'),
    '--dpi',
    '96',
  )
  assert.equal(beforePages.pages.length, 6)
  assert.equal(afterPages.pages.length, 6)
  const original = readPptxPackage(source)
  const edited = readPptxPackage(candidate)
  const pages = beforePages.pages.map(({ path, slide }, i) => {
    assert.equal(slide, i + 1)
    assert.equal(afterPages.pages[i].slide, slide)
    const before = fileSha256(path)
    const after = fileSha256(afterPages.pages[i].path)
    const touched = changes.some((change) => change.slide === i)
    assert.equal(before !== after, touched)
    if (!touched) {
      const part = original.slides()[i].part
      assert.equal(edited.slides()[i].part, part)
      assert.ok(
        original.partBytes(part).equals(edited.partBytes(part)),
        'Slide XML changed: ' + slide,
      )
    }
    return { slide, before, after }
  })
  return { status: 'verified', candidate: fileSha256(candidate), pages, originalData, revisedData }
}

const next = handoff()
if (!next.targets) {
  assert.equal(next.nextAction, 'stop-unresolved-targets')
  assert.ok(next.conflict?.reason)
}
const result = next.targets ? runEdit(next) : { status: 'stopped', conflict: next.conflict }
checkSource()
assert.equal(execFileSync(bin, ['--version'], options).trim(), version)
writeJson(file('study'), { version, fieldDate: env.XDOC_FIELD_DATE, source: hash, ...result })
console.log(result.status, root)
