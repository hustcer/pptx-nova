import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileIdentity, runNode, skillPath, writeJson } from '../helpers/common.mjs'
import {
  checkGroupSpec,
  verifyGroupEdit,
} from '../../../pptx-nova/scripts/lib/edit/group-readback.mjs'
import { paintOrder, groupRange } from '../../../pptx-nova/scripts/lib/edit/paint-order.mjs'
import { readPptxPackage } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import {
  buildRouteStudy,
  planRouteStudy,
} from '../../../pptx-nova/scripts/lib/create/route-study.mjs'
import { checkDirectedLinks } from '../../../pptx-nova/scripts/lib/create/link-readback.mjs'
import { verifyRouteStudy } from '../../../pptx-nova/scripts/lib/create/route-readback.mjs'
import { drawingFixture } from '../helpers/pptx-package.mjs'

const bin = process.env.XDOC_TEST_BIN
const live = { skip: !bin }
const read = (file) => JSON.parse(readFileSync(file))
const pathTo = (name) => skillPath('scripts/cli/' + name + '.mjs')
function study(t) {
  const dir = mkdtempSync(join(tmpdir(), 'group-edit-'))
  t.diagnostic(dir)
  const path = (name) => join(dir, name)
  const run = (...args) =>
    JSON.parse(execFileSync(bin, ['pptx', ...args, '--json'], { maxBuffer: 64 * 1024 * 1024 }))
  function apply(name, ops, base) {
    const file = path(name + '.pptx'),
      patch = path(name + '.json')
    writeJson(patch, { schemaVersion: 'pptx-patch/v1', ops })
    const args = ['apply', '-p', patch, '-o', file, ...(base ? ['-i', base.file] : [])]
    for (const flags of [['--dry-run'], []]) {
      const report = run(...args, ...flags)
      assert.equal(report.status, 'success')
      assert.deepEqual(report.semanticIssues, [])
    }
    return { file, sha256: fileIdentity(file).sha256, report: run('inspect', file) }
  }
  return { path, apply, run }
}
const rect = (name, x, y, w, h, color) => ({
  op: 'add-shape',
  slide: 0,
  kind: 'rectangle',
  name,
  x: x + 'pt',
  y: y + 'pt',
  w: w + 'pt',
  h: h + 'pt',
  line: { noLine: true },
  fill: { type: 'solid', color },
})
const animation = (slide, name) => ({
  op: 'set-slide-animations',
  slide,
  mode: 'replace',
  animations: [
    { shape: { name }, effect: 'fade', duration: 350, trigger: 'with-previous', delay: 0 },
  ],
})
const intent = { subjectId: 'boat', role: 'near', dxEmu: 127000, dyEmu: 38100, groupName: 'Boat' }

test('paint order rejects duplicate selectors across group boundaries and intervening masks', () => {
  const file = join(mkdtempSync(join(tmpdir(), 'group-tree-')), 'parts.pptx')
  const part = (id, name) =>
    `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="${name}"/></p:nvSpPr></p:sp>`
  const nested = (id, name) =>
    `<p:grpSp><p:nvGrpSpPr><p:cNvPr id="8" name="Far"/></p:nvGrpSpPr>${part(id, name)}</p:grpSp>`
  function order(...nodes) {
    writeFileSync(file, drawingFixture(nodes.join('')))
    return paintOrder(readPptxPackage(file).partTree('ppt/slides/slide1.xml'))
  }
  const hull = part(2, 'Hull'),
    cabin = part(3, 'Cabin'),
    mask = part(4, 'Mask')
  const range = (...nodes) => groupRange(order(...nodes), 'Boat', ['Hull', 'Cabin'])
  assert.throws(() => range(hull, cabin, hull), /duplicate shape ID/)
  assert.throws(() => range(hull, cabin, nested(9, 'Hull')), /Hull, found 2/)
  assert.throws(() => range(hull, cabin, nested(9, 'Boat')), /already in use/)
  assert.throws(() => range(hull, cabin, mask, nested(9, 'Mask')), /Mask, found 2/)
  assert.throws(() => range(hull, mask, cabin), /adjacent/)
  assert.throws(() => range(nested(2, 'Hull'), cabin), /top-level/)
  assert.throws(() => range(cabin, hull), /paint order/)
})
test('group intent requires instance, revision, distinct membership and nonzero translation', () => {
  const plan = { ...intent, sourceSha256: '1'.repeat(64), slideId: 256, members: ['Hull', 'Cabin'] }
  checkGroupSpec(plan)
  for (const bad of [
    { role: '' },
    { slideId: 0 },
    { sourceSha256: null },
    { members: ['Hull', 'Hull'] },
    { dxEmu: 0, dyEmu: 0 },
    { dyEmu: 1.5 },
    { slide: 0 },
  ])
    assert.throws(() => checkGroupSpec({ ...plan, ...bad }))
})
for (const count of [2, 32, 256, 856])
  test('group, preserve foreground and move ' + count + ' native members', live, (t) => {
    const { path, apply } = study(t)
    const parts = [
      rect('Hull', 40, 130, 180, 30, '2C625A'),
      rect('Cabin', 80, 90, 70, 40, 'C99758'),
    ]
    for (let i = 2; i < count; i++)
      parts.push(
        rect(
          'Plank' + i,
          42 + ((i - 2) % 44) * 4,
          132 + Math.floor((i - 2) / 44) * 1.3,
          3,
          1,
          'E3C29B',
        ),
      )
    const source = apply('source', [
      { op: 'add-slide', layout: 'blank' },
      { op: 'add-slide', layout: 'blank' },
      ...parts,
      rect('Mask', 180, 120, 80, 55, '924831'),
      {
        op: 'add-text-box',
        slide: 0,
        name: 'Caption',
        x: '40pt',
        y: '190pt',
        w: '200pt',
        h: '40pt',
        text: 'Ferry',
      },
    ])
    const members = parts.map((p) => p.name)
    const spec = {
      ...intent,
      members,
      slideId: source.report.slides[0].slideId,
      sourceSha256: source.sha256,
    }
    writeJson(path('parts.json'), { slide: 0, groupName: 'Boat', members })
    runNode([
      pathTo('assets/native-artwork'),
      '--source',
      source.file,
      '--spec',
      path('parts.json'),
      '--output',
      path('group.json'),
    ])
    const ops = read(path('group.json')).ops
    const grouped = apply('grouped', ops, source)
    const move = ({ report }) => {
      const target = report.slides[0].shapes.find((s) => s.name === 'Boat')
      return [
        {
          op: 'set-shape',
          slide: 0,
          shape: target.patchSelector,
          x: target.bbox.xEmu + spec.dxEmu + 'emu',
          y: target.bbox.yEmu + spec.dyEmu + 'emu',
        },
      ]
    }
    const moved = apply('moved', move(grouped), grouped)
    function verify(base, after, label, mid) {
      const plan = path(label + '.json')
      writeJson(plan, { ...spec, sourceSha256: base.sha256 })
      const result = runNode([
        pathTo('edit/verify-group'),
        '--source',
        base.file,
        ...(mid ? ['--grouped', mid.file] : []),
        '--moved',
        after.file,
        '--dir',
        path(label),
        '--spec',
        plan,
        '--xdoc-bin',
        bin,
      ])
      return read(JSON.parse(result.stdout).output)
    }
    const proof = verify(source, moved, 'proof', grouped)
    assert.equal(proof.foreground.name, 'Mask')
    assert.equal(proof.members.length, count)
    assert.deepEqual(proof.members.at(-1).parentIds, [proof.group.id])
    if (count === 2) {
      const reused = apply('reused', [
        { op: 'add-slide', layout: 'blank' },
        rect('Replacement', 100, 100, 20, 20, '123456'),
      ])
      assert.equal(reused.report.slides[0].shapes[0].id, source.report.slides[0].shapes[0].id)
      assert.throws(() => verifyGroupEdit(spec, reused, grouped, moved), /Stale/)
      const animated = apply('animated', [animation(0, 'Boat')], grouped)
      const replay = apply('replay', move(animated), animated)
      assert.equal(verify(animated, replay, 'animated-proof').animationIds.length, 1)
      const covered = apply('covered', [ops[0]], source)
      assert.throws(() => verifyGroupEdit(spec, source, covered, moved), /foreground/)
      assert.throws(
        () => verifyGroupEdit({ ...spec, dxEmu: 1 }, source, grouped, moved),
        /translation/,
      )
      assert.throws(() => verifyGroupEdit(spec, grouped, null, moved), /Stale/)
      const unrelated = apply(
        'unrelated',
        [...move(grouped), { op: 'set-shape', slide: 0, shape: { name: 'Mask' }, x: '191pt' }],
        grouped,
      )
      assert.throws(() => verifyGroupEdit(spec, source, grouped, unrelated), /more than/)
    }
    if (count === 32) {
      assert.throws(
        () => verifyGroupEdit({ ...spec, members: members.slice(1) }, source, grouped, moved),
        /membership/,
      )
    }
  })

for (const fixture of ['route', 'alternate-route'])
  test(fixture + ' node follows its connectors, label and jump survive page reorder', live, (t) => {
    const { apply, path, run } = study(t)
    const { content, lock } = planRouteStudy(
      read(new URL('../fixtures/design-roadmap/' + fixture + '.json', import.meta.url)),
    )
    const { patch } = buildRouteStudy(content, lock)
    const links = patch.ops.filter((o) => o.slide === 1 && o.op === 'add-connector')
    const name = links[0].begin.shape.name
    const label = 'S1_Label'
    const source = apply('route', [
      ...patch.ops,
      animation(1, name),
      {
        op: 'set-shape',
        slide: 1,
        shape: { name: label },
        clickAction: { type: 'slide', targetSlide: 2 },
      },
    ])
    const page = source.report.slides[1]
    const { continuity } = verifyRouteStudy(source.file, source.report, patch, lock.routeStudy)
    const [originalPanel, proposal] = continuity.pages.find((p) => p.view === 'comparison').panels
    const shared = proposal.stations[0]
    const peer = originalPanel.stations.find((s) => s.id === shared.id)
    assert.notEqual(shared.objectId, peer.objectId)
    const wrongInstance = apply(
      'wrong-instance',
      [
        {
          op: 'set-shape',
          slide: 2,
          shape: { id: shared.objectId },
          x: shared.bbox.xEmu + 127000 + 'emu',
        },
      ],
      source,
    )
    assert.deepEqual(
      wrongInstance.report.slides[2].shapes.find((s) => s.id === peer.objectId).bbox,
      peer.bbox,
    )
    assert.throws(
      () => verifyRouteStudy(wrongInstance.file, wrongInstance.report, patch, lock.routeStudy),
      /Unexpected station position/,
    )
    const node = page.shapes.find((s) => s.name === name)
    const moved = apply(
      'moved',
      [
        {
          op: 'set-shape',
          slide: 1,
          shape: node.patchSelector,
          x: node.bbox.xEmu + 127000 + 'emu',
        },
      ],
      source,
    )
    const movedPage = moved.report.slides[1]
    const find = (p, n) => p.shapes.find((s) => s.name === n)
    const expected = structuredClone(page.shapes)
    expected.find((s) => s.id === node.id).bbox.xEmu += 127000
    const arrow = expected.find((s) => s.name === links[0].name)
    arrow.bbox.xEmu += 127000
    arrow.bbox.wEmu -= 127000
    arrow.connector.begin.xEmu = String(Number(arrow.connector.begin.xEmu) + 127000)
    assert.deepEqual(movedPage.shapes, expected)
    checkDirectedLinks(readPptxPackage(moved.file).partTree(page.partName), links)
    const title = find(movedPage, label)
    const text = '02   /   新交接'
    const edited = apply(
      'edited',
      [
        {
          op: 'set-run',
          slide: 1,
          shape: title.patchSelector,
          paragraph: 0,
          run: 0,
          sourceText: title.textPreview,
          text,
        },
      ],
      moved,
    )
    const editedPage = edited.report.slides[1]
    assert.equal(find(editedPage, label).textPreview, text)
    assert.equal(find(editedPage, label).id, title.id)
    assert.deepEqual(
      editedPage.shapes.filter((s) => s.id !== title.id),
      expected.filter((s) => s.id !== title.id),
    )
    const swapped = apply('swapped', [{ op: 'move-slide', from: 2, to: 1 }], edited)
    const original = source.report.slides
    const reordered = swapped.report.slides
    assert.deepEqual(
      reordered.map((p) => p.slideId),
      [original[0].slideId, original[2].slideId, page.slideId],
    )
    for (const stage of [source, moved, edited, swapped]) {
      const pages = stage.report.slides
      const current = pages.find((p) => p.slideId === page.slideId)
      assert.equal(current.partName, page.partName)
      assert.deepEqual(current.animations, page.animations)
      assert.equal(current.animations[0].targets[0].shapeId, node.id)
      assert.equal(pages[find(current, label).clickAction.targetSlide].slideId, original[2].slideId)
      for (const i of [0, 2])
        assert.deepEqual(
          pages.find((p) => p.slideId === original[i].slideId).shapes,
          original[i].shapes,
        )
    }
    const a = readPptxPackage(edited.file),
      b = readPptxPackage(swapped.file)
    for (const slide of a.slides())
      assert.ok(a.partBytes(slide.part).equals(b.partBytes(slide.part)))
    const preview = (key, file) =>
      run('preview', file, '--dpi', '96', '--output-dir', path(key)).pages.map(
        (p) => fileIdentity(p.path).sha256,
      )
    const start = preview('start', source.file),
      after = preview('after', moved.file),
      end = preview('end', edited.file)
    assert.deepEqual(
      start.map((v, i) => v === after[i]),
      [true, false, true],
    )
    assert.deepEqual(
      after.map((v, i) => v === end[i]),
      [true, false, true],
    )
    assert.deepEqual(preview('swap', swapped.file), [end[0], end[2], end[1]])
  })

test(
  'moving a physical route station regenerates its two paths and rejects a stale drawing',
  live,
  (t) => {
    const { apply } = study(t)
    const task = read(new URL('../fixtures/design-roadmap/route.json', import.meta.url))
    function build(key) {
      const { content, lock } = planRouteStudy(task)
      const { patch } = buildRouteStudy(content, lock)
      const { file, report } = apply(key, patch.ops)
      verifyRouteStudy(file, report, patch, lock.routeStudy)
      return { file, report, patch, study: lock.routeStudy }
    }
    const before = build('original')
    task.source.places.find((p) => p.id === 'B').x += 0.25
    const after = build('regenerated')
    assert.throws(
      () => verifyRouteStudy(before.file, before.report, after.patch, after.study),
      /Route stroke/,
    )
    const paths = (p) => p.report.slides[0].shapes.filter((s) => s.freeform)
    const previous = paths(before)
    assert.deepEqual(
      paths(after)
        .filter(
          (s, i) => s.bbox.xEmu !== previous[i].bbox.xEmu || s.bbox.wEmu !== previous[i].bbox.wEmu,
        )
        .map((s) => s.name),
      ['S0_ExhibitPath0_A_B', 'S0_ExhibitPath0_B_C'],
    )
  },
)
