// Read-only maintainer inventory. Keep declarations separate from what xdoc
// actually finds in the shipped deck. Redirect stdout to a local run directory.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fileSha256 } from '../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const assets = fileURLToPath(new URL('../pptx-nova/assets/', import.meta.url))
const kits = join(assets, 'deckkits'),
  examples = join(assets, 'examples/deckkits')
const json = (path) => JSON.parse(readFileSync(path))
const xdoc = (...args) =>
  execFileSync(process.env.XDOC_TEST_BIN || 'xdoc', args, {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
const { entries } = json(join(kits, 'catalog.json'))
const manifest = json(join(examples, 'manifest.json'))
const byRole = new Map()

// JSON pointers retain conditional / alternative constraints without treating
// them as unconditional maxima. The schema and layout resolver stay authoritative.
function limits(schema, path = '', out = {}) {
  if (!schema || typeof schema !== 'object') return out
  for (const [key, value] of Object.entries(schema)) {
    if (['minItems', 'maxItems', 'maxLength', 'x-slotBudget'].includes(key)) {
      out[path] ??= {}
      out[path][key] = value
    } else limits(value, path + '/' + key.replaceAll('~', '~0').replaceAll('/', '~1'), out)
  }
  return out
}

function inventory(entry) {
  const {
    id,
    version,
    path,
    readiness,
    bestFor,
    designContract,
    layoutContract,
    visualGrammar,
    knownLimits,
    refurbishProfile,
  } = entry
  const example = manifest.examples.find((e) => e.deckkit === id)
  if (!example || version !== example.version) throw Error(id + ': missing or outdated showcase')
  const { content, deck } = example.files
  for (const f of [content, deck]) {
    if (fileSha256(join(examples, f.path)) !== f.sha256)
      throw Error('Stale showcase hash: ' + f.path)
  }
  const design = json(join(kits, designContract))
  const { meta, slides } = json(join(examples, content.path))
  if (design.id !== id || design.version !== version || meta.deckkit !== id)
    throw Error(id + ': catalog, design and showcase do not match')
  const families = Object.values(design).filter((v) => v?.families)
  const inspected = JSON.parse(xdoc('pptx', 'inspect', join(examples, deck.path), '--json')).slides
  if (inspected.length !== slides.length) throw Error(id + ': slide count mismatch')
  const types = {}
  for (const [type, contract] of Object.entries(layoutContract.slideTypes)) {
    // Biennale resolves its evidence slide outside the ordinary family registry.
    const family = families.find((v) => v.families[type])?.families[type]
    const role = family?.role ?? (design.evidence?.slideType === type ? 'evidence' : null)
    const key = role ?? type
    if (!byRole.has(key)) byRole.set(key, [])
    byRole.get(key).push({ id, type })
    const schema = id + '/schemas/' + type + '.schema.json'
    types[type] = {
      role,
      layouts: contract.allowedLayoutIds.filter((x) => x !== 'auto'),
      required: contract.requiredSlots,
      assets: contract.assetSlots ?? null,
      icons: contract.semanticIconSlots ?? null,
      schema,
      limits: limits(json(join(kits, schema))),
      observed: [],
    }
  }
  for (const [index, { type, layoutId }] of slides.entries()) {
    const objects = {}
    for (const { shapeType } of inspected[index].shapes)
      objects[shapeType] = (objects[shapeType] ?? 0) + 1
    types[type].observed.push({ page: index + 1, requestedLayout: layoutId ?? 'auto', objects })
  }
  const sources = [path, designContract, id + '/intent.md', id + '/layouts.mjs']
  return {
    id,
    version,
    readiness,
    bestFor,
    positioning: visualGrammar.positioning,
    knownLimits,
    refurbishment: refurbishProfile?.mode ?? null,
    nativeSkinning: refurbishProfile?.nativeSkinning?.supported ?? null,
    sources: Object.fromEntries(sources.map((p) => [p, fileSha256(join(kits, p))])),
    showcase: { content, deck },
    types,
  }
}
const runtime = xdoc('--version').trim()
const catalog = entries.map(inventory)
console.log(JSON.stringify({ runtime, byRole: Object.fromEntries(byRole), catalog }, null, 2))
