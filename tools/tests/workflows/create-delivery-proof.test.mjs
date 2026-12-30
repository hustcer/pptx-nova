import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNode, skillPath, writeJson } from '../helpers/common.mjs'
import { storedZip } from '../helpers/pptx-package.mjs'
import { readZipEntries, readZipEntry } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { nativeScatterWorkbookMatches } from '../../../pptx-nova/scripts/lib/pptx/native-chart-readback.mjs'
import { prepareDesignContext } from '../../../pptx-nova/scripts/lib/design/context.mjs'
import {
  deliveryPlan,
  checkTargets,
  verifyDelivery,
} from '../../../pptx-nova/scripts/lib/create/delivery-proof.mjs'
import { verifyComparison } from '../../../pptx-nova/scripts/lib/review/design-quality.mjs'
import { inspectComposition } from '../../../pptx-nova/scripts/lib/create/composition.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'

function input() {
  const slides = ['North', 'South'].map((title, i) => ({ pageId: 'place-' + i, title }))
  const lock = {
    slides,
    delivery: {
      schemaVersion: 'pptx-nova-delivery/v1',
      notes: slides
        .map(({ pageId, title }) => ({ pageId, title, text: 'Inspect the ' + title + ' shore.' }))
        .reverse(),
    },
  }
  const content = { slides: slides.map(({ title, pageId }) => ({ pageId, data: { title } })) }
  const planning = {
    coverage: [{ id: 'talk', scope: 'all', kind: 'speaker-notes', verify: 'Listen' }],
  }
  return { lock, content, planning }
}

test('speaker scripts follow stable page IDs, reject missing notes, credits and swapped page titles', () => {
  const { lock, content, planning } = input()
  const build = () => deliveryPlan(lock, content, planning)
  assert.deepEqual(
    build().notes.map((n) => n.text),
    ['Inspect the North shore.', 'Inspect the South shore.'],
  )
  lock.slides.reverse()
  assert.throws(build, /pageId/)
  content.slides.reverse()
  assert.equal(build().notes[0].text, 'Inspect the South shore.')
  lock.delivery.notes.reverse()
  lock.delivery.notes[0].title = 'South'
  assert.throws(build, /title/)
  lock.delivery.notes[0].title = 'North'
  for (const text of [
    'Photo credit: A. Artist',
    'Photography by Jane Doe',
    'Photos by Jane Doe',
    'North\nNorth',
    'Image by Jane Doe',
    '摄影：\n张三',
    '摄影 / 张三',
    '摄影：张三\nCC BY-SA 4.0',
    '图片署名：张三',
    '图片来源：张三\n授权：CC BY 4.0',
    '图源：张三\n许可协议：CC BY 4.0',
    '使用许可：CC BY-SA 4.0\n授权方式：书面许可',
    'Credits: Alice',
  ]) {
    lock.delivery.notes[0].text = text
    assert.throws(build, /credit/)
  }
  lock.delivery.notes[0].text = '先看水岸的走向。\n图源：张三\n许可协议：CC BY 4.0'
  assert.equal(build().notes[1].text, lock.delivery.notes[0].text)
  lock.delivery.notes.pop()
  lock.delivery.notes[0].text = 'Read the shoreline.'
  assert.throws(build, /missing/i)
})

test('a wrapped title with credits still needs spoken text', () => {
  const { lock, content, planning } = input()
  const note = lock.delivery.notes[1]
  note.title = lock.slides[0].title = content.slides[0].data.title = '沿河\n回望'
  for (const title of [note.title, '沿河 回望', '沿河回望']) {
    note.text = title + '\n摄影 / 张三'
    assert.throws(() => deliveryPlan(lock, content, planning), /title or credit/)
  }
  note.title = lock.slides[0].title = content.slides[0].data.title = '沿河回望'
  note.text = '沿河\n回望\n摄影：\n张三'
  assert.throws(() => deliveryPlan(lock, content, planning), /title or credit/)
  note.text += '\n请看右岸消失的道路。'
  assert.equal(deliveryPlan(lock, content, planning).notes[0].text, note.text)
})

test('optional page IDs reject blank or padded values before building', () => {
  const content = JSON.parse(
    readFileSync(skillPath('assets/deckkits/editorial-photo/examples/content.json')),
  )
  const validate = () => validateDeckkitContent(content, { mode: 'delivery' })
  assert.equal(validate().valid, true)
  for (const pageId of ['   ', ' west', 'east ']) {
    content.slides[0].pageId = pageId
    assert.match(JSON.stringify(validate().errors), /pageId/)
  }
  content.slides[0].pageId = 'west'
  assert.equal(validate().valid, true)
})

test('animation targets follow chained Morph names and the final replacement list', () => {
  const build = { slide: 0, kind: 'animation', id: 'build', targets: ['Body'] }
  const animation = (name) => ({
    op: 'set-slide-animations',
    slide: 0,
    animations: [{ shape: { name } }],
  })
  const ops = [
    { op: 'add-text-box', slide: 0, name: 'Body' },
    { op: 'set-shape', slide: 0, shape: { name: 'Body' }, name: '!!A' },
    animation('!!A'),
    { op: 'set-shape', slide: 0, shape: { name: '!!A' }, name: '!!B' },
    { op: 'set-shape', slide: 1, shape: { name: '!!B' }, name: '!!C' },
  ]
  const page = {
    shapes: [{ name: '!!B', shapeType: 'textBox' }],
    animations: [{ targets: [{ shapeName: '!!B' }] }],
  }
  checkTargets([build], { ops }, { slides: [page] })
  page.animations[0].targets[0].shapeName = '!!A'
  assert.throws(() => checkTargets([build], { ops }, { slides: [page] }), /lost animation/)
  ops.push(animation('Other'))
  assert.throws(() => checkTargets([build], { ops }), /missing animation/)
})

test('four names in one paragraph or a single line cannot replace a 2 by 2 comparison', () => {
  const check = { slide: 0, kind: 'quadrants', targets: ['nw', 'ne', 'sw', 'se'], id: 'parts' }
  const ops = check.targets.map((name, i) => ({
    op: 'add-freeform',
    slide: 0,
    name,
    x: (i % 2) + 'in',
    y: Math.floor(i / 2) + 'in',
    w: '1in',
    h: '1in',
  }))
  checkTargets([check], { ops })
  assert.throws(
    () =>
      checkTargets([check], {
        ops: [{ op: 'add-text-box', slide: 0, name: 'nw', text: 'north east south west' }],
      }),
    /parts/,
  )
  assert.throws(
    () => checkTargets([check], { ops: ops.map((op, i) => ({ ...op, x: i + 'in', y: '0in' })) }),
    /quadrants/,
  )
})

test('a technical pass with an invisible chart label requires revision and a fresh review', () => {
  const composition = {
    reviewId: 'current',
    deliveryVersion: 1,
    prompts: [{ id: 'labels', slides: [2] }],
  }
  const comparison = {
    reviewId: 'current',
    reference: 'Print',
    kept: 'Scale',
    departure: 'Labels',
    revision: 'Offset',
    responses: { labels: 'Different content' },
  }
  const designReview = { comparison, weakestSlide: { slide: 2, observation: 'Label under marker' } }
  const check = () => verifyComparison(composition, { designReview })
  assert.throws(check, /labels/)
  comparison.responses.labels = {
    slide: 2,
    observation: 'Text behind point',
    decision: 'revise',
    action: 'Offset',
    recheck: 'Hidden',
  }
  assert.throws(check, /labels/)
  comparison.responses.labels.decision = 'revised'
  comparison.responses.labels.recheck = 'Label legible above point'
  assert.throws(check, /weakestSlide/)
  Object.assign(designReview.weakestSlide, comparison.responses.labels)
  check()
  comparison.reviewId = 'old'
  assert.throws(check, /Stale/)
})

test('three repeated text pages and data pages prompt a review, including mirrored text', () => {
  const ops = Array.from({ length: 6 }, (_, slide) => ({
    slide,
    op: slide < 3 ? 'add-text-box' : 'add-table',
    x: slide % 2 ? '7in' : '1in',
    y: '1in',
    w: '4in',
    h: '3in',
  }))
  const report = inspectComposition({ ops }, 6, { canvas: { widthIn: 12, heightIn: 7 } })
  assert.deepEqual(
    report.prompts.map((p) => p.slides),
    [
      [1, 2, 3],
      [4, 5, 6],
    ],
  )
})

test('crop reminders compare inset values without disclosing image paths', () => {
  const ops = [0, 1].flatMap((slide) => [
    {
      op: 'add-image',
      slide,
      name: 'scene',
      assetSource: { path: 'private.jpg' },
      x: '1in',
      w: '5in',
      h: '4in',
    },
    { op: 'set-image', slide, shape: { name: 'scene' }, crop: { left: 0.1 + slide * 0.01 } },
  ])
  const report = () => inspectComposition({ ops }, 2, { canvas: { widthIn: 12, heightIn: 7 } })
  assert.match(report().prompts[0].question, /nearly identical/)
  ops[3].crop.left = 0.6
  assert.doesNotMatch(report().prompts[0].question, /nearly identical/)
  assert.doesNotMatch(JSON.stringify(report()), /private/)
})

test('native scatter data requires matching X and Y workbook columns and linked ranges', () => {
  const data = { series: [{ name: 'Batch', points: [{ x: 2, y: 5 }] }] }
  const chart = {
    series: [{ order: '0', formulas: ['Sheet1!$B$1', 'Sheet1!$A$2:$A$2', 'Sheet1!$B$2:$B$2'] }],
    workbook: {
      name: 'Sheet1',
      cells: new Map([
        ['A1', 'Batch X'],
        ['B1', 'Batch'],
        ['A2', 2],
        ['B2', 5],
      ]),
    },
  }
  assert.equal(nativeScatterWorkbookMatches(data, chart), true)
  chart.workbook.cells.set('B2', 6)
  assert.equal(nativeScatterWorkbookMatches(data, chart), false)
  chart.workbook.cells.set('B2', 5)
  chart.series[0].formulas[1] = 'Sheet1!$B$2:$B$2'
  assert.equal(nativeScatterWorkbookMatches(data, chart), false)
})

test(
  'Create binds notes and native data to the actual PPTX and rejects altered parts',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = mkdtempSync(join(tmpdir(), 'nova-delivery-'))
    const dir = join(root, 'run')
    const { lock, content } = input()
    const brief = 'Speaker notes on both pages. Editable chart. Native table.'
    const requirements = [
      {
        id: 'talk',
        kind: 'speaker-notes',
        quote: 'Speaker notes',
        scope: 'all',
        verify: 'Check spoken cues',
      },
      {
        id: 'series',
        kind: 'native-chart',
        quote: 'Editable chart',
        scope: [1],
        verify: 'Read point labels',
      },
      {
        id: 'rows',
        kind: 'native-table',
        quote: 'Native table',
        scope: [2],
        verify: 'Check the cells',
      },
    ]
    content.meta = { deckkit: 'editorial-photo' }
    Object.assign(content.slides[0], {
      type: 'photoChartSlide',
      layoutId: 'chart',
      data: {
        title: 'North',
        label: 'Capacity',
        body: 'Compare the measured load.',
        source: 'Shift report',
        chart: {
          categories: ['First', 'Second', 'Third', 'Fourth'],
          series: [{ name: 'Load', values: [42, 25, 17, 16] }],
        },
      },
    })
    Object.assign(content.slides[1], {
      type: 'photoTableSlide',
      layoutId: 'table',
      data: {
        title: 'South',
        label: 'Fixture',
        body: 'Read the final check.',
        rows: [
          { item: 'Part', start: 'Material', duration: 'Check' },
          { item: 'Platform', start: 'Steel', duration: 'Level' },
          { item: 'Load', start: 'Wood', duration: 'Centered' },
        ],
      },
    })
    const outline = {
      visualPlan: {
        schemaVersion: 'pptx-nova-visual-plan/v1',
        audience: 'Operators',
        setting: 'Shift',
        question: 'Where is the load?',
        answer: 'On the platform.',
        requirements,
      },
      slides: lock.slides.map(({ pageId }, i) => ({
        pageId,
        purpose: i ? 'Read the checklist' : 'Compare loads',
        layoutIntent: i ? 'Read down to the material' : 'Find the longest bar first',
        proofObject: {
          kind: i ? 'table' : 'chart',
          proves: i ? 'The base is level' : 'First load is largest',
        },
        rhythm: i ? 'dense' : 'anchor',
        visualDensity: 'medium',
        objects: requirements
          .filter((o) => o.scope === 'all' || o.scope.includes(i + 1))
          .map(({ id, kind }) => ({ requirement: id, kind })),
      })),
    }
    const { planning } = prepareDesignContext({ workflow: 'create', brief, outline })
    Object.assign(lock, {
      schemaVersion: 'pptx-nova-deck-lock/v1',
      mode: 'studio',
      canvas: { format: 'ppt169' },
      deckkit: { id: 'editorial-photo' },
      artDirection: {
        mode: 'read',
        audience: 'Operators',
        idea: 'Compare stations',
        visualAnchor: 'Native table',
        intentionalRestraint: 'No portraits',
      },
      outline,
      visualPlanSha256: planning.planSha256,
    })
    lock.slides.forEach((page, i) =>
      Object.assign(page, outline.slides[i], {
        slideType: content.slides[i].type,
        targets: i ? { rows: ['S1_Log'] } : { series: ['S0_Time'] },
      }),
    )
    const file = join(root, 'content.json'),
      lockPath = join(root, 'lock.json')
    writeJson(file, content)
    writeJson(lockPath, lock)
    const args = [
      skillPath('scripts/cli/create/run.mjs'),
      '--content',
      file,
      '--lock',
      lockPath,
      '--run-dir',
      dir,
      '--output',
      join(root, 'out.pptx'),
      '--xdoc-bin',
      process.env.XDOC_TEST_BIN,
      '--progress',
      'off',
      '--json',
    ]
    const report = JSON.parse(runNode(args).stdout)
    assert.equal(report.machineGatesPassed, true)
    const read = (name) => JSON.parse(readFileSync(join(dir, name + '.json')))
    const quality = read('quality')
    assert.equal(quality.delivery.notes, 2)
    assert.equal(quality.delivery.charts, 1)
    assert.equal(quality.composition.deliveryVersion, 1)
    const plan = deliveryPlan(lock, content, planning)
    const check = (bytes) => verifyDelivery(plan, read('patch'), read('design-inspect'), bytes)
    const parts = (file) =>
      [...readZipEntries(file)].map(([name, entry]) => [name, readZipEntry(entry)])
    const original = parts(join(dir, 'candidate.pptx'))
    const zip = (items) => storedZip(items, { checksums: true })
    const altered = (change) => zip(original.map(([part, data]) => [part, change(part, data)]))
    const nested = altered((part, data) =>
      part.endsWith('/slide1.xml')
        ? data
            .toString()
            .replace(
              /<p:graphicFrame>.*?<\/p:graphicFrame>/s,
              '<p:grpSp><p:nvGrpSpPr><p:cNvPr id="780" name="plot"/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>$&</p:grpSp>',
            )
        : data,
    )
    assert.ok(nested.includes(Buffer.from('name="plot"')))
    assert.equal(check(nested).charts, 1)
    const lost = altered((part, data) =>
      part.endsWith('/slide1.xml')
        ? data.toString().replace(/<p:graphicFrame>.*?<\/p:graphicFrame>/s, '')
        : data,
    )
    assert.throws(() => check(lost), /chart count/)
    const missing = altered((part, data) =>
      part.endsWith('notesSlide1.xml')
        ? data.toString().replace('North shore', 'South shore')
        : data,
    )
    assert.throws(() => check(missing), /speaker notes missing or changed/)
    const old = altered((part, data) =>
      part.endsWith('.xlsx')
        ? zip(
            parts(data).map(([path, cell]) => [
              path,
              path.endsWith('sheet1.xml')
                ? cell.toString().replace('<v>42</v>', '<v>51</v>')
                : cell,
            ]),
          )
        : data,
    )
    assert.throws(() => check(old), /changed workbook/)
    const notesOnly = { ...plan, checks: plan.checks.filter((c) => c.kind === 'speaker-notes') }
    assert.equal(verifyDelivery(notesOnly, read('patch'), read('design-inspect'), old).charts, 0)
    const cache = altered((part, data) =>
      part.endsWith('chart1.xml')
        ? data.toString().replace('<c:v>42</c:v>', '<c:v>51</c:v>')
        : data,
    )
    assert.throws(() => check(cache), /chart cache/)
  },
)
