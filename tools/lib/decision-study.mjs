import { method } from './transfer-study.mjs'
import { need, same } from './study-evidence.mjs'

const limits =
  'lead 尽量控制在中文 22 字或英文 43 字符内，takeaway 中文 15 字或英文 28 字符内，support 中文 26 字或英文 45 字符内。'
const split = `先做决策核查，再写文案。针对同一读者任务拆出两件事，首页要让读者立刻回答哪个选择，末页要让读者凭什么证据、条件或限制核对这个选择。对每项给出具体问题 question、第二页连续原文摘录 source（保留大小写）、当前本页有无直接答案 covered。末页独立阅读应有语境。只改能增加本页可回答问题数的位置。每修一处，先预测增加哪一项和为什么，预测增益为尚未覆盖且本次新覆盖的问题数。先解决最关键的缺口，同等优先时先补首页。已有答案时不得为了整齐改写。第二次若仅重复第一次或没有新收益就停。说明没改的位置为何不值得改。保留核查需要的原文名称、数字、单位、适用条件。输出每行增加 checks:{open:{question,source,covered},proof:{question,source,covered}} 和 gains，gains 是与 changes 同序的数组，每项为 "open" 或 "proof"。reason 写具体新增价值，assessment 写停手原因。不要输出其他字段。`
export const protocol = {
  arms: ['original', 'local', 'first', 'full'],
  local: method.instructions + limits,
  full: method.instructions + limits + split,
  reader: `每题给出首、末两页，上为首页、下为末页。每道题的第一个问题只看首页，第二个问题只看末页。只填该页能明确回答的最短原文片段，数字只填阿拉伯数字，不写单位；无法确定填空字符串。不得从另一页或常识推断。第一轮看完所有题后写入 first.json，每行 [题号,首页答案,末页答案]，所有答案均为字符串。第一轮结束前禁止看补充页。若某题有空项，须在第二轮调出对应编号的中页核查，只对这些题看中页，保留已答内容，填补能确定的空项。第二轮写 final.json，含全部题目，格式相同。另写 opened.json，记录实际调出的题号数组，无则为空数组。`,
  design:
    'Eight unseen three-page cases. Two controls. Same original and edit budget. Each block of four readers sees each case once per arm, two cases per arm per reader. No repeat exposure to a topic within a reader.',
  scoring:
    'One point per correct page-specific answer. Blank and incorrect count zero. Report both questions correct, middle-page requests and post-lookup score separately. Compare full minus local, first minus original and full minus first. Include unchanged cases. No post-hoc edits. Record execution failures and route to original. No auto-promotion.',
}

// Gain is a prediction about one missing answer, never a measure of human utility.
export function planGains(proposal, evidenceText) {
  const { checks, gains, changes } = proposal
  same(Object.keys(checks).sort(), ['open', 'proof'], 'Need two decisions')
  need(
    Array.isArray(changes) &&
      changes.length <= 2 &&
      Array.isArray(gains) &&
      gains.length === changes.length,
    'Invalid gain sequence',
  )
  const covered = new Set()
  for (const [key, { question, source, covered: present }] of Object.entries(checks)) {
    need(
      typeof question === 'string' &&
        question.trim() &&
        typeof source === 'string' &&
        source.trim() &&
        evidenceText.some((s) => s.includes(source)) &&
        typeof present === 'boolean',
      'Unbound decision evidence',
    )
    if (present) covered.add(key)
  }
  const before = covered.size
  const steps = changes.map(({ role, reason, text }, i) => {
    const key = gains[i]
    need(
      key === (role === 'lead' ? 'open' : 'proof') &&
        ['lead', 'takeaway', 'support'].includes(role),
      'Wrong page for gain',
    )
    need(
      !covered.has(key) &&
        typeof text === 'string' &&
        text.trim() &&
        typeof reason === 'string' &&
        reason.trim(),
      'No additional answer',
    )
    covered.add(key)
    return { role, key, delta: 1, after: covered.size }
  })
  return { before, steps, unresolved: Object.keys(checks).filter((k) => !covered.has(k)) }
}
