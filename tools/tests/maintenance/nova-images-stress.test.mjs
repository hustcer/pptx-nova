import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { hash, json, digest } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { routeFor } from '../../../pptx-nova/scripts/lib/images/providers.mjs'
import { makeTasks } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { direct } from '../../../pptx-nova/scripts/lib/images/director.mjs'
import { measure } from '../../../pptx-nova/scripts/lib/images/geometry.mjs'
import { scoreStress, stressInputs, packStress } from '../../nova-images-stress.mjs'

const recorded = json(new URL('../../fixtures/nova-images/stress-results.json', import.meta.url))
const tool = fileURLToPath(new URL('../../nova-images-stress.mjs', import.meta.url))
function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nova-stress-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('host stress run reproduces both generation waves and catches the two undersized frames before dispatch', (t) => {
  const dir = workspace(t)
  const { config, brief } = stressInputs()
  direct(brief, config, join(dir, 'baseline'))
  const read = (folder, n) => json(join(dir, folder, n + '.json'))
  assert.equal(hash(read('baseline', 'plan')), recorded.frozen.planHash)
  // Replay the archived host requests with the original palette, independently
  // of the default used by newly directed decks.
  const replay = read('baseline', 'content')
  replay.meta.photoPalette = 'indigo'
  const original = makeTasks(read('baseline', 'plan'), replay, routeFor(config))
  for (const task of read('baseline', 'prompts').tasks) {
    const event = recorded.events.find((e) => e.n === task.id)
    assert.equal(original.find((t) => t.id === task.id).request.prompt, event.req.prompt)
    assert.equal(
      task.prompt,
      event.req.prompt.replace(
        '#252843, #FBFAF7, #FFC381, #494E91',
        '#2C1C18, #FFFCF5, #FFB632, #96350E',
      ),
    )
  }
  // Reconstruct each isolated first edit without using the archived compiled prompt.
  // The history key is local review provenance and must never reach the host.
  for (const [i, intent] of recorded.frozen.edits.entries()) {
    const plan = read('baseline', 'plan')
    const item = plan.items.find((t) => t.id === 'view' + i)
    const { prompt, goal, kind, change, preserve } = intent
    Object.assign(item, { prompt, useRevisionText: true, variant: 1 })
    const beforeHash = recorded.events.find((e) => e.n === item.id).sha
    Object.assign(item.placements[0], {
      revisionGoal: goal,
      revisionChecks: {
        kind,
        change,
        preserve,
        allowedChanges: [],
        beforeHash,
        originalReference: { history: '0'.repeat(64), format: 'png', role: 'subject' },
      },
    })
    const task = makeTasks(plan, replay, routeFor(config)).find((t) => t.id === item.id)
    assert.equal(task.request.prompt, recorded.events.find((e) => e.n === 'edit' + i).req.prompt)
  }
  const pixels = { width: 1536, height: 1024 }
  const tasks = (folder) =>
    makeTasks(read(folder, 'plan'), read(folder, 'content'), routeFor(config))
  const rejected = tasks('baseline').filter((t) => {
    try {
      measure(t.placements[0], pixels)
      return false
    } catch {
      return true
    }
  })
  assert.deepEqual(
    rejected.map((t) => t.id),
    ['base0', 'view1'],
  )
  for (const p of brief.pages) p.visual.expectedPixels = pixels
  assert.throws(
    () => direct(brief, config, join(dir, 'blocked')),
    /No feasible image dimensions.*base0/,
  )
  brief.pages.unshift({
    id: 'intro',
    label: '观察',
    title: '四个工作空间',
    body: '人物、桌面道具与房间位置。',
  })
  direct(brief, config, join(dir, 'planned'))
  const planned = tasks('planned')
  assert.equal(planned.length, 8)
  for (const t of planned) assert.ok(measure(t.placements[0], pixels).ppi >= 150)
})

test('first responses, repairs and six Create readbacks preserve the tested order and source hashes', () => {
  const { runs, events, followup, report } = recorded
  assert.deepEqual(scoreStress(recorded), report)
  assert.equal(report.accepted, false)
  assert.equal(report.totals['view.all'], 4)
  assert.equal(report.totals['edit.order'], 2)
  assert.equal(report.totals.sequence, 2)
  assert.equal(report.afterRepair, 4)
  assert.equal(report.requests, 14)
  const outputs = [...events, ...followup.events]
  assert.deepEqual(
    runs.map((r) => r.name),
    ['first', 'swapped', 'fixed', 'jpeg/fixed', 'jpeg/interim', 'jpeg/final'],
  )
  for (const [step, r] of runs.entries()) {
    assert.equal(r.rows.length, 8)
    assert.equal(r.mode, 'standard')
    assert.equal(r.gate, step >= 3)
    assert.equal(r.delivery, step === 5)
    assert.deepEqual(
      r.contrast,
      step < 3 ? Array(8).fill('PDF text geometry input exceeds its byte budget') : [],
    )
    assert.match(r.candidate, /^[a-f0-9]{64}$/)
    for (const [j, row] of r.rows.entries()) {
      const index = j % 4
      const task = (j < 4 ? 'base' : 'view') + index
      const repaired = (step >= 4 && index === 1) || (step === 5 && index === 2)
      const n = j < 4 || !step ? task : 'edit' + index + (repaired ? 'retry' : '')
      const e = outputs.find((o) => o.n === n)
      assert.equal(row.placementId, task)
      assert.equal(row.requestHash, e.req.requestHash)
      // The four first edits were encoded as JPEG in the replay. Replacements stayed PNG.
      if (j >= 4 && step >= 3 && !repaired) {
        assert.notEqual(row.contentHash, e.sha)
        assert.equal(row.contentHash, runs[3].rows[j].contentHash)
      } else assert.equal(row.contentHash, e.sha)
      if (step >= 2) assert.ok(row.ppi >= 150)
    }
  }
})

test('stress scores reject substituted inputs, omitted votes, reordered mappings and extra attempts', () => {
  for (const mutate of [
    (d) => d.events.pop(),
    (d) => d.events.push(d.events[0]),
    (d) => d.events[2].req.references.reverse(),
    (d) => (d.events[0].req.prompt += ' altered'),
    (d) => (d.events[2].sha = d.events[1].sha),
    (d) => (d.ballots[2].judge = 'b'),
    (d) => d.ballots[0].rows[1].scores.pop(),
    (d) => d.indices.reverse(),
    (d) => d.followup.events[0].req.references.reverse(),
    (d) => (d.followup.events[0].start = d.events[0].start),
    (d) => {
      d.followup.events[0].req.prompt = 'Discard original requirements'
    },
    (d) => d.followup.indices.reverse(),
    (d) => d.followup.ballots[0].rows.pop(),
  ]) {
    const d = structuredClone(recorded)
    mutate(d)
    assert.throws(() => scoreStress(d))
  }
  const d = structuredClone(recorded)
  delete d.followup
  for (const [i, b] of d.ballots.entries()) {
    const row = b.rows.find((r) => r.id === d.order[d.indices.indexOf(0)])
    row.scores[i] = 0
  }
  const result = scoreStress(d)
  assert.equal(result.totals.sequence, 1)
  assert.equal(result.totals.anchor, 4)
  assert.equal(result.totals['view.identity'], 4)
})

test('anonymized stress packets bind scene IDs to originals even after shuffling', (t) => {
  const dir = workspace(t)
  const save = (name, obj) => writeFileSync(join(dir, name), JSON.stringify(obj))
  save('freeze.json', recorded.frozen)
  for (const { n, start, req, end } of recorded.events) {
    const bytes = Buffer.from('fixture ' + n)
    writeFileSync(join(dir, n + '.png'), bytes)
    const copy = structuredClone(req)
    if (copy.references)
      copy.references.forEach((r, i) => {
        r.contentHash = digest('fixture ' + (i ? 'view' : 'base') + n.at(-1))
      })
    const {
      references,
      taskId: _id,
      purpose: _purpose,
      filename: _file,
      requestHash: _hash,
      ...request
    } = copy
    copy.requestHash = hash(references ? { ...request, references } : request)
    save(n + '.start.json', { n, start, req: copy })
    save(n + '.end.json', { n, end, sha: digest(bytes) })
  }
  packStress(dir)
  const packet = json(join(dir, 'blind/rubric.json'))
  for (const judge of ['a', 'b', 'c'])
    save(judge + '.json', {
      judge,
      rows: packet.cases.map(({ id }) => ({ id, scores: Array(11).fill(1), note: 'Fixture' })),
    })
  const score = () => execFileSync(process.execPath, [tool, 'score', dir], { stdio: 'pipe' })
  score()
  assert.equal(json(join(dir, 'result.json')).report.accepted, true)
  const path = join(dir, 'blind', packet.cases[0].id + '-2.png')
  assert.ok(readFileSync(path).length)
  writeFileSync(path, 'changed')
  assert.throws(score, /Changed blind image/)
})
