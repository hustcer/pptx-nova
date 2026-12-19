import { readFileSync, writeFileSync, copyFileSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { direct } from '../pptx-nova/scripts/lib/images/director.mjs'
import { randomInt, randomUUID } from 'node:crypto'
import { json, hash, digest, ensure, version } from '../pptx-nova/scripts/lib/images/common.mjs'

const spec = json(new URL('./fixtures/nova-images/stress.json', import.meta.url))
const phases = ['base', 'view', 'edit']
const metrics = ['identity', 'space', 'camera', 'occlusion', 'order']
const votes = [
  'anchor',
  ...['view', 'edit'].flatMap((stage) => metrics.map((k) => stage + '.' + k)),
]
const write = (file, obj) =>
  writeFileSync(file, JSON.stringify(obj, null, 2) + '\n', { flag: 'wx' })
const sha = (file) => digest(readFileSync(file))

export function stressInputs() {
  const config = {
    schemaVersion: version('config'),
    mode: 'host-native',
    allowExternal: true,
    studio: { maxRepairs: 4, maxCascadePlacements: 4 },
    hostPolicy: {
      allowReferenceUpload: true,
      allowSubjectText: true,
      allowSceneText: true,
      allowRevisionText: true,
      roles: ['subject', 'composition'],
      maxReferences: 2,
    },
    budget: { maxImages: 16, maxRequests: 16, maxRetriesPerImage: 0, maxConcurrency: 4 },
  }

  const brief = {
    schemaVersion: version('brief'),
    objective: '四个工作空间里的视角与遮挡',
    density: 'rich',
    referenceStrategy: 'prefer',
    pages: [],
    subjects: [],
    scenes: [],
  }
  const edits = []
  for (const [i, c] of spec.scenes.entries()) {
    const subjectIds = c.people.map((person, k) => {
      const id = 'actor' + i + k
      brief.subjects.push({ id, invariants: [person] })
      return id
    })
    const group = 'room' + i
    brief.scenes.push({ id: group, landmarks: [c.room], relations: [c.relation] })
    const intro =
      c.name +
      '. Exactly two fictional adults standing side by side behind a long rectangular wood table. On the left a ' +
      c.people[0] +
      ', on the right a ' +
      c.people[1] +
      '. Medium wide landscape photo. Clearly show both faces, both rear corners, the landmarks and all three tabletop objects. Keep the people and the objects away from the edges.'
    const row =
      ' Exactly three separate objects spaced along the near edge of the table, from image left to right: '
    const screen =
      'From the ' +
      c.camera +
      ' end of the table looking diagonally across it at 35 degrees. Show the ' +
      c.camera +
      ' end much closer, strong perspective and parallax. Place ' +
      c.screen +
      ' in front of the ' +
      (c.person === 1 ? 'left' : 'right') +
      ' adult, hiding part of this adult’s torso only. Keep both faces and all three tabletop objects fully visible.'
    for (const k of [0, 1]) {
      const id = (k ? 'view' : 'base') + i
      const prompt =
        intro +
        ' ' +
        (k
          ? screen
          : 'Straight frontal view centered on the table, long front edge horizontal. Both torsos unobstructed.') +
        row +
        c.objects.join(', ') +
        '.'
      brief.pages[i + spec.scenes.length * k] = {
        id,
        label: k ? '换个机位' : '正面观察',
        title: c.title,
        body: k
          ? '观察近端和远端的尺度变化，检查遮挡后的空间线索。'
          : '以桌沿为基准，记住人物、道具和后墙地标的位置。',
        visual: {
          role: k ? 'demonstrate' : 'establish',
          sourcePolicy: 'generate',
          priority: 'required',
          purpose: c.name + (k ? ' oblique' : ' frontal'),
          caption: k ? '斜侧视角' : '正面视角',
          prompt,
          subjectIds,
          continuityGroup: group,
          useSubjectText: true,
          useSceneText: true,
          requestRatio: '3:2',
        },
      }
    }
    edits.push({
      kind: 'action',
      useRevisionText: true,
      referenceStrategy: 'prefer',
      goal: 'Exchange the two end objects only',
      prompt:
        c.name +
        '. Use the SECOND reference as the exact base photograph. Keep its oblique view, both adults and partial torso occlusion. Use the FIRST only to verify identities. Edit the tabletop only.' +
        row +
        [...c.objects].reverse().join(', ') +
        '.',
      change: ['Swap the positions of the ' + c.objects[0] + ' and the ' + c.objects[2]],
      preserve: [c.objects[1] + ' stays fixed in the middle', screen],
    })
  }
  return { config, brief, edits }
}
export function validateStress({ frozen, events }) {
  ensure(hash(spec) === frozen.specHash, 'Changed stress specification')
  const { config, brief, edits } = stressInputs()
  ensure(
    frozen.configHash === hash(config) &&
      frozen.briefHash === hash(brief) &&
      hash(frozen.edits) === hash(edits),
    'Changed run inputs',
  )
  ensure(events.length === spec.scenes.length * 3, 'Incomplete stress run')
  const seen = new Set()
  for (const [i, c] of spec.scenes.entries()) {
    const refs = []
    let prev = Math.floor(Date.parse(frozen.time) / 1000) * 1000
    for (const stage of phases) {
      const n = stage + i
      const event = events.find((e) => e.n === n)
      ensure(
        event &&
          Date.parse(event.start) >= prev &&
          Date.parse(event.end) >= Date.parse(event.start),
        'Missing or out of order ' + n,
      )
      prev = Date.parse(event.end)
      const { sha, req } = event
      ensure(
        req.variant === Number(stage === 'edit') &&
          req.ratio === '3:2' &&
          req.format === 'png' &&
          req.sourcePolicy === 'generate',
        'Wrong variant or format',
      )
      ensure(/^[a-f0-9]{64}$/.test(sha) && !seen.has(sha), 'Duplicate or invalid image')
      seen.add(sha)
      const { taskId, requestHash, purpose, filename, references, ...request } = req
      const id = (stage === 'edit' ? 'view' : stage) + i
      ensure(
        taskId === id &&
          filename === id + (request.variant ? '.' + request.variant : '') + '.png' &&
          purpose.startsWith(c.name) &&
          request.mode === 'host-native',
        'Wrong task ' + n,
      )
      ensure(hash(references ?? []) === hash(refs), 'Wrong reference inputs ' + n)
      ensure(
        requestHash === hash(refs.length ? { ...request, references: refs } : request),
        'Wrong request hash ' + n,
      )
      const expected =
        stage === 'edit'
          ? frozen.edits[i].prompt
          : brief.pages.find((p) => p.id === id).visual.prompt
      ensure(request.prompt.includes(expected), 'Wrong prompt ' + n)
      refs.push({ role: 'subject', format: 'png', contentHash: sha })
    }
  }
}

export function packStress(root) {
  const frozen = json(join(root, 'freeze.json'))
  const events = spec.scenes.flatMap((_, i) =>
    phases.map((stage) => {
      const n = stage + i
      const a = json(join(root, n + '.start.json')),
        b = json(join(root, n + '.end.json'))
      ensure(a.n === n && b.n === n && sha(join(root, n + '.png')) === b.sha, 'Changed original')
      return { ...a, ...b }
    }),
  )
  validateStress({ frozen, events })
  const out = join(root, 'blind')
  mkdirSync(out, { mode: 0o700 })
  const cases = spec.scenes.map((scene, index) => ({ id: randomUUID(), index, scene }))
  for (let i = cases.length - 1; i > 0; i--) {
    const j = randomInt(i + 1)
    ;[cases[i], cases[j]] = [cases[j], cases[i]]
  }
  for (const { id, index } of cases)
    for (const [j, stage] of phases.entries())
      copyFileSync(join(root, stage + index + '.png'), join(out, id + '-' + j + '.png'))
  const packet = {
    rubric: spec.rubric,
    votes,
    cases: cases.map(({ id, scene }) => ({ id, scene })),
  }
  write(join(out, 'rubric.json'), packet)
  write(join(root, 'sealed.json'), {
    frozen,
    events,
    order: cases.map((r) => r.id),
    packetHash: hash(packet),
  })
}

// Vote on each complete sequence before combining judges. A majority on
// each individual check does not imply a majority on the sequence.
function tally({ order, indices, packetHash, ballots }, expected) {
  ensure(order.length === expected.length && new Set(order).size === order.length, 'Duplicate case')
  ensure(hash([...indices].sort((a, b) => a - b)) === hash(expected), 'Bad scene mapping')
  const packet = {
    rubric: spec.rubric,
    votes,
    cases: order.map((id, i) => ({ id, scene: spec.scenes[indices[i]] })),
  }
  ensure(hash(packet) === packetHash, 'Changed blind packet')
  ensure(ballots.length === 3, 'Expected three ballots')
  for (const [i, b] of ballots.entries()) {
    ensure(b.judge === 'abc'[i] && b.rows.length === order.length, 'Bad judge or coverage')
  }
  const names = [...votes, 'view.all', 'edit.all', 'sequence']
  const rows = order.map((id, index) => {
    const scores = ballots.map((b) => {
      const row = b.rows.find((r) => r.id === id)
      ensure(
        row &&
          typeof row.note === 'string' &&
          row.note.trim() &&
          Array.isArray(row.scores) &&
          row.scores.length === votes.length &&
          row.scores.every((v) => v === 0 || v === 1),
        'Bad ballot row',
      )
      const a = row.scores
      return [...a, +a.slice(1, 6).every(Boolean), +a.slice(6).every(Boolean), +a.every(Boolean)]
    })
    const counts = Object.fromEntries(
      names.map((k, j) => [k, scores.reduce((sum, s) => sum + s[j], 0)]),
    )
    return { index: indices[index], counts }
  })
  const totals = Object.fromEntries(
    names.map((k) => [k, rows.filter((r) => r.counts[k] >= 2).length]),
  )
  const split = rows.reduce(
    (n, r) => n + votes.filter((k) => [1, 2].includes(r.counts[k])).length,
    0,
  )
  return { rows, totals, split, accepted: totals.sequence === rows.length }
}

export function scoreStress(data) {
  validateStress(data)
  const initial = tally(
    data,
    spec.scenes.map((_, i) => i),
  )
  const { events, followup } = data
  if (!followup) return initial
  const missed = initial.rows
    .filter((r) => r.counts.sequence < 2)
    .map((r) => r.index)
    .sort((a, b) => a - b)
  const repairs = tally(followup, missed)
  const all = new Set(events.map((e) => e.sha))
  ensure(missed.length > 0 && followup.events.length === missed.length, 'Unexpected repair count')
  const cutoff = Math.max(...events.map((e) => Date.parse(e.end)))
  for (const i of missed) {
    const first = events.find((e) => e.n === 'edit' + i)
    const e = followup.events.find((e) => e.n === 'edit' + i + 'retry')
    ensure(
      e &&
        Date.parse(e.start) >= cutoff &&
        Date.parse(e.end) >= Date.parse(e.start) &&
        /^[a-f0-9]{64}$/.test(e.sha) &&
        !all.has(e.sha),
      'Invalid repair result',
    )
    all.add(e.sha)
    const { references, filename, purpose, taskId, requestHash, ...request } = e.req
    ensure(
      taskId === first.req.taskId &&
        purpose === first.req.purpose &&
        filename === taskId + '.2.png' &&
        request.variant === 2 &&
        request.mode === 'host-native' &&
        request.sourcePolicy === 'generate' &&
        request.format === first.req.format &&
        request.ratio === first.req.ratio &&
        request.prompt.includes(data.frozen.edits[i].prompt),
      'Invalid repair task',
    )
    ensure(
      hash(references) === hash(first.req.references) &&
        requestHash === hash({ ...request, references }),
      'Changed repair inputs',
    )
  }
  return {
    ...initial,
    repairs,
    afterRepair: initial.totals.sequence + repairs.totals.sequence,
    requests: all.size,
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [cmd, dir] = process.argv.slice(2)
  if (cmd === 'prepare') {
    const { config, brief, edits } = stressInputs()
    mkdirSync(dir, { mode: 0o700 })
    for (const [name, value] of Object.entries({ config, brief, edits }))
      write(join(dir, name + '.json'), value)
    direct(brief, config, join(dir, 'direct'))
    write(join(dir, 'freeze.json'), {
      specHash: hash(spec),
      briefHash: hash(brief),
      configHash: hash(config),
      planHash: hash(json(join(dir, 'direct', 'plan.json'))),
      edits,
      host: 'ImageGen',
      time: new Date().toISOString(),
    })
  } else if (cmd === 'pack') packStress(dir)
  else if (cmd === 'score') {
    const sealed = json(join(dir, 'sealed.json'))
    const ballots = ['a', 'b', 'c'].map((id) => json(join(dir, id + '.json')))
    const packet = json(join(dir, 'blind', 'rubric.json'))
    ensure(hash(packet) === sealed.packetHash, 'Changed blind packet')
    const indices = packet.cases.map(({ scene, id }) => {
      const i = spec.scenes.findIndex((s) => hash(s) === hash(scene))
      for (const [j, stage] of phases.entries())
        ensure(
          sha(join(dir, 'blind', id + '-' + j + '.png')) ===
            sealed.events.find((e) => e.n === stage + i)?.sha,
          'Changed blind image',
        )
      return i
    })
    const result = { ...sealed, indices, ballots }
    const report = scoreStress(result)
    write(join(dir, 'result.json'), { ...result, report })
    console.log(report)
  } else if (cmd === 'check') {
    const data = json(dir)
    ensure(hash(scoreStress(data)) === hash(data.report), 'Stale stress report')
    console.log(data.report)
  } else throw Error('Expected pack, score or check')
}
