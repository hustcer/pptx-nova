// One controlled slide, two layout policies, and a negative control for master defaults.
import assert from 'node:assert/strict'
import { isDeepStrictEqual } from 'node:util'
import { readPptxPackage } from '../../pptx-nova/scripts/lib/pptx/pptx-package.mjs'

export const cases = ['free', 'shared', 'control']
const layout = 'Proof review'
const original = {
  title: 'Who approves the proof?',
  body: 'The editor checks the cover colour before the press starts.',
}
export const nextSlide = {
  title: 'Who checks the next proof?',
  body: 'The editor compares the new proof with the signed sample.',
}
const slots = [
  { type: 'title', idx: 0, box: [72, 120, 810, 84], name: '+mj-lt', size: 42, scheme: 'accent1' },
  { type: 'body', idx: 1, box: [72, 225, 790, 144], name: '+mn-lt', size: 24, scheme: 'dk1' },
]
const theme = {
  colors: { accent1: '006D68', dk1: '172A3A' },
  fonts: { major: { typeface: 'Georgia' }, minor: { typeface: 'Arial' } },
}
function frame({ box, name, size, scheme }) {
  const [x, y, w, h] = box.map((n) => n + 'pt')
  return {
    x,
    y,
    w,
    h,
    font: { name, size: size + 'pt', fill: { type: 'solid', color: { scheme } } },
  }
}

export function layoutPatch(id) {
  assert.ok(cases.includes(id))
  const ref = { name: layout }
  const placeholders = slots.slice(0, id === 'free' ? 1 : 2)
  const ops = [{ op: 'set-theme', ...theme }]
  if (id !== 'control')
    ops.push({
      op: 'set-master',
      placeholders: slots.map((slot) => ({
        type: slot.type,
        font: frame(slot).font,
        alignment: 'left',
      })),
    })
  ops.push({ op: 'add-layout', type: 'cust', name: layout })
  for (const slot of placeholders) {
    ops.push({
      op: 'add-layout-placeholder',
      layout: ref,
      type: slot.type,
      idx: slot.idx,
      alignment: 'left',
      ...frame(slot),
    })
  }
  // add-slide already instantiates the layout slots. Adding them again duplicates identities.
  ops.push({ op: 'add-slide', layout: ref })
  for (const { type, idx } of placeholders)
    ops.push({
      op: 'set-text-frame',
      slide: 0,
      shape: { placeholder: type, idx },
      text: original[type],
      preserveFormatting: true,
    })
  if (id === 'free')
    ops.push({
      op: 'add-text-box',
      slide: 0,
      name: 'Local copy',
      ...frame(slots[1]),
      text: original.body,
    })
  return { schemaVersion: 'pptx-patch/v1', ops }
}

// Read PowerPoint's title list independently of placeholder roles and text order.
export function savedTitles(path) {
  const root = readPptxPackage(path).partTree('docProps/app.xml')
  const vector = (name) => root.children.find((c) => c.local === name).children[0].children
  const headings = vector('HeadingPairs').map((v) => v.children[0].text)
  const parts = vector('TitlesOfParts').map((v) => v.text)
  const index = headings.indexOf('Slide Titles')
  assert.ok(index >= 0 && index % 2 === 0, 'PowerPoint slide title list is missing')
  let offset = 0
  for (let i = 1; i < index; i += 2) offset += Number(headings[i])
  return parts.slice(offset, offset + Number(headings[index + 1]))
}

function expected(id, i, style = theme) {
  const { type, box, size, scheme } = slots[i]
  const role = id === 'free' && i === 1 ? 'textBox' : type
  const font = style.fonts[i === 0 ? 'major' : 'minor'].typeface
  const rgb = style.colors[scheme].match(/../g).map((hex) => parseInt(hex, 16))
  return { role, box, font, size, rgb }
}

function readTheme(doc) {
  const [active] = doc.presentation.themes.filter((t) => t.usedBySlides.includes(0))
  return {
    colors: Object.fromEntries(
      slots.map(({ scheme }) => [scheme, active.colors.find((c) => c.scheme === scheme).value]),
    ),
    fonts: {
      major: { typeface: active.majorFont.latin },
      minor: { typeface: active.minorFont.latin },
    },
  }
}

function checkSlide(slide, id, copy, observed, checkStyle = true) {
  assert.equal(slide.layout.name, layout)
  const roles = id === 'free' ? ['title'] : ['title', 'body']
  assert.deepEqual(
    slide.layout.placeholders.map((p) => [p.type, p.idx]),
    roles.map((role, i) => [role, i]),
  )
  assert.equal(slide.shapes.length, observed.length)
  for (const [i, shape] of slide.shapes.entries()) {
    const item = observed[i]
    if (item.role === 'textBox') {
      assert.equal(shape.shapeType, 'textBox')
      assert.equal(shape.placeholder, undefined)
    } else assert.deepEqual(shape.placeholder, { type: item.role, idx: i })
    const { xEmu, yEmu, wEmu, hEmu } = shape.bbox
    assert.deepEqual(
      [xEmu, yEmu, wEmu, hEmu].map((n) => n / 12700),
      item.box,
    )
    assert.equal(shape.textPreview, copy[slots[i].type])
    if (checkStyle) {
      const font = shape.fontFacts[0].font
      assert.equal(font.effectiveName, item.font)
      assert.equal(font.effectiveSizePt, item.size)
    }
  }
}

export function checkSource(doc, id) {
  assert.equal(doc.slides.length, 1)
  assert.deepEqual(readTheme(doc), theme)
  checkSlide(
    doc.slides[0],
    id,
    original,
    slots.map((_, i) => expected(id, i)),
  )
}

export function checkEdit(doc, id, operation, host, titles) {
  const insert = operation === 'insert'
  const colorsAndFonts = readTheme(doc)
  const before = slots.map((_, i) => expected(id, i))
  assert.deepEqual(host.before, before)
  assert.deepEqual(titles, insert ? [original.title, nextSlide.title] : [original.title])
  assert.equal(doc.slides.length, titles.length)
  if (operation === 'theme') {
    assert.notDeepEqual(colorsAndFonts.colors, theme.colors)
    for (const key of ['major', 'minor'])
      assert.notEqual(colorsAndFonts.fonts[key].typeface, theme.fonts[key].typeface)
  } else assert.deepEqual(colorsAndFonts, theme)
  let target = slots.map((_, i) => expected(id, i, colorsAndFonts))
  if (insert) {
    checkSlide(doc.slides[0], id, original, before)
    assert.ok(doc.slides[0].layout.partName?.trim(), 'Missing layout part identity')
    assert.equal(doc.slides[1].layout.partName, doc.slides[0].layout.partName)
    if (id === 'free') target = target.slice(0, 1)
  } else if (operation === 'reset') {
    const moved = before.map(({ box: [x, y, w, h], ...rest }) => ({
      ...rest,
      box: [x + 36, y + 18, w - 36, h],
    }))
    assert.deepEqual(host.moved, moved)
    if (id === 'free') target[1] = moved[1]
  } else assert.equal(operation, 'theme')
  // The control deliberately omits master styles. Keep geometry and roles mandatory,
  // but measure style fallback instead of requiring a particular Office default.
  const geometry = (items) => items.map(({ role, box }) => ({ role, box }))
  assert.deepEqual(geometry(host.after), geometry(target))
  const styleMatches = isDeepStrictEqual(host.after, target)
  if (id !== 'control' || operation === 'theme') assert.deepEqual(host.after, target)
  checkSlide(doc.slides.at(-1), id, insert ? nextSlide : original, host.after, styleMatches)
  return { titles, styleMatches, colorsAndFonts }
}
