import { renderNativeEvidencePlan } from '../shared/native-evidence-plan.mjs'
import { createOps, fitImageRect } from '../shared/core-primitives.kit.mjs'
export function render(design, layouts, content, options = {}) {
  const prepared = layouts.map((l) => ({
    ...l,
    components: l.components.map((c) =>
      c.kind === 'image' ? { ...c, kind: 'box', color: 'paper' } : c,
    ),
  }))
  const patch = renderNativeEvidencePlan(design, prepared, design.aqua, { inlineOwnedText: true })
  patch.ops = patch.ops.flatMap((op) => {
    // Keep the ratio outside both the curved mask and the vertical year.
    if (
      op.op === 'add-text-box' &&
      op.name.endsWith('_Picture1Guide') &&
      layouts[op.slide].role === 'cover'
    ) {
      const [x, , w] = layouts[op.slide].components.find((v) => v.slotId === 'cover.photo').frame
      op.x = x + w - 1.32 + 'in'
      op.y = '4.12in'
    }
    if (op.op === 'set-run' && op.font) op.font.kern = '72pt'
    const c = layouts[op.slide]?.components.find(
      (v) => v.kind === 'image' && 'S' + op.slide + '_' + v.name === (op.name ?? op.shape?.name),
    )
    if (!c) return op
    if (op.op !== 'add-shape') return []
    const asset = options.assets?.resolveImageSlot(content.slides[op.slide], c.slot)
    if (!asset) throw Error(c.slot + ' requires approved photography')
    const f = fitImageRect(...c.frame, asset.ratio, asset.fitPolicy),
      p = createOps()
    p.addImage(op.slide, op.name, f.x, f.y, f.w, f.h, { path: asset.path, mimeType: asset.mime })
    p.setImageCrop(op.slide, op.name, f.crop)
    return p.ops
  })
  return patch
}
