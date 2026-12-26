// Query one study without ranking or selecting a production DeckKit.
import { constants, copyFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { resolveFilesystemPath } from '../pptx-nova/scripts/lib/runtime/filesystem-paths.mjs'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import {
  createAssetContext,
  readAssetManifest,
} from '../pptx-nova/scripts/lib/assets/asset-manifest.mjs'
import { queryDeckkit } from './lib/deckkit-query.mjs'
import { evidence, need, pagePath, read, save } from './lib/study-evidence.mjs'
import { studyRunner } from './lib/study-runner.mjs'

const usage =
  'Usage: node tools/deckkit-query.mjs ordered-comparison|directed-path|overview-detail [--input source.json] [--assets assets_manifest.json] [--out fresh-dir]'
try {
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
    process.exit(0)
  }
  need(positionals.length === 1, usage)
  const manifest = values.assets === undefined ? null : resolveFilesystemPath(values.assets)
  const assets = manifest && createAssetContext(readAssetManifest(manifest), manifest)
  const { report, source, plan, patch } = queryDeckkit(
    positionals[0],
    values.input === undefined ? undefined : read(values.input),
    assets,
  )
  if (values.out !== undefined) {
    const root = resolveFilesystemPath(values.out)
    mkdirSync(root)
    const dir = join(root, report.query)
    const runner = studyRunner(root)
    const { version, date } = runner.create(report.query, source, plan, () => {
      const target = join(dir, 'assets_manifest.json')
      copyFileSync(manifest, target, constants.COPYFILE_EXCL)
      copyFileSync(
        join(dirname(manifest), 'subject.jpg'),
        join(dir, 'subject.jpg'),
        constants.COPYFILE_EXCL,
      )
      return target
    })
    const proof = evidence(dir)
    need(
      isDeepStrictEqual(read(join(dir, 'patch.json')), JSON.parse(JSON.stringify(patch))),
      'Create patch differs from query',
    )
    const readback = read(join(dir, 'design-readback.json'))
    need(
      readback.status === 'pass' && readback.candidateSha256 === proof.pptx,
      'Design readback failed',
    )
    report.evidence = 'create-candidate'
    report.readback = {
      coverage: readback.coverage,
      notVerified: readback.notVerified,
      visualReviewRequired: readback.visualReviewRequired,
    }
    report.candidate = { version, date, path: join(dir, 'candidate.pptx'), sha256: proof.pptx }
    for (const p of report.pages) {
      p.preview = { path: join(dir, pagePath(p.page)), sha256: proof.pages[p.page - 1] }
    }
    save(join(root, 'query.json'), report)
  }
  console.log(JSON.stringify(report, null, 2))
} catch (error) {
  console.error(JSON.stringify({ status: 'error', message: error.message }))
  process.exitCode = 1
}
