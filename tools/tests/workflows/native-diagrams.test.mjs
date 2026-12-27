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

    // Branching diagrams use orthogonal elbow connectors; linear/loop diagrams stay straight.
    for (const slide of [6, 8, 10])
      assert.ok(linksOn(slide).length > 0 && linksOn(slide).every((o) => o.kind === 'elbow'))
    for (const slide of [0, 4, 5, 11])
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
      rejectDrift(focus, 'fillColor', 'FF00FF')
      rejectDrift(focus.fontFacts[0].font, 'color', focus.fillColor)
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
