import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { pagePath } from '../../lib/study-evidence.mjs'
import { fileSha256 } from '../../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { runNode, runNodeStatus, writeJson } from '../helpers/common.mjs'

test('reading alternates arms, binds the image, and scores only finished first exposures', () => {
  const dir = mkdtempSync(join(tmpdir(), 'reading-'))
  const call = (action, ...args) => ['tools/create-reading.mjs', action, dir, 'one', ...args]
  const key = [0, 1, 2, 3].map((i) => {
    const path = join(dir, '0' + 'BA'[i % 2], pagePath(i + 4))
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, String(i))
    return {
      block: 0,
      page: i + 4,
      correct: 15,
      gate: 'B',
      images: { ['BA'[i % 2]]: fileSha256(path) },
    }
  })
  writeJson(join(dir, 'key.json'), key)
  runNode(call('start', 'agent', 'BA'))
  runNodeStatus(call('start', 'agent', 'BA'), 1)
  runNodeStatus(call('answer', '15'), 1)
  for (let i = 0; i < 4; i++) {
    const result = runNode(call('next')).stdout
    assert.match(result, /How many minutes at gate B/)
    if (!i) {
      runNodeStatus(call('next'), 1)
      runNodeStatus(call('answer', 'NaN'), 1)
      runNodeStatus(call('score'), 1)
    }
    runNode(call('answer', i % 2 ? '12' : '15'))
    runNodeStatus(call('answer', '15'), 1)
  }
  const { A, B } = JSON.parse(runNode(call('score')).stdout)
  assert.equal(A.accuracy, 0)
  assert.equal(A.correctMedianMs, null)
  assert.equal(B.accuracy, 1)
  assert.equal(B.correctMedianMs, (B.rows[0].ms + B.rows[1].ms) / 2)
  writeFileSync(join(dir, 'reader-one', '1.png'), 'replaced')
  assert.match(runNodeStatus(call('score'), 1).stderr, /Reader image changed/)
})
