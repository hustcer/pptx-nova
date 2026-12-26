import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { canonicalSha256V1 as hash } from '../../pptx-nova/scripts/lib/runtime/canonical-json.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
import { read, save, need, same, evidence } from './study-evidence.mjs'
import { studyRunner } from './study-runner.mjs'
import { runtime, applyScoped, verifyTextEdits } from './study-edits.mjs'
import { buildInput, transferPlan } from './transfer-study.mjs'
import { protocol, checkDesign, keyFor } from './comparative-study.mjs'

export const fixture = (name) =>
  read(new URL('../tests/fixtures/design-roadmap/comparative-' + name + '.json', import.meta.url))
export const cases = fixture('cases'),
  packets = fixture('packets')
export function freeze() {
  checkDesign(cases, packets)
  same(
    fileSha256(new URL('./comparative-study.mjs', import.meta.url)),
    '3e6e467f8e00c0af1604673cde6e3a3ac1a8cb2c8faa19bb52b2d51b4c840c40',
    'Changed policy',
  )
  const setup = hash({ protocol, cases, packets })
  same(
    setup,
    'a4ca67d61e5567c0e988ee35316eedcad1bbb5b8db033e2ea0a543dc72e828f0',
    'Changed cases or allocation',
  )
  return setup
}
export function inputFor(b) {
  const cn = /[\u4e00-\u9fff]/.test(b.title)
  const body = b.support
  const items = [b.value, b.pair ?? b.support, b.lead]
  if (!b.control) {
    const [name, value] = keyFor(b, 'claim')
    for (const text of [b.value, b.claim, b.pair])
      need(text.includes(name) && text.includes(String(value)), 'Missing winner')
    need(
      b.names.every((n, i) => b.pair.includes(n) && b.pair.includes(String(b.values[i]))),
      'Missing pair',
    )
  }
  const { source, plan } = buildInput(
    {
      ...b,
      body,
      items,
      mark: '∴',
      audience: cn ? '项目负责人' : 'Project owner',
      heading: cn ? '比较记录' : 'Test record',
      A: { lead: b.lead, takeaway: b.value, support: b.support },
    },
    'A',
  )
  plan.lock.designStudy.topic = 'comparative'
  return { source, plan }
}

export function checkEdit(base, edited, plan) {
  same(
    plan.targets.map((t) => t.resolvedIdentity.name),
    ['S2_Quote'],
    'Unexpected target',
  )
  same(
    plan.patch.ops.map((op) => Object.keys(op).sort()),
    [['op', 'paragraph', 'run', 'shape', 'slide', 'sourceText', 'text']],
    'Only replace the closing text',
  )
  same(edited.pages.slice(0, 2), base.pages.slice(0, 2), 'Changed opening or middle')
  need(edited.pages[2] !== base.pages[2], 'Invisible edit')
}
export function makeCase(root, b) {
  const dir = join(root, b.id)
  mkdirSync(dir)
  const { source, plan } = inputFor(b)
  const base = b.control ?? 'value'
  studyRunner(dir).create(base, source, plan)
  const folder = join(dir, base),
    anchor = join(folder, 'candidate.pptx')
  const { pages, pptx: deck } = evidence(folder)
  const original = read(join(folder, 'design-inspect.json'))
  const result = { [base]: { deck, pages } }
  if (!b.control)
    for (const arm of ['claim', 'pair']) {
      const proposal = {
        assessment: 'Compare the final statement with the same page layout.',
        changes: [
          {
            role: 'takeaway',
            text: b[arm],
            reason: 'Vary the available evidence.',
            enlarge: false,
          },
        ],
      }
      const target = join(dir, arm)
      mkdirSync(target)
      const edit = transferPlan(original, proposal)
      const run = applyScoped(target, anchor, deck, [3], (inspect) => {
        same(inspect.slides, original.slides, 'Native input drift')
        return edit
      })
      const edited = verifyTextEdits({
        dir: target,
        source: anchor,
        parent: result[base],
        pages: [3],
        plan: edit,
        run,
      })
      checkEdit(result[base], edited, edit)
      result[arm] = edited
    }
  return result
}
export function renderComparisons(root) {
  const identity = runtime(),
    setup = freeze(),
    records = {}
  mkdirSync(root)
  for (const b of cases) {
    records[b.id] = makeCase(root, b)
    console.log(b.id)
  }
  const result = { identity, setup, records }
  save(join(root, 'results.json'), result)
  return result
}
