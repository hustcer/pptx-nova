export const SCORECARD_RUBRICS = {
  create: [
    { dimension: '需求与内容准确性', weight: 20 },
    { dimension: '最终文件可靠性', weight: 18 },
    { dimension: '验证闭环', weight: 17 },
    { dimension: '视觉设计质量', weight: 15 },
    { dimension: 'DeckKit 与 op 使用正确性', weight: 12 },
    { dimension: '异常恢复与状态管理', weight: 10 },
    { dimension: '流程效率', weight: 8 },
  ],
  refurbish: [
    { dimension: '内容保真', weight: 20 },
    { dimension: '最终文件可靠性', weight: 18 },
    { dimension: '验证闭环', weight: 17 },
    { dimension: '视觉翻新质量', weight: 15 },
    { dimension: 'op 使用正确性', weight: 12 },
    { dimension: '异常恢复与状态管理', weight: 10 },
    { dimension: '流程效率', weight: 8 },
  ],
  translation: [
    { dimension: '翻译完整性与准确性', weight: 20 },
    { dimension: '布局与格式保真', weight: 18 },
    { dimension: '最终文件可靠性', weight: 17 },
    { dimension: '验证闭环', weight: 15 },
    { dimension: '文本替换与布局修复 op 正确性', weight: 12 },
    { dimension: '异常恢复与状态管理', weight: 10 },
    { dimension: '流程效率', weight: 8 },
  ],
}
