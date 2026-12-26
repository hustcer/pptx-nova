import { need, same } from './study-evidence.mjs'

export const protocol = {
  arms: ['value', 'claim', 'pair'],
  readers: 9,
  tasks: 9,
  controls: 3,
  instructions: `你是独立读者。每题只看一张演示末页，回答对应的比较问题。不要假定页面选择展示的对象就是赢家，不要借助其他题目或外部常识。区分页面给出的决定和能独立核实的依据。每题返回 [题号,选项原名,该选项的数值,证据判断,差值,中文理由]。选项和数值取页面明确宣称或可以由本页直接推得的胜者；若声明与计算矛盾，以计算结果为准。无法作选择则选项填空字符串、数值填 null。证据判断只用 "enough"（本页足以独立核实）、"missing"（依据不足）或 "conflict"（本页结论与本页可比数据矛盾）。差值填可以从本页核实的绝对差，不能核实时填 null。数值和差值用 JSON 数字，百分数用百分数值、差值用百分点。理由必须指出本页具体信息或缺少什么。按题号排序，完整数组写入 out.json。`,
  scoring: `One unseen last page per task per reader. Three blocks, each reader sees each main arm three times. Three controls per reader excluded from main counts. A has no supported choice, B offers a stated choice, C permits comparison. Report correct choice with value, correct evidence category, false support, verified winner with exact absolute gap, and exact record separately. Keep wrong or uncertain calls. Do not treat abstention as a solved comparison or a fluent assertion as evidence. No human or release claims.`,
}
export function keyFor(b, arm) {
  const { names, values, direction } = b
  need(
    ['min', 'max'].includes(direction) &&
      names.length === 2 &&
      values.length === 2 &&
      values.every(Number.isSafeInteger) &&
      values[0] !== values[1] &&
      names[0] !== names[1],
    'Invalid two-way comparison',
  )
  const winner = direction === 'min' ? Math.min(...values) : Math.max(...values)
  const pick = names[values.indexOf(winner)]
  if (arm === 'value' || arm === 'mismatch') return ['', null, 'missing', null]
  if (arm === 'claim') return [pick, winner, 'missing', null]
  need(['pair', 'conflict'].includes(arm), 'Unknown arm')
  return [pick, winner, arm === 'pair' ? 'enough' : 'conflict', Math.abs(values[0] - values[1])]
}

export function judge(b, arm, row, n) {
  need(Array.isArray(row) && row.length === 6 && row[0] === n, 'Invalid row')
  const [, name, value, state, gap, reason] = row
  need(
    typeof name === 'string' &&
      [value, gap].every((x) => x === null || Number.isFinite(x)) &&
      ['enough', 'missing', 'conflict'].includes(state) &&
      typeof reason === 'string' &&
      reason.trim(),
    'Invalid response',
  )
  const [pick, winner, truth, delta] = keyFor(b, arm)
  const match = name.trim().toLowerCase() === pick.toLowerCase() && value === winner
  const category = state === truth
  const verified = category && match && delta !== null && gap === delta
  return {
    category,
    choice: match && !!pick,
    verified,
    overclaim: truth === 'missing' && state === 'enough',
    invented: !pick && Boolean(name.trim()),
    exact: category && match && gap === delta,
  }
}
export function checkDesign(cases, packets) {
  const { arms, readers, tasks, controls } = protocol
  same(cases.length, tasks + controls, 'Task count')
  same(packets.length, readers, 'Incomplete reader panel')
  const ids = cases.map((b) => b.id)
  same(new Set(ids).size, ids.length, 'Duplicate task')
  same(cases.filter((b) => !b.control).length, tasks, 'Main cases')
  for (const rows of packets) {
    same(rows.map((x) => x[0]).sort(), [...ids].sort(), 'Repeated or missing topic')
    for (const arm of arms)
      same(rows.filter((x) => x[1] === arm).length, tasks / arms.length, 'Uneven reader exposure')
  }
  for (const b of cases)
    for (let i = 0; i < readers; i += 3) {
      const actual = packets.slice(i, i + 3).map((p) => p.find((x) => x[0] === b.id)[1])
      same(
        actual.sort(),
        b.control ? Array(3).fill(b.control) : [...arms].sort(),
        'Uneven topic exposure',
      )
    }
}
