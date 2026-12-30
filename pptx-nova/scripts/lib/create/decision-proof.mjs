// A deliberately narrow contract for two observations. Never infer compatible
// denominators, time windows or units from free-form slide text.
import { canonicalSha256V1 as hash } from '../runtime/canonical-json.mjs'

function need(ok, message) {
  if (!ok) throw Error('Decision proof: ' + message)
}
function exact(obj, keys) {
  need(
    obj &&
      typeof obj === 'object' &&
      !Array.isArray(obj) &&
      Object.keys(obj).length === keys.length &&
      keys.every((k) => Object.hasOwn(obj, k)),
    'expected fields ' + keys.join(', '),
  )
}
const literal = (s) => typeof s === 'string' && s.length && s === s.trim() && !/[\r\n\t]/.test(s)
const roles = ['opening', 'claim', 'evidence']

export function planDecision(source) {
  exact(source, ['question', 'source', 'language', 'direction', 'observations'])
  const { question, language, direction, observations } = source
  need(
    literal(question) &&
      literal(source.source) &&
      ['zh', 'en'].includes(language) &&
      ['min', 'max'].includes(direction),
    'invalid question, source, language or direction',
  )
  need(Array.isArray(observations) && observations.length === 2, 'expected two observations')
  const dimensions = ['metric', 'unit', 'scope', 'basis']
  for (const row of observations) {
    exact(row, ['name', 'value', ...dimensions])
    need(
      [row.name, ...dimensions.map((k) => row[k])].every(literal),
      'missing name, metric, unit, scope or basis',
    )
    need(
      row.value === null ||
        (Number.isFinite(row.value) &&
          !Object.is(row.value, -0) &&
          Math.abs(row.value) <= Number.MAX_SAFE_INTEGER),
      'expected a finite number in range or explicit null',
    )
  }
  const [a, b] = observations
  const key = (s) => s.normalize('NFKC').replace(/\s+/gu, '').toLowerCase()
  need(key(a.name) !== key(b.name), 'ambiguous options')
  const differences = dimensions.filter((k) => a[k] !== b[k])
  const missing = observations.filter((r) => r.value === null).map((r) => r.name)
  const cn = language === 'zh'
  const display = (r) =>
    r.name +
    ' ' +
    (r.value === null
      ? cn
        ? '缺数据'
        : 'unavailable'
      : r.value + (cn || r.unit === '%' ? '' : ' ') + r.unit)
  const separator = cn ? '·' : ' · '
  const both = observations.map(display).join(separator)
  const status =
    missing.length || differences.length ? 'limited' : a.value === b.value ? 'tie' : 'ranked'
  const better = direction === 'min' ? a.value < b.value : a.value > b.value
  const winner = status === 'ranked' ? (better ? a : b) : null
  const labels = { metric: '指标', unit: '单位', scope: '范围', basis: '统计口径' }
  let opening, claim, evidence
  if (status === 'limited') {
    opening = cn ? '暂不能判断优劣' : 'No ranking yet'
    const issues = differences.map((k) => (cn ? labels[k] + '不同' : 'Different ' + k))
    if (missing.length)
      issues.push(cn ? missing.join('、') + '缺数据' : 'Missing data for ' + missing.join(', '))
    claim = issues.join(cn ? '，' : ', ')
    const fields = ['metric', 'scope', 'basis']
    evidence = [
      ...fields.filter((k) => !differences.includes(k)).map((k) => a[k]),
      ...observations.map((r) =>
        [display(r), ...fields.filter((k) => differences.includes(k)).map((k) => r[k])].join(' '),
      ),
    ].join(separator)
  } else {
    const label = cn
      ? direction === 'min'
        ? '更低'
        : '更高'
      : direction === 'min'
        ? 'lower'
        : 'higher'
    claim = winner
      ? cn
        ? winner.name + '的' + a.metric + label
        : winner.name + ' has ' + label + ' ' + a.metric
      : cn
        ? a.metric + '持平'
        : 'Equal ' + a.metric
    opening = winner
      ? claim + ' · ' + display(winner).slice(winner.name.length + 1)
      : claim + ' · ' + both
    evidence = [a.scope, a.basis, both].join(separator)
  }
  return {
    sourceHash: hash(source),
    question,
    source: source.source,
    status,
    winner: winner?.name ?? null,
    differences,
    missing,
    copy: { opening, claim, evidence },
  }
}

function targets(plan, lock, content) {
  need(
    !Object.hasOwn(lock, 'decisionReview'),
    'replace decisionReview with decisionProof before checking exact copy',
  )
  const proof = lock.decisionProof
  exact(proof, ['sourceHash', ...roles])
  need(proof.sourceHash === plan.sourceHash, 'source changed; replan before changing the lock')
  const count = content.slides.length
  need(count >= 2 && lock.slides.length === count, 'expected matching opening and closing pages')
  need(proof.claim !== proof.evidence, 'claim and evidence must occupy different fields')
  return roles.map((role) => {
    const page = role === 'opening' ? 1 : count
    const field = proof[role]
    const data = content.slides[page - 1].data
    need(
      literal(field) && Object.hasOwn(data, field) && typeof data[field] === 'string',
      'expected a plain text field for ' + role,
    )
    return { role, page, field, before: data[field], after: plan.copy[role] }
  })
}

const aliases = [
  ['title', 'displayTitle', 'claimTitle'],
  ['subtitle', 'sub', 'displaySubtitle'],
  ['purpose'],
]

export function decisionChanges(source, lock, content) {
  const plan = planDecision(source)
  const changes = targets(plan, lock, content)
    .filter((t) => t.before !== t.after)
    .map((t) => ({
      ...t,
      lockFields: aliases
        .flat()
        .filter((k) => t.before.trim() && lock.slides[t.page - 1][k] === t.before),
    }))
  return { plan, changes, inputs: hash({ lock, content }) }
}

export function protectDecisionCopy({ page, field, lockFields }, ...records) {
  const names = new Set([field])
  for (const group of aliases) {
    if (group.includes(field) || group.some((k) => lockFields.includes(k)))
      for (const key of group) names.add(key)
  }
  for (const name of names) {
    const flags = records.flatMap((record) => [record[name + 'Source'], record.sources?.[name]])
    need(
      !flags.some((flag) => String(flag).trim().toLowerCase() === 'user'),
      'preserve user copy on page ' + page,
    )
  }
}

// Explicit opt-in for generated slots only. Never rewrite a published PPTX or
// assume a different string is an improvement in natural-language meaning.
export function repairDecision(source, lock, content, approved) {
  const current = decisionChanges(source, lock, content)
  const { plan, changes } = current
  need(hash(approved) === hash(current), 'stale or incomplete change approval')
  const next = structuredClone(content),
    updated = structuredClone(lock)
  for (const change of changes) {
    const { page, field, before, after, lockFields } = change
    const intent = lock.slides[page - 1]
    const slide = next.slides[page - 1]
    protectDecisionCopy(change, intent, slide, slide.data)
    slide.data[field] = after
    for (const key of lockFields) {
      need(updated.slides[page - 1][key] === before, 'ambiguous lock text on page ' + page)
      updated.slides[page - 1][key] = after
    }
  }
  return { plan, changes, content: next, lock: updated }
}

export function bindDecision(source, lock, content, patch) {
  const plan = planDecision(source)
  const objects = targets(plan, lock, content).map(({ page, role, field, before, after }) => {
    need(
      before === after,
      role + ' differs from the approved comparison on page ' + page + '; run decision.mjs check',
    )
    const frames = patch.ops.filter(
      (o) => o.slide === page - 1 && o.op === 'set-text-frame' && o.text === after,
    )
    const name = frames[0]?.shape?.name
    need(frames.length === 1 && literal(name), 'expected a unique emitted text frame for ' + role)
    return { role, page, field, name }
  })
  return { ...plan, objects }
}
export function verifyDecision(binding, inspect) {
  const verified = binding.objects.map(({ page, name, role }) => {
    const matches = inspect.slides[page - 1].shapes.filter((s) => s.name === name)
    const shape = matches[0]
    const runs = shape?.fontFacts?.filter((r) => r.scope === 'textRun') ?? []
    const text = binding.copy[role]
    need(
      matches.length === 1 &&
        shape.shapeType === 'textBox' &&
        shape.textPreview === text &&
        runs.length &&
        runs.map((r) => r.text).join('') === text,
      'native ' + role + ' drift on page ' + page,
    )
    return { role, page, name, id: shape.id }
  })
  return { status: binding.status, sourceHash: binding.sourceHash, verified }
}
export function decisionPrompts(binding) {
  const last = binding.objects.at(-1).page
  return [
    {
      id: 'decision-opening',
      slides: [1],
      question:
        'Can the reader answer “' +
        binding.question +
        '” or see why a decision is deferred? Check the actual opening.',
    },
    {
      id: 'decision-proof',
      slides: [last],
      question:
        'Hide the conclusion. Are both observations and the basis or limitation legible and consistent with ' +
        binding.source +
        '? Record the comparison or the specific gap.',
    },
  ]
}

// Free-form briefs record reviewer questions without pretending to parse claims.
export function reviewPrompts(lock, count) {
  if (!Object.hasOwn(lock, 'decisionReview')) return []
  const item = lock.decisionReview
  exact(item, ['question', 'verification'])
  need(
    !Object.hasOwn(lock, 'decisionProof') && literal(item.question) && literal(item.verification),
    'use one decision contract with nonblank questions',
  )
  return [
    { id: 'decision-opening', slides: [1], question: item.question },
    { id: 'decision-proof', slides: [count], question: item.verification },
  ]
}
