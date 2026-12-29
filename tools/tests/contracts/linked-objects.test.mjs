import test from 'node:test'
import assert from 'node:assert/strict'
import {
  linkedFindings,
  morphFindings,
} from '../../../pptx-nova/scripts/lib/edit/linked-objects.mjs'

const page = (slideId, shapes = []) => ({ slideId, shapes })
const deck = (...pages) => pages.map((p, index) => ({ ...p, index }))
const codes = (issues) => issues.map((i) => i.code)

test('diagram numbers move with their node across slide reorder, including vertical offsets', () => {
  const item = (name, xEmu, yEmu) => ({ name, bbox: { xEmu, yEmu, wEmu: 200000, hEmu: 100000 } })
  const pair = (x, y) =>
    page(42, [item('S1_DiagramIndex1', x, y), item('S1_DiagramStep1', 40000, 300000)])
  const before = deck(page(10), pair(0, 0))
  before[1].shapes[1].bbox.xEmu = 0
  before[1].shapes[1].bbox.yEmu = 200000
  for (const p of [pair(0, 100000), pair(40000, 0)]) {
    const findings = linkedFindings(before, deck(p, page(10)))
    assert.deepEqual(codes(findings), ['diagram-index-detached'])
    assert.equal(findings[0].slide, 1)
  }
  assert.deepEqual(linkedFindings(before, deck(pair(40000, 100000), page(10))), [])
})

test('chart captions bind exact category lists, distinguish stale workbook and ignore unrelated claims', () => {
  const sample = (values, caption) =>
    deck(
      page(41, [
        { name: 'S0_Time', chart: { categories: ['North', 'South'], series: [{ values }] } },
        { name: 'Body', textPreview: caption },
        { name: 'Aside', textPreview: 'Revenue grew 24%' },
      ]),
    )
  const before = sample([0.42, 0.58], 'North 42%\nSouth 58%')
  const stale = sample([0.38, 0.62], 'North 42%\nSouth 58%')
  assert.deepEqual(codes(linkedFindings(before, stale)), ['chart-caption-mismatch'])
  const updated = sample([0.38, 0.62], 'North 38%\nSouth 62%')
  assert.deepEqual(linkedFindings(before, updated), [])
  assert.deepEqual(codes(linkedFindings(before, updated, (_, __, original) => original)), [
    'chart-workbook-mismatch',
  ])
  assert.deepEqual(linkedFindings(sample([42, 58], 'Some other claim'), updated), [])
  const zero = sample([0, 0], 'North 0%\nSouth 0%')
  assert.deepEqual(linkedFindings(zero, updated), [])
  assert.deepEqual(codes(linkedFindings(zero, stale)), ['chart-caption-mismatch'])
})

test('renamed charts still require the original embedded workbook binding', () => {
  const sample = (name) =>
    deck(
      page(42, [{ id: 9, name, chart: { categories: ['A', 'B'], series: [{ values: [1, 2] }] } }]),
    )
  const source = sample('S0_Time')
  const candidate = sample('Renamed')
  const seen = []
  const findings = linkedFindings(source, candidate, (_, shape, original) => {
    seen.push(shape.name)
    return original
  })
  assert.deepEqual(seen, ['S0_Time', 'Renamed'])
  assert.deepEqual(codes(findings), ['chart-workbook-mismatch'])
  assert.deepEqual(
    linkedFindings(source, candidate, () => true),
    [],
  )
})

test('Morph follows stable adjacent IDs and rejects lost matches, lost transition and incomplete evidence', () => {
  const start = page(41, [{ name: '!!focus' }])
  const end = { ...page(42, [{ name: '!!focus' }]), transition: { kind: 'morph' } }
  const other = page(43)
  const before = deck(start, end, other)
  const report = () => ({
    scope: 'morph-transitions',
    slideCount: 3,
    pairCount: 1,
    findingCount: 0,
    pairs: [
      {
        fromSlide: { slideIndex: 1 },
        toSlide: { slideIndex: 2 },
        transition: { kind: 'morph' },
        matched: [{ name: '!!focus' }],
        findings: [],
      },
    ],
  })
  assert.deepEqual(
    morphFindings(before, before, () => assert.fail()),
    [],
  )
  const good = deck(other, start, end)
  assert.deepEqual(morphFindings(before, good, report), [])
  assert.deepEqual(codes(morphFindings(before, deck(start, other, end), report)), [
    'morph-adjacency-lost',
  ])
  const broken = report()
  broken.pairs[0].matched = []
  broken.findingCount = 1
  broken.pairs[0].findings.push({ code: 'morph_pair_name_missing_in_from' })
  assert.deepEqual(codes(morphFindings(before, good, () => broken)), [
    'morph-adjacency-lost',
    'morph-pair-invalid',
  ])
  assert.throws(() => morphFindings(before, good, () => ({ ...report(), pairs: [] })), /Incomplete/)
  assert.throws(
    () => morphFindings(before, good, () => ({ ...broken, findingCount: 0 })),
    /Incomplete/,
  )
  const duplicate = report()
  duplicate.pairs.push(duplicate.pairs[0])
  duplicate.pairCount++
  const twoTargets = deck(other, { ...start, transition: { kind: 'morph' } }, end)
  assert.throws(() => morphFindings(before, twoTargets, () => duplicate), /Incomplete/)
  assert.deepEqual(
    codes(
      morphFindings(before, deck(other, start, page(42)), () => ({
        ...report(),
        pairs: [],
        pairCount: 0,
      })),
    ),
    ['morph-adjacency-lost'],
  )
})
