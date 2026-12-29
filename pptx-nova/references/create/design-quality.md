# Design quality for one-sentence decks

Read before choosing a DeckKit for any new deck, including Express. A short prompt delegates design
judgment; it does not lower the visual bar or require a style interview. Infer a sensible audience
and purpose, state material assumptions, and continue. Preserve a pinned brand, reference, era or
restrained aesthetic. Do not force every deck into a loud, dark or colorful style.

This guide adapts Impeccable's audience modes, committed art direction, craft floor and rendered
criticism to slides. It is self-contained: no Impeccable installation, browser, concept lottery,
extra approval, or web-specific styling bans are required. A deck is not a website; page chrome,
serif type, section labels and native diagrams remain valid when they serve its visual system.

Use the [shared design floor](../review/design-floor.md) for task-context preparation, actual sample
paths, scoped refinement intents and cross-workflow visual judgment. The Create-specific lock and
review contract below remains authoritative for new decks.

## Design the story before selecting layouts

Use the following process even for a short prompt. Scale research to the task. Keep the existing
outline, lock, quality report and review as working documents. No additional approval is needed.

1. **Audience and purpose.** State what a specific viewer should understand, recognize, feel or
   be able to do afterwards. Turn the topic into one question that the closing page answers.
2. **Evidence.** Read supplied material and verify unfamiliar factual claims from appropriate
   sources when permitted. Follow [source safety](../policies/source-content-safety.md). Identify
   concrete observations, comparisons, mechanisms and limitations. Keep a source trail. A weak
   evidence base calls for narrower claims or better research, never invented chart data.
3. **Sequence.** Write the point and visual proof of each beat in the outline before naming a
   layout. Read only the titles in order. Merge interchangeable beats or give them different
   responsibilities. For a fixed page count use the freed space for a worked example, detail,
   counterexample or application. Preserve the user's required content and order.
4. **Expression.** In each lock slide use `purpose`, `proofObject` and `layoutIntent` to describe
   what the audience will see and where to look. Show change with comparable states, space with
   a view or diagram, exact lookups with a table, scale with a meaningful quantity. A single
   arresting image can carry a page. A pause has to earn its space. Remove any caption that only
   repeats the headline. Test if the page still teaches something with the body covered.
5. **Art direction.** Open the actual showcase and the best comparable user reference. Identify
   what gives them distinction (type contrast, rhythm, framing, material, detail). Keep the
   named kit's default palette, typography and signature treatments unless the user or source
   identity calls for a departure. Record the reason in the lock. A topical color association
   alone is insufficient. Apply one subject-specific device across the story, such as a recurring
   point of view, a detail returned to at a different scale, or a staged explanation.
6. **Compose.** Match those responsibilities to registered components, picture slots, native
   charts/tables, typography and coordinated adjacent layouts. Preserve kit geometry and native
   semantics. If one page cannot carry the idea, redistribute across adjacent pages or use the
   maintained extension path. Never inject arbitrary ops into choreography. Compare photo candidates
   at the actual crop. Check resolution, light, busy edges, licensing, subject visibility and
   whether each picture proves its caption. Reject near-duplicates without a narrative reason.
   In landscapes and architecture prefer empty views, soft directional light, legible depth
   and a clear focal point. Reject tour groups, bright clothing or faces competing with the
   subject. A distant figure can supply scale when relevant. Respect briefs about people.
   If a crop sacrifices the subject, choose another source. For a change of viewpoint,
   verify that the visible relationship actually changes. Magnification alone shows detail.
7. **Prove and refine.** For ambitious or unfamiliar work test the opening, most difficult
   explanation and a contrasting spread with real copy and assets in a separate pilot directory.
   Reuse a suitable existing proof for small familiar jobs. During the usual motion build pass
   `--quality-json <pilot-dir>/quality.json`. Review `composition.forms` and `composition.prompts`
   before the full run. They flag consecutive similar large-picture arrangements (even mirrored)
   and repeated source paths. For repeated pictures, use `occurrences` to locate each slide and
   shape in the review gallery. The prompts also flag a lone Han character after an explicit break in
   a long line. They cannot see automatic wrapping, image content, small details or text-only monotony.
   Inspect those independently. Move from overview to reading size, repair the source, then
   inspect the new renders. Compare the opening, strongest proof and weakest page with the
   reference at equal size. If only the topic words changed, revisit the art direction.

For all new standard Create runs, in the hash-bound
`design_review.json`, add a top-level `comparison` alongside the six criteria. Fill `reference`
with the inspected sample and relevant feature, `kept` with visible inheritance on specific pages,
`departure` with a deliberate change and its benefit, and `revision` with the weakest page's
before/after observation or concrete grounds to keep it. If no sample exists, identify the actual
pilot or brief used and disclose the limitation. Add `responses` keyed by every final
`quality.json.composition.prompts[].id`, explaining the crop, contrast or continuity on the
listed slides. Use exactly the current IDs, or an empty object for no prompts. Replace all
angle-bracket placeholders with observations. The standard runner verifies coverage on
finalize. This checks the record only. It cannot decide whether the design succeeds.

## When the overall look has failed

Run the [three-page visual pilot](visual-pilot.md) before expanding the replacement. Use
the same-subject reference tests there to diagnose the failed page. If a kit cannot show
the mechanism, prototype it with editable paths and type before choosing a production route.

For a requested whole-deck redesign, keep the facts, user edits, native object requirements
and explicit brand or template constraints. Identify the visible decisions the user rejected.
Do not quietly inherit them from the previous kit. A request for a local correction still
protects the surrounding design. A critique alone does not authorize rewriting a file.

1. **Find a visual source outside the slide catalog.** Start with something the audience
   recognizes in this subject, such as a botanical plate, a field microscope view, a financial
   newspaper spread or a store ledger. Inspect actual examples when available. Identify a
   structural choice worth borrowing and a familiar cliché to leave out. Do not claim to have
   inspected an unavailable reference or assume permission to reuse its assets.
2. **Make two competing proposals.** Change the point of view, dominant evidence or reading
   order. A new palette on the same skeleton counts as one proposal. For each, describe the
   first sight, what the viewer follows and the moment they can recall afterwards. Give one
   element visual priority and quiet its competitors. Check that the proposed kit can draw it.
   If the brief pins one direction, vary composition within it.
3. **Render a short sequence with real content.** Compare the opening, hardest explanation
   and a quieter page in each proposal. Use separate pilot directories. Look at the native
   renders beside the strongest relevant reference at the same size. Preserve the existing
   workflow for final construction and review. A concept image is never delivery evidence.
4. **Allow both to lose.** At thumbnail size identify the first focal point. At presentation
   size trace the evidence without a spoken explanation. Hide topic names and ask which
   drawing, number relationship or typographic gesture could only belong to this story.
   Look for the weakest page that breaks the sequence. If both proposals still feel generic,
   change the composition before expanding. For an exhausted trial budget, record the gap
   and label the best available work as a study. Do not infer audience approval.

For example, follow one branch from a whole tree into a leaf cross-section. Keep its fork
recognizable across the change of scale. Show the boundary between liquid water and vapor.
For a regional sales review, let the opposing contributions of existing and new stores
organize the page. Give the current period the strongest readable encoding and make series
identity available close to the data. Verify the native chart, label visibility and update
behavior. Avoid arbitrary series reordering to make a default style highlight the right year.

Use the existing art direction and comparison fields to record rival ideas, the reason for
selection, the strongest remaining objection and its page. Distinguish author judgment,
reader preference and technical checks. Assess each deck independently from its renders.
Never populate a batch of scorecards from a fixed score vector.

## Choose the evidence for the reader task

On new Express and Studio outlines, write the question or action in `purpose`, name the evidence
and relationship in `proofObject.proves`, and specify the viewing order in `layoutIntent`. Use
the same `proofObject` for these choices. No separate planning file is needed.

| `readerTask`     | First trial for `kind` | Check on the page                                                                |
| ---------------- | ---------------------- | -------------------------------------------------------------------------------- |
| `compare-values` | `native-chart`         | Can the reader compare lengths on a meaningful scale?                            |
| `lookup`         | `native-table`         | Can they find a specific row and exact value, with its unit?                     |
| `process`        | `native-diagram`       | Can they follow the order and identify the handoff?                              |
| `dependency`     | `native-diagram`       | Can they follow an edge to the affected owner?                                   |
| `spatial`        | `photo`                | Can they see the difference in viewpoint? Try a local illustration when clearer. |
| `claim`          | `statement`            | Does one sentence carry the conclusion?                                          |
| `parallel`       | `aligned-text`         | Do all items answer the same question? Reserve equal `cards` for this case.      |

Record the visible `focus` and one rejected `alternative` with its tradeoff. The task suggests
a first trial. If a different form serves the evidence or an explicit requirement better, give
the concrete `reason`. For example, a booth-by-booth dispatch roster can use
`{"readerTask":"lookup","kind":"native-table","proves":"Each departure has a gate and an exact wait","focus":"Gate B at 07:20","alternative":"A route diagram hides the duration at each gate."}`.
Use a precise task-specific kind when needed. These are planning terms, not slide type names.

Read `planning.decisions` before building. Trial real content in the named kit first.
For diagram tasks use [the diagram trial](native-diagrams.md) with the named kit pinned.
On a capacity or capability gap, retain the specific error and the proposed editable fallback
in lock assumptions. Test that fallback against the original task. Preserve required object kinds
and revise the outline before rebuilding. A suggested fallback has no guarantee of fit.
Earlier outlines without any `readerTask` remain valid. Once used, cover every page.

### Choose a key page by what the reader misses

At the most consequential handoff, compare the chosen form with a plausible alternative
for that same job. Name the detail the other form would reveal or hide. A deck-wide
alternative such as "more prose" gives no evidence that the agent considered a different
route. Use the existing proofObject and review fields. A second full build is optional.

Check the relationship even when the kit already has a suitable-looking page type:

- For a physical connection, verify both parts and the contact point in the actual crop.
  A detached part can explain its shape but cannot show where it touches the assembly.
- For a two-way exchange, trace each direction separately. Numbered operating steps
  can teach the controls while leaving the return path unclear.
- For exceptions, name the trigger, what stops and who takes over. Check that the
  disposition belongs to this exception before reusing another case's instructions.

Look for a decision that is present in the prose but absent from the main object. Cover the
caption and trace the route, locate the feature or name the quantity. If the normal path
continues past a stop condition, try a branch at the actual decision. If the question asks
which service reads which store, try one aligned route per row. Keep a sentence on its own
when the reader only needs to consider a question.

For a visual comparison, keep the text, assets, numbers, units and slide order fixed. Move
existing words into a label or a metric instead of writing a stronger claim for the new version.
Check the matched PNGs at the same size. A large number needs its own denominator or metric
name and must agree with the chart. For a photograph, name the two details that must remain
visible before changing the crop. Keep the simpler version if the new one obscures either.
Record the tradeoff in the existing comparison, then check both neighbors. Repeated chart and
lookup pairs can help when categories stay in the same order.

### Try a mixed composition inside the registered region

Start with the ordinary layout. Ask one concrete question such as “Which layer still
spans the gap?” Identify the feature that answers it and the reference that must stay
visible. If the answer is already easy to see, the ordinary layout can carry the whole
deck. Otherwise try the smallest change that exposes the relationship. Keep the kit's
type, color roles, contrast and page furniture. Use only supported slots and layers.

When the argument depends on a physical radius, check the **rendered** width and
height. The same local polygon stretches in a wide band. For Editorial Photo, generate
[round contours](native-visuals.md#keep-circles-round-in-editorial-photo) for the
chosen frame. Keep direction arrows clear of the inner edge. At a crossing, follow
each strand across the overlap and verify which one continues on top.
On a round trip, inspect both ends as well as the branches. Put direction markers
on the separate branches when the two routes share a stem. Paint the inactive
route first so it cannot cover the active path or its arrows. When reusing an
object name across pages, target the page and the object together.

| Reader's job                                | Composition to try                                                                                                                                                                 | What to check on the PNG                                                                                                                                                   |
| ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Locate a feature in a photograph            | Leave quiet space for labels. Point to the feature with a short native leader. If the audience must count or compare outlines, follow the photograph with a simplified silhouette. | Trace the leader from label to feature. Check both ends of the outline and its base. Restore the wider view if the crop or foreground panel removes a point of comparison. |
| Recognize the same subject in the next step | Carry a distinctive detail into the result, such as the same roof and doorway on a print proof. Reduce flanking shapes to make room.                                               | Check the smallest and most off-center views first. Pull the foreground away from the doorway. Keep the process arrowhead visible around the insert.                       |
| Follow a change of direction or source      | Keep a recognizable subject in view. Show where each beam or route starts, then change its direction at the turning point.                                                         | Cover the caption. Can the reader tell whether light enters from above or comes from the vehicle? Drop scenery that competes with the origin.                              |
| Compare successive material states          | Fix the baseline, scale, opening and material colors. Try a flat section and an oblique view when depth matters.                                                                   | Follow the thinnest layer across the gap before and after the change. Choose the flat view if a side face looks like another layer or hides the cut.                       |
| Compare shares of different totals          | Name each whole beside its graphic. Signal the change of denominator before repeating equal divisions. Place the exact lookup table after the comparison.                          | Read the amount, unit and denominator together. Keep bounds explicit in text. A pointer past a threshold cannot supply an exact value.                                     |

Review the key page between its neighbors at presentation size. For a prediction, try
showing the question before the reveal. For lookup, try putting the reference table
first. If you change the order or rewrite the claim, evaluate that separately from the
layout change and recheck notes, cross-references and animation targets.

In the existing review, name the visible gain and what was lost. For example, “The wide
crop shows all three roofs but cuts off the steps needed to compare the two arcs. Keep
the full photograph.” Only describe alternatives as rendered when you inspected them.

## Check the visual plan

For new standard Express and Studio decks, do this in the existing outline pass. Dedicated
source-driven generators with their own story contracts and older locks keep their existing paths.
Start with the original task, independent of previous decks on the same topic. For a short topic,
pick something the audience can trace, compare or predict. Show a change, then return to the
opening evidence so the reader can test the answer. Respect a fixed sequence. Never import a
different brief's numbers or force a chart into a qualitative explanation.

Add `visualPlan` and use the existing `slides` array in `outline.json`. For example, given
“Explain the 3-step sequence for shift handoff”, with the steps supplied separately:

```json
{
  "visualPlan": {
    "schemaVersion": "pptx-nova-visual-plan/v1",
    "audience": "Shift leads",
    "setting": "On-site training",
    "question": "When does responsibility transfer?",
    "answer": "After the outgoing lead signs the inspection record.",
    "facts": ["Handoff guide §2 lists inspect, sign, transfer."],
    "derivations": ["The signature separates inspection from transfer (§2)."],
    "choices": ["Emphasize the signature with a single accent."],
    "requirements": [
      {
        "id": "handoff",
        "quote": "3-step sequence",
        "kind": "sequence",
        "count": 3,
        "scope": [1],
        "verify": "Trace all three states in order on the PNG."
      }
    ]
  },
  "slides": [
    {
      "purpose": "Identify the last action before transfer",
      "proofObject": {
        "kind": "sequence",
        "readerTask": "process",
        "focus": "The outgoing lead's signature",
        "alternative": "A checklist leaves the transfer order ambiguous.",
        "reason": "Three aligned native states let the reader locate the signature without a separate legend.",
        "proves": "The signature sits between inspection and transfer"
      },
      "layoutIntent": "Follow the arrows to the highlighted signature, then read the new owner",
      "rhythm": "anchor",
      "visualDensity": "medium",
      "objects": [
        { "requirement": "handoff", "kind": "sequence", "items": ["Inspect", "Sign", "Transfer"] }
      ]
    }
  ]
}
```

- Extract each explicit obligation from the task. Use a unique id, a verbatim quote, object kind,
  one-based page list or `"all"`, and a concrete verification action. Use `"deck"` only for a
  `constraint` or `deliverable` such as brand, page count or PDF export. Use `requirements: []`
  when there are no explicit obligations. Separate sourced facts, checkable derivations and
  design choices in the three optional string lists. Include source locations where applicable.
- On every targeted page include one `objects` entry per requirement with its id and matching kind.
  Use `speaker-notes` on each page for a full script. Use `native-chart`, `native-table`, `sequence`,
  `palette` or another precise kind for other responsibilities. For a required number of parts
  supply `count` and distinct `items` in reading order. For `quadrants`, use 4 and identify
  what each region shows. A paragraph mentioning all four terms fails this test.
- Each page needs a reader action, a proof kind and explanation, and a viewing order distinct
  from both the purpose and layout name. Use rhythm `anchor|dense|breathing|appendix` and
  visual density `low|medium|high`. Read three consecutive purposes aloud. Specify the new
  observation on each return to the same object.

```bash
node <skill-root>/scripts/cli/design/context.mjs --workflow create \
  --brief-file <original-task.txt> --outline <run-dir>/outline.json --json
```

Pass an explicit kit with `--deckkit`. On `planning.status: revise`, fix the listed errors
before selection. Compare the whole task with `planning.coverage`, including omissions outside
the limited English/Chinese phrase reminders in `reviewBrief`. Resolve negations and examples
in context. Inspect `reviewSequence` page pairs for repeated purposes. A planned object still
needs a fit check. For each `trials` page test all its objects together at real capacity.
Use [capability trials](deckkit-mode.md) where supported, otherwise examine a registered
sample or run a focused pilot. Record the supporting evidence or outstanding gap in the lock's
assumptions. If a mandatory form cannot be built, report the gap and pursue a supported layout
or extension before claiming fulfillment.

Set `deck_lock.outlinePath` relative to the lock or embed the outline in `deck_lock.outline`.
Set `visualPlanSha256` on the lock from `planning.planSha256` and carry over each page's
`purpose`, `proofObject.kind`, `proofObject.proves`, `layoutIntent`, `rhythm` and `visualDensity`.
Fill `artDirection` with mode, audience, idea, visualAnchor and intentionalRestraint. Describe
the recurring device in the idea and the inspected sample in the anchor. Recheck the original
brief before writing content. Repeat planning after any outline revision. During final review
walk each verification action against the actual objects, notes, files and rendered pages.
The digest binds the selected outline. Object presence and visual meaning need separate evidence.

## Bind delivery evidence

For new standard Create runs with nonempty `visualPlan.requirements`, give each slide the same
unique string `pageId` in the outline, content and lock. Use stable IDs such as `west-station`,
independent of page position. Plan these IDs before computing the outline digest. After a move,
move the slide records together, refresh one-based scopes and emitted target names, and repeat
planning. Keep the script with its ID. Older locks without a visual plan, specialized flows
and empty requirement lists need no target mappings unless they request delivery v1.
All newly built digest-bound plans use the revision decisions below, including short briefs.
When rebuilding a planned deck with explicit requirements, migrate its lock as follows.

Add this object as `deck_lock.delivery`. Omit `notes` if no script is needed.

```json
{
  "schemaVersion": "pptx-nova-delivery/v1",
  "notes": [
    {
      "pageId": "west-station",
      "title": "Where is the load?",
      "text": "Follow the rail to the support. Which side can move freely?"
    }
  ]
}
```

Each script needs a matching lock title. Include every page in scope for `speaker-notes`.
Give spoken guidance before any credits. The runner rejects empty and obvious credit-only
entries, writes notes in slide order, and follows each slide's notes relationship to check
its body. Review the meaning against the slide and the original brief.

On each lock slide, map requirement IDs to distinct emitted object names in reading order
using `targets`, for example `{"measurements":["S0_Time"],"reveal":["S0_Body"]}`.
Use the original names from the kit patch even when choreography later renames a target
for Morph. Keep the declared count. The following checks apply.

- `quadrants` needs four separate frames in two rows and two columns. `sequence` uses
  separate left-to-right or top-to-bottom steps. `palette` checks distinct solid fills.
- `native-table` requires a native table. `native-chart` needs a chart and a linked workbook.
  For declared chart targets, delivery v1 verifies classic category and scatter charts against emitted data,
  caches, worksheet cells and formula ranges. Unsupported workbook forms stop delivery.
  Check labels, legibility and the source figures separately.
- `artwork` requires native freeforms. `animation` names the animated objects. Check playback
  in the target host when available. Other object kinds check named presence and need visual
  verification. `transition`, `speaker-notes`, `constraint` and `deliverable` take no target list.
  Review deck-level requirements against the actual files and original request.

When `quality.json.composition.deliveryVersion` is 1, use its fresh `reviewId` in
`comparison.reviewId`. For every prompt put a decision object under its current ID in
`comparison.responses`. Give `weakestSlide` the same fields and include them in the required
`signatureMoment` alongside its description. For example, after actually checking a repaired page:

```json
{
  "slide": 2,
  "observation": "The marker hid the short label at reading size.",
  "decision": "revised",
  "action": "Moved the label above the marker.",
  "recheck": "The full station name is readable beside the point in the new PNG."
}
```

Use `keep` with a visible reason for deliberate repetition. Use `revise` for an unresolved
problem, retain the rejected review and repair the source. Build and inspect the full deck
again in a fresh directory before recording `revised`. Missing labels, stale data and lost
objects require repair even if other checks passed.

Use the thumbnail strip in `visual-evidence/review.html` to compare the main form, focus
and common reference. `composition.structures` separates chart types and tables within
`composition.forms`' data category. Where freeform drawing prevents text-frame comparison,
the resolved layout can prompt a sequence check. Check `composition.decisions` against the visible page.
The picture check looks for a substantial image and excludes semantic icons. Inspect legitimate
small details and verify that the subject actually supports the claim.
For a `choice-*` prompt, verify the deviation or repair a missing object. A detected object
alone does not prove the point. Keep the rejected review when rebuilding.

For a delivery v1 prompt with `requiresSequenceReview: true`, add `sequence` to its decision.
When `composition.decisions` is present, also supply `sharedReference`, for example
`"Gates A–D stay in order on a 0–25 minute axis while the peak moves from B to C to A."`
In `recheck`, address `prompt.neighbors` and any new repetition across the boundary.
Use an array of `{ "slide": 3, "observation": "..." }` entries in the exact order of
`prompt.slides`, one distinct visible observation per page. Compare the overview with captions
covered. Identify what the eye can follow or compare across the run. If pages merely exchange
sides, try a wider establishing view, a detail or a paired comparison using relevant material.
Recheck the new run boundaries after any change. A local crop fix alone cannot justify the run.
Keep repeated framing when it serves a comparison, progression or explicit brief.

## Give the reader a way to check the decision

For a decision brief, write down what the viewer can act on after the opening and what
they can independently check at the close. Respect a fixed sequence or a deliberate reveal.
On a comparison, show the alternatives together with the same metric, units, period and
denominator. Distinguish an observed lead from an action that needs further assumptions.
State a tie or a limitation when the source warrants it. Keep both the visual anchor and
the evidence legible at presentation size. A confident headline above tiny numbers fails.

During the existing PNG review, cover the verdict and reconstruct it from the visible proof.
Then read the opening alone. Check the option, direction and action against the original
brief. [Decision review](decision-proof.md) records both answers in the same review.
This adds no separate model round. For a product story, preserve the image or material
detail that makes the subject recognizable while locating the comparison beside it.

## Decide before filling slots

1. Choose the viewer's success: `persuade` (product/sales/decision), `read` (understand evidence),
   `operate` (follow a procedure) or `experience` (engage with the work). Classify the presentation,
   not the product: a developer tool's introduction is usually persuade, not operate.
2. Record `deck_lock.artDirection`: audience, mode, one content-led visual idea, an actual visual
   anchor, and intentional restraint. “Modern / premium / clean” is not a direction. For a document
   engine, “one editable document opens into three product surfaces” suggests a visual mechanism;
   “technology = dark background with boxes” does not. Facts still come from sources.
3. Run selection with `--brief '<user brief>'` or a meaningful `--scenario`, plus language/density.
   Treat the ranked result as a shortlist. No recognized scenario means no evidence of aesthetic fit.
   Open the leading eligible kits' committed `contact-sheet.webp` examples, then read the chosen
   `intent.md` and slots. Compare visual hierarchy, density and proof-object coverage, not kit names.
   Explicit user style outranks inferred scenario. Missing examples are disclosed, not invented.
4. Choose one visual system. Use the selected kit's actual fonts/colors in the lock. Do not mix one
   kit's cover, another's chrome and improvised card shapes. If its slots can carry only tiny prose
   or placeholders instead of the required demonstration, choose another eligible kit or extend it.

For a long deck or an unfamiliar kit, resolve a representative cover, proof page and dense page
before expanding all content. Review an existing matching golden/example when it already proves
those responsibilities; otherwise render a small pilot. Reuse it as design evidence, not as a
second final render. The standard runner still owns the final full-deck canonical render once.

## Craft floor

- **Hierarchy:** every ordinary slide has a clear first and second read. Give the actual product,
  comparison, process or evidence the main stage. A title, a small paragraph and a mostly unused
  canvas is unfinished unless it is a deliberate, strong chapter/statement page.
- **Composition:** align to a real grid; proximity should explain grouping. Whitespace frames a
  substantial subject. Avoid filling the space with boxes, contour rings, rules or a gigantic
  generic icon. A symbol is not proof of privacy, quality or product capability.
- **Typography:** design for projected viewing as well as reading on a laptop. Main body often
  needs 18–24pt; dense evidence can be smaller with clear hierarchy. The existing technical font
  minimum is a safety bound, not a design target. If the kit's real-size example looks timid for
  this task, change the composition/kit or extend it; do not break validated constants locally.
  Check Chinese/Latin weight, punctuation, wrap and line height in the actual render.
- **Color:** commit to an intentional palette with readable contrast and a clear accent role.
  Calm and monochrome can be excellent; washed-out text across every slide is not restraint.
  Do not assign a different accent to every peer or confuse a color with a business meaning.
- **Specificity:** show the mechanism. Use sourced product imagery when available, or an honest
  native diagram, real input/output excerpt or comparison. Native diagrams need connected,
  purposeful relationships and clear hierarchy; generic equal boxes with arrow characters are a
  wireframe, not a finished platform map. Never invent a screenshot, logo, metric or testimonial.
  For new image-like visuals, follow [native visuals](native-visuals.md) or the authorized
  [Nova Images](nova-images.md) route. Do not deliver caption-only image holders.
- **Rhythm:** vary macro-composition and density across the contact sheet, not only slide-type
  names. Long stretches of tiny text on the same empty surface fail. A persuasive deck needs a
  memorable content-led moment: a strong reveal, visual transformation, comparison or typographic
  assertion. It need not animate. Quiet evidence reports do not need manufactured spectacle.
- **Icons and motion:** follow [presentation expression](presentation-expression.md) for every new
  deck, including one-sentence Express. Proactively design semantic icons, native builds and
  meaningful Morph continuity within the kit and runtime contract; use a gentle transition baseline
  and content-led focal moments. Motion complements a strong static composition and needs separate
  playback evidence. A short prompt does not request a static-only deck.

## Review the render, then repair

Look at all canonical PNGs at presentation size and the deck overview. Review quality before
consulting a green machine report; static geometry checks cannot judge taste. Compare the actual
result to the visual anchor and to the brief. Ask:

- What does a viewer see first in three seconds, and why does it deserve that attention?
- If names were swapped, would this still look like the same generic presentation?
- Does the cover promise a compelling story, and do the interior pages deliver it?
- Which slide is weakest, and what concrete change would make it worth presenting?

Before revising, name the visible defect, the smallest affected object, the new fact or
reading improvement it would provide, and what must stay intact. If the reader can already
answer and verify the decision, leave the copy alone. Change a second object only if a
distinct problem remains. Compare both the repaired area and its surroundings.

Batch the fixes revealed by one review. Repair content/layout/kit at its source, rerender changed
pages as needed, then produce a fresh final candidate when inputs changed. Do not inflate scores,
rename repetitive layouts, add decorative icons, or shrink text to make the evidence pass. A
craft failure needs repair; a user's explicit minimal/reference style is not a failure.

## Recorded design judgment

After actual PNG review, write `design_review.json`. Use the exact candidate and canonical manifest
SHA-256 values from `captureVisualBinding()` or the files themselves. This is a human/Agent judgment
record; the validator checks completeness, binding and unresolved findings, not whether an image
is beautiful. All six observations must refer to actual slides; bare `pass`, invented visual
observations and a copied example are not review. State remaining external limitations separately.

For any build with `quality.json` → `composition.reviewId`, include
that exact value as `comparison.reviewId` alongside the new answers. An earlier review cannot
be reused even when the slides look identical. The template below uses delivery v1.
Fill `responses` for every current prompt using the [decision format](#bind-delivery-evidence).
For older builds without `composition.deliveryVersion`, use text responses and omit
`comparison.reviewId` if the build did not emit it.

```json
{
  "schemaVersion": "pptx-nova-design-review/v1",
  "candidateSha256": "<current candidate SHA-256>",
  "manifestSha256": "<current visual-evidence/manifest.json SHA-256>",
  "mode": "persuade",
  "comparison": {
    "reviewId": "<current composition.reviewId>",
    "reference": "<sample name and design feature examined>",
    "kept": "<what the rendered pages retain and where>",
    "departure": "<deliberate difference, or why close fidelity is needed>",
    "revision": "<visible before/after change or reason to keep the weakest page>",
    "responses": {}
  },
  "direction": {
    "audience": "Developers evaluating document integration",
    "idea": "One document expands into three product surfaces",
    "visualAnchor": "<actual example/contact sheet inspected, and relevant qualities>",
    "intentionalRestraint": "No invented UI, decorative 3D or unsupported business metrics"
  },
  "criteria": [
    {
      "id": "hierarchy",
      "verdict": "pass",
      "slides": [1],
      "observation": "<what leads the eye and why>"
    },
    {
      "id": "composition",
      "verdict": "pass",
      "slides": [2],
      "observation": "<subject scale, grid and purposeful whitespace>"
    },
    {
      "id": "typography",
      "verdict": "pass",
      "slides": [3],
      "observation": "<real-size readability and CJK/Latin wrapping>"
    },
    {
      "id": "color",
      "verdict": "pass",
      "slides": [1, 2],
      "observation": "<contrast and consistent accent meaning>"
    },
    {
      "id": "specificity",
      "verdict": "pass",
      "slides": [2],
      "observation": "<visible product mechanism/evidence>"
    },
    {
      "id": "rhythm",
      "verdict": "pass",
      "slides": [1, 2, 3],
      "observation": "<actual macro-layout and density changes>"
    }
  ],
  "weakestSlide": {
    "slide": 3,
    "observation": "<honest weakest-page assessment after repair>",
    "decision": "revised",
    "action": "<change made to address the issue>",
    "recheck": "<visible result on the rebuilt page>"
  },
  "signatureMoment": {
    "slide": 2,
    "observation": "<visible detail that carries the idea>",
    "decision": "keep",
    "action": "<what was compared and retained>",
    "recheck": "<why it still works in the full deck>",
    "description": "<content-led memorable moment; required for persuade/experience>"
  },
  "unresolvedIssues": []
}
```

Pass it as `--design-review <run-dir>/design_review.json` to `cli/review/visual-review.mjs` with
`--mode create`, candidate/manifest binding and the ordinary visual checks. Its complete judgment is
embedded in `visual_review.json`; both the helper and final canonical consumer reject missing,
stale, failed or unresolved design reviews. This applies to short decks and Express too. Narrative
review remains an additional claim/proof check for formal decks. Neither record substitutes for
actually looking, and neither claims universal aesthetic approval or PowerPoint fidelity.

Final Create authorization also requires a valid `deck_lock.artDirection.mode` and rejects a review
whose `mode` differs from that locked mode. The locked mode determines whether `signatureMoment` is
required; changing a review to `read` cannot relax a `persuade` or `experience` design. The standard
runner verifies the lock's existing input binding before checking its mode. When using the standalone
visual-evidence gate, supply the same run lock with `--lock <run-dir>/deck_lock.json`.

An older Create review without this record needs a new actual design review before finalization.
If candidate and canonical evidence bytes are unchanged, record the missing judgment against those
bytes; do not rebuild, rerender, or manufacture an old passing record just to migrate the report.
If the bound lock has no valid `artDirection.mode`, regenerate in a fresh run with the intended mode
locked before candidate creation. Do not rewrite the already bound lock to make finalization pass.
