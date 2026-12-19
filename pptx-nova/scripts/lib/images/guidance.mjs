import { ensure } from './common.mjs'
import { measure } from './geometry.mjs'

// Placement annotations are private by default. Only opt-in vocabulary is
// translated into generated instructions. Never interpolate free-form notes.
const kinds = {
  documentary: [
    '动作自然，保留环境尺度线索，避免摆拍',
    'Use a candid action and recognizable environmental scale cues',
  ],
  product: [
    '保持产品结构、材质和接缝可信，清晰呈现轮廓',
    'Keep the silhouette clear, with coherent materials, joints and construction',
  ],
  architecture: [
    '保持竖线平直、透视统一，地标之间的空间关系清楚',
    'Keep verticals straight, perspective consistent and landmarks spatially legible',
  ],
  character: [
    '保持人物外形、服饰和比例一致，动作清晰可辨',
    'Keep character features, clothing and proportions consistent, with a readable gesture',
  ],
  science: [
    '突出一个机制，因果方向清楚，不虚构部件或标记',
    'Isolate one mechanism and clarify cause and effect without inventing parts or labels',
  ],
  concept: [
    '只用一个视觉隐喻，轮廓清楚，背景克制',
    'Use a single visual metaphor with a legible silhouette and a restrained background',
  ],
}
const shots = {
  wide: ['远景', 'Wide shot'],
  medium: ['中景', 'Medium shot'],
  'close-up': ['近景特写', 'Close-up shot'],
  detail: ['局部细节特写', 'Tight detail shot'],
}
const angles = {
  'eye-level': ['平视', 'Eye level'],
  high: ['高角度俯拍', 'High angle'],
  low: ['低角度仰拍', 'Low angle'],
  overhead: ['垂直俯视', 'Directly overhead'],
  profile: ['正侧视角', 'Side profile'],
  'three-quarter': ['三分之四视角', 'Three-quarter view'],
}
const depth = {
  layered: [
    '前景引导视线，中景放置主体，远景交代环境',
    'Use foreground cues to lead to a middle-distance subject with context in the background',
  ],
  isolated: ['主体独立，轮廓周围留空', 'Isolate the subject with space around its silhouette'],
  flat: ['各元素位于同一平面，避免透视遮挡', 'Use a single plane without perspective occlusion'],
}
function commonCue(placements, key, options, en) {
  const values = new Set(placements.map((p) => p[key]).filter(Boolean))
  ensure(values.size <= 1, 'Conflicting ' + key + ' for a shared image. Split the task.')
  const [value] = values
  if (!value) return
  ensure(Object.hasOwn(options, value), 'Unsupported guided ' + key)
  return options[value][Number(en)]
}

// Intersect the parts of the source that survive all intended crops. Title
// plates occupy an edge. Keep the wider unobstructed side of the image.
export function subjectWindow(placements, size) {
  let left = 0,
    right = 1,
    top = 0,
    bottom = 1
  for (const p of placements) {
    const { crop = {} } = measure(p, size).fit
    left = Math.max(left, crop.left ?? 0)
    right = Math.min(right, 1 - (crop.right ?? 0))
    top = Math.max(top, crop.top ?? 0)
    bottom = Math.min(bottom, 1 - (crop.bottom ?? 0))
    if (p.quietZone) {
      const [x, , w] = p.quietZone
      if (x + w / 2 < 0.5) left = Math.max(left, x + w)
      else right = Math.min(right, x)
    }
  }
  const pct = [
    Math.ceil(100 * left),
    Math.ceil(100 * top),
    Math.floor(100 * right),
    Math.floor(100 * bottom),
  ]
  ensure(pct[2] > pct[0] && pct[3] > pct[1], 'Conflicting subject windows. Split the task.')
  return pct
}

export function guide(item, placements, size, en) {
  const { kind, subjectCount, depth: layers, position, widthPercent } = item.guidance
  ensure(
    !(item.background === 'transparent' && layers === 'layered'),
    'Transparent artwork cannot require a layered scene',
  )
  const phrases = [
    kinds[kind][Number(en)],
    commonCue(placements, 'shot', shots, en),
    commonCue(placements, 'viewpoint', angles, en),
  ]
  if (layers) phrases.push(depth[layers][Number(en)])
  if (subjectCount)
    phrases.push(
      en
        ? 'Show exactly ' +
            subjectCount +
            (subjectCount === 1 ? ' primary subject' : ' primary subjects')
        : '主要主体数量严格为 ' + subjectCount,
    )
  const [l, t, r, b] = subjectWindow(placements, size)
  const width = widthPercent ?? Math.round((r - l) * 0.6)
  ensure(width > 0 && width <= r - l, 'Subject width exceeds the visible area')
  const center =
    Math.round(
      2 *
        ((l + r) / 2 +
          { left: -1, right: 1, center: 0 }[position ?? 'center'] * (r - l - width) * 0.35),
    ) / 2
  phrases.push(
    en
      ? 'Keep essential details within x ' +
          l +
          '–' +
          r +
          '%, y ' +
          t +
          '–' +
          b +
          '% of the source from the top left. Aim for a subject group about ' +
          width +
          '% of the image width, centered at x ' +
          center +
          '%'
      : '以原图左上角为原点，关键细节保持在横向 ' +
          l +
          '–' +
          r +
          '%、纵向 ' +
          t +
          '–' +
          b +
          '% 内，主体整体宽度约占原图 ' +
          width +
          '%，中心横坐标约为 ' +
          center +
          '%',
  )
  return phrases.filter(Boolean)
}
