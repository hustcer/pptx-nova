// Offline replay of the ten paired, same-image decks. Optional private evidence
// checks the original files as well as the anonymous review copies.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest, json } from '../pptx-nova/scripts/lib/images/common.mjs'
import { readPptxPackage } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { checkEdit, inspectDeck } from './lib/nova-image-evidence.mjs'

const topics = json(new URL('./fixtures/nova-images/formal.json', import.meta.url))
const sides = ['nova', 'master']
const weights = [4, 4, 4, 3, 2, 3]
const judges = ['red', 'blue', 'green']
const sha = (s) => assert.match(s, /^[0-9a-f]{64}$/)
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length
const round = (n) => Number(n.toFixed(3))
export function outcome(deltaSum) {
  return deltaSum > 6 ? 'win' : deltaSum < -6 ? 'loss' : 'tie'
}

// Resample whole topics, preserving the three paired ratings within each draw.
function interval(deltas) {
  let state = 20261219
  const draws = Array.from({ length: 10000 }, () =>
    mean(
      deltas.map(() => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0
        return deltas[Math.floor((state / 2 ** 32) * deltas.length)]
      }),
    ),
  ).sort((a, b) => a - b)
  return [round(draws[249]), round(draws[9749])]
}

function slideText(bytes) {
  const pkg = readPptxPackage(bytes)
  function walk(n) {
    return n.local === 't' ? [n.text] : n.children.flatMap(walk)
  }
  return pkg.slides().map(({ part }) => walk(pkg.partTree(part)))
}
const norm = (s) => s.replace(/\s/g, '')
export function evidence(dir, row, side) {
  const { id, key, nova, hashes, titles, words, cap } = row
  const base = join(dir, side + '-' + id + '_ppt169')
  const { steps } = json(join(base, 'data.json'))
  assert.equal(steps.length, 2)
  const panel = join(dir, 'panel', key)
  const letter = side === 'nova' ? nova : nova === 'A' ? 'B' : 'A'
  const anonymous = readFileSync(panel + letter + '.pptx')
  const review = json(panel + '.json')
  assert.deepEqual(review.titles, titles)
  assert.deepEqual(review.photos, row.photos.slice(0, 3))
  const records = steps.map(({ ms, preview, render }, i) => {
    const name = i ? 'edit' : 'initial'
    const bytes = readFileSync(join(base, name + '.pptx'))
    assert.equal(digest(bytes), render.sha256)
    const objects = inspectDeck(bytes)
    assert.equal(objects.length, 5)
    if (!i) assert.deepEqual(inspectDeck(anonymous), objects)
    assert.deepEqual(
      JSON.parse(JSON.stringify(objects)),
      render.pages.map((p) => p.objects),
    )
    const text = slideText(bytes)
    for (const [j, page] of objects.entries()) {
      const png = readFileSync(join(base, name, 'shots', 'slide-00' + (j + 1) + '.png'))
      assert.equal(digest(png), render.pages[j].png)
      const images = page.filter((o) => o.media).map((o) => o.media)
      assert.deepEqual(images, j % 2 ? [] : [hashes[j === 4 && i ? 3 : j / 2]])
      assert.deepEqual(review[letter][j], { text: text[j], pictures: images.length })
      const full = norm(text[j].join(''))
      for (const s of [titles[j], words[j], j ? words[4 + j] : titles[1], cap[j]].filter(Boolean))
        assert.ok(full.includes(norm(s)), id + ' ' + s)
    }
    return { sha: render.sha256, bytes: bytes.length, ms, preview }
  })
  const check = checkEdit(steps[0].render, steps[1].render, 5)
  return { records, anonymous: digest(anonymous), check }
}

export function score({ plan, votes }, dir) {
  if (dir) {
    const original = json(join(dir, 'plan.json'))
    assert.equal(original.length, plan.length)
    for (const [i, row] of plan.entries()) {
      const copy = { ...row }
      for (const k of ['sheet', 'novaResult', 'masterResult']) delete copy[k]
      assert.deepEqual(copy, original[i])
    }
  }
  assert.deepEqual(
    plan.map((r) => r.id),
    topics.map((r) => r[0]),
  )
  const keys = plan.map((r) => r.key).sort()
  assert.equal(new Set(keys).size, 10)
  assert.deepEqual(Object.keys(votes).sort(), [...judges].sort())
  for (const j of judges) {
    assert.deepEqual(Object.keys(votes[j]).sort(), keys)
    if (dir) assert.deepEqual(json(join(dir, j + '.json')), votes[j])
  }
  const results = {}
  const pairs = plan.map((r, i) => {
    const [id, title, claim, limit, a, b, c, e] = topics[i]
    assert.match(r.key, /^[0-9a-f]{8}$/)
    assert.ok(['A', 'B'].includes(r.nova))
    assert.deepEqual(r.photos, [a, b, c, e])
    assert.deepEqual(r.titles.slice(0, 4), [title, claim, b, limit])
    assert.deepEqual(r.cap, [a, null, limit, null, 'AI 概念图'])
    assert.equal(r.titles.length, 5)
    assert.equal(r.words.length, 9)
    for (const s of [...r.words, ...r.titles]) assert.ok(typeof s === 'string' && s.trim())
    assert.equal(r.hashes.length, 4)
    assert.equal(new Set(r.hashes).size, 4)
    r.hashes.forEach(sha)
    sha(r.sheet)
    if (dir) assert.equal(digest(readFileSync(join(dir, 'panel', r.key + '.jpg'))), r.sheet)
    const pair = { id }
    for (const side of sides) {
      const item = r[side + 'Result']
      sha(item.anonymous)
      assert.equal(item.records.length, 2)
      for (const record of item.records) {
        sha(record.sha)
        for (const k of ['ms', 'preview', 'bytes'])
          assert.ok(Number.isSafeInteger(record[k]) && record[k] > 0)
      }
      assert.notEqual(item.records[0].sha, item.records[1].sha)
      assert.deepEqual(item.check, {
        targetChanged: true,
        otherPages: [],
        otherObjects: false,
        passed: true,
      })
      if (dir) assert.deepEqual(evidence(dir, r, side), item)
      const index = (side === 'nova') === (r.nova === 'A') ? 0 : 1
      pair[side] = judges.map((j) => {
        const vote = votes[j][r.key]
        assert.equal(vote.length, 3)
        assert.ok(typeof vote[2] === 'string' && vote[2].trim())
        const scores = vote[index]
        assert.ok(
          Array.isArray(scores) &&
            scores.length === 7 &&
            scores.every((v) => Number.isInteger(v) && v >= 0 && v <= 5),
        )
        return [...scores, weights.reduce((n, w, k) => n + w * scores[k], 0)]
      })
    }
    const diffs = pair.nova.map((a, j) => a[7] - pair.master[j][7])
    return {
      ...pair,
      delta: mean(diffs),
      decision: outcome(diffs.reduce((a, b) => a + b)),
      unanimous: new Set(diffs.map((d) => outcome(3 * d))).size === 1,
    }
  })
  for (const side of sides) {
    const rows = pairs.flatMap((p) => p[side])
    const records = plan.map((r) => r[side + 'Result'].records)
    results[side] = {
      means: rows[0].map((_, i) => round(mean(rows.map((a) => a[i])))),
      cost: [0, 1].map((i) =>
        Object.fromEntries(
          ['ms', 'preview', 'bytes'].map((k) => [k, round(mean(records.map((a) => a[i][k])))]),
        ),
      ),
    }
  }
  return {
    ...results,
    decisions: ['win', 'tie', 'loss'].map((s) => pairs.filter((p) => p.decision === s).length),
    unanimous: pairs.filter((p) => p.unanimous).length,
    delta: round(mean(pairs.flatMap((p) => p.nova.map((v, i) => v[7] - p.master[i][7])))),
    interval95: interval(pairs.map((p) => p.delta)),
    withoutDiningAndBilingual: round(
      mean(pairs.filter((p) => !['dining', 'bilingual'].includes(p.id)).map((p) => p.delta)),
    ),
    pairs: pairs.map(({ id, delta, decision }) => ({ id, delta: round(delta), decision })),
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const data = json(new URL('./fixtures/nova-images/deck-duel.json', import.meta.url))
  console.log(JSON.stringify(score(data, process.argv[2]), null, 2))
}
