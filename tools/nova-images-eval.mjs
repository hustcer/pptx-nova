import { mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import {
  ensure,
  hash,
  json,
  required,
  save,
  version,
} from '../pptx-nova/scripts/lib/images/common.mjs'
import { execute } from '../pptx-nova/scripts/lib/images/workflow.mjs'
import { makeTasks } from '../pptx-nova/scripts/lib/images/layout.mjs'

const cases = json(
  fileURLToPath(new URL('./fixtures/nova-images/development.json', import.meta.url)),
)
const weights = {
  relevance: 20,
  consistency: 20,
  composition: 20,
  imageQuality: 15,
  rhythm: 10,
  editability: 15,
}
const tracks = ['same-images', 'same-budget', 'local-edit']
const deckkit = 'editorial-photo'
const budget = { maxImages: 5, maxRequests: 5, maxRetriesPerImage: 0, maxConcurrency: 1 }

function inputs(c) {
  const slides = [],
    items = [],
    slideMap = {}
  function page(key, type, layoutId, extra = {}) {
    const [title, body, caption, prompt] = c[key]
    const illustrated = key !== 'evidence' && key !== 'statement'
    const data = { label: key.toUpperCase(), title, body, ...extra }
    if (illustrated) {
      data.captions = [caption]
      slideMap[key] = slides.length
      items.push({
        id: key,
        priority: 'required',
        purpose: caption,
        sourcePolicy: 'generate',
        prompt,
        requestRatio: key === 'cover' ? '16:9' : '4:3',
        candidateCount: key === 'cover' ? 2 : 1,
        ...(key === 'detail' && c.transparent ? { background: 'transparent' } : {}),
        placements: [
          {
            placementId: key,
            slideKey: key,
            slideType: type,
            slotId: 'photo.1',
            layoutId,
            continuityGroup: c.id,
          },
        ],
      })
    }
    slides.push({ type, layoutId, data })
  }
  page('cover', 'photoCoverSlide', 'hero-full')
  page('statement', 'photoStatementSlide', 'statement')
  if (c.transparent)
    page('detail', 'photoStatSlide', 'image-stat', {
      metric: '1',
      unit: '台样机',
      source: '概念设计',
    })
  else page('detail', 'photoStorySlide', 'editorial-left')
  const [, , source, value, unit] = c.evidence
  if (c.chart)
    page('evidence', 'photoChartSlide', 'chart', {
      source,
      chart: { categories: value, series: [{ name: 'Minutes', values: unit }] },
    })
  else
    page('evidence', 'photoStatementSlide', 'statement', {
      body: c.evidence[1] + ' ' + value + ' ' + unit + '。',
    })
  page('closing', 'photoStorySlide', 'editorial-right')
  const content = { meta: { deckkit }, slides }
  const plan = {
    schemaVersion: version('plan'),
    deckkit,
    style: { preset: c.preset },
    items,
    slideMap,
    budget,
  }
  const revised = structuredClone(plan)
  revised.items.at(-1).prompt = c.edit
  const same = structuredClone(plan)
  for (const item of same.items) {
    item.sourcePolicy = 'manual'
    item.candidateCount = 1
    delete item.prompt
  }
  const lock = {
    schemaVersion: 'pptx-nova-deck-lock/v1',
    mode: 'express',
    objective: c.focus,
    artDirection: { mode: 'read' },
    outlinePath: 'outline.json',
    canvas: { format: 'ppt169', width: '13.333in', height: '7.5in' },
    deckkit: { id: deckkit },
    slides: slides.map(({ type, data }) => ({
      type,
      title: data.title,
      purpose: data.body,
      rhythm: 'dense',
    })),
  }
  const text = structuredClone(plan)
  text.subjects = [{ id: c.id, invariants: c.invariants, allowedChanges: ['景别', '视角', '动作'] }]
  for (const item of text.items) Object.assign(item, { subjectIds: [c.id], useSubjectText: true })
  const anchored = structuredClone(text)
  anchored.items[1].references = [{ taskId: 'cover', role: 'style' }]
  anchored.items[2].references = [
    { taskId: 'cover', role: 'style' },
    { taskId: 'detail', role: 'subject' },
  ]
  const repair = structuredClone(anchored)
  repair.items[2].prompt = c.edit
  // These isolated development runs need four cold images plus up to four
  // replacements. Leave the scored local-edit and repair budgets untouched.
  const editBudget = { ...budget, maxImages: 8, maxRequests: 8 }
  const batch = { ...plan, budget: editBudget }
  const linked = { ...anchored, budget: editBudget }
  const group = structuredClone({ ...revised, budget: editBudget })
  group.items[1].prompt += ' Use a wider view of the same subject.'
  const subject = structuredClone(linked)
  subject.subjects[0].invariants.push('Keep one distinctive cobalt marking.')
  return {
    content,
    plan,
    lock,
    revised,
    same,
    text,
    anchored,
    repair,
    batch,
    linked,
    group,
    subject,
  }
}

async function prepare(dir) {
  mkdirSync(dir, { mode: 0o700 })
  save(dir, 'offline.json', { schemaVersion: version('config'), mode: 'manual' })
  const rows = []
  for (const c of cases) {
    const root = join(dir, c.id)
    mkdirSync(root, { mode: 0o700 })
    const files = inputs(c)
    // Validate the paired plans without creating a trusted upload configuration.
    for (const key of ['text', 'anchored', 'repair', 'linked', 'subject']) {
      const tasks = makeTasks(files[key], files.content, {
        mode: 'host-native',
        referencePolicy: {
          allowSubjectText: true,
          allowReferenceUpload: true,
          maxReferences: 2,
          roles: ['style', 'subject'],
        },
      })
      ensure(
        tasks.length === 4 && tasks.filter((t) => t.references).length === (key === 'text' ? 0 : 2),
        'Invalid continuity experiment',
      )
    }
    for (const [key, value] of Object.entries(files)) save(root, key + '.json', value)
    save(root, 'faults.json', {
      developmentOnly: true,
      faults: [
        {
          slide: 1,
          placementId: 'cover',
          code: 'style',
          severity: 'high',
          observation: 'Injected style drift',
          disposition: 'repair',
          expectedCascade: ['detail', 'closing'],
        },
        {
          slide: 3,
          placementId: 'detail',
          code: 'composition',
          severity: 'medium',
          observation: 'Injected repeated framing',
          disposition: 'repair',
          expectedCascade: ['closing'],
        },
        {
          slide: 5,
          placementId: 'closing',
          code: 'subject',
          severity: 'high',
          observation: 'Injected change to ' + c.invariants[0],
          disposition: 'repair',
          expectedCascade: [],
        },
      ],
      isolatedRepair: {
        revision: 'repair.json',
        maximumRequests: 1,
        unchanged: ['cover', 'detail'],
      },
      mediaBudget: { maxPackageBytes: 1 },
    })
    const file = (key) => join(root, key + '.json')
    const args = { config: join(dir, 'offline.json'), content: file('content'), lock: file('lock') }
    for (const key of ['same', 'plan', 'revised', 'batch']) {
      const r = await execute('plan', {
        ...args,
        plan: file(key),
        'run-dir': join(root, 'check-' + key),
      })
      ensure(
        r.placements === 3 &&
          r.storyboard.length === 5 &&
          r.tasks.length === (key === 'same' ? 3 : 4),
        'Unexpected evaluation shape',
      )
    }
    save(root, 'edits.json', {
      developmentOnly: true,
      cases: [
        {
          scope: 'placement',
          id: 'closing',
          source: 'plan',
          revision: 'revised',
          changed: ['closing'],
          preserve: ['cover', 'detail'],
        },
        {
          scope: 'asset',
          id: 'cover',
          source: 'linked',
          revision: null,
          selectAlternate: true,
          cascade: ['detail', 'closing'],
          preserve: [],
        },
        {
          scope: 'continuity-group',
          id: c.id,
          source: 'batch',
          revision: 'group',
          changed: ['detail', 'closing'],
          preserve: ['cover'],
        },
        {
          scope: 'subject',
          id: c.id,
          source: 'linked',
          revision: 'subject',
          changed: ['cover', 'detail', 'closing'],
          preserve: [],
        },
      ],
      unrelatedSlides: [2, 4],
      restore: { additionalRequests: 0, preserveNewCopy: true },
    })
    save(root, 'edit-request.json', { page: 5, change: c.editRequest })
    save(root, 'brief.json', {
      focus: c.focus,
      slides: files.content.slides.map((s) => s.data),

      requiredImages: [1, 3, 5],
      transparentPage: c.transparent ? 3 : null,
      source: 'Fictional concepts only',
      maxColdRequests: 4,
      maxEditRequests: 1,
    })
    for (const track of tracks) {
      const entry = {
        delivered: null,
        requests: null,
        costUSD: null,
        notes: '',
        ...(track === 'local-edit'
          ? { targetChanged: null, otherChanges: null }
          : { scores: Object.fromEntries(Object.keys(weights).map((k) => [k, null])) }),
      }
      rows.push({ id: c.id, track, A: structuredClone(entry), B: structuredClone(entry) })
    }
  }
  save(dir, 'scorecard.json', { suite: hash(cases), rows })
  console.log(
    JSON.stringify({ developmentOnly: true, cases: cases.length, tracks, rows: rows.length }),
  )
}

function score(card) {
  ensure(
    card.suite === hash(cases) && card.rows.length === cases.length * tracks.length,
    'Wrong development suite',
  )
  const results = []
  for (const c of cases)
    for (const track of tracks) {
      const matches = card.rows.filter((r) => r.id === c.id && r.track === track)
      ensure(matches.length === 1, 'Missing or duplicate pair')
      const pair = matches[0]
      function grade(side) {
        const r = pair[side]
        ensure(
          typeof r.delivered === 'boolean' &&
            Number.isSafeInteger(r.requests) &&
            r.requests >= 0 &&
            (r.costUSD === null || (Number.isFinite(r.costUSD) && r.costUSD >= 0)),
          'Incomplete result',
        )
        const limit = { 'same-images': 0, 'same-budget': 4, 'local-edit': 1 }[track]
        if (!r.delivered || r.requests > limit) return 0
        if (track === 'local-edit') {
          ensure(
            typeof r.targetChanged === 'boolean' &&
              Number.isSafeInteger(r.otherChanges) &&
              r.otherChanges >= 0,
            'Incomplete edit check',
          )
          return Number(r.targetChanged && !r.otherChanges)
        }
        return Object.entries(weights).reduce((sum, [k, w]) => {
          const v = r.scores[k]
          ensure(Number.isFinite(v) && v >= 0 && v <= 5, 'Invalid score ' + k)
          return sum + (v * w) / 5
        }, 0)
      }
      const A = grade('A'),
        B = grade('B')
      results.push({ ...pair, points: { A, B }, difference: A - B })
    }
  console.log(JSON.stringify({ developmentOnly: true, results }, null, 2))
}
const { values } = parseArgs({ options: { out: { type: 'string' }, score: { type: 'string' } } })
ensure(!(values.score && values.out), 'Choose one operation')
if (values.score) score(json(values.score))
else await prepare(resolve(required(values.out, '--out')))
