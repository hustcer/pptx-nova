import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import {
  displayUnitDiff,
  protectedChanges,
} from '../../../pptx-nova/scripts/lib/edit/native-changes.mjs'
import { sampleReview } from '../../../pptx-nova/assets/examples/create/review-brief.mjs'
import {
  composeReview,
  checkReview,
  reviewRisks,
} from '../../../pptx-nova/scripts/lib/create/review-evidence.mjs'
import { skillPath, runNode, runNodeStatus, writeJson } from '../helpers/common.mjs'

const compose = ({ lock, base, source }) => composeReview(lock, base, source)
const fixture = () => sampleReview()
test('source anchors require six characters of contiguous verbatim prose in the cited section', () => {
  for (const [body, anchor] of [
    ['The result is now here', 'The result is nowhere'],
    ['  ## Other topic\nThe result is nowhere', 'The result is nowhere'],
    ['alpha\n~~~\nexcluded\n~~~\nbeta', 'alpha\nbeta'],
    ['😀😀😀', '😀😀😀'],
  ]) {
    const input = fixture()
    const citation = input.lock.reviewPlan.citations[0]
    input.source = input.source.replace(citation.anchor, '\n' + body + '\n')
    citation.anchor = anchor
    assert.throws(() => compose(input), /Missing or ambiguous source evidence/)
  }
  const input = fixture()
  const citation = input.lock.reviewPlan.citations[0]
  input.source = input.source.replace(citation.anchor, '\n~~~\nexcluded\n~~~\nalpha\r\nbeta\n')
  citation.anchor = 'alpha\nbeta'
  compose(input)
})
test('native review binds three source sections to five slides, two series and four ordered nodes', () => {
  const { lock, patch } = compose(fixture())
  assert.deepEqual(checkReview(lock, patch), {
    kind: 'coordination',
    sections: 3,
    claims: 3,
    verdict: 'hold',
  })
  assert.deepEqual(reviewRisks(patch.ops), [])
  const chart = patch.ops.find((o) => o.op === 'set-chart')
  for (const item of [chart.legend, ...chart.axes.map((a) => a.ticks), ...chart.dataLabels])
    assert.equal(item.font.size, '14pt')
  const links = patch.ops.filter((o) => o.op === 'add-connector')
  assert.equal(links.length, 3)
  links.forEach((o, i) => {
    assert.equal(o.line.tailEnd.type, 'triangle')
    assert.equal(o.line.headEnd.type, 'none')
    assert.deepEqual(o.begin, { shape: { name: 'review.step.' + (i + 1) }, site: 3 })
    assert.deepEqual(o.end, { shape: { name: 'review.step.' + (i + 2) }, site: 1 })
  })
})
test('cause, mechanism, effect and impact form a qualified hypothesis, not an inferred sequence', () => {
  const input = sampleReview({ causal: true })
  const { patch } = compose(input)
  const links = patch.ops.filter((o) => o.op === 'add-connector')
  assert.equal(links.length, 3)
  assert.ok(links.every((o) => o.line.tailEnd.type === 'stealth' && o.line.dash === 'dash'))
  const other = sampleReview({ causal: true })
  other.lock.reviewPlan.flow.hypothesis = '仅凭语义相似度'
  assert.throws(() => compose(other), /hypothesis/)
  const plain = fixture()
  plain.lock.reviewPlan.flow.hypothesis = input.lock.reviewPlan.flow.hypothesis
  assert.throws(() => compose(plain), /Only causal/)
  input.lock.reviewPlan.flow.steps.reverse()
  assert.throws(() => compose(input), /roles/)
})
test('historical flow patches replay with their original plain connectors', () => {
  const { lock, base, source } = fixture()
  const result = composeReview(lock, base, source, { legacy: true })
  checkReview(result.lock, result.patch)
  assert.ok(result.patch.ops.filter((o) => o.op === 'add-connector').every((o) => !o.line?.tailEnd))
})
test('crossing the gate changes both decisions and the supplied data without touching other pages', () => {
  const input = fixture(),
    before = compose(input)
  input.lock.reviewPlan.chart.series[1].values[1] = 85
  const after = compose(input)
  assert.equal(after.lock.reviewBinding.verdict, 'approve')
  for (const slide of [0, 4]) {
    const texts = after.patch.ops.filter((o) => o.slide === slide && o.text).map((o) => o.text)
    assert.ok(texts.includes('分批扩大试点'))
    assert.ok(texts.some((t) => t.includes('85%')))
    assert.ok(!texts.some((t) => t.includes('82%')))
  }
  const other = (p) => p.ops.filter((o) => [2, 3].includes(o.slide))
  assert.deepEqual(other(before.patch), other(after.patch))
  assert.equal(after.patch.ops.find((o) => o.op === 'add-chart').data.series[1].values[1], 85)
})
test('evaluation requires a replay while operations needs execution and delivery', () => {
  for (const [kind, roles] of [
    ['evaluation', ['sample', 'replay', 'verify', 'decide']],
    ['operations', ['receive', 'execute', 'verify', 'deliver']],
  ]) {
    const input = fixture()
    const plan = input.lock.reviewPlan
    plan.kind = plan.flow.kind = kind
    plan.flow.steps.forEach((step, i) => {
      step.role = roles[i]
    })
    const { lock, patch } = compose(input)
    assert.equal(checkReview(lock, patch).kind, kind)
    plan.flow.steps[1].role = kind === 'evaluation' ? 'execute' : 'replay'
    assert.throws(() => compose(input), /roles/)
  }
})
test('reject intent mismatch, unsupported evidence, title-only sourcing and collisions', () => {
  for (const [mutate, pattern] of [
    [(b) => (b.lock.reviewPlan.kind = 'evaluation'), /roles/],
    [(b) => b.lock.reviewPlan.flow.steps.reverse(), /roles/],
    [(b) => (b.lock.reviewPlan.flow.exception.response = '其他处理'), /exception/],
    [
      (b) => (b.lock.reviewPlan.palette.secondary = b.lock.reviewPlan.palette.accent),
      /distinct series/,
    ],
    [(b) => (b.lock.objective = 'Other'), /objective/],
    [(b) => (b.lock.reviewPlan.citations[1].anchor = '不存在的来源内容'), /source/],
    [(b) => (b.source += '\n## 故障代码'), /source/],
    [(b) => (b.source = '~~~\n' + b.source + '\n~~~'), /source/],
    [(b) => (b.lock.reviewPlan.citations[0].claim = '看不到的页面主张'), /visible/],
    [(b) => b.lock.reviewPlan.citations.pop(), /three/],
    [(b) => (b.lock.reviewPlan.minimumSections = 4), /coverage/],
    [(b) => (b.lock.reviewPlan.chart.series[1].values[1] = 84.9), /integer percentage/],
    [(b) => (b.lock.reviewPlan.chart.series[1].values = '89'), /integer percentage/],
    [(b) => (b.lock.reviewPlan.chart.series[1].values[0] = 110), /percentage/],
    [
      (b) =>
        b.lock.reviewPlan.chart.categories.reverse() && b.lock.reviewPlan.chart.categories.pop(),
      /categories/,
    ],
    [(b) => (b.lock.reviewPlan.flow.y = 1), /empty exhibit/],
    [(b) => (b.base.ops.find((o) => o.text === '{{decision}}').text = '暂缓扩大试点'), /Bind/],
    [
      (b) => (b.base.ops.find((o) => o.text?.includes('{{candidate.1}}')).text = '{{candidate.9}}'),
      /placeholder/,
    ],
  ]) {
    const b = fixture()
    mutate(b)
    assert.throws(() => compose(b), pattern)
  }
})
test('protect lock, native evidence and editable bindings against changes after composition', () => {
  const { lock, patch } = compose(fixture())
  for (const mutate of [
    (l) => l.slides.reverse(),
    (l) => (l.reviewBinding.verdict = 'approve'),
    (l) => delete l.reviewPlan,
    (l, p) => (p.ops.find((o) => o.op === 'set-chart').legend.font.size = '9pt'),
    (l, p) => (p.ops.find((o) => o.op === 'add-connector').begin.site = 0),
    (l, p) => p.ops.push({ op: 'add-slide' }),
  ]) {
    const l = structuredClone(lock),
      p = structuredClone(patch)
    mutate(l, p)
    assert.throws(() => checkReview(l, p))
  }
  assert.throws(() => checkReview({}, patch), /Missing review lock/)
})
test('ordinary Create reports multi-series and loose arrow risks without imposing a review brief', () => {
  const ops = [
    { op: 'add-chart', slide: 2, kind: 'column', data: { series: [{}, {}] } },
    ...Array(3).fill({ op: 'add-shape', slide: 3, kind: 'right-arrow' }),
    { op: 'add-connector', slide: 4, begin: { shape: { name: 'A' } }, end: { x: '3in', y: '2in' } },
  ]
  assert.deepEqual(
    reviewRisks(ops).map((w) => w.code),
    ['chart-reading-size', 'flow-loose-arrow', 'flow-loose-arrow'],
  )
  assert.equal(checkReview({}, { ops }), undefined)
})
const cli = skillPath('scripts/cli/create/evidence.mjs')
function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'review-evidence-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const { source, lock, base } = fixture()
  const paths = ['source.md', 'lock.json', 'base.json', 'out'].map((f) => join(root, f))
  writeFileSync(paths[0], source)
  writeJson(paths[1], lock)
  writeJson(paths[2], base)
  runNode([cli, ...paths])
  return paths
}
test('review command refuses overwrite and passes the standard Create lock gate', (t) => {
  const paths = setup(t)
  runNodeStatus([cli, ...paths], 1)
  const args = [
    skillPath('scripts/cli/create/check-lock.mjs'),
    '--lock',
    join(paths[3], 'deck_lock.json'),
    '--patch',
    join(paths[3], 'patch.json'),
    '--json',
  ]
  const report = JSON.parse(runNode(args).stdout)
  assert.equal(report.summary.reviewEvidence.claims, 3)
  assert.equal(report.summary.warnings, 0)
  const patch = JSON.parse(readFileSync(args[4], 'utf8'))
  patch.ops.find((o) => o.op === 'set-chart').legend.font.size = '9pt'
  writeJson(args[4], patch)
  assert.ok(
    JSON.parse(runNodeStatus(args, 1).stdout).errors.some((e) => e.code === 'review-evidence'),
  )
})
test(
  'executable proof verifies actual endpoints, workbook, labels and source identity',
  { skip: !process.env.XDOC_TEST_BIN },
  (t) => {
    const [source, , base, out] = setup(t)
    const candidate = join(out, 'candidate.pptx')
    execFileSync(process.env.XDOC_TEST_BIN, [
      'pptx',
      'apply',
      '-p',
      join(out, 'patch.json'),
      '-o',
      candidate,
      '--json',
    ])
    const args = [cli, 'verify', source, base, out, candidate]
    const nativeFields = (file) => {
      const diff = JSON.parse(
        execFileSync(
          process.env.XDOC_TEST_BIN,
          ['pptx', 'diff', candidate, file, '--detail', 'full', '--json'],
          { maxBuffer: 32 * 1024 * 1024 },
        ),
      )
      const units = displayUnitDiff(candidate, file)
      return diff.slides
        .flatMap((slide) =>
          slide.shapeChanges.flatMap((shape) =>
            protectedChanges(shape, () => units(slide.index, shape)),
          ),
        )
        .map((change) => change.field)
    }
    const readback = JSON.parse(runNode(args).stdout)
    assert.deepEqual(readback, {
      pages: 5,
      claims: 3,
      links: 3,
      arrows: 3,
      chartDefaultsPt: 14,
      series: 2,
      workbook: true,
    })
    const move = join(out, 'move.json')
    writeJson(move, {
      schemaVersion: 'pptx-patch/v1',
      ops: [{ op: 'set-shape', slide: 2, shape: { name: 'review.step.2' }, dy: '0.25in' }],
    })
    const moved = join(out, 'moved.pptx')
    execFileSync(process.env.XDOC_TEST_BIN, [
      'pptx',
      'apply',
      '--input',
      candidate,
      '-p',
      move,
      '-o',
      moved,
      '--json',
    ])
    assert.deepEqual(JSON.parse(runNode([...args.slice(0, -1), moved]).stdout), readback)
    assert.deepEqual(nativeFields(moved), [])
    for (const [i, [change, message, field]] of [
      [
        (ops) => (ops.find((o) => o.op === 'add-connector').begin.site = 0),
        /misrouted/,
        'connector.begin.site',
      ],
      [
        (ops) => (ops.find((o) => o.op === 'add-connector').begin.shape.name = 'review.step.3'),
        /misrouted/,
        'connector.begin.shapeId',
      ],
      [(ops) => (ops.find((o) => o.name === 'review.step.2').x = '3in'), /collapsed/],
      [
        (ops) => (ops.find((o) => o.op === 'add-connector').line.tailEnd.type = 'none'),
        /arrow/,
        'connector.tailEnd.type',
      ],
      [
        (ops) => (ops.find((o) => o.op === 'add-connector').line.headEnd.type = 'triangle'),
        /arrow/,
        'connector.headEnd.type',
      ],
      [(ops) => (ops.find((o) => o.op === 'set-chart').legend.font.size = '9pt'), /14pt/],
      [
        (ops) => (ops.find((o) => o.op === 'set-chart').axes[1].scale.majorUnit = 25),
        /majorUnit/,
        'chart.axes[1].majorUnit',
      ],
      [
        (ops) => (ops.find((o) => o.op === 'set-chart').axes[1].scale.max = 150),
        /axes.value.max/,
        'chart.axes[1].max',
      ],
      [
        (ops) => (ops.find((o) => o.op === 'set-chart').axes[1].ticks.numberFormat = '0%'),
        /percentage format/,
        'chart.axes[1].numberFormat',
      ],
      [
        (ops) =>
          (ops.find((o) => o.op === 'set-chart').axes[1].displayUnits = { unit: 'thousands' }),
        /displayUnits/,
        'chart.valueAxes[0].displayUnits.unit',
      ],
      [
        (ops) => (ops.find((o) => o.op === 'set-chart').dataLabels[0].showValue = false),
        /hidden values/,
        'chart.plots[0].dataLabels.showValue',
      ],
    ].entries()) {
      const patch = JSON.parse(readFileSync(join(out, 'patch.json'), 'utf8'))
      change(patch.ops)
      const wrong = join(out, 'bad' + i)
      writeJson(wrong + '.json', patch)
      execFileSync(process.env.XDOC_TEST_BIN, [
        'pptx',
        'apply',
        '-p',
        wrong + '.json',
        '-o',
        wrong + '.pptx',
        '--json',
      ])
      assert.match(runNodeStatus([...args.slice(0, -1), wrong + '.pptx'], 1).stderr, message)
      if (field) assert.ok(nativeFields(wrong + '.pptx').includes(field), field)
    }
    writeFileSync(source, fixture().source + '\n')
    assert.match(runNodeStatus(args, 1).stderr, /stale source/)
  },
)
