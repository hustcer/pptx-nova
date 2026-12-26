import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { hash, json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { routeFor } from '../../../pptx-nova/scripts/lib/images/providers.mjs'
import { makeTasks } from '../../../pptx-nova/scripts/lib/images/layout.mjs'
import { direct } from '../../../pptx-nova/scripts/lib/images/director.mjs'
import { measure } from '../../../pptx-nova/scripts/lib/images/geometry.mjs'

function workspace(t) {
  const dir = mkdtempSync(join(tmpdir(), 'nova-stress-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('host layout checks prompt fidelity and rejects undersized frames before dispatch', (t) => {
  const dir = workspace(t)
  const { config, brief, edits, planHash, images, prompts } = json(
    new URL('../../fixtures/nova-images/host-layout.json', import.meta.url),
  )
  direct(brief, config, join(dir, 'baseline'))
  const read = (folder, n) => json(join(dir, folder, n + '.json'))
  assert.equal(hash(read('baseline', 'plan')), planHash)
  // Replay the archived host requests with the original palette, independently
  // of the default used by newly directed decks.
  const replay = read('baseline', 'content')
  replay.meta.photoPalette = 'indigo'
  const original = makeTasks(read('baseline', 'plan'), replay, routeFor(config))
  for (const task of read('baseline', 'prompts').tasks) {
    const prompt = original.find((t) => t.id === task.id).request.prompt
    assert.equal(hash(prompt), prompts[task.id])
    assert.equal(
      task.prompt,
      prompt.replace('#252843, #FBFAF7, #FFC381, #494E91', '#2C1C18, #FFFCF5, #FFB632, #96350E'),
    )
  }
  // Reconstruct each isolated first edit without using the archived compiled prompt.
  // The history key is local review provenance and must never reach the host.
  for (const [i, intent] of edits.entries()) {
    const plan = read('baseline', 'plan')
    const item = plan.items.find((t) => t.id === 'view' + i)
    const { prompt, goal, kind, change, preserve } = intent
    Object.assign(item, { prompt, useRevisionText: true, variant: 1 })
    const beforeHash = images[item.id]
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
    assert.equal(hash(task.request.prompt), prompts['edit' + i])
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
