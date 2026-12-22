import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import {
  contract,
  digest,
  escapeHtml,
  finite,
  positive,
  save,
  version,
  writeExclusive,
} from '../../../pptx-nova/scripts/lib/images/common.mjs'
import { exportComparison } from '../../../pptx-nova/scripts/lib/images/comparison.mjs'

function makeFixture(t, overrides = {}) {
  const base = mkdtempSync(join(tmpdir(), 'nova-image-comparison-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const root = join(base, 'run')
  const out = join(base, 'out')
  mkdirSync(root, { recursive: true })
  mkdirSync(out, { recursive: true })

  const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
  const contentHash = digest(bytes)
  writeFileSync(join(root, contentHash), bytes)
  const candidateId = 'a'.repeat(64)

  const placement = {
    index: 0,
    placementId: 'hero-slot',
    layoutId: 'hero-full',
    frame: [0, 0, 10, 6],
    fit: { x: 0, y: 0, w: 10, h: 6 },
    cropped: 0.1,
    ppi: 220,
    captionText: 'Caption "quoted"',
    ...(overrides.placement ?? {}),
  }

  const task = {
    id: 'hero',
    status: 'validated',
    purpose: 'Hero visual',
    request: { variant: 0 },
    candidateId,
    candidate: { contentHash, format: 'png' },
    placements: [placement],
    actual: [placement],
    ...(overrides.task ?? {}),
  }

  const ctx = {
    root,
    state: { tasks: overrides.tasks ?? [task] },
    inputs: {
      content: {
        slides: overrides.slides ?? [{ data: { title: 'Slide "A" & <B>' } }],
      },
    },
  }
  return { base, root, out, bytes, contentHash, candidateId, placement, task, ctx }
}

test('escapeHtml, finite, and positive validate and encode untrusted values', () => {
  assert.equal(escapeHtml(`a & <b> "c" 'd'`), 'a &amp; &lt;b&gt; &quot;c&quot; &#39;d&#39;')
  assert.equal(escapeHtml(42), '42')
  assert.equal(finite(0, 'x'), 0)
  assert.throws(() => finite(Number.NaN, 'x'), /Invalid x/)
  assert.throws(() => finite('1', 'x'), /Invalid x/)
  assert.equal(positive(1, 'w'), 1)
  assert.throws(() => positive(0, 'w'), /Invalid w/)
  assert.throws(() => positive(-2, 'w'), /Invalid w/)
})

test('writeExclusive confines writes to the target directory and rejects collisions', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'nova-write-exclusive-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const out = join(base, 'out')
  mkdirSync(out, { recursive: true })

  writeExclusive(out, 'ok.txt', 'hello')
  assert.equal(readFileSync(join(out, 'ok.txt'), 'utf8'), 'hello')
  assert.throws(() => writeExclusive(out, 'ok.txt', 'again'), { code: 'EEXIST' })

  if (process.platform !== 'win32') {
    const outside = join(base, 'outside.txt')
    symlinkSync(outside, join(out, 'link.txt'))
    assert.throws(() => writeExclusive(out, 'link.txt', 'nope'), { code: 'EEXIST' })
    assert.equal(existsSync(outside), false)
  }

  for (const bad of [
    '../escape.txt',
    'sub/file.txt',
    'sub\\file.txt',
    '.',
    '..',
    '',
    'C:escape.txt',
    'bad\0name.txt',
    'trailing.',
    'trailing ',
    'CON',
    'nul.txt',
    'COM1.png',
  ]) {
    assert.throws(() => writeExclusive(out, bad, 'x'), /Invalid output filename/)
  }
  assert.equal(existsSync(join(base, 'escape.txt')), false)
})

test('save confines atomic JSON writes to the target directory and rejects symlinks/directories', (t) => {
  const base = mkdtempSync(join(tmpdir(), 'nova-save-'))
  t.after(() => rmSync(base, { recursive: true, force: true }))
  const out = join(base, 'out')
  mkdirSync(out, { recursive: true })

  save(out, 'state.json', { step: 1 })
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'state.json'), 'utf8')), { step: 1 })
  save(out, 'state.json', { step: 2 })
  assert.deepEqual(JSON.parse(readFileSync(join(out, 'state.json'), 'utf8')), { step: 2 })

  mkdirSync(join(out, 'subdir'))
  assert.throws(() => save(out, 'subdir', { step: 3 }), /Expected regular file/)

  if (process.platform !== 'win32') {
    const outside = join(base, 'outside.json')
    symlinkSync(outside, join(out, 'link.json'))
    assert.throws(() => save(out, 'link.json', { nope: true }), /Expected regular file/)
    assert.equal(existsSync(outside), false)
  }

  for (const bad of [
    '../escape.json',
    'sub/file.json',
    'sub\\file.json',
    '.',
    '..',
    '',
    'C:escape.json',
    'bad\0name.json',
    'trailing.',
    'trailing ',
    'CON',
    'nul.json',
  ]) {
    assert.throws(() => save(out, bad, { bad: true }), /Invalid output filename/)
  }
  assert.equal(existsSync(join(base, 'escape.json')), false)
  assert.deepEqual(
    readdirSync(out).filter((entry) => entry.startsWith('.')),
    [],
  )
})

test('contract restricts schema loading to bundled image contracts', () => {
  const valid = { schemaVersion: version('config'), mode: 'manual' }
  assert.deepEqual(contract('config', valid), valid)

  for (const bad of [
    '../package',
    '../../etc/passwd',
    'config/../../x',
    'unknown',
    '__proto__',
    'constructor',
    'toString',
    '',
    null,
    123,
  ]) {
    assert.throws(() => contract(bad, {}), /Unknown image contract/)
  }
})

test('exportComparison rejects unvalidated task IDs, anchor IDs, and before formats', (t) => {
  {
    const f = makeFixture(t, { task: { id: '../escape' } })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid image identifier/)
    assert.equal(existsSync(join(f.base, `escape-${f.candidateId}.png`)), false)
  }

  {
    const f = makeFixture(t)
    const badAnchor = {
      ...f.task,
      id: '../anchor',
      status: 'selected',
      placements: [{ ...f.placement, index: 1 }],
      actual: [{ ...f.placement, index: 1 }],
    }
    const dependent = {
      ...f.task,
      id: 'dep',
      references: [{ taskId: '../anchor', role: 'style' }],
      referenceInputs: [{ contentHash: f.contentHash }],
    }
    f.ctx.state.tasks = [dependent, badAnchor]
    f.ctx.inputs.content.slides.push({ data: { title: 'Second' } })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid image identifier/)
  }

  {
    const f = makeFixture(t, { task: { candidateId: 'not-a-sha' } })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid candidate/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      task: { candidate: { contentHash: '0'.repeat(64), format: 'svg' } },
    })
    f.task.candidate.contentHash = f.contentHash
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid candidate/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: {
        revisionChecks: {
          beforeHash: '0'.repeat(64),
          change: ['lighting'],
          preserve: ['subject'],
          originalReference: { role: 'subject', format: 'png/../../escape' },
        },
      },
    })
    f.placement.revisionChecks.beforeHash = f.contentHash
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid original format/)
    assert.equal(existsSync(join(f.base, 'escape')), false)
    assert.deepEqual(readdirSync(f.out), [])
  }
})

test('exportComparison rejects invalid CSS colors and non-finite geometry without partial writes', (t) => {
  {
    const f = makeFixture(t, {
      placement: {
        scrim: {
          frame: [0, 0, 5, 6],
          color: '112233;background:url(evil)',
          direction: 'gradient',
          angle: 0,
          stops: [{ alpha: 0.9, position: 0 }],
        },
      },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid color/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: {
        scrim: {
          frame: [0, 0, 5, 6],
          color: '252843',
          direction: 'gradient',
          angle: 0,
          stops: [],
        },
      },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid scrim stops/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t)
    assert.throws(
      () =>
        exportComparison(f.ctx, f.out, new Map(), {
          palette: {
            intent: 'story',
            suggested: 'indigo',
            pinned: false,
            swatches: ['252843"><img src=x>'],
            mode: 'images',
            distinctImages: 1,
            selectedImages: 1,
            majority: 'cool',
          },
        }),
      /Invalid color/,
    )
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: { frame: [0, 0, '10;color:red', 6] },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid frame width/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: { fit: { x: 0, y: 0, w: 10, h: 6, crop: { left: 0.6, right: 0.4 } } },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid crop width/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: {
        scrim: {
          frame: [0, 0, 5, 6],
          color: '252843',
          direction: 'gradient',
          angle: 0,
          stops: [{ alpha: 2, position: 0 }],
        },
      },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid scrim alpha/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t, {
      placement: {
        scrim: {
          frame: [0, 0, 5, 6],
          color: '252843',
          direction: 'gradient',
          angle: 0,
          stops: [{ alpha: 0.5, position: -0.1 }],
        },
      },
    })
    assert.throws(() => exportComparison(f.ctx, f.out, new Map()), /Invalid scrim position/)
    assert.deepEqual(readdirSync(f.out), [])
  }

  {
    const f = makeFixture(t)
    const framing = new Map([
      [f.placement, { suggestion: { regions: [[0, Number.NaN, 0.5, 0.5]] } }],
    ])
    assert.throws(() => exportComparison(f.ctx, f.out, framing), /Invalid region/)
    assert.deepEqual(readdirSync(f.out), [])
  }
})

test('exportComparison escapes HTML attributes and text in references, captions, and palette', (t) => {
  const f = makeFixture(t)
  const anchor = {
    ...f.task,
    id: 'anchor_1',
    status: 'selected',
    placements: [{ ...f.placement, index: 0 }],
    actual: [{ ...f.placement, index: 0 }],
  }
  const dependentPlacement = {
    ...f.placement,
    index: 1,
    scrim: {
      frame: [0, 0, 5, 6],
      color: '252843',
      direction: 'gradient',
      angle: 0,
      stops: [
        { alpha: 0.9, position: 0 },
        { alpha: 0, position: 1 },
      ],
    },
    revisionChecks: {
      beforeHash: f.contentHash,
      change: ['lighting'],
      preserve: ['subject'],
      originalReference: { role: 'subject"<b>', format: 'png' },
    },
  }
  const dependent = {
    ...f.task,
    id: 'dep_2',
    status: 'validated"<script>',
    request: { variant: '1"onmouseover=1' },
    references: [{ taskId: 'anchor_1', role: 'style" alt="x' }],
    referenceInputs: [{ contentHash: f.contentHash }],
    placements: [dependentPlacement],
    actual: [dependentPlacement],
  }
  f.ctx.state.tasks = [anchor, dependent]
  f.ctx.inputs.content.slides = [{ data: { title: 'One' } }, { data: { title: 'Two' } }]

  exportComparison(f.ctx, f.out, new Map(), {
    palette: {
      intent: 'story',
      suggested: 'indigo',
      pinned: false,
      swatches: ['252843', 'FBFAF7'],
      mode: 'images',
      distinctImages: 1,
      selectedImages: 1,
      majority: 'cool"<img src=x>',
    },
  })

  const html = readFileSync(join(f.out, 'compare.html'), 'utf8')
  assert.ok(html.includes('alt="style&quot; alt=&quot;x reference"'))
  assert.ok(html.includes('subject&quot;&lt;b&gt; ← original'))
  assert.ok(html.includes('validated&quot;&lt;script&gt;'))
  assert.ok(html.includes('v1&quot;onmouseover=1'))
  assert.ok(html.includes('cool&quot;&lt;img src=x&gt;'))
  assert.ok(html.includes('background:#252843;'))
  assert.doesNotMatch(html, /<script>|<img src=x>/)
})
