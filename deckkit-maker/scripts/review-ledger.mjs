#!/usr/bin/env node
// Track actual page observations independently of the publication and promotion gates.
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual, parseArgs } from 'node:util'
import { captureVisualBinding } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const usage = `Usage: node review-ledger.mjs --manifest <canonical/manifest.json> --candidate <deck.pptx>
  --field-date YYYY-MM-DD (--init <new.json> | --check <reviewed.json>)
The date defaults to XDOC_FIELD_DATE. Init writes pending pages only. Check returns
1 for unfinished reviews or a blocked decision, 2 for invalid inputs or stale evidence.
This developer ledger does not authorize delivery or promotion.`

function read(file) {
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function draftLedger(manifestPath, candidatePath, fieldDate) {
  if (
    !/^\d{4}-\d\d-\d\d$/.test(fieldDate) ||
    new Date(fieldDate).toISOString().slice(0, 10) !== fieldDate
  )
    throw Error('Set the frozen field date')
  const manifest = read(manifestPath)
  if (manifest.policyId !== 'pptx-visual-oracle-create/v1')
    throw Error('Expected canonical Create policy')
  if (manifest.renderContext?.fieldDate !== fieldDate) throw Error('Field date mismatch')
  const { candidateSha256, manifestSha256, artifacts } = captureVisualBinding(
    manifestPath,
    candidatePath,
  )
  const pages = artifacts
    .filter((a) => a.subjectId === 'candidate' && a.mimeType === 'image/png')
    .sort((a, b) => a.slide - b.slide)
    .map(({ slide, path, sha256 }) => ({
      slide,
      path,
      sha256,
      result: 'pending',
      observation: '',
      detail: '',
    }))
  return {
    schemaVersion: 'deckkit-review-ledger/v1',
    binding: { candidateSha256, manifestSha256, fieldDate, decision: manifest.decision.action },
    reviewer: '',
    sequence: '',
    pages,
  }
}

const written = (value) => typeof value === 'string' && !!value.trim()
export function checkLedger(expected, review) {
  if (
    review?.schemaVersion !== expected.schemaVersion ||
    !isDeepStrictEqual(review.binding, expected.binding)
  )
    throw Error('Stale ledger binding')
  if (!Array.isArray(review.pages) || review.pages.length !== expected.pages.length)
    throw Error('Incomplete page list')
  const unfinished = []
  for (const [i, page] of expected.pages.entries()) {
    const row = review.pages[i]
    if (!row || row.slide !== page.slide || row.sha256 !== page.sha256 || row.path !== page.path)
      throw Error('Changed page identity at slide ' + page.slide)
    if (!['pending', 'fix', 'pass'].includes(row.result))
      throw Error('Invalid result at slide ' + page.slide)
    if (row.result !== 'pass' || !written(row.observation)) unfinished.push(page.slide)
  }
  const missing = ['reviewer', 'sequence'].filter((key) => !written(review[key]))
  const decision = expected.binding.decision
  return {
    complete: decision === 'proceed' && !unfinished.length && !missing.length,
    decision,
    unfinished,
    missing,
    scope:
      'Record completeness and artifact identity only. No visual judgment or release authorization.',
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const { values: a } = parseArgs({
      options: {
        ...Object.fromEntries(
          ['manifest', 'candidate', 'field-date', 'init', 'check'].map((k) => [
            k,
            { type: 'string' },
          ]),
        ),
        help: { type: 'boolean' },
      },
    })
    if (a.help) console.log(usage)
    else {
      if (!a.manifest || !a.candidate || !!a.init === !!a.check) throw Error(usage)
      const draft = draftLedger(
        a.manifest,
        a.candidate,
        a['field-date'] ?? process.env.XDOC_FIELD_DATE,
      )
      if (a.init) {
        writeFileSync(a.init, JSON.stringify(draft, null, 2) + '\n', { flag: 'wx', mode: 0o600 })
        console.log(
          JSON.stringify({ pending: draft.pages.length, decision: draft.binding.decision }),
        )
      } else {
        const report = checkLedger(draft, read(a.check))
        console.log(JSON.stringify(report, null, 2))
        if (!report.complete) process.exitCode = 1
      }
    }
  } catch (error) {
    console.error(error.message)
    process.exitCode = 2
  }
}
