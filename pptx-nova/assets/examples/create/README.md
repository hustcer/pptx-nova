# Creation examples

- [Native diagrams](diagrams.json) covers twelve relations in a fictional print shop.
  Follow the [diagram workflow](../../../references/create/native-diagrams.md) to fit, adapt and verify pages.

- [Ordered comparison](ordered-comparison.json) supplies quarterly request counts and success rates.
- [Directed path](directed-path.json) supplies a schematic route and a proposal to bypass one station.
  Use these two JSON inputs for [optional capability trials](../../../references/create/deckkit-mode.md#optional-capability-trials).
- `decision-story.json` contains a fictional warehouse pilot for the [decision story planner](../../../references/create/narrative-quality.md#decision-story). Replace the source, claims, measurements, route and actions together.
- `qbr-outline.json` shows a quarterly business review outline with page kinds, content and branding.
  It is outline input, rather than a DeckKit content manifest or an xdoc patch.
- `quarterly-report.patch.json` shows an xdoc quarterly-report patch with slide recipes, chart data
  and table content. These files are separate input examples, not a generated source/output pair.

Prepare the outline or patch through the selected workflow, validate with the current xdoc schema,
and run the required dry-run and visual checks.

## Illustration and typography

Use [the lighthouse study](lighthouse.mjs) to compare an exterior, a cutaway and a recall question
against a flat alternative. Follow the [visual pilot workflow](../../../references/create/visual-pilot.md)
for the render commands, reference images and review.

## Long-form review

Run this fictional [review brief](review-brief.mjs) from the skill root with a fresh
`pilot` directory. Read the [input contract](../../../references/create/narrative-quality.md#long-form-evidence-review)
before adapting it. Use `sampleReview({ causal: true })` in place of `sampleReview()` for a
separate run with a cited hypothesis, dashed arrows and an explicit fallback.

```sh
node --input-type=module <<'JS'
import { sampleReview } from './assets/examples/create/review-brief.mjs'
import { mkdirSync, writeFileSync } from 'node:fs'
const { source, lock, base } = sampleReview()
mkdirSync('pilot')
writeFileSync('pilot/source.md', source)
writeFileSync('pilot/lock.json', JSON.stringify(lock))
writeFileSync('pilot/base.json', JSON.stringify(base))
JS
node scripts/cli/create/evidence.mjs pilot/source.md pilot/lock.json pilot/base.json pilot/run
node scripts/cli/create/check-lock.mjs --lock pilot/run/deck_lock.json --patch pilot/run/patch.json --json
xdoc pptx apply -p pilot/run/patch.json --dry-run --json
xdoc pptx apply -p pilot/run/patch.json -o pilot/run/candidate.pptx --json
node scripts/cli/create/evidence.mjs verify pilot/source.md pilot/base.json pilot/run pilot/run/candidate.pptx
```

Continue with visual checks and page review. To test a revision, change the last candidate
value from 82 to 88 in the input lock and repeat with a fresh output path. Compare the
first, second and last slides and check that the process and ownership pages stay unchanged.
