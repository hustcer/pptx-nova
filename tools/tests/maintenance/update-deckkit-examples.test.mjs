import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import {
  selectGoldenCases,
  mergeManifestEntries,
  parseArgs as parseDeckkitExampleArgs,
  syncManifestEntriesWithCatalog,
} from '../../update-pptx-nova-deckkit-examples.mjs'

test('bundled visual index selects one showcase per kit while retaining all golden regressions', () => {
  const index = JSON.parse(
    readFileSync(new URL('../../../pptx-nova/benchmarks/visual/index.json', import.meta.url)),
  )
  const selected = selectGoldenCases(index)
  assert.equal(
    selected.length,
    new Set(index.cases.filter((c) => c.kind === 'golden').map((c) => c.deckkit)).size,
  )
  assert.equal(selected.find((c) => c.deckkit === 'warm-clay').id, 'warm-clay.golden-workshop')
  assert.ok(index.cases.some((c) => c.id === 'warm-clay.golden-narrative'))
})

test('DeckKit examples updater accepts -d as a DeckKit filter alias', () => {
  const args = parseDeckkitExampleArgs(['--write', '-d', 'broadside'])

  assert.equal(args.mode, 'write')
  assert.equal(args.deckkit, 'broadside')
  assert.equal(args.webpQuality, 85)
  assert.equal(args.contactCols, 3)
  assert.equal(args.contactThumb, '640x360')
})

test('DeckKit examples updater validates contact-cols and contact-thumb options', () => {
  const args = parseDeckkitExampleArgs(['--contact-cols', '2', '--contact-thumb', '800x450'])
  assert.equal(args.contactCols, 2)
  assert.equal(args.contactThumb, '800x450')
  assert.throws(() => parseDeckkitExampleArgs(['--contact-cols', '0']), /--contact-cols/)
  assert.throws(() => parseDeckkitExampleArgs(['--contact-thumb', 'bad']), /--contact-thumb/)
})

test('DeckKit examples updater preserves other manifest entries for one DeckKit update', () => {
  const existingEntries = [
    { id: 'consulting-dark', deckkit: 'consulting-dark', caseId: 'consulting-dark.golden' },
    { id: 'broadside', deckkit: 'broadside', caseId: 'broadside.old' },
    { id: 'swiss-grid', deckkit: 'swiss-grid', caseId: 'swiss-grid.golden' },
  ]
  const generatedEntries = [{ id: 'broadside', deckkit: 'broadside', caseId: 'broadside.new' }]

  const merged = mergeManifestEntries({
    existingEntries,
    generatedEntries,
    deckkit: 'broadside',
  })

  assert.deepEqual(
    merged.map((entry) => [entry.deckkit, entry.caseId]),
    [
      ['consulting-dark', 'consulting-dark.golden'],
      ['broadside', 'broadside.new'],
      ['swiss-grid', 'swiss-grid.golden'],
    ],
  )
})

test('DeckKit examples updater syncs preserved entries to current catalog readiness', () => {
  const entries = [
    { id: 'broadside', deckkit: 'broadside', caseId: 'broadside.old', readiness: 'candidate' },
    { id: 'cartesian', deckkit: 'cartesian', caseId: 'cartesian.old', readiness: 'experimental' },
    { id: 'unknown', deckkit: 'unknown', caseId: 'unknown.old', readiness: 'candidate' },
  ]
  const catalogEntries = new Map([
    [
      'broadside',
      {
        id: 'broadside',
        readiness: 'production',
        version: '0.1.0',
        bestFor: ['brand manifesto'],
        defaultFor: [],
      },
    ],
    [
      'cartesian',
      {
        id: 'cartesian',
        readiness: 'production',
        version: '0.1.0',
        bestFor: ['minimal strategy narrative'],
        defaultFor: ['quiet board readout'],
      },
    ],
  ])

  const synced = syncManifestEntriesWithCatalog({ entries, catalogEntries })

  assert.deepEqual(
    synced.map((entry) => [entry.deckkit, entry.readiness, entry.bestFor ?? []]),
    [
      ['broadside', 'production', ['brand manifesto']],
      ['cartesian', 'production', ['minimal strategy narrative']],
      ['unknown', 'candidate', []],
    ],
  )
  assert.equal(synced[1].defaultFor[0], 'quiet board readout')
})

test('multiple golden cases require an explicit showcase without removing regression cases', () => {
  const a = { id: 'kit.full', deckkit: 'kit', kind: 'golden' },
    b = { id: 'kit.variants', deckkit: 'kit', kind: 'golden' }
  assert.throws(() => selectGoldenCases({ cases: [a, b] }, 'kit'), /exactly one showcase/)
  assert.deepEqual(
    selectGoldenCases({ cases: [{ ...a, showcase: true }, b] }, 'kit').map((c) => c.id),
    ['kit.full'],
  )
  assert.throws(
    () =>
      selectGoldenCases(
        {
          cases: [
            { ...a, showcase: true },
            { ...b, showcase: true },
          ],
        },
        'kit',
      ),
    /exactly one showcase/,
  )
  assert.throws(
    () => selectGoldenCases({ cases: [{ ...a, kind: 'stress', showcase: true }] }, 'kit'),
    /must select a golden/,
  )
  assert.throws(
    () => selectGoldenCases({ cases: [{ ...a, showcase: 'yes' }] }, 'kit'),
    /must be boolean/,
  )
  assert.deepEqual(selectGoldenCases({ cases: [a] }, 'kit'), [a])
})

test('targeted showcase metadata sync preserves unrelated readiness, version and recommendations', () => {
  const unrelated = {
    id: 'other',
    deckkit: 'other',
    readiness: 'candidate',
    version: '1.0.0',
    bestFor: ['reviewed scenario'],
    defaultFor: [],
  }
  const synced = syncManifestEntriesWithCatalog({
    entries: [unrelated, { id: 'target', deckkit: 'target', readiness: 'experimental' }],
    catalogEntries: [
      { id: 'other', readiness: 'production', version: '2.0.0', bestFor: ['new scenario'] },
      { id: 'target', readiness: 'candidate', version: '0.1.0' },
    ],
    deckkit: 'target',
  })
  assert.deepEqual(synced[0], unrelated)
  assert.equal(synced[1].readiness, 'candidate')
  assert.equal(synced[1].version, '0.1.0')
})

test('full and partial showcase updates use the same catalog order', () => {
  const first = { id: 'first', deckkit: 'first', caseId: 'first.golden' }
  const second = { id: 'second', deckkit: 'second', caseId: 'second.golden' }
  const catalogEntries = [{ id: 'first' }, { id: 'second' }]
  const partial = mergeManifestEntries({
    existingEntries: [second, first],
    generatedEntries: [first],
    deckkit: 'first',
  })
  const full = mergeManifestEntries({ generatedEntries: [first, second] })
  assert.deepEqual(
    syncManifestEntriesWithCatalog({ entries: partial, catalogEntries }),
    syncManifestEntriesWithCatalog({ entries: full, catalogEntries }),
  )
  assert.deepEqual(
    partial.map((e) => e.deckkit),
    ['second', 'first'],
  )
})
