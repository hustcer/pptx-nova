// M6.4: edit the middle title in a bound motion study, keeping both adjacent pairs.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { verifyStableObjects } from '../pptx-nova/scripts/lib/create/request-readback.mjs'
import { verifyRouteMotion } from '../pptx-nova/scripts/lib/create/route-motion.mjs'
import { verifyRouteStudy } from '../pptx-nova/scripts/lib/create/route-readback.mjs'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import {
  comparePages,
  routeEditReports,
  verifyTitleEdit,
  verifyRouteTitle,
} from './lib/route-edits.mjs'
import { openRouteStudy } from './lib/route-rehearsal.mjs'
import { playRoute } from './lib/route-powerpoint.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { writeJson } from './tests/helpers/common.mjs'

const [dir, destination, playback, ...extra] = process.argv.slice(2)
if (!dir || !destination || extra.length || (playback && playback !== '--powerpoint'))
  throw Error('Usage: node tools/route-edit-study.mjs <motion-dir> <fresh-dir> [--powerpoint]')
const root = resolve(destination)
const candidate = join(root, 'candidate.pptx')
const { input, study, load, checkBinding } = openRouteStudy(dir, [
  'deck_lock.json',
  'patch.json',
  'choreography.json',
])
mkdirSync(root)
const { xdoc, version } = studyRunner(root)
assert.equal(study.version, version)
const file = (name) => join(root, name + '.json')
const { phase, preview } = routeEditReports(root, xdoc, study.date)
const sourceText = '从入口到出口，为什么要绕行？'
const text = '原路线从分拣到装箱，为什么要先到 C 复核？'
const before = phase('inspect', 'inspect', input)
const title = verifyRouteTitle(before, sourceText)
const { id, name } = title
writeJson(file('edit'), {
  schemaVersion: 'pptx-patch/v1',
  ops: [{ op: 'set-run', slide: 1, shape: { id }, paragraph: 0, run: 0, sourceText, text }],
})
const apply = ['apply', '-i', input, '-p', file('edit'), '-o', candidate]
verifyTitleEdit(phase('dry-run', ...apply, '--dry-run'), title)
checkBinding()
verifyTitleEdit(phase('apply', ...apply), title)
const candidateHash = fileSha256(candidate)
const after = phase('final-inspect', 'inspect', candidate)
assert.equal(verifyRouteTitle(after, text).id, id)
verifyStableObjects(before, after, [name])
const pair = ['--source', input, '--candidate', candidate]
const diff = phase('diff', 'diff', ...pair, '--detail', 'full')
const changes = diff.slides.flatMap((slide, index) =>
  slide.shapeChanges
    .filter((change) => change.conclusion !== 'unchanged')
    .map((change) => [index, change.baseline?.name, change.target?.name, change.categories]),
)
assert.deepEqual(changes, [[1, name, name, ['text']]])
assert.ok(phase('style', 'i18n-style-diff', ...pair).agentGate.passed)
const { summary } = phase('vision', 'vision-diff', ...pair)
assert.equal(summary.newIssueCount, 0)
assert.equal(summary.worsenedIssueCount, 0)

const { continuity } = verifyRouteStudy(
  candidate,
  after,
  load('patch'),
  load('deck_lock').routeStudy,
)
const motion = verifyRouteMotion(continuity, after, load('choreography'), (from, to) =>
  phase('morph', 'morph-check', candidate, '--from-slide', String(from), '--to-slide', String(to)),
)
assert.deepEqual({ ...continuity, motion }, load('route-continuity'))
const pages = comparePages(preview('before', input), preview('after', candidate), [
  false,
  true,
  false,
])
checkBinding()
assert.equal(fileSha256(candidate), candidateHash)
if (playback) writeJson(file('playback'), playRoute(candidate, candidateHash, motion))
writeJson(file('study'), {
  version,
  date: study.date,
  source: study.candidateHash,
  candidate: candidateHash,
  sourceText,
  text,
  pages,
  motion,
  semanticStatus: diff.agentGate.semanticStatus,
  unsupportedRegions: diff.summary.unsupportedRegions,
})
console.log('Verified route edit', root)
