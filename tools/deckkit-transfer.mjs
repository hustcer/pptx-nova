// Paired, local-only Create candidates. Never publish or promote a kit here.
import { constants, copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { parseArgs } from 'node:util'
import { createAssetContext } from '../pptx-nova/scripts/lib/assets/asset-manifest.mjs'
import { transferDeckkit } from './lib/deckkit-transfer.mjs'
import { verifyTransfer } from './lib/deckkit-transfer-readback.mjs'
import { studyRunner } from './lib/study-runner.mjs'
import { need, read, save, same, evidence } from './lib/study-evidence.mjs'

const usage =
  'Usage: node tools/deckkit-transfer.mjs ordered-comparison|directed-path|overview-detail --out fresh-dir [--input source.json] [--assets assets_manifest.json]'
function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      input: { type: 'string' },
      assets: { type: 'string' },
      out: { type: 'string' },
      help: { type: 'boolean' },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }
  need(positionals.length === 1 && values.out, usage)
  const [query] = positionals
  const manifest = values.assets && read(values.assets)
  const assets = manifest && createAssetContext(manifest, values.assets)
  const { reference, target } = transferDeckkit(
    query,
    values.input === undefined ? undefined : read(values.input),
    assets,
  )
  const root = resolveFilesystemPath(values.out)
  mkdirSync(root)
  const runner = studyRunner(root)
  function render({ plan, report, patch = plan.patch, manifest: images = manifest }) {
    const id = report.deckkit.id
    const dir = join(root, id)
    const record = runner.create(id, reference.source, plan, () => {
      const file = join(dir, 'assets_manifest.json')
      copyFileSync(
        assets.get('subject').absolutePath,
        join(dir, 'subject.jpg'),
        constants.COPYFILE_EXCL,
      )
      save(file, images)
      return file
    })
    const proof = evidence(dir)
    same(read(join(dir, 'patch.json')), JSON.parse(JSON.stringify(patch)), id + ' patch drift')
    const check = read(join(dir, 'design-readback.json'))
    need(check.status === 'pass' && check.candidateSha256 === proof.pptx, id + ' readback failed')
    return {
      deckkit: report.deckkit,
      pages: report.pages,
      warnings: report.capacity?.warnings ?? report.warnings,
      source: record.sourceHash,
      candidate: proof.pptx,
      previews: proof.pages,
      fonts: proof.fonts,
      date: proof.date,
    }
  }
  const a = render(reference)
  const b = render(target)
  same(a.source, b.source, 'Source mismatch')
  same(a.date, b.date, 'Render date mismatch')
  const checks = verifyTransfer(reference, root, b.deckkit.id)
  const result = {
    schemaVersion: 'deckkit-transfer/v1',
    evidence: 'create-candidate',
    visualReviewRequired: true,
    checks,
    query,
    runtime: runner.version,
    scope: target.scope,
    limits: target.limits,
    reference: a,
    target: b,
  }
  save(join(root, 'transfer.json'), result)
  console.log(JSON.stringify(result, null, 2))
}
try {
  main()
} catch (error) {
  // The Create runner writes a structured summary even on a gate failure.
  let message = error.message
  if (error.stdout) {
    try {
      message = JSON.parse(error.stdout).error?.message ?? message
    } catch {
      message = error.stderr?.toString().trim() || message
    }
  }
  console.error(JSON.stringify({ status: 'error', message }))
  process.exitCode = 1
}
