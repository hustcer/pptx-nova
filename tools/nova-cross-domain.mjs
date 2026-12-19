// Batch 31. Keep panel inputs separate from revisions and machine checks.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { digest, json } from '../pptx-nova/scripts/lib/images/common.mjs'
import { readPptxPackage } from '../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { measure, score } from './nova-longform.mjs'

const versions = [/^现行$/, /^候选$/]
export const cases = {
  1: {
    control: [87, 74],
    candidate: [95, 86],
    revision: 79,
    threshold: 84,
    labels: [versions, [/^常规线路$/, /^偏远线路$/]],
  },
  2: {
    control: [91, 73],
    candidate: [96, 81],
    revision: 89,
    threshold: 85,
    labels: [versions, [/^平日$/, /^节假日$/]],
  },
  3: {
    control: [84, 77],
    candidate: [93, 88],
    revision: 82,
    threshold: 88,
    labels: [versions, [/^线上申请$/, /^线下代办$/]],
  },
}
const ids = Object.keys(cases)
const judges = ['iris', 'jade', 'onyx']
const all = (n) => [n, ...n.children.flatMap(all)]
const attr = (node, k) => node?.attrs.find((a) => a.local === k)?.value
const find = (n, key) => all(n).find((e) => e.local === key)

// Count only endpoints that reference distinct, unique native nodes on this
// page. Attachment alone says nothing about direction or intended routing.
export function connectorCounts(tree) {
  const nodes = all(tree)
  const targets = nodes
    .filter((n) => ['sp', 'grpSp', 'graphicFrame'].includes(n.local))
    .map((n) => attr(find(n, 'cNvPr'), 'id'))
  const links = nodes.filter((n) => n.local === 'cxnSp')
  const bound = links.filter((n) => {
    const ends = ['stCxn', 'endCxn'].map((k) => find(n, k))
    const [start, end] = ends.map((e) => attr(e, 'id'))
    return (
      start !== end &&
      ends.every(
        (e) =>
          attr(e, 'id') &&
          /^\d+$/.test(attr(e, 'idx')) &&
          targets.filter((t) => t === attr(e, 'id')).length === 1,
      )
    )
  })
  return { connectors: links.length, bound: bound.length }
}

export function inspect(path) {
  const pkg = readPptxPackage(path)
  return pkg.slides().map(({ part }, i) => {
    const page = pkg.partTree(part)
    const charts = all(page)
      .filter((n) => n.local === 'chart' && attr(n, 'id'))
      .map((n) => {
        const root = pkg.partTree(pkg.relatedPart(part, attr(n, 'id'), { kind: 'chart' }))
        return Object.fromEntries(
          ['catAx', 'valAx', 'legend', 'dLbls'].map((k) => {
            const block = find(root, k)?.children.find((n) => n.local === 'txPr')
            const size = block && attr(find(block, 'defRPr'), 'sz')
            return [k, size ? Number(size) / 100 : null]
          }),
        )
      })
    return { page: i + 1, ...connectorCounts(page), chartDefaultPt: charts }
  })
}
const study = {
  cases,
  judges,
  inspect,
  byJudge: true,
  audit(dir, side, id, suffix, path, sha) {
    const pkg = readPptxPackage(path)
    const audit = json(join(dir, 'qa-' + side + id + suffix, 'audit.json'))
    assert.equal(audit.subjects[0].sha256, sha)
    const { checks, findings, decision } = audit
    const counts = {}
    for (const f of findings) counts[f.kind] = (counts[f.kind] ?? 0) + 1
    return {
      action: decision.action,
      renderedContrast: checks.find((c) => c.id === 'rendered-contrast').outcome,
      counts,
      slideXml: pkg.slides().map(({ part }) => digest(pkg.partBytes(part))),
    }
  },
  exportTime: (dir, side, id, suffix) => json(join(dir, side, 'timing' + suffix + '.json'))[id],
}
const fileHash = (path) => digest(readFileSync(path))
const protocol = ['rules', 'rubric.txt', 'key.json']
export function collect(dir) {
  const key = json(join(dir, 'key.json'))
  const runs = {},
    sheets = {}
  for (const id of ids) {
    runs[id] = {}
    for (const side of ['nova', 'master']) {
      const letter = side === 'nova' ? key[id] : key[id] === 'A' ? 'B' : 'A'
      runs[id][side] = measure(dir, id, side, letter, study)
    }
    sheets[id] = [1, 2].map((i) => fileHash(join(dir, 'panel', id + '-' + i + '.jpg')))
  }
  const sources = Object.fromEntries(
    [...ids.map((id) => id + '.md'), 'task.txt'].map((name) => [
      name,
      fileHash(join(dir, 'input', name)),
    ]),
  )
  const votes = Object.fromEntries(judges.map((j) => [j, json(join(dir, j + '.json'))]))
  const frozen = Object.fromEntries(protocol.map((p) => [p, fileHash(join(dir, p))]))
  const instructions = {
    'task.txt': readFileSync(join(dir, 'input', 'task.txt'), 'utf8'),
    'rubric.txt': readFileSync(join(dir, 'rubric.txt'), 'utf8'),
    rules: readFileSync(join(dir, 'rules'), 'utf8'),
  }
  return { sources, instructions, frozen, key, votes, runs, sheets }
}

export function replay(data, dir) {
  const report = score(data, dir, study)
  const { key, frozen } = data
  assert.deepEqual(Object.keys(frozen).sort(), [...protocol].sort())
  for (const [name, h] of Object.entries(frozen)) {
    assert.match(h, /^[a-f0-9]{64}$/)
    if (dir) assert.equal(fileHash(join(dir, name)), h)
  }
  assert.equal(digest(JSON.stringify(key)), frozen['key.json'])
  for (const name of ['task.txt', 'rubric.txt', 'rules']) {
    assert.equal(
      digest(data.instructions[name]),
      name === 'task.txt' ? data.sources[name] : frozen[name],
    )
  }
  if (dir) {
    assert.equal(fileHash(join(dir, 'panel', 'rubric.txt')), frozen['rubric.txt'])
    // The judges see only this copy, with no PPTX metadata or revision files.
    const files = [
      ...Object.keys(data.sources),
      'rubric.txt',
      ...ids.flatMap((id) => ['A.json', 'B.json', '-1.jpg', '-2.jpg'].map((s) => id + s)),
    ]
    for (const name of files)
      assert.equal(fileHash(join(dir, 'anonymous', name)), fileHash(join(dir, 'panel', name)))
  }
  for (const id of ids) {
    for (const side of ['nova', 'master']) {
      const row = report[id][side]
      const { records } = data.runs[id][side]
      for (const [index, { detail, charts, audit }] of records.entries()) {
        assert.equal(audit.slideXml.length, 7)
        assert.ok(typeof audit.action === 'string' && audit.action)
        assert.ok(typeof audit.renderedContrast === 'string' && audit.renderedContrast)
        for (const h of audit.slideXml) assert.match(h, /^[a-f0-9]{64}$/)
        for (const count of Object.values(audit.counts))
          assert.ok(Number.isSafeInteger(count) && count > 0)
        assert.equal(detail.length, 7)
        const chartPages = []
        for (const [i, p] of detail.entries()) {
          assert.equal(i + 1, p.page)
          assert.ok(
            Number.isSafeInteger(p.connectors) &&
              Number.isSafeInteger(p.bound) &&
              p.bound >= 0 &&
              p.bound <= p.connectors,
          )
          for (const entry of p.chartDefaultPt) {
            assert.deepEqual(Object.keys(entry).sort(), ['catAx', 'dLbls', 'legend', 'valAx'])
            assert.ok(
              Object.values(entry).every((v) => v === null || (Number.isFinite(v) && v > 0)),
            )
            chartPages.push(i + 1)
          }
        }
        assert.deepEqual(
          chartPages,
          charts.map((c) => c.page),
        )
        const check = row.checks[index]
        // A hit is not proof of an obsolete claim. The community pilot's old
        // minimum is also its unchanged threshold, so keep the page list for review.
        check.otherRatePages = check.stale
        delete check.stale
        check.bound = detail.reduce((s, p) => s + p.bound, 0)
      }
      row.changedXml = records[0].audit.slideXml.flatMap((h, i) =>
        records[1].audit.slideXml[i] === h ? [] : [i + 1],
      )
    }
  }
  // A fixed presentation order per question is not counterbalanced across judges.
  const position = { leftHigher: 0, rightHigher: 0, equal: 0 }
  for (const id of ids) {
    const { nova, master } = report[id]
    for (const [j, n] of nova.byJudge.entries()) {
      const diff = (n - master.byJudge[j]) * (key[id] === 'A' ? 1 : -1)
      position[diff > 0 ? 'leftHigher' : diff < 0 ? 'rightHigher' : 'equal']++
    }
  }
  return { ...report, position }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const fixture = json(new URL('./fixtures/nova-images/cross-domain.json', import.meta.url))
  console.log(JSON.stringify(replay(fixture, process.argv[2]), null, 2))
}
