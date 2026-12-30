import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { storedZip } from '../helpers/pptx-package.mjs'
import { readZipEntries, readZipEntry } from '../../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runNode, runNodeStatus, skillPath, writeJson } from '../helpers/common.mjs'
import {
  diagramContent,
  diagramPages,
} from '../../../pptx-nova/scripts/lib/create/diagram-input.mjs'
import { validateDeckkitContent } from '../../../pptx-nova/assets/deckkits/shared/validate-deckkit.mjs'
import { diagramSchema } from '../../../pptx-nova/scripts/lib/create/diagram-schema.mjs'
import { planDiagram } from '../../../pptx-nova/scripts/lib/create/diagram-layout.mjs'
import { diagramReadback } from '../../../pptx-nova/scripts/lib/create/diagram-readback.mjs'
import { fitCapability } from '../../../pptx-nova/scripts/lib/deckkits/capability-fit.mjs'
import { createDeck as cartesian } from '../../../pptx-nova/assets/deckkits/cartesian/cartesian.kit.mjs'
import { createDeck as editorial } from '../../../pptx-nova/assets/deckkits/editorial-photo/editorial-photo.kit.mjs'
import { createDeck as pulse } from '../../../pptx-nova/assets/deckkits/midnight-pulse/midnight-pulse.kit.mjs'
import { createDeck as skyCompass } from '../../../pptx-nova/assets/deckkits/sky-compass/sky-compass.kit.mjs'
import { createDeck as tealJournal } from '../../../pptx-nova/assets/deckkits/teal-journal/teal-journal.kit.mjs'
import { createDeck as paperScholar } from '../../../pptx-nova/assets/deckkits/paper-scholar/paper-scholar.kit.mjs'
import { createDeck as blueResearch } from '../../../pptx-nova/assets/deckkits/blue-research/blue-research.kit.mjs'
import { createDeck as mckinseyBlue } from '../../../pptx-nova/assets/deckkits/mckinsey-blue/mckinsey-blue.kit.mjs'
import { createDeck as consultingDark } from '../../../pptx-nova/assets/deckkits/consulting-dark/consulting-dark.kit.mjs'

const kits = {
  cartesian,
  'editorial-photo': editorial,
  'midnight-pulse': pulse,
  'sky-compass': skyCompass,
  'teal-journal': tealJournal,
  'paper-scholar': paperScholar,
  'blue-research': blueResearch,
  'mckinsey-blue': mckinseyBlue,
  'consulting-dark': consultingDark,
}
const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
const file = skillPath('assets/examples/create/diagrams.json')
const sample = read(file)
const cli = skillPath('scripts/cli/create/diagram.mjs')
const fixture = (diagram) => ({ slides: [{ ...sample.slides[0], diagram }] })
const kinds = sample.slides.map((s) => s.diagram.kind)
const frame = [1, 2, 8.8, 3.24]
const plan = (d) => planDiagram(d, frame)

test('diagram discovery, capability trials and content adapter agree on the portable input', () => {
  const help = runNode([cli, '--help']).stdout
  for (const id of Object.keys(kits)) assert.ok(help.includes(id), id)
  assert.deepEqual(
    JSON.parse(runNode([cli, 'list']).stdout).map((s) => s.kind),
    kinds,
  )
  assert.equal(
    JSON.parse(runNode([cli, 'schema', 'architecture']).stdout).properties.layers.maxItems,
    4,
  )
  assert.match(runNodeStatus([cli, 'schema', 'invalid'], 1).stderr, /Unknown diagram kind/)
  const select = JSON.parse(
    runNode([
      skillPath('scripts/cli/deckkits/select.mjs'),
      '--capability',
      'native-diagram',
      '--require',
      'bound-links',
      '--input',
      file,
      '--json',
    ]).stdout,
  )
  assert.deepEqual(select.ranked.map((c) => c.id).sort(), Object.keys(kits).sort())
  for (const c of select.ranked) assert.equal(c.capability.status, 'matched')
  const trial = JSON.parse(runNode([cli, 'fit', 'cartesian', file]).stdout)
  assert.equal(trial.rendered, false)
  assert.equal(trial.deliveryAuthorized, false)
  assert.deepEqual(
    trial.pages.map((p) => p.diagram.kind),
    kinds,
  )
  assert.deepEqual(
    JSON.parse(runNode([cli, 'content', 'midnight-pulse', file]).stdout),
    diagramContent('midnight-pulse', sample),
  )
})

test('a page inserted among ordinary kit slides exposes its actual page and object names', () => {
  for (const [id, build] of Object.entries(kits)) {
    const content = diagramContent(id, { slides: [sample.slides[2]] })
    const example = read(skillPath('assets/deckkits/' + id + '/examples/content.json'))
    content.slides.unshift(example.slides[1])
    const { designPlan } = build(content)
    const pages = diagramPages(designPlan.layouts, content.slides)
    assert.equal(pages.length, 1)
    assert.equal(pages[0].page, 2)
    assert.equal(pages[0].pageId, 'order')
    assert.equal(pages[0].targets[0], 'S1_DiagramCell0')
    assert.deepEqual(pages[0].links, [])
  }
})

test('each registered host keeps all labels, emphasis and native connections across topic and page edits', () => {
  const paints = new Set()
  for (const [id, build] of Object.entries(kits)) {
    const {
      report,
      plan: { content, patch },
    } = fitCapability(id, 'native-diagram', sample)
    assert.ok(!patch.ops.some((o) => o.op === 'add-image'))
    const ops = patch.ops.filter((o) => o.name?.includes('_Diagram') && o.op.startsWith('add-'))
    const objects = new Map(ops.map((o) => [o.name, o]))
    assert.equal(ops.length, objects.size)
    for (const [i, { diagram: d }] of report.pages.entries()) {
      assert.equal(d.pageId, sample.slides[i].pageId)
      assert.equal(d.page, i + 1)
      assert.equal(d.kind, kinds[i])
      assert.deepEqual(content.slides[i].data.diagram, sample.slides[i].diagram)
      assert.ok(d.targets.length >= 2)
      for (const name of d.targets) assert.ok(objects.get(name).text)
      for (const label of d.labels) {
        assert.equal(objects.get(label.name).op, 'add-shape')
        assert.equal(objects.get(label.name).text, label.text)
        assert.ok(label.sizePt >= 13)
      }
      assert.deepEqual(
        d.labels.filter((l) => l.emphasis).map((l) => l.text),
        sample.slides[i].diagram.emphasis ?? [],
      )
      for (const e of d.links) {
        const op = objects.get(e.name)
        assert.equal(op.op, 'add-connector')
        assert.equal(op.begin.shape.name, e.from)
        assert.equal(op.end.shape.name, e.to)
        assert.equal(op.line.tailEnd.type, e.arrow ? 'triangle' : 'none')
      }
    }
    const cycle = report.pages[5].diagram
    assert.equal(cycle.links.at(-1).to, cycle.targets[0])
    paints.add(
      patch.ops.find((o) => o.op === 'set-shape' && o.shape.name === 'S0_DiagramStep3').fill.color,
    )
    const revision = structuredClone(content)
    revision.slides.reverse()
    const last = revision.slides.at(-1)
    last.data.diagram = { kind: 'process', steps: ['Build', 'QA', '部署'], emphasis: ['QA'] }
    if (id === 'cartesian') last.layoutId = 'rail'
    else if (id === 'editorial-photo') revision.meta.photoPalette = 'indigo'
    else last.layoutId = 'diagramRail'
    const result = build(revision)
    const finalOps = result.patch.ops.filter((o) => o.slide === 11)
    assert.equal(finalOps.find((o) => o.name === 'S11_DiagramStep1').text, 'QA')
    assert.ok(!finalOps.some((o) => o.text === '签样'))
    assert.equal(finalOps.filter((o) => o.op === 'add-connector').length, 2)
  }
  assert.ok(paints.size >= 7)
})

test('research captions gain weight only with room to spare on the wide diagram', () => {
  const content = diagramContent('blue-research', { slides: [sample.slides[8]] })
  const slide = content.slides[0]
  slide.layoutId = 'diagramWide'
  const body = () =>
    blueResearch(content).patch.ops.find((o) => o.op === 'set-run' && o.shape.name === 'S0_Body')
      .font
  assert.equal(body().bold, true)
  slide.data.body = '东'.repeat(74)
  assert.equal(body().bold, false)
  slide.layoutId = 'diagramRail'
  slide.data.body = 'Sample'
  assert.equal(body().bold, false)
})

test('diagram material primitives emit kit-appropriate shapes, gradients and elbow routing', () => {
  for (const [id, build] of Object.entries(kits)) {
    const content = diagramContent(id, sample)
    const { patch } = build(content)
    const shapeOp = (name) => patch.ops.find((o) => o.op === 'add-shape' && o.name === name)
    const setOp = (name) => patch.ops.find((o) => o.op === 'set-shape' && o.shape?.name === name)
    const linksOn = (slide) =>
      patch.ops.filter((o) => o.op === 'add-connector' && o.slide === slide)

    // Framed cards and focused timeline badges use rounded corners; stacked decomposition stays flush.
    assert.equal(shapeOp('S0_DiagramStep3').kind, 'round-rect')
    assert.equal(shapeOp('S4_DiagramStep2').kind, 'round-rect')
    assert.equal(shapeOp('S7_DiagramBar0').kind, 'round-rect')
    assert.equal(shapeOp('S8_DiagramShare0').kind, 'rectangle')

    // Horizontal branching (mechanism) uses orthogonal elbow connectors; vertical-site
    // diagrams (hierarchy, decomposition) and linear/loop diagrams stay straight so
    // OOXML bentConnector3 (H-V-H) never scrapes along top/bottom box edges.
    assert.ok(linksOn(10).length > 0 && linksOn(10).every((o) => o.kind === 'elbow'))
    for (const slide of [0, 4, 5, 6, 8, 11])
      assert.ok(linksOn(slide).length > 0 && linksOn(slide).every((o) => o.kind === 'straight'))

    // Gradient material is opt-in per kit while respecting flat editorial/scholarly kits.
    const headerFill = setOp('S3_DiagramLayer0').fill
    if (['cartesian', 'teal-journal', 'paper-scholar'].includes(id))
      assert.equal(headerFill.type, 'solid')
    else {
      assert.equal(headerFill.type, 'gradient')
      assert.equal(headerFill.stops.length, 2)
    }
  }
})

function boundary(schema, max, i = 0) {
  if (schema.const) return schema.const
  if (schema.enum) return schema.enum[i]
  if (schema.type === 'array')
    return Array.from({ length: max ? schema.maxItems : schema.minItems }, (_, j) =>
      boundary(schema.items, max, j),
    )
  if (schema.type === 'object')
    return Object.fromEntries(
      schema.required.map((k) => [k, boundary(schema.properties[k], max, i)]),
    )
  return schema.type === 'number' ? 10 - i : 'A' + i
}

test('all twelve diagrams fit minimal and dense inputs without collisions or truncation', () => {
  for (const schema of diagramSchema.oneOf) {
    for (const max of [false, true]) {
      const d = boundary(schema, max)
      if (d.kind === 'architecture' && max) d.direction = 'horizontal'
      const { nodes, links } = plan(d)
      assert.equal(new Set(nodes.map((n) => n.key)).size, nodes.length)
      for (const [
        i,
        {
          frame: [x, y, w, h],
        },
      ] of nodes.entries()) {
        for (const {
          frame: [a, b, c, e],
        } of nodes.slice(i + 1))
          assert.ok(
            Math.min(x + w, a + c) - Math.max(x, a) < 1e-6 ||
              Math.min(y + h, b + e) - Math.max(y, b) < 1e-6,
            d.kind,
          )
      }
      for (const edge of links)
        for (const key of [edge.from, edge.to]) assert.ok(nodes.some((n) => n.key === key))
      for (const key of schema.required.filter((k) => Array.isArray(d[k]))) {
        const invalid = structuredClone(d)
        if (max) invalid[key].push(invalid[key][0])
        else invalid[key].pop()
        assert.throws(() => plan(invalid), /too (many|few) items/)
      }
    }
  }
  const shares = plan(sample.slides[8].diagram).nodes.filter((n) => n.key.startsWith('Share'))
  assert.equal(shares[0].frame[2], frame[2] / 2)
  const bars = plan(sample.slides[7].diagram).nodes.filter((n) => n.key.startsWith('Bar'))
  assert.ok(Math.abs(bars.at(-1).frame[2] / bars[0].frame[2] - 0.3) < 1e-6)
})

test('rejects ambiguous relations, invisible amounts, conflicting payloads and unsupported controls', () => {
  const process = { kind: 'process', steps: ['A', 'B'] }
  const amounts = (a, b) => [
    { label: 'A', value: a },
    { label: 'B', value: b },
  ]
  for (const d of [
    { ...process, steps: [' ', 'B'] },
    { ...process, steps: ['a\nb', 'B'] },
    { ...process, x: 0 },
    { ...process, constructor: 'ignored' },
    { ...process, steps: ['测'.repeat(50), 'B'] },
    { ...process, emphasis: ['unknown'] },
    { ...process, steps: ['A', 'A'], emphasis: ['A'] },
    { ...process, emphasis: ['A', 'A'] },
    { kind: 'funnel', unit: '%', stages: amounts(1, 2) },
    { kind: 'funnel', unit: ' kg', stages: amounts(2, 1) },
    ...[0, -1, 0.0001, Infinity].map((v) => ({
      kind: 'decomposition',
      unit: 'kg',
      parts: amounts(10, v),
    })),
    {
      kind: 'spatial',
      places: [
        { position: 'n', label: 'X' },
        { position: 'n', label: 'Y' },
      ],
    },
    { ...sample.slides[1].diagram, columns: ['A', 'A'] },
    { ...sample.slides[3].diagram, direction: 'reverse' },
  ])
    assert.throws(() => plan(d))
  assert.throws(
    () => diagramContent('cartesian', { slides: [sample.slides[0], sample.slides[0]] }),
    /duplicate pageId/,
  )
  assert.throws(() => diagramContent('cartesian', { ...sample, ops: [] }), /slides only/)
  const mixed = diagramContent('cartesian', fixture(process))
  mixed.slides[0].data.specimen = read(
    skillPath('assets/deckkits/cartesian/examples/native-exhibits-content.json'),
  ).slides.find((s) => s.data.specimen).data.specimen
  assert.throws(() => cartesian(mixed), /exactly one/)
  const photo = diagramContent('editorial-photo', fixture(process))
  photo.slides[0].imageSlots = { 'photo.1': 'art' }
  assert.throws(() => editorial(photo), /unbound/)
  delete photo.slides[0].imageSlots
  photo.slides[0].layoutId = 'hero-split'
  assert.throws(() => editorial(photo))
})

test(
  'diagram readback detects serialized material drift even with unchanged inspect facts',
  { skip: !process.env.XDOC_TEST_BIN },
  () => {
    const dir = mkdtempSync(join(tmpdir(), 'nova-materials-'))
    const content = diagramContent('midnight-pulse', { slides: [sample.slides[3]] })
    const { patch, designPlan } = pulse(content)
    const layer = (i) =>
      patch.ops.find((op) => op.op === 'set-shape' && op.shape?.name === 'S0_DiagramLayer' + i)
    layer(0).fill.stops[0] = { position: 0, color: { schemeClr: 'accent1' }, alpha: 0.65 }
    layer(0).effect = {
      shadow: {
        color: { schemeClr: 'accent2' },
        alpha: 0.12,
        blur: '6pt',
        distance: '2pt',
        angle: 90,
      },
    }
    layer(1).fill = { type: 'solid', color: { schemeClr: 'accent3' } }
    layer(1).effect = {
      shadow: { color: '001122', alpha: 0.2, blur: '2pt', distance: '1pt', angle: 50, inner: true },
    }
    const source = join(dir, 'patch.json')
    const file = join(dir, 'candidate.pptx')
    writeJson(source, patch)
    const run = (...args) =>
      execFileSync(process.env.XDOC_TEST_BIN, ['pptx', ...args, '--json'], {
        maxBuffer: 8 * 1024 * 1024,
      })
    run('apply', '-p', source, '-o', file)
    const inspect = JSON.parse(run('inspect', file))
    const verify = (path) => diagramReadback(content, designPlan, inspect, patch, path)
    assert.equal(verify(file).length, 1)
    const parts = new Map(
      Array.from(readZipEntries(file), ([key, entry]) => [key, readZipEntry(entry)]),
    )
    const key = 'ppt/slides/slide1.xml'
    const xml = parts.get(key).toString()
    const start = xml.indexOf('name="S0_DiagramLayer0"')
    assert.ok(start > 0)
    const changed = join(dir, 'changed.pptx')
    for (const [before, after] of [
      ['prst="roundRect"', 'prst="rect"'],
      ['schemeClr val="accent1"', 'schemeClr val="accent4"'],
      // Even an RGB replacement with the same visible amber loses the theme binding.
      ['<a:schemeClr val="accent3"/>', '<a:srgbClr val="DFA93C"/>'],
      ['val="65000"', 'val="64000"'],
      ['ang="13500000"', 'ang="0"'],
      ['<a:gs pos="100000"><a:srgbClr val="B8ECF9"', '<a:gs pos="97000"><a:srgbClr val="B8ECF9"'],
      ['<a:gs pos="100000"><a:srgbClr val="B8ECF9"', '<a:gs pos="100000"><a:srgbClr val="FFFFFF"'],
      ['blurRad="76200"', 'blurRad="0"'],
      ['dist="25400"', 'dist="0"'],
      ['dir="5400000"', 'dir="0"'],
      ['val="12000"', 'val="100000"'],
      ['val="001122"', 'val="111111"'],
      [/<a:innerShdw.*?<\/a:innerShdw>/, ''],
    ]) {
      const edited = xml.slice(0, start) + xml.slice(start).replace(before, after)
      assert.notEqual(edited, xml, String(before))
      parts.set(key, edited)
      writeFileSync(changed, storedZip([...parts], { checksums: true }))
      assert.throws(() => verify(changed), /Diagram readback mismatch/, String(before))
    }
  },
)

for (const id of Object.keys(kits))
  test(
    id + ' reads back all twelve native diagrams and rejects semantic drift',
    { skip: !process.env.XDOC_TEST_BIN },
    () => {
      const dir = mkdtempSync(join(tmpdir(), 'nova-diagrams-'))
      const content = diagramContent(id, sample)
      const lock = {
        schemaVersion: 'pptx-nova-deck-lock/v1',
        mode: 'studio',
        canvas: { format: 'ppt169' },
        deckkit: { id },
        artDirection: { mode: 'read' },
        slides: content.slides.map(({ pageId, type, data }, i) => ({
          pageId,
          slideType: type,
          title: data.title,
          rhythm: i % 3 ? 'dense' : 'anchor',
          layoutIntent: 'Read the ' + data.diagram.kind + ' then check ' + data.body,
        })),
      }
      writeJson(join(dir, 'content.json'), content)
      writeJson(join(dir, 'deck_lock.json'), lock)
      const run = join(dir, 'run')
      const report = JSON.parse(
        runNode([
          skillPath('scripts/cli/create/run.mjs'),
          '--deckkit',
          id,
          '--content',
          join(dir, 'content.json'),
          '--lock',
          join(dir, 'deck_lock.json'),
          '--run-dir',
          run,
          '--output',
          join(dir, 'final.pptx'),
          '--progress',
          'off',
          '--xdoc-bin',
          process.env.XDOC_TEST_BIN,
          '--json',
        ]).stdout,
      )
      assert.equal(report.machineGatesPassed, true)
      const quality = read(join(run, 'quality.json'))
      assert.deepEqual(
        quality.diagrams.map((d) => d.kind),
        kinds,
      )
      assert.deepEqual(
        quality.composition.forms,
        kinds.map((k) => 'diagram-' + k),
      )
      const inspect = read(join(run, 'design-inspect.json'))
      const design = read(join(run, 'design-plan.json'))
      const patch = read(join(run, 'patch.json'))
      const verify = () =>
        diagramReadback(content, design, inspect, patch, join(run, 'candidate.pptx'))
      assert.equal(verify().length, 12)
      const rejectDrift = (object, field, value) => {
        const original = object[field]
        object[field] = value
        assert.throws(verify, /Diagram readback mismatch/)
        object[field] = original
      }
      const focus = inspect.slides[0].shapes.find((s) => s.name === 'S0_DiagramStep3')
      const focusFill = patch.ops.find(
        (op) => op.op === 'set-shape' && op.shape.name === focus.name,
      ).fill
      // Inspect exposes the gradient type, but only the PPTX contains its stops.
      if (focusFill.type === 'gradient') rejectDrift(focusFill.stops[0], 'color', 'FF00FF')
      else rejectDrift(focus, 'fillColor', 'FF00FF')
      rejectDrift(focus.fontFacts[0].font, 'color', focusFill.stops?.[0].color ?? focus.fillColor)
      const bar = inspect.slides[7].shapes.find((s) => s.name === 'S7_DiagramBar1')
      rejectDrift(bar, 'fillType', 'none')
      const lines = inspect.slides[4].shapes.filter((s) => s.connector)
      assert.equal(lines.length, 4)
      assert.ok(lines.every((s) => s.bbox.hEmu === 0))
      rejectDrift(lines[0], 'lineNoFill', true)
      rejectDrift(lines[0].connector.begin, 'site', 0)
      const label = inspect.slides[0].shapes.find((s) => s.name === 'S0_DiagramStep1')
      rejectDrift(label.fontFacts[0], 'text', 'drift')
    },
  )

test('cross-layer architecture, multi-level hierarchy and branching process compile cleanly across all hosts', () => {
  const advanced = {
    slides: [
      {
        pageId: 'arch-links',
        label: 'Architecture',
        title: '跨层调用关系清晰呈现',
        body: '接入层直连服务层，排产服务同时写入主库与缓存。',
        source: '系统架构规范',
        diagram: {
          kind: 'architecture',
          direction: 'vertical',
          layers: [
            { label: '接入层', nodes: ['Web', 'API'] },
            { label: '服务层', nodes: ['订单服务', '排产服务'] },
            { label: '数据层', nodes: ['PostgreSQL', 'Redis'] },
          ],
          links: [
            { from: 'Web', to: '订单服务' },
            { from: 'API', to: '排产服务' },
            { from: '排产服务', to: 'PostgreSQL' },
            { from: '排产服务', to: 'Redis' },
            { from: 'Web', to: 'Redis' },
          ],
          emphasis: ['排产服务'],
        },
      },
      {
        pageId: 'tree-3lvl',
        label: 'Hierarchy',
        title: '三级组织树按分支权重分配空间',
        body: '生产主管下设三个核心组与六条产线。',
        source: '组织架构表',
        diagram: {
          kind: 'hierarchy',
          root: '生产主管',
          children: [
            { label: '印前组', children: ['制版', '调墨'] },
            { label: '印刷组', children: ['胶印', '数码', '丝印'] },
            '质检组',
          ],
          emphasis: ['数码'],
        },
      },
      {
        pageId: 'flow-branch',
        label: 'Process',
        title: '主流程支持并行特批与异常分支',
        body: '初审后常规单直通签样，加急单走特批并汇入终审。',
        source: '审批流程图',
        diagram: {
          kind: 'process',
          steps: ['接单', '初审', '签样', '终审'],
          branches: [
            { from: '初审', steps: ['特批', '法务'], mergeTo: '终审' },
            { from: '签样', steps: ['留档'] },
          ],
          emphasis: ['特批'],
        },
      },
    ],
  }

  for (const [id, build] of Object.entries(kits)) {
    const content = diagramContent(id, advanced)
    const { patch, designCheck } = build(content)
    assert.equal(designCheck.status, 'pass', id)
    // Vertical cross-layer architecture keeps directed vertical arrows straight so arrowheads point into targets.
    const archLinks = patch.ops.filter((o) => o.op === 'add-connector' && o.slide === 0)
    assert.equal(archLinks.length, 5, id)
    assert.ok(
      archLinks.every((o) => o.kind === 'straight'),
      id,
    )
    // 3-level hierarchy emits root + 3 children + 5 leaves = 9 nodes, 8 straight vertical connectors
    // (OOXML bentConnector3 routes H-V-H and scrapes along top/bottom box edges).
    const treeLinks = patch.ops.filter((o) => o.op === 'add-connector' && o.slide === 1)
    assert.equal(treeLinks.length, 8, id)
    assert.ok(
      treeLinks.every((o) => o.kind === 'straight'),
      id,
    )
    // Branching process: 3 main + 3 branch0 (fork+step+merge) + 1 branch1 = 7.
    // Fork/merge arrows on top/bottom sites stay straight so arrowheads align with target faces.
    const flowLinks = patch.ops.filter((o) => o.op === 'add-connector' && o.slide === 2)
    assert.equal(flowLinks.length, 7, id)
    for (const op of flowLinks) {
      const verticalArrow = [0, 2].includes(op.begin.site) || [0, 2].includes(op.end.site)
      assert.equal(op.kind, verticalArrow ? 'straight' : 'elbow', id + ':' + op.name)
    }
  }

  // Horizontal cross-layer architecture also routes right-to-left / left-to-right cleanly.
  const horiz = plan({
    kind: 'architecture',
    direction: 'horizontal',
    layers: [
      { label: 'Client', nodes: ['App'] },
      { label: 'Core', nodes: ['Engine'] },
    ],
    links: [
      { from: 'App', to: 'Engine' },
      { from: 'Engine', to: 'App' },
    ],
  })
  assert.deepEqual(
    horiz.links.map((l) => [l.begin, l.end]),
    [
      [3, 1],
      [1, 3],
    ],
  )
  // Horizontal cross-layer architecture renders with orthogonal elbow connectors.
  const horizContent = diagramContent('cartesian', {
    slides: [
      {
        ...sample.slides[3],
        diagram: {
          kind: 'architecture',
          direction: 'horizontal',
          layers: [
            { label: 'Client', nodes: ['App'] },
            { label: 'Core', nodes: ['Engine'] },
          ],
          links: [{ from: 'App', to: 'Engine' }],
        },
      },
    ],
  })
  const horizConnectors = cartesian(horizContent).patch.ops.filter((o) => o.op === 'add-connector')
  assert.equal(horizConnectors.length, 1)
  assert.equal(horizConnectors[0].kind, 'elbow')

  // Branching process caps single-step branch width to main step width and shifts right-edge branches inside frame.
  const rightBranch = plan({
    kind: 'process',
    steps: ['Draft', 'Build', 'QA', 'Ship'],
    branches: [
      { from: 'Build', steps: ['Fix'], mergeTo: 'QA' },
      { from: 'Ship', steps: ['Audit', 'Archive'] },
    ],
  })
  const mainStepW = rightBranch.nodes.find((n) => n.key === 'Step0').frame[2]
  const singleBranchW = rightBranch.nodes.find((n) => n.key === 'Branch0Step0').frame[2]
  assert.ok(Math.abs(singleBranchW - mainStepW) < 1e-6)
  const tailLeaf = rightBranch.nodes.find((n) => n.key === 'Branch1Step1').frame
  assert.ok(tailLeaf[0] + tailLeaf[2] <= frame[0] + frame[2] + 1e-6)

  // Fail-closed validation for invalid cross-layer, multi-level, and branching inputs.
  for (const bad of [
    // Same-layer link
    {
      kind: 'architecture',
      layers: [
        { label: 'L1', nodes: ['A', 'B'] },
        { label: 'L2', nodes: ['C'] },
      ],
      links: [{ from: 'A', to: 'B' }],
    },
    // Self-loop
    {
      kind: 'architecture',
      layers: [
        { label: 'L1', nodes: ['A'] },
        { label: 'L2', nodes: ['B'] },
      ],
      links: [{ from: 'A', to: 'A' }],
    },
    // Duplicate link
    {
      kind: 'architecture',
      layers: [
        { label: 'L1', nodes: ['A'] },
        { label: 'L2', nodes: ['B'] },
      ],
      links: [
        { from: 'A', to: 'B' },
        { from: 'A', to: 'B' },
      ],
    },
    // Unknown target node
    {
      kind: 'architecture',
      layers: [
        { label: 'L1', nodes: ['A'] },
        { label: 'L2', nodes: ['B'] },
      ],
      links: [{ from: 'A', to: 'Missing' }],
    },
    // Too many third-level leaves (> 8)
    {
      kind: 'hierarchy',
      root: 'Root',
      children: [
        { label: 'A', children: ['A1', 'A2', 'A3'] },
        { label: 'B', children: ['B1', 'B2', 'B3'] },
        { label: 'C', children: ['C1', 'C2', 'C3'] },
      ],
    },
    // Branch mergeTo precedes from
    {
      kind: 'process',
      steps: ['S1', 'S2', 'S3'],
      branches: [{ from: 'S2', steps: ['B1'], mergeTo: 'S1' }],
    },
    // Branch from unknown step
    {
      kind: 'process',
      steps: ['S1', 'S2'],
      branches: [{ from: 'Missing', steps: ['B1'] }],
    },
  ]) {
    assert.throws(() => plan(bad))
  }
})

test('hosts without image placement reject unused page bindings even on the cover', () => {
  for (const id of ['consulting-dark', 'mckinsey-blue']) {
    const content = read(skillPath(`assets/deckkits/${id}/examples/content.json`))
    content.slides[0].imageSlots = { 'photo.1': 'unused' }
    assert.equal(validateDeckkitContent(content, { mode: 'delivery' }).valid, false, id)
    assert.throws(() => kits[id](content), /imageSlots/)
  }
})

test('standard content validation and rendering reject unconsumed diagram assets and unsupported photos', () => {
  for (const [id, build] of Object.entries(kits)) {
    const content = diagramContent(id, fixture({ kind: 'process', steps: ['A', 'B'] }))
    const slide = content.slides[0]
    const validate = () => validateDeckkitContent(content, { mode: 'delivery' }).valid
    assert.equal(validate(), true, id)
    slide.imageSlots = { 'photo.1': 'image' }
    assert.equal(validate(), false, id)
    assert.throws(() => build(content), id)
    if (id === 'cartesian' || id === 'editorial-photo') continue
    slide.data.diagram = {
      kind: 'annotated',
      imageSlot: 'photo.1',
      parts: [
        { label: 'A', note: 'a', pin: [0.2, 0.2] },
        { label: 'B', note: 'b', pin: [0.8, 0.8] },
      ],
    }
    delete slide.imageSlots
    assert.equal(validate(), false, id)
    assert.throws(() => build(content), id)
    assert.throws(() => plan(slide.data.diagram), /bound asset/)
  }
})

test('annotated photo validates pins, orders callouts top-to-bottom and binds real assets in editorial-photo and cartesian', async () => {
  const { createAssetContext, readAssetManifest } =
    await import('../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs')
  // Minimal valid 1x1 PNG (67 bytes) for deterministic local asset binding.
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1cAAAAASUVORK5CYII=',
    'base64',
  )
  const dir = mkdtempSync(join(tmpdir(), 'nova-annotated-photo-'))
  writeFileSync(join(dir, 'sample.png'), png)
  const manifestPath = join(dir, 'assets_manifest.json')
  writeJson(manifestPath, {
    schemaVersion: 'pptx-nova-assets-manifest/v1',
    assets: [
      {
        id: 'hero-photo',
        kind: 'image',
        path: 'sample.png',
        mime: 'image/png',
        pptxUse: { ratio: '16:9', fitPolicy: 'cover' },
        source: { kind: 'user' },
        licenseRisk: 'none',
      },
    ],
  })
  const assets = createAssetContext(readAssetManifest(manifestPath), manifestPath)

  const annotatedInput = {
    slides: [
      {
        pageId: 'photo-callout',
        label: 'Exhibit',
        title: '产品核心部件标注图',
        body: '按从上到下的视觉顺序标注三个关键区域。',
        source: '产品实拍 · 内部评测',
        imageSlots: { 'photo.1': 'hero-photo' },
        diagram: {
          kind: 'annotated',
          imageSlot: 'photo.1',
          parts: [
            { label: '底部接口', note: '支持双口快充与数据直连', pin: [0.52, 0.82] },
            { label: '顶部镜头', note: '三摄模组与激光对焦', pin: [0.35, 0.2] },
            { label: '中框按键', note: '钛金属一体成型侧键', pin: [0.76, 0.5] },
          ],
          emphasis: ['顶部镜头'],
        },
      },
    ],
  }

  const task = join(dir, 'task.json')
  writeJson(task, annotatedInput)
  const selected = JSON.parse(
    runNode([
      skillPath('scripts/cli/deckkits/select.mjs'),
      '--capability',
      'native-diagram',
      '--input',
      task,
      '--assets',
      manifestPath,
      '--json',
    ]).stdout,
  )
  assert.deepEqual(selected.ranked.map((entry) => entry.id).sort(), [
    'cartesian',
    'editorial-photo',
  ])
  assert.match(
    runNodeStatus([cli, 'content', 'sky-compass', task], 1).stderr,
    /annotated photos require/,
  )
  const invalid = structuredClone(annotatedInput)
  invalid.slides[0].imageSlots = { 'photo.2': 'hero-photo' }
  assert.throws(() => diagramContent('cartesian', invalid), /bind only/)
  invalid.slides[0].diagram.imageSlot = '0'
  invalid.slides[0].imageSlots = ['hero-photo']
  assert.throws(() => diagramContent('cartesian', invalid), /bind only/)
  for (const [id, build] of [
    ['editorial-photo', editorial],
    ['cartesian', cartesian],
  ]) {
    const content = JSON.parse(runNode([cli, 'content', id, task]).stdout)
    assert.deepEqual(content, diagramContent(id, annotatedInput))
    const fit = [cli, 'fit', id, task]
    assert.match(runNodeStatus(fit, 1).stderr, /bound asset/i)
    const report = JSON.parse(runNode([...fit, '--assets', manifestPath]).stdout)
    assert.equal(report.pages[0].diagram.photo, 'S0_DiagramPhoto')
    const { patch, designCheck, designPlan } = build(content, { assets })
    assert.equal(designCheck.status, 'pass', id)
    const imgOp = patch.ops.find((o) => o.op === 'add-image' && o.name === 'S0_DiagramPhoto')
    assert.ok(imgOp, id + ' should emit S0_DiagramPhoto')
    const pinOps = patch.ops.filter(
      (o) => o.op === 'add-shape' && /^S0_DiagramPin\d+$/.test(o.name),
    )
    assert.equal(pinOps.length, 3, id)
    assert.ok(
      pinOps.every(
        (o) => o.kind === 'oval' && (parseFloat(o.h) * 72) / Math.SQRT2 >= 13 * 1.1 * 1.2,
      ),
      id,
    )
    // Callouts must be ordered top-to-bottom by pin Y (Part1 y=0.2 < Part2 y=0.5 < Part0 y=0.82).
    const partY = (idx) =>
      parseFloat(patch.ops.find((o) => o.op === 'add-shape' && o.name === 'S0_DiagramPart' + idx).y)
    assert.ok(partY(1) < partY(2) && partY(2) < partY(0), id + ' callouts ordered by pin Y')
    const links = patch.ops.filter((o) => o.op === 'add-connector')
    assert.equal(links.length, 3, id)
    assert.ok(
      links.every((o) => o.kind === 'elbow' && o.begin.site === 6 && o.end.site === 1),
      id,
    )
    const pages = diagramPages(designPlan.layouts, content.slides)
    assert.equal(pages[0].photo, 'S0_DiagramPhoto')
    // Missing assets manifest must fail closed.
    assert.throws(() => build(content), /bound asset/i)
  }

  // Fail-closed validation for invalid annotated photo payloads.
  for (const bad of [
    // imageSlot without pins
    {
      kind: 'annotated',
      imageSlot: 'photo.1',
      parts: [
        { label: 'A', note: 'N1' },
        { label: 'B', note: 'N2' },
      ],
    },
    // pins without imageSlot
    {
      kind: 'annotated',
      parts: [
        { label: 'A', note: 'N1', pin: [0.2, 0.2] },
        { label: 'B', note: 'N2', pin: [0.8, 0.8] },
      ],
    },
    // colliding pins
    {
      kind: 'annotated',
      imageSlot: 'photo.1',
      parts: [
        { label: 'A', note: 'N1', pin: [0.5, 0.5] },
        { label: 'B', note: 'N2', pin: [0.51, 0.51] },
      ],
    },
  ]) {
    assert.throws(() => plan(bad))
  }
  assert.throws(
    () =>
      diagramContent('cartesian', {
        slides: [{ ...sample.slides[0], imageSlots: { 'photo.1': 'hero-photo' } }],
      }),
    /annotated photo/,
  )
  // Cartesian host also rejects stray or mismatched imageSlots directly.
  const strayCart = diagramContent('cartesian', { slides: [sample.slides[0]] })
  strayCart.slides[0].imageSlots = { 'photo.1': 'hero-photo' }
  assert.throws(() => cartesian(strayCart, { assets }), /annotated photo/)
  const mismatchCart = diagramContent('cartesian', annotatedInput)
  mismatchCart.slides[0].imageSlots = { 'photo.2': 'hero-photo' }
  assert.throws(() => cartesian(mismatchCart, { assets }), /binding only photo\.1/)
})

test(
  'xdoc live readback verifies cross-layer architecture, 3-level hierarchy, branching process and annotated photo',
  { skip: !process.env.XDOC_TEST_BIN },
  async () => {
    const { createAssetContext, readAssetManifest } =
      await import('../../../pptx-nova/scripts/lib/assets/asset-manifest.mjs')
    const dir = mkdtempSync(join(tmpdir(), 'nova-diagrams-v2-'))
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aK1cAAAAASUVORK5CYII=',
      'base64',
    )
    writeFileSync(join(dir, 'sample.png'), png)
    const manifestPath = join(dir, 'assets_manifest.json')
    writeJson(manifestPath, {
      schemaVersion: 'pptx-nova-assets-manifest/v1',
      assets: [
        {
          id: 'hero-photo',
          kind: 'image',
          path: 'sample.png',
          mime: 'image/png',
          pptxUse: { ratio: '16:9', fitPolicy: 'cover' },
          source: { kind: 'user' },
          licenseRisk: 'none',
        },
      ],
    })
    const assets = createAssetContext(readAssetManifest(manifestPath), manifestPath)
    const input = {
      slides: [
        {
          pageId: 'arch',
          label: '01 / Architecture',
          title: '跨层调用关系',
          body: '接入层调用服务层并写入存储层。',
          source: '示例系统',
          diagram: {
            kind: 'architecture',
            layers: [
              { label: '接入层', nodes: ['Web', 'API'] },
              { label: '服务层', nodes: ['订单', '排产'] },
              { label: '数据层', nodes: ['PG', 'Redis'] },
            ],
            links: [
              { from: 'Web', to: '订单' },
              { from: 'API', to: '排产' },
              { from: '排产', to: 'PG' },
              { from: 'Web', to: 'Redis' },
            ],
            emphasis: ['排产'],
          },
        },
        {
          pageId: 'tree',
          label: '02 / Hierarchy',
          title: '三级组织树',
          body: '主管统筹三个业务小组与五条产线。',
          source: '示例组织',
          diagram: {
            kind: 'hierarchy',
            root: '生产主管',
            children: [
              { label: '印前组', children: ['制版', '调墨'] },
              { label: '印刷组', children: ['胶印', '数码'] },
              '质检组',
            ],
            emphasis: ['数码'],
          },
        },
        {
          pageId: 'flow',
          label: '03 / Process',
          title: '分支审批流程',
          body: '特批通道绕过常规签样直达终审。',
          source: '示例流程',
          diagram: {
            kind: 'process',
            steps: ['接单', '初审', '签样', '终审'],
            branches: [{ from: '初审', steps: ['特批', '法务'], mergeTo: '终审' }],
            emphasis: ['特批'],
          },
        },
        {
          pageId: 'photo',
          label: '04 / Annotated Photo',
          title: '实拍照片标注',
          body: '将标注圆点锚定到照片对应区域。',
          source: '示例照片',
          imageSlots: { 'photo.1': 'hero-photo' },
          diagram: {
            kind: 'annotated',
            imageSlot: 'photo.1',
            parts: [
              { label: '上部核心', note: '光学传感器阵列', pin: [0.35, 0.25] },
              { label: '下部接口', note: '高速传输与供电口', pin: [0.68, 0.78] },
            ],
            emphasis: ['上部核心'],
          },
        },
      ],
    }
    const task = join(dir, 'task.json')
    writeJson(task, input)
    const content = JSON.parse(runNode([cli, 'content', 'cartesian', task]).stdout)
    const { patch, designPlan } = cartesian(content, { assets })
    const patchPath = join(dir, 'patch.json')
    const outPptx = join(dir, 'out.pptx')
    writeJson(patchPath, patch)
    const run = (...args) =>
      execFileSync(process.env.XDOC_TEST_BIN, ['pptx', ...args, '--json'], {
        maxBuffer: 8 * 1024 * 1024,
      })
    run('apply', '-p', patchPath, '-o', outPptx, '--asset-root', dir)
    const inspect = JSON.parse(run('inspect', outPptx))
    const pages = diagramReadback(content, designPlan, inspect, patch, outPptx)
    assert.equal(pages.length, 4)
    assert.equal(pages[0].links, 4)
    assert.equal(pages[1].links, 7)
    assert.equal(pages[2].links, 6)
    assert.equal(pages[3].photo, true)
    assert.equal(pages[3].links, 2)
    // Drift on S3_DiagramPhoto crop must be rejected by diagramReadback.
    const pic = inspect.slides[3].shapes.find((s) => s.name === 'S3_DiagramPhoto')
    const origLeft = pic.image.crop.left
    pic.image.crop.left = 0.25
    assert.throws(
      () => diagramReadback(content, designPlan, inspect, patch, outPptx),
      /Diagram readback mismatch at S3_DiagramPhoto/,
    )
    pic.image.crop.left = origLeft
  },
)
