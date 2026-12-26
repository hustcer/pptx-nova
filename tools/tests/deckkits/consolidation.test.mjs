import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brief, groups } from '../helpers/deckkit-comparison.mjs'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const load = (id) => import('../../../pptx-nova/assets/deckkits/' + id + '/' + id + '.kit.mjs')
const scenarios = ['orders', 'visits', 'edit']
const content = (id, topic) => brief(id, topic === 'edit' ? 'visits' : topic, topic === 'edit')
const outside = (ops) => ops.filter((o) => o.slide !== 2)
const evidence = (ops) => ops.filter((o) => o.slide === 2)

// Check emitted geometry, independently of the caption supplied in the fixture.
function checkBars(ops, edited) {
  const part = (name) => ops.find((o) => o.name === 'S2_Bridge' + name)
  const zero = parseFloat(part('Zero').y)
  const unit = parseFloat(part('Bar0').h) / 100
  assert.ok(unit > 0)
  const end = edited ? 80 : 88
  const spans = [
    [0, 100],
    [100, 90],
    [90, 84],
    [84, end],
    [0, end],
  ]
  for (const [i, [a, b]] of spans.entries()) {
    const bar = part('Bar' + i)
    assert.ok(Math.abs(parseFloat(bar.y) - (zero - Math.max(a, b) * unit)) < 1e-8)
    assert.ok(Math.abs(parseFloat(bar.h) - Math.abs(a - b) * unit) < 1e-8)
  }
}

for (const group of groups) {
  test(
    group.join(' and ') + ' retain the shared facts and isolate the revised scenario',
    async () => {
      const [left, ...others] = group
      for (const topic of scenarios) {
        const titles = (id) => content(id, topic).slides.map((s) => s.data.title)
        for (const right of others) assert.deepEqual(titles(left), titles(right))
      }
      for (const id of group) {
        const { createDeck } = await load(id)
        const builds = scenarios.map((topic) => {
          const { patch, designCheck } = createDeck(content(id, topic))
          assert.equal(designCheck.status, 'pass')
          const { ops } = patch
          assert.equal(ops.filter((o) => o.op === 'add-slide').length, 4)
          assert.ok(ops.some((o) => o.slide === 1 && o.op === 'add-chart'))
          if (id === 'sky-compass' || id === 'blue-research')
            checkBars(evidence(ops), topic === 'edit')
          const proof = JSON.stringify(evidence(ops))
          assert.match(proof, topic === 'orders' ? /Supply/ : /Closures/)
          assert.match(proof, topic === 'edit' ? /100 − 10 − 6 − 4 = 80/ : /100 − 10 − 6 \+ 4 = 88/)
          const actions = JSON.stringify(ops.filter((o) => o.slide === 3))
          assert.match(actions, /Lee/)
          assert.match(actions, /1 Jun/)
          return ops
        })
        assert.deepEqual(outside(builds[1]), outside(builds[2]))
        assert.notDeepEqual(evidence(builds[1]), evidence(builds[2]))
        const invalid = content(id, 'edit')
        const d = invalid.slides[2].data
        if ('rows' in d) {
          assert.ok(evidence(builds[2]).some((o) => o.op === 'add-table'))
        } else {
          d['closing' in d ? 'closing' : 'end'] = 88
          assert.throws(() => createDeck(invalid), /reconcile|must equal closing/)
        }
      }
    },
  )
}

const bin = process.env.XDOC_TEST_BIN
const live = { skip: !bin }
test('inventory binds every showcase to registered page types and slide objects', live, () => {
  const { catalog, byRole } = JSON.parse(
    execFileSync(process.execPath, [join(root, 'tools/deckkit-inventory.mjs')], {
      maxBuffer: 32 * 1024 * 1024,
    }),
  )
  const { entries } = JSON.parse(readFileSync(join(root, 'pptx-nova/assets/deckkits/catalog.json')))
  assert.deepEqual(
    catalog.map((k) => k.id),
    entries.map((k) => k.id),
  )
  assert.ok(
    byRole.evidence.some((r) => r.id === 'biennale-yellow' && r.type === 'biennaleEvidenceSlide'),
  )
  for (const [i, kit] of catalog.entries()) {
    assert.deepEqual(Object.keys(kit.types), Object.keys(entries[i].layoutContract.slideTypes))
    const pages = Object.values(kit.types).flatMap((t) => t.observed)
    assert.ok(pages.length && pages.every((p) => Object.keys(p.objects).length))
    for (const [type, t] of Object.entries(kit.types)) {
      assert.ok(byRole[t.role ?? type].some((r) => r.id === kit.id && r.type === type))
    }
  }
})

// Exercise rendered native output independently of delivery eligibility.
// A development preview never changes catalog status or approves a release.
test('xdoc changes only the scenario slide in the comparison excerpts', live, async (t) => {
  const tmp = join(root, '.tmp')
  mkdirSync(tmp, { recursive: true })
  const run = mkdtempSync(join(tmp, 'deckkit-comparison-'))
  t.diagnostic(run)
  const xdoc = (...args) =>
    JSON.parse(
      execFileSync(bin, ['pptx', ...args, '--json'], {
        env: { ...process.env, XDOC_FIELD_DATE: process.env.XDOC_FIELD_DATE || '2026-12-26' },
        maxBuffer: 32 * 1024 * 1024,
      }),
    )
  for (const id of groups.flat()) {
    const { createDeck } = await load(id)
    const [, before, after] = scenarios.map((topic) => {
      const dir = join(run, id, topic)
      mkdirSync(dir, { recursive: true })
      const patch = join(dir, 'patch.json'),
        deck = join(dir, 'deck.pptx')
      writeFileSync(patch, JSON.stringify(createDeck(content(id, topic)).patch))
      xdoc('apply', '-p', patch, '-o', deck, '--dry-run')
      xdoc('apply', '-p', patch, '-o', deck)
      const { slides } = xdoc('inspect', deck)
      assert.equal(slides.length, 4)
      assert.ok(slides[1].shapes.some((s) => s.shapeType === 'chart'))
      const labels = slides[2].shapes.map((s) => s.textPreview).join(' ')
      assert.match(labels, topic === 'edit' ? /− 4 = 80/ : /\+ 4 = 88/)
      // A correct caption can coexist with stale labels or stale table cells.
      const facts = slides[2].shapes.flatMap((s) => s.fontFacts ?? [])
      if (id === 'warm-clay') {
        const row = facts.filter((f) => f.scope === 'tableCell' && f.row === 3)
        const cell = (column) => row.find((f) => f.column === column)?.text
        assert.equal(cell(1), topic === 'edit' ? '-4' : '4')
        assert.equal(cell(4), topic === 'edit' ? 'Review' : 'Ready')
      } else {
        const values = facts.map((f) => f.text?.replace(/ (orders|visits)$/, ''))
        assert.ok(values.includes(topic === 'edit' ? '-4' : '+4'))
        assert.ok(values.includes(topic === 'edit' ? '80' : '88'))
      }
      xdoc(
        'visual-audit',
        '--candidate',
        deck,
        '--visual-mode',
        'create',
        '--rendered-contrast',
        'standard',
        '--output-dir',
        join(dir, 'render'),
        '--detail',
        'summary',
      )
      const png = (i) => readFileSync(join(dir, 'render/candidate/slide-' + (i + 1) + '.png'))
      return { slides, png, deck }
    })
    const diff = xdoc('diff', before.deck, after.deck, '--detail', 'full')
    writeFileSync(join(run, id, 'diff.json'), JSON.stringify(diff))
    assert.equal(diff.summary.slideChanged, 1)
    for (const i of [0, 1, 3]) assert.deepEqual(before.slides[i], after.slides[i])
    for (const i of [0, 1, 2, 3])
      assert.equal(before.png(i).equals(after.png(i)), i !== 2, id + ' slide ' + (i + 1))
  }
})
