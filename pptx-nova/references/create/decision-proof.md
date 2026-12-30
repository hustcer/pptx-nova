# Decision review in Create

Keep a single generation and the existing rendered review by default. Use this route when
the brief asks a reader to choose, approve, defer or compare. Preserve the supplied sequence,
user wording and kit identity. Pure introductions and experience-led stories can stay on
[standard Create](create-runner.md). Keep the specialized quarterly request workflow for
request histories and changed source decks.

## Plan two reading tasks

Write the audience question and the source of the answer in the outline. For example, a
dispatcher wants to know which route took less time on Monday. The opening names the faster
route and the deciding observation. The close lets the reader check both routes on the same
basis. Monday's result alone cannot justify a permanent dispatch change.

Use one of the following lock fields when the first and last slides carry these tasks. If the
brief fixes those positions for other purposes, name the actual page numbers and checks in
the outline and review those pages in the normal design review.

For prose, imagery, tables, complex arguments and existing wording, add this field to
`deck_lock.json` with questions specific to the brief.

```json
{
  "decisionReview": {
    "question": "Which route had the lower mean time on Monday?",
    "verification": "With the headline hidden, can you read both route means and their units?"
  }
}
```

Create adds `decision-opening` and `decision-proof` to `quality.json` under
`composition.prompts`. Copy the current `composition.reviewId` to `comparison.reviewId` in
`design_review.json`. Answer both questions under `comparison.responses`
after looking at the full candidate. Quote the relevant visible detail and explain any
limitation. The gate checks for recorded answers. The reviewer judges factual support,
readability, visual quality and whether the brief was understood.

## Exact comparison of two observations

Use this narrower route only for generated plain text that a layout preserves verbatim.
Normalize from a trusted source, retain its provenance, and independently check the
transcription. The direction describes which numerical extreme the question asks for.
This example uses `min`. Use `max` for the larger value. Language is `zh` or `en`.
Save the following as `facts.json`.

```json
{
  "question": "周一哪条线路平均用时更低？",
  "source": "车队周一交接记录",
  "language": "zh",
  "direction": "min",
  "observations": [
    {
      "name": "东线",
      "metric": "用时",
      "value": 32,
      "unit": "分钟",
      "scope": "周一",
      "basis": "均值"
    },
    {
      "name": "西线",
      "metric": "用时",
      "value": 26,
      "unit": "分钟",
      "scope": "周一",
      "basis": "均值"
    }
  ]
}
```

Run from the skill root. Keep inputs and results in your own working directories.

```sh
node scripts/cli/create/decision.mjs plan facts.json
```

Use the printed `sourceHash` and map three roles to existing `slides[].data` fields.
For example, a Cartesian cover and statement can use the following lock fragment.

```json
{
  "decisionProof": {
    "sourceHash": "<paste sourceHash from plan>",
    "opening": "subtitle",
    "claim": "attribution",
    "evidence": "quote"
  }
}
```

Copy the three `copy` strings into the opening and closing fields. Review the result
against the source. Values must be finite numbers with absolute value at most
`Number.MAX_SAFE_INTEGER`. Use `0` for zero and explicit `null` for missing data.
Equal values give a tie. A missing value or any difference in metric, unit, scope or basis
withholds ranking. Include the population and denominator in the basis where relevant.
There is no unit conversion or automatic interpretation of the question. The source
label is a review aid. Add visible attribution when the brief requires it.

Pass `--proof-source facts.json` to both Create and finalize. A direct `check-lock.mjs`
call also needs the content and patch. The runner compares the source hash and literal
fields with unique emitted text frames, then checks named editable text boxes and runs
in xdoc inspect after apply. See `quality.json` and the `decision-readback` gate in
`create-run-summary.json`. A kit that rewrites case, splits the text or renders it as a
picture needs a different slot or free-form review. Never weaken the source to fit a layout.
Review the same two questions as above. Confirm legibility at viewing distance.

## Repair one observed defect

If only the winning time is shown, adding the other mean lets the viewer verify the claim.
Replacing an already adequate paraphrase adds no value. Use these commands only for a
specific defect in generated, exact-comparison slots. For a draft with no proof mapping,
replace any `decisionReview` with `decisionProof` in a working copy of the lock and
keep the original run intact. Record a fresh visual review for the revised questions.

```sh
node scripts/cli/create/decision.mjs check facts.json deck_lock.json content.json > checked.json
# Inspect every proposed change and its value to the reader before proceeding.
node scripts/cli/create/decision.mjs repair facts.json deck_lock.json content.json checked.json revised
```

Inspect `lockFields` for each change. The repair updates those matching lock strings along
with the mapped content field. If any match is incidental, revise manually.
An empty diff writes nothing. A stale check, an edited list or a protected user field stops
repair. Preserve all user wording even when the source flag is absent. The command writes
fresh inputs and records the changes. With a locked visual plan it retains the external
outline, updates matching approved fields and verifies the new digest. Reconcile stale or
conflicting plans before retrying. Keep external asset dependencies separately. Run normal Create on the revised inputs in a fresh run.
For an existing PPTX with manual edits use Edit and its preservation contract.

If a previous full Create draft exists, verify the local change before reviewing the result.
Use the original and rebuilt run directories with their bindings, inspect reports and PNGs.

```sh
node scripts/cli/create/decision.mjs verify-repair checked.json original-run revised-run
```

The check allows only the proposed text operations. It requires stable target identities
and boxes, unchanged surrounding objects and pages, and visible pixel changes confined
to the target boxes. Treat any broader change as a new design revision. Never use this
scope report as visual approval.

## Compare two static layouts only when the choice matters

Prepare two input folders with `content.json` and `deck_lock.json`. Hold the source,
copy, kit, slide count and review conditions fixed. For a layout trial vary only slide
`layoutId` in the content files. Reflect that choice in the lock. Vary a meaningful design decision
such as whether a wide opening separates a conclusion from the title. Use a fresh
directory for each invocation and the same xdoc version, fonts and field date throughout.

For a same-layout [Editorial Photo artwork trial](../../assets/deckkits/editorial-photo/intent.md#editable-artwork),
keep the layout and lock fixed, including the viewing order. State one hypothesis before
comparing. Keep object ids, labels, supports and table cells fixed. Choose one experiment
for the entire pair.

- To test scale or contrast, change only `points` or `tone` on existing `data.artwork`
  objects. Keep the array order fixed.
- To test occlusion, reorder complete objects in `data.artwork` from back to front.
  For example, move a rail behind a load to expose its attachment. Keep each support
  before the object resting on it. Leave every vertex and tone unchanged.

Create checks native freeform paths, frames and paint order on both builds and the full
rebuild. The gallery shows equal-size drawing regions and, for each `restsOn` on a changed
page, matching close-ups centered on the bottom contact span. Check whether foreground
objects obscure a contact even when both contours are correct. The JSON result records
the crop rectangles in PNG pixels and both stacking orders for a layer trial. An unchanged
drawing region, differences outside the region or unrelated operation changes stop the comparison.

```sh
node scripts/cli/create/run.mjs --content first/content.json --lock first/deck_lock.json \
  --explore-with second --run-dir pair --output result.pptx --json
# After viewing pair/compare.html and full-size pages, this example selects B.
node scripts/cli/create/run.mjs --content second/content.json --lock second/deck_lock.json \
  --selected-trial pair/b --run-dir chosen --output result.pptx --json
```

Add the same `--proof-source facts.json` to both commands for exact comparisons.
Use this path for static, asset-free DeckKit builds with rendered contrast. For unsupported
operations, motion, external images or changing the kit, use separate full builds.
Artwork comparisons and decks with native tables render both versions in full. Other
eligible static pairs can reuse unchanged pages from A within this invocation.
Compare the first glance, proof scale and rhythm across the whole sequence. Keep
the stronger visual treatment only if it preserves the reader's ability to verify the answer.

Neither trial can publish. Rebuild the chosen inputs in full and examine the fresh canonical
PNGs. Create checks the selection against the rebuilt inputs, patch, page identities, PNGs
and rendered font metrics. Artwork trials also bind the native layer order and contact positions.
Repeat the comparison if an older artwork trial lacks this readback. Use the rebuilt candidate's `composition.reviewId` as
`comparison.reviewId`. Answer `trial-selection` in the new comparison responses with the
visible tradeoff and the result of the full check. Follow [delivery](create-runner.md#delivery-boundary)
using the same chosen inputs, output and run directory. Omit the build-only trial flags
when finalizing. No trial or prior candidate review transfers to the new run.
