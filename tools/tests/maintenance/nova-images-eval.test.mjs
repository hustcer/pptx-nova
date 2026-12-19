import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fixture } from '../helpers/image-inputs.mjs'
import { writeJson, runNode, runNodeStatus } from '../helpers/common.mjs'
import { json } from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../../../pptx-nova/scripts/lib/images/workflow.mjs'
import { descendants } from '../../../pptx-nova/scripts/lib/images/dependencies.mjs'
import { assessDeck, reviewForm } from '../../../pptx-nova/scripts/lib/images/deck-review.mjs'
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
      const edits = json(f.file(root + 'edits.json'))
      assert.equal(edits.cases.length, 4)
      for (const scenario of edits.cases) {
        if (scenario.selectAlternate) {
          assert.deepEqual(descendants(anchored.items, scenario.id), scenario.cascade)
          continue
        }
        if (scenario.scope === 'subject') {
          const revision = json(f.file(root + scenario.revision + '.json'))
          assert.deepEqual(revision.items, anchored.items)
          assert.notDeepEqual(revision.subjects, anchored.subjects)
          assert.deepEqual(
            revision.items.filter((i) => i.subjectIds.includes(scenario.id)).map((i) => i.id),
            scenario.changed,
          )
          continue
        }
        const diff = await execute('diff', {
          'run-dir': f.file(root + 'check-' + scenario.source),
          config: f.file('dev/offline.json'),
          scope: scenario.scope,
          [scenario.scope]: scenario.id,
          plan: f.file(root + scenario.revision + '.json'),
        })
        assert.deepEqual(diff.changed, scenario.changed)
        assert.deepEqual(
          diff.impact
            .filter((p) => !diff.changed.includes(p.placementId))
            .map((p) => p.placementId),
          scenario.preserve,
        )
      }
      const faults = json(f.file(root + 'faults.json'))
      const repair = json(f.file(root + faults.isolatedRepair.revision))
      assert.notEqual(repair.items[2].prompt, anchored.items[2].prompt)
      repair.items[2].prompt = anchored.items[2].prompt
      assert.deepEqual(repair, anchored)
      const deck = {
        evidence: 'fixture',
        media: { violations: [] },
        pages: brief.slides.map((_, i) => ({
          slide: i + 1,
          png: 'fixture-' + i,
          rows: anchored.items
            .flatMap((t) => t.placements)
            .filter((p) => anchored.slideMap[p.slideKey] === i),
        })),
      }
      const form = reviewForm(deck)
      form.reviewer = 'human'
      form.overview = 'Development faults'
      for (const link of form.continuity ?? [])
        for (const check of link.checks)
          Object.assign(check, { result: 'match', observation: 'Fixture' })
      for (const p of form.pages) for (const key of Object.keys(p.checks)) p.checks[key] = 'Fixture'
      for (const { slide, expectedCascade, ...finding } of faults.faults) {
        assert.deepEqual(descendants(anchored.items, finding.placementId), expectedCascade)
        form.pages[slide - 1].findings.push(finding)
      }
      const result = assessDeck(deck, form)
      assert.equal(result.status, 'needs-repair')
      assert.deepEqual(
        result.diagnostics.map((d) => d.slide),
        [1, 3, 5],
      )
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
