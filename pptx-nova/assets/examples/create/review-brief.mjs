// Standalone, fictional input example. Run the commands in create/README.md.
import { createOps } from '../../deckkits/shared/core-primitives.kit.mjs'
export function sampleReview({ causal = false } = {}) {
  const source = `# 知识库试点记录
## 故障代码
报码必须精确匹配原始编号。仅按语义相似度检索可能混入不同故障。
## 双路召回
关键词和语义引擎分别检索，排序前按文档版本与编号合并候选。
## 资料治理
过期条目不得进入答复。运营人员按版本核对有效期，找不到有效出处时交给人工。
`
  const question = '知识库是否可以扩大混合检索试点？'
  const chart = {
    page: 2,
    metric: '正确引用率',
    threshold: 85,
    approve: '分批扩大试点',
    hold: '暂缓扩大试点',
    categories: ['故障代码', '自然问句'],
    series: [
      { name: '纯语义', values: [74, 89] },
      { name: '混合检索', values: [91, 82] },
    ],
  }
  const flow = {
    page: 3,
    y: 2.48,
    kind: 'coordination',
    exception: { trigger: '两路都没有有效结果', response: '保留原问题并转交值班人员' },
    steps: [
      { role: 'split', title: '拆分查询', action: '识别故障码', output: '保留原始问句' },
      { role: 'dispatch', title: '双路检索', action: '分查编号和语义', output: '返回两组候选' },
      { role: 'verify', title: '核对来源', action: '逐条检查有效期', output: '剔除过期版本' },
      { role: 'merge', title: '汇总结果', action: '按文档编号去重', output: '附上有效出处' },
    ],
  }
  const citations = [
    { page: 2, heading: '故障代码', anchor: '精确匹配原始编号', claim: '故障代码需要精确匹配' },
    {
      page: 3,
      heading: '双路召回',
      anchor: '关键词和语义引擎分别检索',
      claim: '先分路检索，再核对版本',
    },
    { page: 4, heading: '资料治理', anchor: '过期条目不得进入答复', claim: '没有有效出处就转人工' },
  ]
  if (causal) {
    flow.kind = 'causal'
    flow.hypothesis = '待验证假设：仅凭语义相似度可能误引故障资料'
    flow.exception = { trigger: '故障码不匹配', response: '停止引用并交人工核对' }
    flow.steps = [
      { role: 'cause', title: '编号被忽略', action: '只比对语义', output: '没有核验故障码' },
      {
        role: 'mechanism',
        title: '近义结果混入',
        action: '相似表述排在前',
        output: '候选包含其他机型',
      },
      { role: 'effect', title: '引用偏离问题', action: '选错故障条目', output: '答复与编号不符' },
      { role: 'impact', title: '处置可能延误', action: '现场重新排查', output: '等待人工复核' },
    ]
    citations[1] = {
      page: 3,
      heading: '故障代码',
      anchor: '仅按语义相似度检索可能混入不同故障',
      claim: flow.hypothesis,
    }
    citations[0] = {
      page: 2,
      heading: '双路召回',
      anchor: '按文档版本与编号合并候选',
      claim: '合并候选时保留文档编号',
    }
  }
  const reviewPlan = { question, kind: flow.kind, chart, flow, citations }
  const p = createOps(),
    slides = []
  const ink = '163448',
    teal = '006B62',
    paper = 'FFFFFF'
  const colors = { ink, accent: teal, paper, secondary: '647990', tint: 'EDF5F5', line: '37998F' }
  reviewPlan.palette = {
    ink,
    accent: teal,
    secondary: colors.secondary,
    tint: colors.tint,
    line: colors.line,
  }
  const fonts = { name: 'Arial', eastAsian: 'Microsoft YaHei' }
  let s = -1
  function line(name, x, y, w, h, copy, pt, color = ink, bold = false) {
    p.tx(s, name, x, y, w, h, copy, { ...fonts, size: pt + 'pt', color, bold, italic: false })
  }
  function page(title, section, proof, rhythm) {
    s++
    const dark = s === 0
    p.addSlide(s, dark ? ink : paper)
    slides.push({
      title,
      claimTitle: title,
      type: 'native',
      proofObject: { kind: proof },
      source: '模拟试点记录',
      rhythm,
      layoutIntent: proof,
    })
    line('section', 0.6, 0.43, 11, 0.45, section, 15, dark ? paper : teal, true)
    line('title', 0.6, 0.99, 12, 0.85, title, 30, dark ? paper : ink, true)
    line(
      'source',
      0.6,
      6.75,
      12,
      0.4,
      '知识库试点记录  /  模拟数据，每组 100 题     ·     0' + (s + 1) + '  /  05',
      12,
      dark ? paper : ink,
    )
  }
  page(question, '知识库  /  方案评审', 'decision', 'anchor')
  line('decision', 0.6, 2.52, 8, 1, '{{decision}}', 40, paper, true)
  line(
    'minimum',
    0.6,
    3.85,
    11,
    0.75,
    '最弱组正确引用率为 {{minimum}}，逐组门槛为 {{threshold}}。',
    22,
    paper,
  )
  line(
    'policy',
    0.6,
    5.42,
    11,
    0.6,
    '任一组不达标就保留原方案，单组提升不抵消另一组的风险。',
    17,
    paper,
  )
  page(citations[0].claim, '试点结果  /  两组分别验收', 'column-chart', 'dense')
  line('metric', 0.6, 1.86, 7, 0.48, '正确引用率  /  每组 100 题', 16, teal, true)
  line('threshold', 8.52, 2.54, 4.4, 0.65, '逐组门槛  {{threshold}}', 21, teal, true)
  line('codes', 8.52, 3.53, 4.4, 0.92, '故障代码\n{{baseline.0}}  →  {{candidate.0}}', 19)
  line('queries', 8.52, 4.94, 4.4, 0.92, '自然问句\n{{baseline.1}}  →  {{candidate.1}}', 19)
  page(
    citations[1].claim,
    causal ? '风险推演  /  虚线表示假设，需逐步复核' : '检索链路  /  汇总前的核验',
    'workflow',
    'anchor',
  )
  line(
    'exception',
    0.6,
    5.48,
    12,
    0.65,
    flow.exception.trigger + '时，' + flow.exception.response + '。',
    19,
  )
  page('没有有效出处就转人工', '风险控制  /  资料时效', 'actions', 'dense')
  const rows = [
    ['检索团队', '保留每次召回的文档编号、版本和排序。'],
    ['运营团队', '核对过期与替代关系，记录误用旧版的问句。'],
    ['质检团队', '在同一批题上复测，区分召回遗漏和引用错误。'],
  ]
  rows.forEach(([owner, action], i) => {
    line('owner' + i, 0.6, 2.4 + i * 1.28, 3, 0.58, owner, 20, teal, true)
    line('action' + i, 3.65, 2.4 + i * 1.28, 9, 0.8, action, 18)
  })
  page('周五按最弱组结果决定下一步', '责任与期限  /  评审决议', 'decision', 'breathing')
  line('decision', 0.6, 2.18, 11, 0.8, '{{decision}}', 30, teal, true)
  line('minimum', 0.6, 3.26, 11, 0.65, '当前最弱组 {{minimum}}，门槛 {{threshold}}。', 21)
  line(
    'next',
    0.6,
    4.52,
    11.9,
    1.1,
    '周四由质检提交分组复测清单。周五产品负责人逐项确认，\n达标后分批接入，任一组跌破门槛立即回退。',
    18,
  )
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: question,
    deckProfile: { primary: 'engineering-platform' },
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    artDirection: {
      mode: 'persuade',
      audience: '检索试点负责人',
      idea: question,
      restraint: '仅根据模拟记录讨论试点',
    },
    outline: citations,
    slides,
    reviewPlan,
    colors,
    fonts,
  }
  return { source, lock, base: { schemaVersion: 'pptx-patch/v1', ops: p.ops } }
}
