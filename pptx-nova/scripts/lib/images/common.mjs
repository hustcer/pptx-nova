import { existsSync, lstatSync, renameSync, writeFileSync, realpathSync } from 'node:fs'
import { basename, dirname, join, relative, resolve, isAbsolute } from 'node:path'
import { SKILL_ROOT } from '../runtime/skill-paths.mjs'
import { randomUUID } from 'node:crypto'
import { canonicalSha256V1 } from '../runtime/canonical-json.mjs'
import { readBounded, digest } from '../reconstruction/io.mjs'
export { digest, readBounded }
export const hash = (value) => canonicalSha256V1(JSON.parse(JSON.stringify(value)))
export const version = (kind) => 'pptx-nova-image-' + kind + '/v1'
export function ensure(ok, message) {
  if (!ok) throw Error(message)
}
export function checkId(id) {
  ensure(
    typeof id === 'string' &&
      /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id) &&
      !Object.hasOwn(Object.prototype, id),
    'Invalid image identifier',
  )
  return id
}
export function fields(obj, names) {
  ensure(obj && typeof obj === 'object' && !Array.isArray(obj), 'Expected record')
  for (const key of Object.keys(obj))
    ensure(names.split(' ').includes(key), 'Unexpected field: ' + key)
}
export function required(v, name) {
  ensure(typeof v === 'string' && v.trim(), name + ' required')
  return v
}
export function inside(root, path) {
  const rel = relative(realpathSync(root), realpathSync(path))
  ensure(rel && !isAbsolute(rel) && rel.split(/[\\/]/)[0] !== '..', 'File outside approved root')
  return path
}
export function finite(value, label) {
  ensure(typeof value === 'number' && Number.isFinite(value), 'Invalid ' + label)
  return value
}
export function positive(value, label) {
  ensure(typeof value === 'number' && Number.isFinite(value) && value > 0, 'Invalid ' + label)
  return value
}
export const escapeHtml = (text) =>
  String(text)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
function safeTarget(dir, name) {
  const root = realpathSync(dir)
  ensure(
    typeof name === 'string' &&
      name.length > 0 &&
      name !== '.' &&
      name !== '..' &&
      !/[\\/:\0]/.test(name) &&
      !/[. ]$/.test(name) &&
      !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name) &&
      basename(name) === name,
    'Invalid output filename',
  )
  const target = resolve(root, name)
  ensure(
    dirname(target) === root && relative(root, target) === name,
    'Output path outside approved directory',
  )
  return { root, target }
}
export function writeExclusive(dir, name, data) {
  const { target } = safeTarget(dir, name)
  writeFileSync(target, data, { flag: 'wx', mode: 0o600 })
  return target
}
export const json = (path) => JSON.parse(readBounded(path, 16 * 1024 ** 2))
export function save(dir, name, obj) {
  const { root, target } = safeTarget(dir, name)
  try {
    ensure(lstatSync(target).isFile(), 'Expected regular file')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
  }
  const tmp = join(root, '.' + randomUUID())
  writeFileSync(tmp, JSON.stringify(obj, null, 2) + '\n', { mode: 0o600, flag: 'wx' })
  renameSync(tmp, target)
}
export function regular(path) {
  ensure(existsSync(path) && lstatSync(path).isFile(), 'Expected regular file')
  return path
}

const CONTRACT_SCHEMAS = new Map([
  ['binding', 'image-binding.schema.json'],
  ['brief', 'image-brief.schema.json'],
  ['config', 'image-config.schema.json'],
  ['intent', 'image-intent.schema.json'],
  ['plan', 'image-plan.schema.json'],
  ['receipt', 'image-receipt.schema.json'],
  ['review', 'image-review.schema.json'],
  ['state', 'image-state.schema.json'],
])

// Only the keywords in the bundled, trusted image contracts are accepted here.
export function contract(kind, value) {
  const file = typeof kind === 'string' ? CONTRACT_SCHEMAS.get(kind) : undefined
  ensure(file, 'Unknown image contract')
  const schema = json(join(SKILL_ROOT, 'assets/schemas', file))
  function check(s, v, path) {
    const type = Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v
    const types = [s.type].flat()
    ensure(
      !s.type || types.includes(type) || (types.includes('integer') && Number.isSafeInteger(v)),
      path + ' invalid type',
    )
    ensure(
      (!s.enum || s.enum.includes(v)) && (s.const === undefined || s.const === v),
      path + ' invalid value',
    )
    if (type === 'number')
      ensure(
        Number.isFinite(v) && !(v < s.minimum || v > s.maximum || v <= s.exclusiveMinimum),
        path + ' out of range',
      )
    if (type === 'string')
      ensure(
        !(v.trim().length < s.minLength) && (!s.pattern || new RegExp(s.pattern).test(v)),
        path + ' invalid text',
      )
    if (type === 'array') {
      ensure(!(v.length < s.minItems || v.length > s.maxItems), path + ' invalid length')
      if (s.items) v.forEach((x, i) => check(s.items, x, path + '[' + i + ']'))
    }
    if (type === 'object') {
      for (const key of s.required ?? []) ensure(Object.hasOwn(v, key), path + ' missing ' + key)
      for (const [key, x] of Object.entries(v)) {
        ensure(!Object.hasOwn(Object.prototype, key), 'Reserved field')
        const next = s.properties?.[key] ?? s.additionalProperties
        ensure(next !== false, path + ' unexpected field ' + key)
        if (next && next !== true) check(next, x, path + '.' + key)
      }
    }
  }
  check(schema, value, kind)
  return value
}
