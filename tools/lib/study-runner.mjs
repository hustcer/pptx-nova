import { execFileSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cliPath } from '../../pptx-nova/scripts/lib/runtime/skill-paths.mjs'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'
const read = (p) => JSON.parse(readFileSync(p))
export function studyRunner(root) {
  const bin = process.env.XDOC_TEST_BIN || 'xdoc'
  const env = { ...process.env, XDOC_FIELD_DATE: process.env.XDOC_FIELD_DATE || '2026-12-26' }
  const run = (program, args) =>
    execFileSync(program, args, { encoding: 'utf8', env, maxBuffer: 64 * 1024 * 1024 })
  const cli = (name, ...args) =>
    run(process.execPath, [cliPath('create/' + name + '.mjs'), ...args])
  const write = (p, data) => writeFileSync(p, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })
  const version = run(bin, ['--version']).trim()
  writeFileSync(
    join(root, 'capabilities.json'),
    run(bin, [
      'schema',
      '--mode',
      'ops',
      '--ops',
      'add-freeform,add-connector,set-shape,add-image',
      '--minimal',
    ]),
  )
  function create(name, source, plan, preparePhoto) {
    const start = performance.now()
    const dir = join(root, name),
      file = (key) => join(dir, key + '.json'),
      input = join(root, name + '.json'),
      output = join(dir, 'output.pptx')
    write(input, source)
    const extra = []
    if (plan) {
      mkdirSync(dir)
      if (source.photo) extra.push('--assets', preparePhoto(name, dir))
      const { content, lock } = plan
      lock.output = { runDir: dir, finalPptx: output }
      write(file('outline'), lock.slides)
      write(file('deck_lock'), lock)
      write(file('content'), content)
      if (plan.choreography) {
        write(file('choreography'), plan.choreography)
        extra.push('--choreography', file('choreography'))
      }
      if (plan.evidence) {
        const { evidence, bindings } = plan
        write(file('request-source'), source)
        write(file('request-evidence'), { evidence, bindings })
        extra.push('--request-source', input)
      }
    } else {
      cli('story', '--requests', input, dir)
      extra.push('--request-source', input)
    }
    const args = [
      '--xdoc-bin',
      bin,
      '--run-dir',
      dir,
      '--content',
      file('content'),
      '--lock',
      file('deck_lock'),
      '--output',
      output,
      '--json-full',
      '--progress',
      'off',
      ...extra,
    ]
    const result = JSON.parse(cli('run', ...args))
    if (!result.machineGatesPassed || result.status !== 'needs-visual-review')
      throw Error(name + ' requires a canonical candidate')
    if (run(bin, ['--version']).trim() !== version) throw Error('Runtime changed during replay')
    const phases = result.phases.map((p) => p.name)
    const manifest = read(join(dir, 'visual-evidence/manifest.json'))
    const renderedFonts = [
      ...new Set(
        manifest.evidence.flatMap((e) => {
          const f = e.metrics?.renderedFont
          return f ? [f.requested + ' → ' + f.resolved + ' (' + f.status + ')'] : []
        }),
      ),
    ]
    const record = {
      name,
      renderedFonts,
      version,
      node: process.version,
      platform: process.platform,
      date: env.XDOC_FIELD_DATE,
      model: 'Frozen authored inputs, no model calls during replay',
      sourceHash: fileSha256(input),
      candidateHash: fileSha256(join(dir, 'candidate.pptx')),
      design: read(file('design-plan')).designVersion,
      fonts: read(file('deck_lock')).fonts,
      elapsedMs: Math.round(performance.now() - start),
      createCalls: 1,
      phases,
      phaseCalls: phases.length,
      storyCalls: plan ? 0 : 1,
      modelCalls: 0,
      warnings: result.warnings,
      gates: result.gates,
      args,
    }
    write(file('study'), record)
    return record
  }
  return { create, version, xdoc: (args) => run(bin, args) }
}
