import { localInstructions } from './local-edit.mjs'
import { guide } from './guidance.mjs'
import { join } from 'node:path'
import { SKILL_ROOT } from '../runtime/skill-paths.mjs'
import { json, ensure, required, fields } from './common.mjs'
export const presets = json(join(SKILL_ROOT, 'assets/image-renderings/presets.json'))
export function facing({ layoutId }) {
  if (
    ['image-left', 'editorial-left', 'portrait-left', 'feature-left', 'inset-left'].includes(
      layoutId,
    )
  )
    return 1
  if (
    [
      'image-right',
      'editorial-right',
      'hero-split',
      'vertical-rail',
      'feature-right',
      'inset-right',
    ].includes(layoutId)
  )
    return -1
  return 0
}
const revisions = {
  viewpoint: [
    'Move the camera position while keeping fixed objects in place',
    '移动相机位置，保持固定物体的位置不变',
  ],
  action: [
    'Show the decisive moment with the action and its object clearly visible',
    '让动作和作用对象在关键瞬间清晰可见',
  ],
  lighting: [
    'Show the lighting change through consistent shadows and highlights',
    '用一致的阴影和高光表现光照变化',
  ],
  detail: [
    'Keep the requested detail visible at presentation size',
    '确保指定细节在幻灯片尺寸下清晰可见',
  ],
  composition: [
    'Keep the requested arrangement visible inside the final crop',
    '在最终裁切范围内清晰呈现指定构图',
  ],
}
export function compile(plan, item, ratio, placements, instructions, size) {
  const style = plan.style
  fields(style, 'preset medium palette lighting avoid')
  ensure(Object.hasOwn(presets, style.preset), 'Unknown rendering preset')
  const language = plan.promptLanguage ?? 'auto'
  ensure(['auto', 'preserve', 'en', 'zh-CN'].includes(language), 'Invalid prompt language')
  const original = required(item.prompt, 'prompt').trim()
  const source = /\p{Script=Han}/u.test(original) ? 'zh-CN' : 'en'
  const target =
    language === 'auto'
      ? (plan.preferredLanguage ?? source)
      : language === 'preserve'
        ? source
        : language
  ensure(['en', 'zh-CN'].includes(target), 'Unsupported target language')
  const en = target === 'en'
  const subject =
    source === target ? original : required(item.translations?.[target], 'Agent translation')
  for (const term of plan.preserveTerms ?? [])
    ensure(subject.includes(term), 'Translation lost a preserved term')
  const phrases = [presets[style.preset][Number(en)], subject]
  if (item.guidance) phrases.push(...guide(item, placements, size, en))
  const append = (english, chinese, values) => {
    if (values?.length) phrases.push((en ? english : chinese) + values.join(en ? ', ' : '、'))
  }
  if (item.useSceneText) {
    const scene = placements[0].scene
    append('Retain the landmarks: ', '保留场景地标：', scene.landmarks)
    append('Maintain these spatial relations: ', '保持空间关系：', scene.relations)
    append('Maintain the lighting: ', '保持光照：', scene.lighting)
  }
  if (item.useRevisionText) {
    const checks = placements[0].revisionChecks
    phrases.push(revisions[checks.kind][Number(!en)])
    if (checks.localEdit) phrases.push(localInstructions(checks.localEdit, en))
    append('Required changes: ', '必须改变：', checks.change)
    append('Preserve: ', '必须保留：', checks.preserve)
    append('May vary: ', '允许变化：', checks.allowedChanges)
  }
  if (item.useSubjectText)
    for (const profile of placements[0].subjects) {
      phrases.push(
        (en ? 'Keep unchanged: ' : '保持不变：') + profile.invariants.join(en ? ', ' : '、'),
      )
      if (profile.allowedChanges)
        phrases.push(
          (en ? 'May vary: ' : '允许变化：') + profile.allowedChanges.join(en ? ', ' : '、'),
        )
    }
  const roles = {
    style: en ? 'match only the medium, palette and lighting' : '只沿用媒介、配色与光线',
    subject: en
      ? 'preserve the same subject and its distinctive features'
      : '保持主体身份与外观特征一致',
    composition: en ? 'follow the framing and spatial balance' : '沿用取景和空间布局',
  }
  // Keep the selected references, but avoid asking the model to reproduce
  // the very aspect being changed. Private revision notes never affect this.
  const edit = item.useRevisionText && placements[0].revisionChecks.kind
  if (edit === 'lighting')
    roles.style = en
      ? 'match the medium and palette, use the requested lighting'
      : '沿用媒介和配色，按要求调整光照'
  if (edit === 'viewpoint' || edit === 'composition')
    roles.composition = en
      ? 'keep spatial relationships, use the new framing'
      : '保持空间关系，采用新取景'
  for (const [i, r] of (instructions?.references ?? []).entries())
    phrases.push((en ? 'Reference ' : '参考图 ') + (i + 1) + (en ? ': ' : '：') + roles[r.role])
  for (const r of instructions?.fallbacks ?? []) phrases.push(r.fallback)
  const lighting = edit === 'lighting' ? undefined : style.lighting
  if (lighting || style.medium) phrases.push([style.medium, lighting].filter(Boolean).join(', '))
  phrases.push((en ? 'Compose for ' : '构图比例 ') + ratio)
  for (const p of placements) {
    const direction = facing(p)
    if (direction)
      phrases.push(
        direction === 1
          ? en
            ? 'Face right, toward the adjacent copy.'
            : '主体朝右，朝向相邻正文。'
          : en
            ? 'Face left, toward the adjacent copy.'
            : '主体朝左，朝向相邻正文。',
      )
    if (p.quietZone) {
      const right = p.quietZone[0] + p.quietZone[2] / 2 > 0.5
      const [x, y, w, h] = p.quietZone.map((v) => Math.round(v * 100))
      phrases.push(
        en
          ? 'Keep the subject clear of the quiet ' +
              (right ? 'right' : 'left') +
              ' title area. Use low texture'
          : '主体避开' + (right ? '右' : '左') + '侧标题区，保持低纹理',
      )
      phrases.push(
        (en
          ? 'Quiet area in percent (left, top, width, height) '
          : '留白区百分比（左、上、宽、高）') + [x, y, w, h].join(', '),
      )
    }
    if (p.captionOverlay)
      phrases.push(en ? 'Keep the lower caption band visually quiet.' : '底部图注区域保持简洁。')
    if (p.fitPolicy === 'cover')
      phrases.push(en ? 'Allow cropping at the edges.' : '四周预留裁剪余量。')
  }
  if (style.palette?.length)
    phrases.push(
      (en ? 'Palette ' : '色板 ') +
        style.palette.join(', ') +
        (en
          ? ' guides color only. Never draw color names or HEX codes.'
          : ' 仅指导配色，禁止画出色名或色号。'),
    )
  if (item.background === 'transparent')
    phrases.push(
      en ? 'Isolate the entire subject on transparent alpha.' : '完整独立主体，背景透明。',
    )
  if (style.avoid?.length) phrases.push((en ? 'Avoid ' : '避免 ') + style.avoid.join(', '))
  const policy = item.textPolicy ?? 'none'
  ensure(['none', 'incidental', 'figure-internal'].includes(policy), 'Unknown text policy')
  if (policy === 'figure-internal') {
    ensure(
      item.allowedText?.length &&
        item.allowedText.every((t) => required(t, 'Allowed text') && t.length <= 32),
      'Explicit short labels required',
    )
    phrases.push(
      (en ? 'Only these exact labels: ' : '仅允许下列准确标记 ') + item.allowedText.join(', '),
    )
  } else
    phrases.push(
      policy === 'none'
        ? en
          ? 'No letters, words or numbers.'
          : '不得出现文字、字母或数字。'
        : en
          ? 'Only incidental scene text.'
          : '仅允许非关键场景文字。',
    )
  phrases.push(
    en
      ? 'No logos, watermarks, slide titles, borders or page furniture.'
      : '禁止标识、水印、标题、边框和页面装饰。',
  )
  return [...new Set(phrases)]
    .map((x) => (/[。.!？]$/.test(x) ? x : x + (en ? '.' : '。')))
    .join(en ? ' ' : '')
}
