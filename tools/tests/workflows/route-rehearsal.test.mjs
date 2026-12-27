import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { planRouteStudy } from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { verifyPlayback, verifyRoutePdf } from '../../lib/route-rehearsal.mjs'
import { repoRoot, runNode } from '../helpers/common.mjs'

const read = (path) => JSON.parse(readFileSync(path))
test('the print proposal keeps proofing and skips only approval, including in the static PDF', () => {
  const task = read(new URL('../fixtures/design-roadmap/print-proof.json', import.meta.url))
  const { content } = planRouteStudy(task)
  // Derive expected reading order from the brief, independently of the generated panels.
  const panels = [
    'L 排版 P 打样 Q 签样 I 印刷',
    'P 打样 Q 签样 I 印刷',
    '原路线 L 排版 P 打样 Q 签样 I 印刷\n提议路线 L 排版 P 打样 I 印刷',
  ]
  const pages = task.copy.map(({ label, title, body }, i) => ({
    page: i + 1,
    text: [label, title, body, task.caption, panels[i]].join('\n'),
  }))
  const pdf = {
    schemaVersion: 'pdf-text/v1',
    pageCount: 3,
    pages,
    summary: { missingUnicodeCharCount: 0, unicodeMapErrorCount: 0 },
  }
  verifyRoutePdf(pdf, content)
  for (const mutate of [
    (p) => p.pages.reverse(),
    (p) => (p.pages[2].text = p.pages[2].text.replace('Q 签样 I', 'I')),
    (p) =>
      (p.pages[2].text = p.pages[2].text.replace('提议路线 L 排版 P 打样 I', '提议路线 L 排版 I')),
    (p) => p.summary.missingUnicodeCharCount++,
    (p) => p.summary.unicodeMapErrorCount++,
  ]) {
    const bad = structuredClone(pdf)
    mutate(bad)
    assert.throws(() => verifyRoutePdf(bad, content), assert.AssertionError)
  }
})

test('continuous playback rejects skipped slides, timed advances and leftover motion', () => {
  const order = [1, 2, 3]
  const observations = order.map(() => ({
    transition: 'entry effect none',
    durationMs: 2000,
    automatic: 'false',
    reveals: [],
  }))
  const report = { enabled: 'true', observations, order }
  verifyPlayback(report)
  assert.throws(() => verifyPlayback({ ...report, order: [1, 3, 3] }))
  observations[0].automatic = 'true'
  assert.throws(() => verifyPlayback(report))
  observations[0].automatic = 'false'
  observations[1].transition = 'entry effect fade'
  observations[1].durationMs = 300
  assert.throws(() => verifyPlayback(report))
  const motion = order.map((slide) => ({
    slide,
    transition: slide === 2 ? 'fade' : null,
    durationMs: 300,
    reveals: [],
  }))
  verifyPlayback(report, motion)
  assert.throws(() => verifyPlayback({ ...report, enabled: 'false' }, motion))
  observations[1].reveals.push({ name: 'Q', effect: 'animation type fade', durationMs: 350 })
  assert.throws(() => verifyPlayback(report, motion))
  observations[1].transition = 'entry effect none'
  assert.throws(() => verifyPlayback(report))
})

test(
  'live rehearsal preserves the same three static pages and focus across both editions of each story',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const root = join(mkdtempSync(join(tmpdir(), 'route-shows-')), '01')
    runNode([join(repoRoot, 'tools/route-study.mjs'), 'rehearsal', root])
    for (const [id, focus, transition, effects] of [
      ['route', 'C', 'morph', [0, 0, 4]],
      ['print-proof', 'Q', 'fade', [0, 4, 0]],
    ]) {
      const { motion, reduced } = read(join(root, id + '-rehearsal.json'))
      assert.equal(motion.focus, focus)
      assert.deepEqual(motion.transitions, [null, transition, 'fade'])
      assert.deepEqual(motion.effects, effects)
      assert.deepEqual(reduced.transitions, [null, null, null])
      assert.deepEqual(reduced.effects, [0, 0, 0])
      assert.notEqual(motion.candidate, reduced.candidate)
      assert.equal(motion.png.length, 3)
      assert.deepEqual(motion.png, reduced.png)
      assert.deepEqual(motion.actors, reduced.actors)
    }
  },
)
