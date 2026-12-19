import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from '../helpers/image-inputs.mjs'
import { writeJson, runNode, runNodeStatus } from '../helpers/common.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
test('development evaluation prepares five offline cases, isolates edits and scores only complete pairs', async (t) => {
  const f = fixture(t)
  const tool = 'tools/nova-images-eval.mjs'
  const result = JSON.parse(runNode([tool, '--out', f.file('dev')]).stdout)
  assert.equal(result.cases, 5)
  const path = f.file('dev/scorecard.json')
  const card = json(path)
  assert.equal(card.rows.length, 15)
  runNodeStatus([tool, '--score', path], 1)
  for (const row of card.rows) {
    if (row.track === 'local-edit') {
      const root = 'dev/' + row.id + '/'
      const brief = json(f.file(root + 'brief.json'))
      const edit = json(f.file(root + 'edit-request.json'))
      assert.equal(brief.edit, undefined)
      const anchored = json(f.file(root + 'anchored.json'))
      assert.equal(anchored.items[2].references[1].taskId, 'detail')
      for (const item of anchored.items) delete item.references
      assert.deepEqual(anchored, json(f.file(root + 'text.json')))
      assert.notEqual(edit.change, json(f.file(root + 'revised.json')).items.at(-1).prompt)
      const delta = await execute('diff', {
        'run-dir': f.file(root + 'check-plan'),
        config: f.file('dev/offline.json'),
        plan: f.file(root + 'revised.json'),
        placement: 'closing',
      })
      assert.deepEqual(delta.changed, ['closing'])
    }
    for (const side of ['A', 'B']) {
      const r = row[side]
      r.delivered = true
      r.requests = 0
      if (r.scores) for (const key of Object.keys(r.scores)) r.scores[key] = side === 'A' ? 5 : 3
      else Object.assign(r, { targetChanged: true, otherChanges: side === 'A' ? 0 : 1 })
    }
  }
  card.rows[0].A.requests = 1
  card.rows[1].A.delivered = false
  writeJson(path, card)
  const scores = JSON.parse(runNode([tool, '--score', path]).stdout)
  assert.equal(scores.developmentOnly, true)
  assert.deepEqual(
    scores.results.slice(0, 5).map((r) => r.difference),
    [-60, -60, 1, 40, 40],
  )
})
