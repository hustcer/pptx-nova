import {
  readdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  copyFileSync,
} from 'node:fs'
import { randomInt, randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { compile } from '../pptx-nova/scripts/lib/images/prompt.mjs'
import {
  checkLocalEdit,
  checkLocalSource,
  localReport,
} from '../pptx-nova/scripts/lib/images/local-edit.mjs'
import { digest, hash, json, ensure } from '../pptx-nova/scripts/lib/images/common.mjs'

const fixture = (name) => json(new URL('./fixtures/nova-images/' + name + '.json', import.meta.url))
const spec = fixture('position')
const { scenes } = fixture('stress')
const { events } = fixture('stress-results')
const write = (file, value) =>
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })
const arms = ['control', 'constrained']
export function positionInputs() {
  const { width, height, tolerancePx } = spec
  const cases = spec.order.map((id) => {
    const { objects } = scenes[Number(id.at(-1))]
    const [right, fixed, left] = objects
    const [a, b, anchor] = spec.regions[id]
    const localEdit = {
      width,
      height,
      tolerancePx,
      editable: [a, b],
      protected: [anchor],
      targets: [left, right],
    }
    checkLocalEdit(localEdit)
    const original = events.find((e) => e.n === id).sha
    return { id, original, fixed, localEdit }
  })
  const requests = []
  for (const retry of [false, true]) {
    for (const [i, c] of cases.entries()) {
      const { id, localEdit, original, fixed } = c
      const [left, right] = localEdit.targets
      for (const arm of i % 2 ? [...arms].reverse() : arms) {
        const checks = {
          kind: 'action',
          change: [
            'Place the ' +
              left +
              ' in the original left spot and the ' +
              right +
              ' in the original right spot',
          ],
          preserve: [
            'Keep the ' +
              fixed +
              ' perfectly stationary in the middle at exactly the same position and scale',
          ],
          ...(arm === 'constrained' ? { localEdit } : {}),
        }
        const subject =
          'Edit the provided photograph in place. Swap only the two outer objects on the tabletop. Keep the camera, framing, people, poses, room, lighting, table edges and all other details unchanged. Exactly three tabletop objects. Preserve the original resolution.' +
          (retry
            ? ' Correct the placement precisely. Reuse the original background and middle object without repainting them. Match each end object to the contact point of the object it replaces.'
            : '')
        const prompt = compile(
          { style: { preset: 'editorial-photography' } },
          { prompt: subject, useRevisionText: true },
          '3:2',
          [{ revisionChecks: checks }],
          { references: [{ role: 'composition' }] },
        )
        requests.push({
          name: id + '-' + arm + (retry ? '-retry' : ''),
          id,
          arm,
          retry,
          original,
          prompt,
        })
      }
    }
  }
  return { specHash: hash(spec), source: spec.source, cases, requests }
}
function originalFile(root, id) {
  return join(root, 'originals', id + '.png')
}
function prepare(root) {
  const inputs = positionInputs()
  for (const c of inputs.cases) {
    const bytes = readFileSync(originalFile(root, c.id))
    ensure(digest(bytes) === c.original, 'Wrong source ' + c.id)
    checkLocalSource(c.localEdit, bytes)
  }
  write(join(root, 'freeze.json'), { time: new Date().toISOString(), inputs })
  console.log(hash(inputs))
}

const keys = ['left', 'right', 'fixed', 'exterior']
const judges = ['a', 'b', 'c']
const same = (a, b) => hash(a) === hash(b)
const count = (rows, p) => rows.filter(p).length
const rate = (hits, n) => ({ hits, n, percent: n ? Math.round((1000 * hits) / n) / 10 : null })
const majority = (v) => v.filter(Boolean).length >= 2
const timestamp = (value) => {
  ensure(
    typeof value === 'string' &&
      Number.isFinite(Date.parse(value)) &&
      new Date(value).toISOString() === value,
    'Invalid UTC timestamp',
  )
  return Date.parse(value)
}
function packet(rows, inputs) {
  return {
    rubric: spec.rubric,
    keys,
    cases: rows.map(({ key, k }) => {
      const request = inputs.requests[k]
      const { localEdit, fixed } = inputs.cases.find((c) => c.id === request.id)
      return {
        key,
        fixed,
        editable: localEdit.editable,
        targets: localEdit.targets,
        protected: localEdit.protected,
      }
    }),
  }
}
function eligible(inputs, first) {
  return inputs.requests.flatMap((r, k) =>
    r.retry === !!first && (!first || first.some((d) => d.name + '-retry' === r.name && !d.pass))
      ? [k]
      : [],
  )
}
// A fixture can check internal consistency but cannot reproduce pixels. The
// local replay below recomputes the complete report, including rounding ties.
function validateFlags(report, spec) {
  const { status, reasons, tracks, changed, outside, outsideMeanError, worst } = report
  const flags = new Set(reasons)
  const exterior = flags.has('outside-change')
  const color = flags.has('outside-color')
  const drift = tracks[0].status === 'drift' || exterior || color
  ensure(
    changed.every(
      (n, i) => Number.isInteger(n) && n >= 0 && n <= spec.editable[i][2] * spec.editable[i][3],
    ) &&
      Number.isFinite(outsideMeanError) &&
      outsideMeanError >= 0 &&
      outsideMeanError <= 255 &&
      [worst.x, worst.y].every(
        (n, i) =>
          Number.isInteger(n) && n >= 0 && n % 64 === 0 && n < (i ? spec.height : spec.width),
      ),
    'Invalid local measurements',
  )
  // Reports round to four decimals, so an exact threshold can be on either side.
  ensure(
    (exterior
      ? outside >= 0.03 || worst.fraction >= 0.4
      : outside <= 0.03 && worst.fraction <= 0.4) &&
      (color ? outsideMeanError >= 16 : outsideMeanError <= 16),
    'Inconsistent exterior flag',
  )
  ensure(
    flags.size === reasons.length &&
      reasons.every((r) =>
        [
          'anchor-drift',
          'outside-change',
          'outside-color',
          'anchor-uncertain',
          'target-unconfirmed',
        ].includes(r),
      ) &&
      flags.has('anchor-drift') === (tracks[0].status === 'drift') &&
      flags.has('anchor-uncertain') === (tracks[0].status === 'uncertain') &&
      flags.has('target-unconfirmed') ===
        changed.some((n, i) => n < spec.editable[i][2] * spec.editable[i][3] * 0.001) &&
      status === (drift ? 'drift' : flags.size ? 'uncertain' : 'stable'),
    'Inconsistent detector flags',
  )
}
function validateRows(data, inputs, first, seen, earliest) {
  const { rows, packetHash, packedAt } = data
  const expected = eligible(inputs, first)
  const missing = data.interruption?.missing ?? []
  if (data.interruption) {
    const { unassigned, observed, recovered } = data.interruption
    const restored = rows.find((r) => r.k === recovered.k)
    ensure(
      first &&
        missing.length === 2 &&
        new Set(missing.map((e) => inputs.requests[e.k]?.id)).size === 1 &&
        missing.every(
          (e) =>
            timestamp(e.start) >= timestamp(earliest) && timestamp(e.start) < timestamp(observed),
        ) &&
        timestamp(observed) < timestamp(packedAt) &&
        restored &&
        restored.sha === recovered.sha &&
        restored.end === recovered.end &&
        timestamp(restored.end) <= timestamp(observed) &&
        /^[a-f0-9]{64}$/.test(unassigned) &&
        !seen.has(unassigned),
      'Invalid interrupted pair',
    )
    seen.add(unassigned)
  }
  ensure(
    same(
      [...rows, ...missing].map((r) => r.k).sort((a, b) => a - b),
      expected,
    ),
    'Missing, duplicate or ineligible submission',
  )
  for (const { key, k, start, end, sha, report } of rows) {
    const r = inputs.requests[k]
    const c = inputs.cases.find((v) => v.id === r.id)
    ensure(/^[a-f0-9-]{36}$/.test(key) && !seen.has(key), 'Invalid blind key')
    ensure(/^[a-f0-9]{64}$/.test(sha) && !seen.has(sha), 'Reused image')
    seen.add(key)
    seen.add(sha)
    ensure(
      timestamp(start) >= timestamp(earliest) &&
        timestamp(end) >= timestamp(start) &&
        timestamp(packedAt) >= timestamp(end),
      'Invalid request chronology',
    )
    ensure(report.evidence === hash([c.localEdit, c.original, sha]), 'Stale local edit measurement')
    ensure(
      ['stable', 'drift', 'uncertain'].includes(report.status) &&
        Array.isArray(report.reasons) &&
        (report.status === 'stable') === !report.reasons.length,
      'Invalid detector outcome',
    )
    if (report.tracks) {
      ensure(report.tracks.length === 1 && report.changed.length === 2, 'Missing regions')
      const { dx, dy, status } = report.tracks[0]
      ensure(
        [dx, dy].every((n) => Number.isInteger(n) && Math.abs(n) <= 64) &&
          (status === 'uncertain' ||
            status === (Math.hypot(dx, dy) > c.localEdit.tolerancePx ? 'drift' : 'stable')),
        'Invalid displacement',
      )
      ensure(
        [report.outside, report.worst.fraction].every(
          (n) => Number.isFinite(n) && n >= 0 && n <= 1,
        ),
        'Invalid exterior measurement',
      )
      validateFlags(report, c.localEdit)
    } else
      ensure(
        report.status === 'uncertain' &&
          report.reasons.length === 1 &&
          ['canvas-mismatch', 'unsupported-raster', 'alpha'].includes(report.reasons[0]),
        'Missing measurements',
      )
  }
  ensure(packetHash === hash(packet(rows, inputs)), 'Blind packet changed')
}
function tally(data, inputs) {
  const { rows, ballots } = data
  ensure(
    ballots.length === 3 && same(ballots.map((b) => b.judge).sort(), judges),
    'Expected three judges',
  )
  for (const ballot of ballots) {
    ensure(
      same(ballot.rows.map((r) => r.key).sort(), rows.map((r) => r.key).sort()),
      'Incomplete or duplicate ballot',
    )
    for (const { scores, note } of ballot.rows) {
      ensure(
        Array.isArray(scores) &&
          scores.length === keys.length &&
          scores.every((v) => v === 0 || v === 1) &&
          scores[3] <= scores[2] &&
          typeof note === 'string' &&
          note.trim(),
        'Invalid vote or missing evidence',
      )
    }
  }
  return rows.map(({ key, k, report, start, end }) => {
    const { name, arm, id } = inputs.requests[k]
    const votes = ballots.map((b) => b.rows.find((r) => r.key === key).scores)
    const scores = Object.fromEntries(keys.map((key, i) => [key, majority(votes.map((v) => v[i]))]))
    const targetPass = majority(votes.map((v) => v[0] && v[1]))
    const localized = majority(votes.map((v) => v[0] && v[1] && v[2]))
    const visual = majority(votes.map((v) => v.every(Boolean)))
    const flagged = report.reasons.some((r) => ['outside-change', 'outside-color'].includes(r))
    const pass = visual && (arm === 'control' || report.status === 'stable')
    return {
      name,
      arm,
      id,
      ...scores,
      targetPass,
      localized,
      visual,
      flagged,
      measured: !!report.tracks,
      pass,
      gateOnly: visual && !pass,
      ms: timestamp(end) - timestamp(start),
      dissent: keys.filter((key, i) => votes.some((v) => !!v[i] !== scores[key])).length,
    }
  })
}
function stats(rows) {
  const exteriorOK = rows.filter((r) => r.measured && r.exterior)
  const exteriorBad = rows.filter((r) => r.measured && !r.exterior)
  const flags = rows.filter((r) => r.flagged)
  return {
    ...Object.fromEntries(
      [...keys, 'targetPass', 'localized', 'visual', 'pass'].map((k) => [
        k,
        rate(
          count(rows, (r) => r[k]),
          rows.length,
        ),
      ]),
    ),
    falsePositive: rate(
      count(exteriorOK, (r) => r.flagged),
      exteriorOK.length,
    ),
    falseNegative: rate(
      count(exteriorBad, (r) => !r.flagged),
      exteriorBad.length,
    ),
    falseDiscovery: rate(
      count(flags, (r) => r.exterior),
      flags.length,
    ),
    unmeasured: count(rows, (r) => !r.measured),
    dissent: rate(
      rows.reduce((s, r) => s + r.dissent, 0),
      rows.length * keys.length,
    ),
  }
}
export function summarizePosition(first, retries, missing = []) {
  const groups = {}
  for (const arm of arms) {
    const rows = first.filter((r) => r.arm === arm)
    const extra = retries.filter((r) => r.arm === arm)
    const incomplete = count(missing, (r) => r.arm === arm)
    const final = rows.flatMap((r) => (r.pass ? [r] : extra.filter((e) => e.id === r.id)))
    ensure(incomplete + final.length === rows.length, 'Incomplete repair outcomes')
    groups[arm] = {
      first: stats(rows),
      frontal: stats(rows.filter((r) => r.id.startsWith('base'))),
      oblique: stats(rows.filter((r) => r.id.startsWith('view'))),
      retryCount: extra.length + incomplete,
      missing: incomplete,
      requestsPerCase: 1 + (extra.length + incomplete) / rows.length,
      confirmed: rate(
        count(final, (r) => r.pass),
        rows.length,
      ),
      gateOnly: count(rows, (r) => r.gateOnly),
      repair: stats(extra),
      extraRequestsPerCase: (extra.length + incomplete) / rows.length,
      observedRetryMs: extra.reduce((sum, r) => sum + r.ms, 0),
      recovered: count(extra, (r) => r.pass),
      final: stats(final),
    }
  }
  const pairs = {}
  for (const key of ['targetPass', 'localized', 'visual', 'pass']) {
    const cells = { both: 0, controlOnly: 0, constrainedOnly: 0, neither: 0 }
    for (const r of first.filter((r) => r.arm === 'control')) {
      const other = first.find((o) => o.arm === 'constrained' && o.id === r.id)
      cells[
        r[key] ? (other[key] ? 'both' : 'controlOnly') : other[key] ? 'constrainedOnly' : 'neither'
      ]++
    }
    pairs[key] = cells
  }
  return {
    groups,
    pairs,
    pooled: stats(first),
    requests: first.length + retries.length + missing.length,
    scoredOutputs: first.length + retries.length,
    repairs: stats(retries),
    costUSD: null,
  }
}

function loadInputs(frozen) {
  const inputs = positionInputs()
  ensure(frozen.inputsHash === hash(inputs), 'Changed prompts or frozen specification')
  return inputs
}
export function scorePosition(record) {
  const { frozen, first, retry } = record
  const inputs = loadInputs(frozen)
  const seen = new Set(inputs.cases.map((c) => c.original))
  validateRows(first, inputs, null, seen, frozen.time)
  ensure(timestamp(first.votedAt) >= timestamp(first.packedAt), 'Invalid vote chronology')
  const initial = tally(first, inputs)
  if (!retry) {
    ensure(!eligible(inputs, initial).length, 'Missing required repairs')
    return summarizePosition(initial, [])
  }
  ensure(retry.rows.length && retry.parent === hash(first), 'Changed first round')
  validateRows(retry, inputs, initial, seen, first.votedAt)
  ensure(timestamp(retry.votedAt) >= timestamp(retry.packedAt), 'Invalid vote chronology')
  return summarizePosition(
    initial,
    tally(retry, inputs),
    retry.interruption?.missing.map((r) => inputs.requests[r.k]),
  )
}

function readFreeze(root) {
  const { time, inputs } = json(join(root, 'freeze.json'))
  ensure(same(inputs, positionInputs()), 'Changed frozen requests')
  return { time, inputsHash: hash(inputs) }
}
function readImages(root, inputs, k) {
  const r = inputs.requests[k]
  const c = inputs.cases.find((v) => v.id === r.id)
  const source = originalFile(root, c.id)
  const result = join(root, r.name + '.png')
  const a = readFileSync(source),
    b = readFileSync(result)
  const start = json(join(root, r.name + '.start.json'))
  const { sha, end } = json(join(root, r.name + '.end.json'))
  ensure(
    start.k === k && digest(a) === r.original && digest(b) === sha,
    'Changed source, request or output',
  )
  return { k, start: start.start, end, sha, report: localReport({ localEdit: c.localEdit }, a, b) }
}
function previous(root, inputs, frozen) {
  const result = json(join(root, 'first.json'))
  ensure(same(result.frozen, frozen), 'Changed freeze')
  validateRows(
    result.first,
    inputs,
    null,
    new Set(inputs.cases.map((c) => c.original)),
    frozen.time,
  )
  ensure(result.firstHash === hash(result.first), 'First ballot lock changed')
  checkSealed(root, 'first', frozen, result.first)
  return result.first
}
function pack(root, stage) {
  const frozen = readFreeze(root),
    inputs = loadInputs(frozen)
  const parent = stage === 'retry' ? previous(root, inputs, frozen) : null
  const first = parent ? tally(parent, inputs) : null
  const file = join(root, 'interruption.json')
  const interruption = parent && existsSync(file) ? json(file) : null
  const plan = eligible(inputs, first).filter((k) => !interruption?.missing.some((r) => r.k === k))
  ensure(plan.length, 'No eligible requests')
  const rows = plan.map((k) => ({ key: randomUUID(), ...readImages(root, inputs, k) }))
  for (let i = rows.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[rows[i], rows[j]] = [rows[j], rows[i]]
  }
  const rubric = packet(rows, inputs)
  const data = {
    rows,
    packedAt: new Date().toISOString(),
    packetHash: hash(rubric),
    ...(parent ? { parent: hash(parent) } : {}),
    ...(interruption ? { interruption } : {}),
  }
  validateRows(
    data,
    inputs,
    first,
    new Set(inputs.cases.map((c) => c.original)),
    parent?.votedAt ?? frozen.time,
  )
  const out = join(root, stage + '-blind')
  mkdirSync(out, { mode: 0o700 })
  for (const { key, k } of rows) {
    const r = inputs.requests[k]
    copyFileSync(originalFile(root, r.id), join(out, key + '-source.png'))
    copyFileSync(join(root, r.name + '.png'), join(out, key + '-edit.png'))
  }
  write(join(out, 'rubric.json'), rubric)
  write(join(root, stage + '-sealed.json'), { frozen, data })
}
function auditRound(root, stage, data, inputs) {
  if (data.interruption) {
    const info = data.interruption
    ensure(
      same(info, json(join(root, 'interruption.json'))) &&
        info.unassigned === digest(readFileSync(join(root, 'unassigned.png'))),
      'Changed interruption evidence',
    )
    for (const entry of info.missing) {
      const path = join(root, inputs.requests[entry.k].name)
      ensure(
        same(entry, json(path + '.start.json')) &&
          !existsSync(path + '.end.json') &&
          !existsSync(path + '.png'),
        'Inconsistent interrupted attempt',
      )
    }
  }
  const dir = join(root, stage + '-blind')
  ensure(hash(json(join(dir, 'rubric.json'))) === data.packetHash, 'Changed rubric')
  for (const { key, ...r } of data.rows) {
    ensure(same(r, readImages(root, inputs, r.k)), 'Changed measurement or event')
    for (const [suffix, sha] of [
      ['source', inputs.requests[r.k].original],
      ['edit', r.sha],
    ])
      ensure(
        digest(readFileSync(join(dir, key + '-' + suffix + '.png'))) === sha,
        'Changed blind copy',
      )
  }
}
function checkInventory(root, record, inputs) {
  // Every submitted request gets a start record, including lost outputs.
  const submissions = [...record.first.rows, ...(record.retry?.rows ?? [])]
  const requested = [...submissions, ...(record.retry?.interruption?.missing ?? [])]
  const files = readdirSync(root)
  for (const [suffix, rows] of [
    ['.start.json', requested],
    ['.end.json', submissions],
  ]) {
    const actual = files.filter((name) => name.endsWith(suffix)).sort()
    ensure(
      same(actual, rows.map((r) => inputs.requests[r.k].name + suffix).sort()),
      'Unaccounted request or output',
    )
  }
}
function collect(root, stage) {
  const { frozen, data } = json(join(root, stage + '-sealed.json'))
  ensure(same(frozen, readFreeze(root)), 'Stale freeze')
  const inputs = loadInputs(frozen)
  const ballots = judges.map((j) => json(join(root, stage + '-' + j + '.json')))
  const round = { ...data, ballots, votedAt: new Date().toISOString() }
  const record = { frozen, first: stage === 'first' ? round : previous(root, inputs, frozen) }
  if (stage === 'retry') record.retry = round
  else {
    validateRows(round, inputs, null, new Set(inputs.cases.map((c) => c.original)), frozen.time)
    const next = eligible(inputs, tally(round, inputs))
    auditRound(root, stage, data, inputs)
    checkInventory(root, record, inputs)
    checkSealed(root, stage, frozen, round)
    write(join(root, 'first.json'), { ...record, firstHash: hash(round) })
    console.log('Required repair indices', next)
    if (next.length) return
  }
  const summary = scorePosition(record)
  if (stage === 'retry') {
    auditRound(root, stage, data, inputs)
    checkInventory(root, record, inputs)
    checkSealed(root, stage, frozen, round)
  }
  write(join(root, 'result.json'), { ...record, evidenceHash: hash(record), summary })
  console.log(JSON.stringify(summary))
}

function checkSealed(root, stage, frozen, round) {
  const { ballots, votedAt: _votedAt, ...data } = round
  ensure(
    same(json(join(root, stage + '-sealed.json')), { frozen, data }),
    'Changed sealed evidence',
  )
  ensure(
    same(
      ballots,
      judges.map((j) => json(join(root, stage + '-' + j + '.json'))),
    ),
    'Changed ballots',
  )
}
export function verifyPosition(record, root) {
  const { frozen, first, retry } = record
  ensure(record.evidenceHash === hash({ frozen, first, retry }), 'Changed trial evidence')
  const summary = scorePosition(record)
  ensure(same(summary, record.summary), 'Stale score summary')
  if (root) {
    ensure(same(record.frozen, readFreeze(root)), 'Freeze mismatch')

    const inputs = loadInputs(record.frozen)
    checkInventory(root, record, inputs)
    ensure(same(previous(root, inputs, record.frozen), record.first), 'Changed first-round archive')
    for (const stage of ['first', 'retry']) {
      const round = record[stage]
      if (!round) continue
      auditRound(root, stage, round, inputs)
      checkSealed(root, stage, record.frozen, round)
    }
  }
  return summary
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, path, arg] = process.argv.slice(2)
  ensure(
    path,
    'Expected prepare <root>, pack|collect <root> first|retry, or check <result.json> [root]',
  )
  const root = resolve(path)
  if (cmd === 'check') console.log(JSON.stringify(verifyPosition(json(root), arg), null, 2))
  else if (cmd === 'prepare') prepare(root)
  else {
    ensure(['first', 'retry'].includes(arg), 'Expected first or retry')
    ensure(['pack', 'collect'].includes(cmd), 'Expected pack or collect')
    if (cmd === 'pack') pack(root, arg)
    else collect(root, arg)
  }
}
