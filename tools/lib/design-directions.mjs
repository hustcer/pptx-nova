import { readFileSync } from 'node:fs'
import { planRequestStory } from '../../pptx-nova/scripts/lib/create/request-story.mjs'
import { planRouteStudy } from '../../pptx-nova/scripts/lib/create/route-study.mjs'
import { operationsSource } from '../tests/helpers/operations-pilot.mjs'
import { routeBaseline } from './route-baseline.mjs'

export const directions = {
  operations: {
    paired: {
      focus: 4,
      anchor: '两组同序季度柱',
      action: '在两图中核对首尾季度的反向变化',
      risk: '把两条纵轴当成同一单位',
    },
    single: {
      focus: 4,
      anchor: '全宽失败次数及深色末柱',
      action: '先找末季，再从上方文字复核规模',
      risk: '忽略请求量或丢失比较基准',
    },
  },
  route: {
    baseline: {
      focus: 3,
      anchor: '留空的站位',
      action: '按原有顺序查缺站',
      risk: '没有连线时看不出提案如何直达',
    },
    path: {
      focus: 1,
      anchor: '折返点 C',
      action: '沿五站走一遍，再核对跳过的站',
      risk: '等到末页才看到决策问题',
    },
    compare: {
      focus: 1,
      anchor: '左右路线之间消失的折返',
      action: '先找差异，再回到原路径核对交接',
      risk: '第一屏同时看两组小站点，末页可能被误读成新流程',
    },
  },
}
export function directionPlan(topic, name, revision = false) {
  if (!Object.hasOwn(directions, topic) || !Object.hasOwn(directions[topic], name))
    throw Error('Unknown direction')
  if (topic === 'operations') {
    const source = operationsSource()
    return {
      source,
      plan: planRequestStory(source, { paired: name === 'paired', showDelta: revision }),
    }
  }
  const source = JSON.parse(
    readFileSync(new URL('../tests/fixtures/design-roadmap/route.json', import.meta.url)),
  )
  if (name === 'baseline') return { source, plan: routeBaseline(source) }
  const task = structuredClone(source)
  if (name === 'compare') {
    task.comparisonFirst = true
    task.copy[2].label = '01   /   同尺度对照'
    task.copy[0].label = '02   /   原路线'
    task.copy[1].label = '03   /   原有交接'
  }
  if (revision) {
    task.copy[1].title = '绕过 C 后，谁来复核？'
    task.copy[1].body = '图中是原有交接。提案让 B 直达 D，复核责任尚未确定。箭头只表示交接顺序。'
  }
  return { source, plan: planRouteStudy(task) }
}
