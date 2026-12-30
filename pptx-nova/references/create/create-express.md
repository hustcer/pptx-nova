# Create Express Mode

Read this file for simple prompt-to-PPTX requests, "make it quickly" requests,
and cases where the user gives a concise topic or rough outline without asking
for detailed control.

Express mode is still delivery-quality by default. It has less ceremony, not
lower quality.

## Express commands

Use this path for a new standard Express DeckKit deck. Keep the standard runner for Studio,
request-driven revisions, custom studies, Nova Images and manual extensions. Resolve scripts
under the skill's `scripts/` directory. Pin one absolute Node and xdoc path across shells.

Before guide, find the hardest relationship the reader would otherwise have to infer
from prose. Prioritize a stop condition and new owner over a routine overview. For
an exchange name the actor and message at each turn. For a transfer include the
intermediate part that carries it. Skip scouting when a chart, table, photo or simple
pair already shows the answer.

For a hidden relationship, run once in the first pass, using real short labels:

```bash
node scripts/cli/create/express.mjs scout --brief "ORIGINAL REQUEST" --trace "A→B→C" --dir scout1
```

Use 3–6 steps. For an exception add `--branch "B→condition→action→owner"` starting
at the exact decision label (1–3 new steps, no rejoin). Pin `--deckkit ID` if required.
Inspect the one PNG if returned. Compare with the simpler alternative mentally. Reuse
only `diagram` as `data.diagram` with the chosen fit's type and layoutId, your own
label/title/body/source (editorial-photo uses captions instead of source). Keep the
choice in proofObject. A successful trace answers one question. Before repeating
it on adjacent pages, check whether the reader needs a close-up, a worked example
or a comparison instead. In a summary, emphasize the part that carries the change.
No separate A/B, choice file or repeat scout. If the trial fails or hides the answer,
use the alternative. See [native diagrams](native-diagrams.md#quick-relationship-check).

For process decks, compare `fits[].bestFor` and `supportedSlideTypes` in the scout result.
Choose a host that supports both the decision and the surrounding examples. The preview
host is one possible fit. Respect a pinned kit.

Run `node scripts/cli/create/express.mjs guide --deckkit ID [--types TYPE,TYPE]` for
the selected host. Check its `sample` when available, `layoutRequirements` and required
groups. Use each type's own `allowedLayoutIds`, preferring auto when available, and
check `fieldDetails` for top-level array bounds and required keys one level down.
Check the page's `proofObject` hint before promising a native chart. An editable
waterfall drawn with shapes needs `kind: "editable-waterfall"` and a reason for that
choice. If the brief requires a native chart, choose a compatible page and verify
an actual `add-chart` operation. Keep the requirement intact.
For deeper constraints, request the relevant types together with `--types` and
inspect their examples and schema files. Revisit selection only for a real fit or design gap.

For numeric decks, put precise amounts and units in the primary editable evidence.
Keep columns in the same order across periods. Use a chart for a trend and a table
for exact lookup. Prefer aligned rows over several crowded actual/target/ratio cards.
Use small captions to interpret the change. Avoid repeating strings of dates, amounts
and percentages there. Retain all required values and sources. Check the scope of
each claim against the table, especially totals versus individual groups.
After shortening a numeric caption or margin note, recompute any derived amount from
the original inputs, including numbers written out in words. Recheck the revised note
against the visible table. A correct workbook does not verify a separate text box.

1. In one authoring pass, prepare `draft.json` with `{brief, outline, lock, content}`. Use
   [the visual plan](design-quality.md#check-the-visual-plan) and compare the selected sample.
   Put {audience, setting, question, answer, requirements} in outline.visualPlan.
   Give each outline slide a stable pageId, purpose, proofObject (readerTask, kind, proves,
   focus, alternative and reason), layoutIntent, rhythm and visualDensity. Use the actual
   task for each page. Write an independent observation in proves, distinct from body text.
   Use rhythm anchor/dense/breathing/appendix and visualDensity low/medium/high.
   Each requirement needs {id, quote, kind, scope, verify}. For a page scope include
   objects with {requirement,kind} and, for named objects, targets[id] with actual patch
   names on corresponding outline slides. For a single native table or chart use
   `objects:[{requirement:"monthly",kind:"native-table",target:"unique"}]` to bind
   the one actual named object. Omitted, ambiguous or conflicting targets still fail.
   The lock needs deckkit.id and artDirection (mode, audience, idea,
   visualAnchor, intentionalRestraint), plus the usual style, motion and narrative decisions.
   Keep notes in lock.delivery.notes as {pageId,text}. Include real narration alongside credits.
   Supply titles once in content.slides[].data.title. For a split titleA/titleB, keep the two
   fields and optionally give the outline a reading title. The helper derives the shared lock slides,
   delivery version, titles, IDs and outline hash. Explicit conflicts block preparation.
2. Run `node scripts/cli/create/express.mjs prepare --draft draft.json --dir prep1 --pages auto`
   with `--assets FILE` for photographs. This replaces separate content validation, base patch
   generation and preliminary lock checks. Local assets use pptx-nova-assets-manifest/v1
   and status available. For a new photo used in different positions, keep one asset
   ID and omit the optional manifest slot restriction. Bind it in each slide's
   `imageSlots`, for example `{"photo.1":"pond"}` on a single image page and
   `{"photo.1":"gate","photo.2":"pond"}` on a pair. On conflict, check all pages
   in `slotConflicts`. Preserve required restrictions and correct the placement.
   Pass the same `--choreography FILE` as full Create for motion. With `decisionProof`,
   pass the same `--proof-source FILE` to prepare and full Create.
   Choreography uses zero-based `op.slide` indices. Both `scope` and `--pages` count from 1.
   If names are unknown, inspect prep1/static.patch.json even on a target error, then
   supply the real bindings and choreography in a fresh preparation. Keep motion requirements.
   Stop on a nonzero exit, including after a repair. Inspect the report before launching Create.
   Use prep1/content.json and prep1/deck_lock.json only after status prepared. If the three files
   already exist, replace --draft with --content FILE --lock FILE to check them in place.
   Keep asset paths relative to their manifest. Use a new directory for every attempt.
   After every prepare, read `copyChecks` and `revisionQueue.lastLinePages` when present,
   even on `prepared`. Inspect isolated Han characters, closing punctuation and percent signs
   separated from their values. Check long identical text in two boxes on one page.
   Correct unintended repeats and awkward endings together. Keep deliberate line
   breaks, shared references and required attributions. The last-line list includes
   unsampled pages. These are review prompts, separate from machine findings.
   On a cadence error, check `cadence.page` and `cadence.pages` (one-based). If
   `tryAuto` is present, setting those layout IDs to auto together passed deck capacity.
   Respect locked layouts. Recheck neighboring pages and motion after any change.
   For three or more consecutive process diagrams, read `processRuns` even on a prepared
   draft. Keep genuine step sequences. At the suggested focus, consider a concrete example
   or a contrast that explains what changes and what stays put. An optional `alternative`
   checks three existing labels as input, action and output against the whole deck.
   Use it only for a real transformation. It is a separate option from `tryAuto`.
   Neither changes the draft or checks the final image. Update the plan and reprepare.
   Use `--xdoc-bin PATH` to pin the renderer. Auto samples up to four pages (at most
   half the deck) using risky endings, small numeric captions, percentages, tiny page counters, offset
   text columns, rules crossing text frames and crops removing at least 40% of the source area.
   Inspect `dividerChecks` on the PNG to see whether the line covers any actual letters.
   Compare the lead and peer boxes in `rowChecks`. If the PNG shows an alignment problem,
   try a different registered layout or regroup the details without dropping evidence.
   Changing every affected page to the same layout can break cadence on the next pass.
   Review the returned PNGs even on `proceed`. Compare each `cropChecks` title, body
   and caption against the visible details in that placement. A roof visible in a
   wide view may disappear in a horizontal band. Change the framing or use a claim
   supported by the visible subject. Keep the required evidence and notes aligned.
   Crop fractions do not detect occlusion or prove a claim. Check unsampled pictures
   during full review. Empty `sampledPages` means no trial ran. Explicit page
   lists still take precedence by using them instead of auto. A sample can miss issues.
   When a critical relationship depends on a photo pin, a cross-layer link or an exception
   branch, include that page in an explicit trial along with any auto-flagged pages. Crop and
   numeric sampling cannot tell whether a leader crosses a face or a flow skips a stop.
   Follow the line from its source to its endpoint at reading size. Change the placement or
   direction before rebuilding. Pass the same asset manifest to preparation and full Create.
   For `review-required`, inspect each marked PNG. Use `possibleFields` as hints
   within the original slide data. Check `relatedNumericFields` for other instances
   of the same text role. Include `untestedLayoutPeers` in the next alignment check
   when present. They share a resolved layout with a flagged page and remain unverified.
   Edit the actual content fields, including repeated subtitles and date labels.
   Keep the outline consistent and check all changes together. For a recurring
   failure, change the presentation of the evidence instead of adding more text
   around the same small number. Keep the trial focused on the affected pages and
   retry the flagged pages together with `revisionQueue.prepareArgs` when available.
   After an edit, check the new PNGs for all remaining endings. Add any omitted
   pages in a separate subset if necessary. Explicit page lists take precedence.
   Preserve required data, emphasis and attribution. A passing trial still needs
   complete Create verification and review.
3. Run standard [Create](create-runner.md#standard-command) once. On a failed render inspect
   revisionQueue and all findings, including adjacent and linked pages. Add `--compare-run PRIOR`
   on a fresh full rebuild to mark changed PNGs by position, neighbors and prior findings
   in review.html. Differences can include rasterization noise. Collect fixes across
   the deck before trying again. For uncertain crops, line breaks, tables or drawings add
   `--pages 3,5 --xdoc-bin PATH` to prepare. Review the returned page → PNG mapping.
   When text contrast cannot be verified, use `revisionQueue.prepareArgs` if present
   on the next prepare with the corrected inputs. Inspect `revisionQueue.contrastHints`
   on failed builds and `preview.findings` on trials. For a PDF ink isolation gap,
   `pdfHint` can locate the fragment inside a label split across font runs. Compare
   its context and `possibleFields` with the PNG. PDF object numbers can shift when
   earlier text changes. If the same label recurs, test that field in isolation
   before editing unrelated titles or notes. Keep the number, unit and meaning.
   Missing geometry or an ambiguous match requires visual inspection. An unverified
   measurement alone does not establish low contrast. Resolve recurring findings
   locally before another full build. Suggested subsets retain every unresolved page.
   Findings marked `contradicted-by-rendered-layout` stay in the evidence and do not
   consume retry slots.
   Review the inspect list for repeated photos, choices and line endings. A local
   `review-required` returns a nonzero exit. Inspect its PNGs, source and region when
   available, and the reported reason before retrying. These static subset renders omit motion, can differ in font rasterization and
   never authorize delivery. Rebuild the complete corrected inputs in a fresh Create run.
4. Inspect each exact PNG listed in RUN/express-review.json and the repeated runs with their
   neighbors. In a copy of the worksheet set `slidesReviewed` to the exact integer count
   or the complete ordered page list from 1 through the count. Complete every
   `design.comparison.responses` entry, including requirement prompts. For multi-page
   decisions choose one affected slide and retain all required sequence observations.
   Fill all checks (pass or justified na,
   textFit must pass), six criterion verdicts with actual slides and observations, comparison,
   decisions (keep or revised), rechecks and any signatureMoment. Set unresolvedIssues to []
   only after resolution. Record a numeric 0–10 score and a one-line evaluation per score row.
   Explicit Feedback Mode still requires full skill-feedback.md in RUN before finishing.
   Run `node scripts/cli/create/express.mjs finish --dir RUN --review completed.json --output SAME.pptx`.
   It invokes visual-review, strict feedback validation and the original Create --finalize with
   the bound inputs. Use the returned validated scorecard. If an existing feedback file is
   present it takes precedence over worksheet scores. Correct a failed record before retrying.

## Load Order

For Express creation read:

1. `../common-workflow.md`
2. `deckkit-mode.md`
3. This file
   and `design-quality.md` for the design floor and evidence-based kit selection;
   [presentation expression](presentation-expression.md) for proactive icons, animation and Morph
4. `narrative-quality.md` when the deck has 6+ slides, a persuasive audience,
   or needs roadshow / customer / strategy polish
5. `express-mode.md` when you need the full golden path details

Read `../content/recipes.md` only for recipe-only drafts or tiny hand-authored pages. Read
`../edit/patch-ops-cheatsheet.md` only when DeckKit cannot express a required local
change.

## Default Behavior

Use reasonable assumptions and continue without blocking when:

- the user gives only a short prompt
- the user asks for speed
- the output is an internal draft or normal business deck
- the topic, audience, page count, and style can be inferred safely

Still create `outline.json` and `deck_lock.json` in the run directory. List the
main assumptions in the final summary.

## Minimal Express Pipeline

For standard decks, follow [Express commands](#express-commands) once. The steps below
describe the work those commands combine. The helper writes the shared fields in steps
2–5, checks 6–7 and handles the recording and publication in step 9 after your review.

1. Create run directory and check final output collision; for DeckKit-first runs prefer
   `cli/runtime/init-run.mjs`.
2. Follow [story and art direction](design-quality.md#design-the-story-before-selecting-layouts).
   Record the audience question, evidence and sequence in `outline.json`. From a short topic,
   choose a question with an observable answer. Plan a detail, a change of viewpoint and a return
   to that detail where useful. Use only evidence available for this brief.
   Choose [evidence by reader task](design-quality.md#choose-the-evidence-for-the-reader-task)
   and [check the visual plan](design-quality.md#check-the-visual-plan) in the same pass.
   For a decision, [plan the opening and proof](decision-proof.md) in the same pass.
   Preserve a fixed cover or closing order. Put the answer and its test on the permitted pages.
3. Reconcile the brief reminders, resolve each page's combined fit with actual content, and
   honor a named kit or select an eligible kit with a meaningful brief and actual samples.
4. Generate `deck_lock.json` with art direction, canvas, DeckKit, theme/style, font, color,
   language, page-type decisions, and for persuasive decks the lightweight
   narrative fields from `narrative-quality.md`. Copy the planned slide fields and
   `planning.planSha256` as `visualPlanSha256`. Keep one full build by default.
5. Write `content.json`, filling suitable registered semantic icon slots. Record reveal order and
   useful cross-page continuity in the existing lock using `presentation-expression.md`; a
   one-sentence prompt receives the same design judgment without extra questions.
6. Validate content in delivery mode.
7. Build patch with the selected DeckKit; resolve actual object names and write `choreography.json`
   for the default transitions, meaningful builds and applicable Morph pairs. A documented static
   exception can omit choreography; lack of an explicit animation request cannot.
8. Run `cli/create/run.mjs` to execute check-lock, dry-run, apply,
   vision-check and canonical PDF/PNG evidence while keeping the intermediate artifacts. Pass
   `--choreography` for the planned effects and inspect the applied timing/pairs separately.
9. Review the exact canonical PNGs, write `design_review.json` and record it through
   `visual-review.mjs --design-review` in `visual_review.json`, then repeat the
   Create command, retaining `--choreography`, with `--finalize --visual-review <path>` to publish that same
   candidate without rebuilding or rendering. Follow `create-runner.md` for the
   required review checks and finalization binding, then write the completion summary.

If no production/default DeckKit fits, do not silently build a huge one-off
patch. Either ask for approval to use a candidate/draft path, or create/extend a
DeckKit following `deck-generator-workflow.md`.

## When To Pause

Even in Express, pause for user input when:

- the requested final output path already exists
- the prompt is too ambiguous to infer audience or purpose
- required data, brand assets, or source files are missing
- the request is legally/brand sensitive and assumptions would be risky
- the user explicitly asks to approve the outline first

## Output Quality

Create workflows must satisfy the common gates. `vision-check` high/medium must
be 0 before delivery. PNG/contact-sheet review is still required for generated
decks because static checks do not catch all font rendering, contrast, and
visual rhythm problems.

For quick decks, do not over-document. The minimum narrative bar is:

- use short claim-like display titles/subtitles when the source supports them,
  while keeping complete claims in `deck_lock.claimTitle` when needed
- avoid sentence-ending periods in display titles and subtitles
- preserve user-specified outline titles/subtitles exactly unless they create a
  hard fit problem; mark their source in `deck_lock`
- avoid repeated card grids dominating the contact sheet
- avoid invented facts
- make each non-appendix slide carry one visible proof object or clear purpose

The [design floor](design-quality.md) also applies below six slides. Sparse copy, a generic icon
and passing static checks do not establish presentation quality. Infer and execute the design
without turning a one-sentence request into a mandatory approval workshop.
