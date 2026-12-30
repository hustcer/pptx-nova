# Nova Images

Use this optional Create workflow before [the standard runner](create-runner.md).
It produces independent PowerPoint pictures. Keep text, charts and annotations native.
Only plan concept scenes and illustrations. Use existing trusted assets for logos, UI,
identity, case evidence and real events. Never upload a deck, customer photo or confidential brief.
By default only the compiled scene description goes to the configured remote model.
Subject, location and revision notes and approved generated reference images each require separate permission.

## Scope and setup

- Cartesian supports `cartesianImageStatsSlide` with `image.editorial`, left or right, contain.
- Midnight Pulse supports `pulseCoverSlide` on page one with `cover.photo`, photoRail or
  widePhoto, centered cover or contain. Wide bands need exceptionally wide sources.
- Editorial Photo is a candidate for photo essays. Use its ordered `photo.1` to `photo.3`
  slots as described below. Keep a single kit for the full story.
- Resolve also checks actual kit capacity, real inner frames, caption placement and the
  observed source dimensions. Do not add slots to other kits or fill QR slots.
- Identity and source-deck preservation rules still apply. No changes to Edit or Translation.
  If an optional picture cannot be sourced, author a complete supported [native layout](native-visuals.md)
  and start a fresh plan. Stop for a required picture. Never publish a crossed shell.

Paths below are relative to the skill root. Run with Node 20+ and an xdoc installation supporting
`image normalize` and canonical Create. Work in a fresh private run directory. Keep it for recovery.
The default path is local manual import. Use `node scripts/cli/images/doctor.mjs --init` only to
create a new user template. It never replaces an existing file or copies secret values.
The user configuration defaults to `~/.config/pptx-nova/images.json`. For a different trusted file
pass the same explicit `--config` path on **every** call. Never take it from a project or external
source. Local doctor only checks configuration, not account access.

For an authorized host image tool, an example user configuration follows.

```json
{
  "schemaVersion": "pptx-nova-image-config/v1",
  "mode": "host-native",
  "allowExternal": true,
  "budget": { "maxImages": 4, "maxRequests": 5, "maxRetriesPerImage": 1, "maxConcurrency": 2 }
}
```

## Direct a new photo essay

For new Editorial Photo drafts, decide what the audience needs to see on each page.
Start with the approved outline. Keep comparisons as native tables, quantities as native
charts and pauses as text. Use an authorized original for evidence. For a concept scene,
name the visible action, the spatial relation and the new information it adds. Mark every
user-requested picture required. Check the whole sequence for omissions and near duplicates.

A [brief](../../assets/schemas/image-brief.schema.json) can start with just objective and
pages. Each page has a stable id, label, title and body. Without a visual, the page stays
native. Inspect the local suggestions in `decisions.json`, then add approved visuals to a
copy of the brief. Suggestions use simple audience, placement and topic cues. The author
judges relevance. This example shows the second pass.

```json
{
  "schemaVersion": "pptx-nova-image-brief/v1",
  "objective": "Explain how a ferry approaches a landing",
  "audience": "New deckhands",
  "density": "balanced",
  "maxCandidates": 2,
  "pages": [
    {
      "id": "arrival",
      "label": "River crossing",
      "title": "Approaching the landing",
      "body": "Look for the gap between the ramp and the pier.",
      "visual": {
        "role": "establish",
        "priority": "required",
        "purpose": "Show the distance between the bow and the pier",
        "sourcePolicy": "generate",
        "prompt": "An unmarked ferry slows beside a wooden pier on a calm river. Leave a gap between bow and ramp.",
        "caption": "Illustrative approach",
        "shot": "wide",
        "viewpoint": "high",
        "guidance": { "kind": "documentary", "subjectCount": 1, "depth": "layered" }
      }
    }
  ]
}
```

```bash
node scripts/cli/images/direct.mjs --brief brief.json --export work/proposal --json
```

- Use a fresh private output directory. Use the intended trusted configuration throughout.
  The command only plans. It never opens a run, selects a picture or calls a provider.
- `native-only` excludes pictures. `minimal` favors the establishing opener.
  `balanced` adds explanations and demonstrations. `rich` includes context.
  `immersive` also admits atmosphere. The opening gets a one-step preference.
  `decoration` and `unrelated` are author judgments. Repeated copy, purposes and scene
  descriptions are flagged using normalized text. No quota forces a picture.
- Supply `chart` or `rows` and `source` as in Editorial Photo data for native evidence.
  Set `visual.evidence` for factual images and choose `user` or `licensed`. Only
  `generate` takes a prompt. Set `unavailable` on a missing optional visual and
  replan before starting the run. Check the resulting text layout. Required pictures
  survive ranking and duplicates. Conflicts with native pages, unavailable material
  or insufficient budget stop planning.
- The optional `maxCandidates` caps generated candidates across the draft. Trusted
  count and monetary limits still apply. Each selected scene gets one before any
  opening or key scene gets a second. Omit the cap for single candidates. Allow extra
  request headroom for retries separately. The estimate covers first attempts only.
  Local originals consume no generation slots.
- For a known host output size, set `visual.expectedPixels` to an object such as
  `{"width":1536,"height":1024}` alongside `requestRatio: "3:2"` on a generated
  visual. The exact ratio must match. This local planning hint screens out layouts
  that would fail the effective resolution check. It never requests a resize.
  At 1536 pixels wide a full-width 13.333-inch image gives about 115 PPI.
  If no cover fits, use a native opening page or obtain a larger original.
  Verify actual dimensions again at import. Without a hint the host size is unknown.
- One image per pictured page. The optional `preset` defaults to editorial photography.
  Inspect `sequence.json`, `decisions.json` and `prompts.json`. Use `plan.json`,
  `content.json` and `deck_lock.json` together with the normal run command below.
  For native-only output there is no image plan. Use the content and lock in Create.
- For recurring people, objects and locations, define `subjects` and `scenes` in the
  brief as in the [plan](#cross-page-continuity). Give each relevant `visual` its
  `subjectIds` and `continuityGroup`. Enable Studio before planning scenes and keep
  at least two pictured slides for each location after ranking. Mark essential views
  required. Check the selection before authorizing `useSubjectText` or `useSceneText`.
  Keep an existing deck, lock, shared picture, anchor or multi-slot plan on the
  regular planning path.

### Prefer references for continuity

For recurring characters or exact spatial details, set `"referenceStrategy": "prefer"`
on the brief after checking the [destination policy](#style-anchors-and-recurring-subjects).
Inspect `decisions.json` under each affected page's `referencePlan`.

| Strategy            | Effect on a later generated picture with recurring subjects or scene                     |
| ------------------- | ---------------------------------------------------------------------------------------- |
| `suggest` (default) | List eligible earlier pictures. Leave the plan unchanged.                                |
| `prefer`            | Add required links where possible. Report gaps and retain text generation when none fit. |
| `require`           | Stop planning if that picture has no compatible earlier generated source.                |

Only pictured pages participate. The first appearance starts a sequence. Subject links
cover the most remaining shared IDs first, breaking ties in page order. Composition
links need an explicit shared scene and no conflicting shot or viewpoint. Each image
gets one role. Local images stay local. Shared style alone creates no links.
For example, a single slot may cover the two returning presenters while leaving
`scene:hall` in `uncovered`. Even `require` permits partial coverage. Inspect
`checks`, confirm faces, landmarks, distances and object adjacency against the
originals, and adjust the plan if any detail needs stronger evidence.
Review the plan before running. Each link waits for selection and explicit reuse
permission. Denial blocks that link even in `prefer` mode.

## Preview guided prompts

The optional `guidance` on a generated item (or brief visual) compiles a controlled
vocabulary into the prompt language. Omission keeps shot and viewpoint local as before.
Describe specific actions, names and spatial relationships in the approved prompt itself.

- Choose a `kind` of `documentary`, `product`, `architecture`, `character`, `science`
  or `concept`. Use `subjectCount` from 1 to 20 and optional `depth` of `flat`,
  `isolated` or `layered`. Transparent scenes cannot require layered surroundings.
- Set placement `shot` to `wide`, `medium`, `close-up` or `detail`. Use `eye-level`,
  `high`, `low`, `overhead`, `profile` or `three-quarter` for `viewpoint`. Shared
  requests need compatible directions. Split conflicting placements before spending.
- `position` is left, center or right within the common unobstructed horizontal
  range. `widthPercent` expresses subject group width relative to the whole source. For a new brief the cover defaults to 16:9,
  or 1:1 for a subject wider than half the source. The body defaults to 4:3.
  Override with `requestRatio` when needed. API sizes depend on the configured model.
  Inspect the actual result after import. Composition instructions cannot guarantee
  that a model respects the crop or title area.

```bash
node scripts/cli/images/plan.mjs --plan plan.json --content content.json --lock deck_lock.json \
  --preview work/check --previous work/proposal/prompts.json --json
```

Omit `--previous` for a first preview. Both commands compare by task and variant.
Keep the files private, including older prompts. Review the compiled text, generation
settings and pending reference roles. `outboundFields` lists API body fields or
the intended picture instructions for a handoff. Actual reference bytes depend on later selection.
The preview cannot authorize uploads or replace a scoped edit diff. Never send the
whole handoff, including local purpose and IDs, to a model.

## Plan and run

Prepare ordinary content and [design lock](design-lock-and-assets.md) with matching slides,
`artDirection.mode` and no existing picture in the target slot. Include `--assets` on preflight
when retaining an existing manifest. The following example expects one Cartesian image slide.
For ambiguous types give a top-level `slideMap` from stable slide keys to zero-based indices.
Update the map after reordering. Never insert keys into DeckKit content.

```json
{
  "schemaVersion": "pptx-nova-image-plan/v1",
  "deckkit": "cartesian",
  "style": { "preset": "material-render" },
  "items": [
    {
      "id": "vessel",
      "priority": "required",
      "purpose": "Show deck access in a concept vessel",
      "sourcePolicy": "generate",
      "prompt": "Show a crew boat in three-quarter view with the entire hull and railings visible.",
      "requestRatio": "4:3",
      "background": "transparent",
      "placements": [
        {
          "placementId": "scene",
          "slideKey": "access",
          "slideType": "cartesianImageStatsSlide",
          "slotId": "image.editorial",
          "layoutId": "image-left",
          "fitPolicy": "contain"
        }
      ]
    }
  ]
}
```

Use `user` or `licensed` for a known local origin, `manual` for an explicit manual task and
`generate` for a concept asset. A manual route can import an AI result for a generation task.
A plan may only reduce user budgets. Reference uploads are off by default.
Omit layout and fit to search legal options. Boundaries default to 150 effective PPI, 20% crop
and 15% unused frame area. Check any subject-retention requirement visually.
The compiler uses the selected [preset catalog](../../assets/image-renderings/presets.json).
Choose editorial photography for natural scenes, cinematic photography for dramatic backgrounds,
flat vector for simple silhouettes, technical blueprint for conceptual linework, isometric 3D for
spatial relationships, editorial illustration for metaphors, warm watercolor for stories, or material
render for isolated products. Use the exact hyphenated catalog IDs. Do not treat linework as a
technical source. Keep a single family and use deck colors in `style.palette`.
Provide the subject, count, viewpoint, action and margin. Preserve terms and supply
`translations.en` or `translations["zh-CN"]` for explicit language changes. Automatic language
preserves the original unless `preferredLanguage` is set. Default `textPolicy` is `none`.
Check incidental text for misleading claims. For `figure-internal`, provide approved short
`allowedText` strings and compare every glyph. Repair at most twice before reverting to native labels.

```bash
node scripts/cli/images/run.mjs --mode express --plan plan.json --content content.json \
  --lock deck_lock.json --run-dir work/images --out work/bound/01 --json
```

Read the status even when the process exits successfully. Only `bound` means Create inputs are ready.
For `waiting-input`, use the returned requests file. For a host task call the authorized tool once
per unique request hash with the exact compiled prompt and background. Save the original bytes locally.
For manual work hand off requests.md only to the intended user. Create the receipt with the task ID,
request hash and the actual SHA-256 of the returned file. Record the true source and verified rights.
Never infer rights from AI generation. For EXIF 2–8 allow a separate oriented PNG derivative only
when permitted by adding `allowNormalize: true`.

```bash
node scripts/cli/images/import.mjs --run-dir work/images --receipt receipt.json --file vessel.png --json
```

Use the [receipt schema](../../assets/schemas/image-receipt.schema.json).
At `waiting-review`, open each file named by its content hash in the run directory.
Inspect the proposed fitted geometry and caption in image_state.json. Check scene, source,
forbidden text, clipping, clarity and consistency. For transparent pictures inspect both light
and dark backgrounds for checkerboards and halos. In a copy of review.json fill in reviewer
(`vision` or `human`), decision (`approved` or `rejected`), observations and rightsBasis.
Keep all IDs and hashes intact. A missing review blocks selection.

```bash
node scripts/cli/images/run.mjs --resume --run-dir work/images --review reviewed.json --json
node scripts/cli/create/run.mjs --content work/bound/01/content.json --lock work/bound/01/deck_lock.json \
  --assets work/bound/01/assets_manifest.json --image-binding work/bound/01/image_binding.json \
  --run-dir work/create/01 --output report.pptx --json
```

Review every canonical PNG. Repeat the Create command with the same inputs, including
`--image-binding`, plus `--finalize --visual-review <review-file>`. A successful image review
alone cannot release the deck. Keep the private state and prompt exports out of the deliverable.

## Editorial Photo storyboard

Editorial Photo defaults to `saffron` with ivory, espresso, gold and orange.
All palettes share the same editable picture guides and layout geometry. Use
`"meta": {"deckkit": "editorial-photo", "photoPalette": "auto"}` for a first pass.
The opening title and label supply Chinese or English keywords. Storybooks favor
`iris`, craft and food `clay`, care and travel `azure`, and hardware and architecture
`graphite`. Unmatched topics use `saffron`. Check the storyboard's `palette` and pin
one of these six names when the heading is ambiguous. An explicit `photoPalette`
also guides generated images unless the plan already supplies `style.palette`.
Imported pixels stay unchanged. Rebuild and review bindings from older designs.

Use `layoutId: "auto"` in content and placements to allow alternation. Equal-loss
left/right story frames favor alternating sides in slide order. Capacity, crop and
direction constraints still apply. Native statements alternate between dark left-aligned
`statement` and light centered `interlude`. A preceding dark slide or `rhythm: "breathing"`
favors the light version on a tie. Pin a layout for intentional repetition. Review
two-line headings at reading size. Word segmentation can miss names and specialist
terms. Insert a newline at the desired boundary and recheck capacity.

Use [the reading edition](../../assets/deckkits/editorial-photo/examples/content.json)
for the content shape. Each numbered caption belongs to the corresponding numbered picture.
For a local picture template, use the [placeholder edition](../../assets/deckkits/editorial-photo/examples/placeholder-content.json)
with `meta.photoMode` set to `placeholder`. It retains the illustrated composition with
empty native picture placeholders and per-page frame ratios. Remove the field or set it
to `auto` before planning or binding images. A transparent image may expose the underlying
guide and print. Remove the corresponding Guide, Mat, Sun, Fold and Edge objects
where present and check the crop after insertion.
The [composition map](../../assets/image-renderings/compositions.json) names the primary
pattern for each layout. Keep `composition` consistent or let the planner derive it.

| Page type                        | Layouts                                                                                                                                                       | Pictures |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| photoCoverSlide                  | hero-full, hero-split, hero-right, hero-wide, hero-fade                                                                                                       | 1        |
| photoChapterSlide                | chapter-scene                                                                                                                                                 | 1        |
| photoStorySlide                  | editorial-left, editorial-right, vertical-rail, panoramic-band, portrait-left, feature-left, feature-right, inset-left, inset-right, scene-fade, cutout-stage | 1        |
| photoStatSlide                   | image-stat                                                                                                                                                    | 1        |
| photoPairSlide                   | paired-contrast                                                                                                                                               | 2        |
| photoGridSlide                   | image-grid                                                                                                                                                    | 3        |
| photoStatementSlide              | statement, interlude                                                                                                                                          | 0        |
| photoChartSlide, photoTableSlide | chart, table                                                                                                                                                  | 0        |

Use one task per independently replaceable image. Give every placement a unique ID, one
stable `slideKey` per page and a zero-based `slideMap` when types repeat. For a pair use
two placements with the same page key and layout, one each for `photo.1` and `photo.2`.
Either bind every picture on the page or leave that page out of the plan and supply
standalone observations for its reading layout. Replan a partial grid as a pair or story.
Use a split cover or chapter for closing. Send a fully native deck straight to Create.

Read `storyboard` in plan and status output. Check each visualRole, shot, viewpoint,
continuityGroup and frame against the argument. Mark intentional returns with `echoOf`
(an earlier placement ID). Use `distinctFrom` for placement IDs that need visibly different
shots. Review warnings for repeated compositions and byte-identical sources before approval.
Record recurring subjects in plan `subjects` with id, invariants and optional allowedChanges
(string arrays). Reference them with item `subjectIds`. Profiles stay local by default.
Use the workflow below for explicitly authorized subject text or image conditioning.

Use inset-left or inset-right for a landscape scene that needs space on both
sides. Their image frames are 3:2. Compare both ends of a process or route against
the original. In directed planning, loss beyond 12% costs extra on story pages
unless the author requested magnification. This preference leaves the hard crop
limits intact. Use contain to protect the entire original.

On illustrated pages and their native statement breaks, short copy can receive
larger type within the existing line budget. Stacked titles and explanations
move closer together when space permits. Review explicit line breaks, dense
captions and bilingual headings at presentation size. The text-only edition
retains its original typography.

Full-bleed pictures use cover fit. Choose hero-full or hero-right for a solid plate.
Use hero-fade for a left title and scene-fade for a right title. Check the editable
gradient and the lightest area behind the text. Use cutout-stage for a transparent
PNG crossing a native color block. Keep the main subject outside
the reported source-space quietZone. Verify all type on the rendered slide. For transparent
equipment use image-stat with contain and a verified transparent PNG. Check separation
from the native oval. For a cropped source add a placement field like the following after
inspection. Use the actual normalized SHA-256 from the candidate and preview the change
with diff. Each box uses left, top, width, height relative to the oriented original.

```json
{
  "crop": {
    "mode": "subject-safe",
    "contentHash": "<64 lowercase hex digits>",
    "focalPoint": [0.32, 0.48],
    "subjectBoxes": [{ "rect": [0.2, 0.1, 0.4, 0.7], "minRetention": 0.98 }],
    "protectedRegions": [[0.3, 0.1, 0.2, 0.15]]
  }
}
```

Omit crop for centered cover. For focal only, use mode `focal`, focalPoint and contentHash.
A protected box must fit completely. Change the layout, fit or source if a crop fails.
To show a detail, reuse one original in both paired-contrast placements. Keep the
first wide. On the second use cover and add `"zoom": 2.1` inside a measured crop
with a focal point on the detail. Zoom ranges from 1 to 8. Set a deliberate
`maxCropFraction` on that placement (for example 0.9 for a close-up) and check
the remaining effective PPI. Subject retention measures area after both axes
are rounded. Protect the detail you actually need inside the close-up.

An optional L1 `callout` on editorial-left requires a user or licensed task, a verified
normalized `point` pair, short `label`, verification `basis` and the matching `contentHash`.
Keep the point to the right of the label plate. Inspect the endpoint at full size.
Never use AI output as a source of part coordinates.

### Plan a photo essay

Before generating or importing, optionally compare a sequence using the same inputs
and trusted configuration as the intended run. Export to a fresh directory under
an existing parent. No run directory, provider submission or selection is needed.

```bash
node scripts/cli/images/plan.mjs --config images.json --plan plan.json --content content.json \
  --lock deck_lock.json --direction travel --export work/sequence --json
```

Choose `auto`, `images`, `travel`, `story`, `craft`, `product` or `documentary`. Include the same
`--assets` if the deck already uses a manifest. Read `sequence.json` in slide order.
Check the opening, pauses, comparisons and return. A beat or suggested shot is an
editorial cue. Specify the shot in the prompt or opt into guided placement vocabulary. Inspect the quiet
area and repeated or alternating layouts, especially across text-only pages.

The planner compares feasible single-picture layouts against the preceding four
pictured pages. It keeps explicit constraints and the joint solution for shared
tasks and multi-picture spreads. An unpinned imported picture needs measured boxes
for automatic title overlays. Mark transparent artwork with `background: "transparent"`
on the item. Recheck actual pixels, effective PPI and subject direction after import.

To adopt the proposal, pass the exported `plan.json` and `content.json` together
to the normal plan or run command with the original lock and configuration.
The plan fixes layout and fit per placement. The content copy fixes native
statement layouts and can set a genre palette. Documentary mode leaves an open
palette available for the later image review. Replan from the originals to compare
another direction. The export does not authorize generation or replace review.

### Choose one palette from the selected pictures

For an Editorial Photo essay built around photographs, try `plan --direction images --export`.
Keep both exported inputs. The proposal uses opening cues for layout rhythm and adds
`"paletteSource": "images"` to the plan. You can also add that field yourself before
preflight. The sequence palette is provisional. Leave `meta.photoPalette` at `auto`
to allow the opening topic as fallback. A named palette or an explicit `style.palette`
keeps the existing deck colours. The planner does not put provisional auto colours
in generation prompts in this mode.

After approval and selection, inspect the swatches, individual warnings and votes
before binding. Use the same trusted config throughout if applicable.

```bash
node scripts/cli/images/review.mjs --run-dir work/images --direction images --export work/colours --json
node scripts/cli/images/bind.mjs --run-dir work/images --out work/bound --json
```

The first command previews the current selections in `compare.html` and `palette.json`.
It never changes the palette policy. Finish selecting all tasks before relying on this
preview. Each distinct selected image hash gets one vote, including across shared
placements. The local 40 × 40 sample skips transparent pixels. Sparse, ambiguous
and unavailable samples abstain but count in the denominator. At least two distinct
images and a strict majority are required. Warm, cool, pink and neutral map to
`clay`, `azure`, `iris` and `graphite`. Otherwise the deck keeps its current palette.

With the plan field enabled, the first bind (including automatic binding) writes
`palette.json` and fixes one palette for the whole content copy, including native
pages and title plates. Scoped edits retain it. To reconsider the entire colour
scheme, start a fresh run. Always review the actual slide PNGs. Check differences
in colour family, brightness and chroma against the narrative. In Studio, explain
each flagged placement under `palette/<placementId>` and record a finding if it needs
repair. Sampling cannot establish lighting, identity or scene continuity.

## Style anchors and recurring subjects

Choose one illustrated page as the style anchor. Give it an ordinary generation task and
placement, then refer to its task ID from later generation tasks. A subject reference needs
at least one shared subject ID. A composition reference guides framing. Do not use photos,
logos, real identities or files from other runs as references. Only selected AI concept
pictures generated in this run may be passed to the configured API or authorized host.

Set the following policy on the **trusted provider entry** as `referencePolicy`, or at
the top of a host configuration as `hostPolicy`. Only declare roles and limits verified for
that endpoint, model or host. Keep the original external permission and count limits.
Strict API cost bounds must cover all input images as well as the output.

```json
{
  "allowReferenceUpload": true,
  "roles": ["style", "subject", "composition"],
  "maxReferences": 2,
  "allowSubjectText": true
}
```

For example, set plan `subjects` to
`[{"id":"boat","invariants":["Yellow twin hull"],"allowedChanges":["Viewpoint"]}]`.
Give the cover, detail and closing tasks `subjectIds: ["boat"]`. To generate the detail
from the cover, set its `references` to `[{"taskId":"cover","role":"style"}]`.
Merge these fields into the closing task.

```json
{
  "subjectIds": ["boat"],
  "useSubjectText": true,
  "references": [
    { "taskId": "cover", "role": "style" },
    { "taskId": "detail", "role": "subject", "required": false, "fallback": "Yellow twin hull" }
  ]
}
```

- `useSubjectText` includes the listed invariants and allowed changes in the prompt only
  with `allowSubjectText`. Supply them in the intended prompt language. Fallback text is
  part of the scene prompt. It must be safe to send. Never paste confidential details.
- `useSceneText` requires `allowSceneText` and a single shared scene for the task.
  It adds landmarks, relations and lighting. `useRevisionText` requires
  `allowRevisionText` and one placement with a typed revision. It adds directions
  for the edit type plus the required changes, protected details and permitted
  variations. Supply these lists in the prompt language. Neither option grants
  reference upload rights. The goal and reviewer observations stay local.
- References are required by default. Up to four are supported, subject to the configured
  limit. Required roles take priority. An optional reference must provide a fallback.
  Unsupported optional roles use that text and appear in `fallbackRoles`. A rejected anchor
  pauses consumers. It does not silently trigger fallback. Manual mode supports text fallback
  only. A continuity group alone never causes a submission.
- Inspect `submissionRange`, `deferred`, and the maximum estimate before authorizing generation.
  The range counts planned requests before retries, including possible dependent candidates.
  The ledger gates each attempt. While `waiting-reference`, a task has no final request hash.
  Only the active generation edges participate in scheduling. Independent tasks can proceed.
- Review each available batch. Compare the subject, style and requested action separately
  in `continuity` and give concrete observations. Use `review --export` for a local comparison
  with subject traits and page numbers. Each conditioned candidate shows the selected
  original beside its role. Check identity, palette and framing separately. Approve an anchor with
  `allowReference: true` only when the user permits reuse at that destination. Reject unsafe
  candidates. A selected anchor releases its consumers on the next `resolve` or Express run.
  For host handoff attach the exact files named by `references[].contentHash` from the run
  directory in order. Use the request hash from the current requests file for the receipt.
- For an anchor change inspect `diff` and its `cascade` list. If affected tasks are authorized,
  add `--cascade` to `resolve --change ... --only ...` or to an anchor candidate switch with
  `select`. The switch itself makes no submission. After reflow, switching anchors through
  `review --apply ... --auto-select` or `run --review ...` also needs `--cascade`. The latter
  can submit dependent requests immediately. Recheck status before resolving. Locked
  dependent tasks block the change. Only changed reference bytes invalidate the next level.
  A one-placement history restore cannot replace an active dependency chain. Use a reviewed
  anchor switch instead. Keep all candidate versions and use a new binding directory.
- For a shared subject edit, change only that profile in a plan copy. Run
  `diff --plan revised.json --scope subject --subject boat` and inspect `changed`, `review`,
  `cascade` and the budget. In `subjectImpact`, check one-based `directSlides`, other
  dependent tasks' `cascadeSlides` and `sharedSubjects` appearing with the edited subject.
  Check `impact` for each placement's action. A page can contain both kinds of placement.
  A waiting dependency can reuse its result if the same anchor bytes are reapproved.
  Use `resolve --change <hash> --only boat`, adding `--cascade`
  only when authorized. Local profile changes require fresh review of linked placements.
  Changes to compiled subject text can require new images. An outstanding host handoff
  counts as an affected dependency even before its image arrives.

Visual consistency remains a review decision. The workflow checks approval, identity of
reference bytes and placement evidence. It cannot detect visual drift on its own.

## Storyboard diagnostics and candidate framing

Use the local `storyboard` in plan/status output. Each placement lists feasible
`options` by increasing crop plus empty area, using the current content, locked
layouts, requested direction and geometry limits. Before import, `measured: false`
means the planner used requested dimensions or an estimated ratio. Confirm the actual
subject direction visually. Suggestions never change the plan, selection or budget.
Compare every slot to the previous illustrated page, even across text interludes.
Review repeated shots, viewpoints and compositions. Set `echoOf` only for planned
callbacks. Compare `previousInGroup` with the current subject, action, light and palette.

In `compare.html`, compare the original and each fitted window against the title and
caption. The window uses the measured crop and shows the reserved title area or gradient.
Check all placements of a shared candidate. Confirm native overlays and page balance
on the canonical slide before delivery.

### Scene review and art direction

For scenic pictures, request a clear view free of tour groups and foreground passersby.
Compare the rendered crops for crowded edges, bright clothing, blocked sight lines and
figures competing with the subject. Prefer an alternative view when the crop loses context.
Retain a small figure when it explains scale, or people central to the brief. Apply this
selection to imported images as well. Preserve the provenance of documentary photographs.

In Editorial Photo, compare candidates before selection or check a selected sequence.
Keep this work in the private run. A human or an authorized vision Agent marks the
originals. The CLI does not send them to a model. Use a fresh directory for each export.

```bash
node scripts/cli/images/review.mjs --run-dir work/images --direction auto --detect-subjects --export work/look --json
node scripts/cli/images/review.mjs --run-dir work/images --direction auto --scenes work/measured.json --export work/options --json
```

Between commands, inspect the original and fitted windows in `work/look/compare.html`.
Copy `scenes.json` to `work/measured.json`. Keep all rows, hashes and IDs. Fill in
the following fields for every candidate and placement. Coordinates are normalized
left, top, width and height in the oriented source. Include separate boxes for
small details that matter to the claim. Verify each edge, including outstretched
hands, handles and necessary labels. Treat optional pixel suggestions as hints.

```json
{
  "reviewer": "vision",
  "decision": "confirmed",
  "observation": "The operator and both hands must stay clear of the title.",
  "regions": [
    { "kind": "face", "label": "Operator", "rect": [0.12, 0.22, 0.14, 0.19] },
    { "kind": "hand", "label": "Hands on controls", "rect": [0.08, 0.52, 0.32, 0.18] }
  ],
  "varyLayout": true,
  "varyFit": true
}
```

- Reviewer is `human` or `vision`. Supply 1–32 regions of kind `subject`, `person`,
  `face`, `product`, `hand`, `part` or `text`. If uncertain, use `skip`, an empty
  array and both flags false. Explain the uncertainty and check manually.
- Allow layout and fit changes separately. Both default to false. A fixed content
  layout, composition, existing crop constraints, placement limits and locks still
  apply. Check callout labels and intentional echoes manually. Review every fitted
  variation against the real subject direction, especially for imported pictures.
- Use `auto` for opening topic cues or pick `documentary`, `product`, `story`,
  `travel` or `craft`. Compare the suggested palette with the approved one. The
  daylight and texture estimates use coarse opaque pixel samples up to eight
  million source pixels. Larger or unsupported images still get geometric checks.
  When a new palette is suggested for an unlocked deck, inspect the exported
  `palette-content.json`. To adopt it, preflight a new run with that content copy.
  This can affect generation prompts. The current run stays unchanged.
- Open the new `compare.html` and `direction.json`. The ranking considers existing
  windows across all placements of a candidate. Lower cost means better visual fit,
  with no monetary meaning. Unselected variants remain separate. Compare title plates
  on both sides or use a wide opening. Check the proposed scale, visual center,
  repeated shots, page tones and statement copy against the narrative.
- Only a single-candidate change verified for one placement, the same bytes, zero
  submissions and no cascade can emit a plan. Follow the [scoped edit steps](#recovery-and-scoped-changes)
  with that plan and placement ID. Apply one proposal at a time, then export a new
  form. Never chain sibling plans from an old snapshot. A skipped, blocked or
  unmeasured scene requires manual attention. Scene review grants no approval.
  Complete normal image review, selection and canonical slide review separately.

### Subject suggestions

Optionally start the measurement workflow with a local scan on a fresh export.

```bash
node scripts/cli/images/review.mjs --run-dir work/images --detect-subjects --export work/subjects --json
```

Inspect the dashed yellow box on the original in `compare.html` and compare each
fitted window. The method estimates visible alpha extent, foreground contrast
against a simple border or clusters of strong edges. Confidence describes the
pixel heuristic. It cannot identify a person, product or part. Clutter, shadows,
multiple subjects and thin details need particular care. Ambiguous inputs or
images above eight million pixels can return no box and a reason.

Copy `framing.json` to `work/boxes.json`. Leave `suggestion` intact. For each
entry under review set `reviewer` to `human` or `vision` and choose a `decision`.

- `accept` uses the proposed box. Leave `protectedRegions` empty.
- `adjust` supplies one or more corrected `protectedRegions`, including when the scan found nothing.
- `reject` skips the placement without a repair. Leave the boxes empty and `varyLayout` false.

Omit untouched entries. Continue with step 3 below. The preview recomputes the
suggestion against the original bytes. This step neither approves the picture nor
changes the deck.

### Measured framing repairs

Review warnings about repeated titles, closely spaced statement pages, recurring layout
pairs and wrapped Editorial Photo headings. Check phrase breaks on the rendered page.
An unmeasured crop above 15% of source area prompts inspection. This is advice, independent
of the placement's hard limits. Inspect smaller crops too when the subject touches an edge.

1. Export candidates and open `compare.html`. Copy `framing.json` to `work/boxes.json`.
2. For each target, keep its identifiers and hashes. Set `protectedRegions` to 1–32
   boxes measured by a human or vision reviewer on the oriented original. For example,
   `[[0.57, 0.24, 0.34, 0.59]]` gives left, top, width and height as fractions of the image.
   Include the handle, hands or other meaningful detail. Leave untargeted arrays empty.
3. Export to a fresh directory. Inspect `framing-report.json` and the current and proposed
   windows. Retention measures area inside the crop. Title plate overlap is checked
   separately. A green outline requires both checks to pass. Check other overlays visually.

```bash
node scripts/cli/images/review.mjs --run-dir work/images --export work/compare-01 --json
node scripts/cli/images/review.mjs --run-dir work/images --framing work/boxes.json --export work/compare-02 --json
```

Use the original configuration on every command. The report returns `keep` for an intact
subject. For a clipped subject in Editorial Photo it tries repositioning around the measured
group, preserving an explicit focal point and existing constraints. It can try `contain`
when no crop was pinned. To explore a different layout instead, set `varyLayout: true`
on a measured entry. This allows the placement layout and fit to vary within the content
layout, composition and capacity limits. Review the new direction, title and caption.
A locked image, multiple variants or an infeasible change can return `blocked`.

Each proposal is a separate plan relative to the original snapshot. Preview one at a time,
using the reported plan filename and placement ID. For example, with no pending Studio repair:

```bash
node scripts/cli/images/diff.mjs --run-dir work/images --plan work/compare-02/reframe-1.json --placement scene --json
node scripts/cli/images/resolve.mjs --run-dir work/images --change <preview-hash> --only scene --json
```

Confirm zero submissions and the intended scope before applying. With pending Studio
findings use [repair](#repair-one-failed-placement) with the proposal as `--revision`.
Recheck the placement, bind again and render. Refresh the form after changing the plan or
picture. The exporter does not detect objects, approve images or submit generation requests.

## Candidate comparison and selection

On a generation item set `candidateCount` to 1–4 (default 1). Use two on a key page only
when the user budget allows it. Variants start at `variant` (default 0) and increment by one.
Each distinct request consumes its own budget. API and host routes share identical requests
across tasks. Manual imports stay scoped to their task. For a measured crop, narrow the plan to its single matching variant
and use the normalized content hash. Shared generated pictures need a compatible facing
direction. Leave layouts open or split conflicting placements before generation.

Status has one row per candidate. Match a handoff by task ID **and** request hash. Match
review decisions by task ID and candidate ID. The version ID follows the request and bytes,
while candidate ID also covers placement geometry. The storyboard shows one picture per
logical task. Use a new private comparison directory for each review.

```bash
node scripts/cli/images/review.mjs --run-dir work/images --export work/compare-01 --json
node scripts/cli/images/review.mjs --run-dir work/images --apply reviewed.json --auto-select --json
node scripts/cli/images/select.mjs --run-dir work/images --task vessel --candidate <candidateId> --json
node scripts/cli/images/lock.mjs --run-dir work/images --task vessel --json
node scripts/cli/images/unlock.mjs --run-dir work/images --task vessel --json
```

Open `compare.html` locally and review all available variants independently. Record the
specific defect in observations for a rejection. Prefer another approved result before
asking for a redraw. Express and `--auto-select` select only a sole approval after the other
variants are rejected. With multiple approvals, explicitly select one. A blocked alternative
needs an explicit choice of an approved sibling. Resolve uncertain submissions first.
Selecting another approved result does not submit a request. Bind to a fresh output directory.
Lock pins the selected content hash for every placement in that task until explicitly unlocked.

## Recovery and scoped changes

All operations use `node scripts/cli/images/<command>.mjs --run-dir work/images --json`.
Use `plan` with the same inputs as run for offline preflight. `resolve` executes an existing plan.
`status` lists waiting tasks. `review --export <dir>` exports the current review template.
`review --apply <file>` accepts decisions. Add `--auto-select` for the sole approved candidate or
use `select --task <id> --candidate <candidateId>`. Finish with `bind --out <fresh-dir>`.

Retain the original inputs. To reorder slides or change copy after selection, use
`plan --resume --plan new.json --content revised.json --lock revised-lock.json --out work/bound/02`
in the same run. Keep stable keys and placements. This path requires unchanged requests,
recomputes the frames and returns the pictures for a fresh review without network access.

To change one scene, edit a copy of the plan. Run `diff --plan revised.json --scope placement
--placement scene`, review the changed placements and cost, then `resolve --change <change-hash>
--only scene`. For shared assets split off the changed placement into its own task first.
Keep the original task ID for the remaining placements. Their existing reviews can be narrowed
to unchanged placement hashes if the request, purpose and priority still match. If the split
only removes layout instructions from the compiled prompt, the retained image keeps its
original generation hash. It is never cached as a result of the shorter prompt.
For an intentional reroll use an unused variant outside the previous range. Recheck the new
result, bind to a new directory and retain prior evidence. Never replay a submission marked
`unknown-outcome` without reconciliation.

### Batch edits and history

Use one scope per `diff` or `restore`. Keep stable placement IDs and keep each input revision
in a separate file. On `resolve --change <hash> --only <id>`, the ID must match the preview.

| Scope and selector                                 | Allowed change                                                                              |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `--scope placement --placement scene`              | One use of a picture, splitting a shared task when necessary                                |
| `--scope asset --asset wind`                       | All placements of the logical task named wind. Equal bytes in other tasks stay independent. |
| `--scope continuity-group --continuity-group port` | Placements with this explicit group. Retain group membership.                               |
| `--scope subject --subject boat`                   | One existing subject profile and its linked uses                                            |

Read `impact` for each placement's slide, layout and proposed action. A framing change can reuse
the original generation and still require approval. Check `review`, `submissions` and the cost
range across **all** variants. `cascade` lists dependent tasks and `externalCascade` lists
affected placements outside the chosen scope. Only authorize `--cascade` after checking those
uses. Locked bytes must remain available. Re-preview after any plan, selection or lock change.

Use `status` to list fully selected snapshots. For instance, run
`restore --history <hash> --scope continuity-group --continuity-group port` with the same run
directory and configuration. Keep the original plan, content, lock, assets and image files.
Restore rechecks the inputs, generation identity, dependencies and current locks. It keeps current
copy, outside selections and spending. Revised copy or lock inputs require fresh image review.
Incompatible requests, changed scope membership and changes to unrelated placements block
restoration. Stay within one DeckKit and asset manifest. Bind into a fresh directory.

### Reuse across DeckKits

Start with a fully selected run. Prepare destination content, an unbound lock and a plan mapping
the existing task and placement IDs to supported slots. Keep the same generation intent, policy,
variants and references. Supply the destination `--assets` when applicable.

```bash
node scripts/cli/images/migrate.mjs --run-dir work/images --config config.json \
  --plan destination.json --content new-content.json --lock new-lock.json --json
```

Inspect the preview, including each selected picture's crop loss and effective PPI. The command
stops on an incompatible selection. Repeat with `--change <hash>` to checkpoint the selected
run and adopt the new inputs. Migration submits zero requests. Review again in dependency order,
select candidates and bind into a fresh directory before Create. Keep the original run inputs
if you later need to map the pictures back.

### Replace a picture in an existing PPTX

Use only for an explicitly requested picture replacement with a reviewed local PNG or JPEG.
Never automatically replace protected source pictures during refurbishment. Inspect first.

```bash
node scripts/cli/images/replace.mjs --source source.pptx --json
node scripts/cli/images/replace.mjs --source source.pptx --slide 1 --shape-id 2 \
  --file approved.png --source-kind user --license-risk none --reviewer human --observations "<actual review>" \
  --rights-basis "<verified permission>" --json
```

Use the inspected 1-based slide and shape ID. Check the name, bounds, crop, mask and other
listed uses of that media. `mediaReferenceCount` counts internal references across the package,
including repeated uses of one relationship. A layout or master may still use the picture even
when the preview lists no other direct pictures in `shared`.
Only unique direct embedded pictures are supported. Stop for grouped,
linked, inherited, placeholder or ambiguous pictures. Keep the source aspect ratio within 2%
and at least 150 effective PPI after the existing crop. Use `--reviewer vision` for an actual
vision review. Declare the actual source kind (`user`, `licensed` or `ai`) and proceed only after verifying no licensing risk. The preview binds the runtime, source, file, target and authorization.

Replacement requires an xdoc runtime whose full diff exposes `mediaSha256`, `mediaPartName`
and `mediaReferenceCount` for the embedded picture.

For a measured replacement, pass `--protection replacement-boxes.json` on preview and apply.
Use a JSON object with `contentHash` equal to the replacement preview's `approval.afterHash`
and `protectedRegions` in the same format as [framing repairs](#measured-framing-repairs).
A stale hash or a region clipped by the existing rectangular crop stops the swap.
Review masks, overlays and the requested action on the final slide. Reframe separately
if needed, since this command preserves geometry.

By default the original media stays in the package. To reclaim the replaced file, add
`--prune-unused-media` to **both** preview and execution. Review `mediaPruning.removed` and
`savedBytes` from the native dry run. Shared pictures stay in place. A plan that also removes
unrelated orphaned media blocks this single-picture edit. Omit the flag and preview again to
retain those files.

Use the same trusted `--config` as for Create to apply its `mediaBudget`. The preview binds
the budget and cleanup plan. `media.estimatedTotalBytes` assumes one new physical media part.
`savedBytes` counts uncompressed payload bytes. Check `media.after.totalBytes` and
`media.packageDeltaBytes` for the actual media total and signed PPTX size change.
The candidate must meet `maxImageBytes`, `maxTotalMediaBytes` and `maxPackageBytes` when
configured. A hard limit failure leaves `media-budget.json` in the run directory.

Repeat the second command with `--change <hash> --run-dir work/swap-01` using a fresh directory.
The [Edit Contract](../edit/edit-contract.md#picture-replacement) and native `set-image` produce
a candidate for review. Compare the canonical source and candidate PNGs, including all other
objects and the intended crop. Recheck any title, claim and caption against the new scene. Complete a bound Edit review and use `scripts/cli/edit/finalize.mjs`
with the returned contract, candidate and manifest plus `--review`, `--output` and `--report`.
The source stays intact. Original media can remain in the package even when no longer visible.
This operation cannot erase confidential material.

## Studio deck review and repair

Enable Studio **before planning** by adding these top-level fields to the trusted image
config. These example limits apply to one run. Keep the existing generation budget.
Omit `studio` for the ordinary Express flow. Media limits also work independently.

```json
{
  "studio": { "maxRepairs": 3, "maxCascadePlacements": 2 },
  "mediaBudget": {
    "warnImageBytes": 2097152,
    "warnTotalMediaBytes": 20971520,
    "warnPpi": 300,
    "maxImageBytes": 12582912,
    "maxTotalMediaBytes": null,
    "maxPackageBytes": null
  }
}
```

Use the same config and run directory throughout. Finish selection and binding, then run
Create with the bound inputs and `--image-binding` to generate a canonical candidate.
Keep each binding, Create run and comparison directory separate and private.

```bash
node scripts/cli/images/studio.mjs --config trusted.json --run-dir work/images --create-dir work/create-01 --export work/inspect-01 --json
node scripts/cli/images/studio.mjs --config trusted.json --run-dir work/images --create-dir work/create-01 --apply work/checked-01.json --json
```

Open `index.html` for the thumbnail sequence and click through to full-size pages and
originals. Inspect subject invariants and allowed changes, style, repeated framing,
page rhythm, title contrast and captions. Inspect native-only pages too. Check the
machine warnings and media sizes in `diagnostics.json`. Repetition may be intentional.
Only a human or vision reviewer can judge visual drift.

When a bound Create run fails with rendered contrast targets, Studio can still read that
candidate for diagnosis. The gallery shows each target and `diagnostics.json` retains its
source and region. Applying a review automatically adds page-level `legibility` repairs
from canonical evidence. A clean form cannot clear them. Inspect the marked area first.
Use the existing scoped page repair for revised slide data or fix the authoritative design
input. Bind and render a fresh candidate before delivery. After a contrast repair,
the image binding carries the original audit mode into the next Create run.
A measurement gap alone is
insufficient reason to regenerate a picture.

For a specific requested change, enable Studio and add `revisionGoal` to the placement,
for example `"Show the blue chairs from the side with a wheelchair bay visible"`.
This is a local review requirement. Put generation instructions in the prompt separately.
For each exported `revisions` entry preserve the goal and ID, describe what is visible in
`observation`, and set `matches` to true or false. A negative answer requires repair.
A byte change alone cannot establish a match.

For a scoped revision of a selected image, also put `revisionChecks` on the placement
in the **revised** plan. Use the current selected task's `contentHash` from the run
report as `beforeHash`. Keep the same placement ID. For example, replace the placeholder
with the actual 64-character digest before running `diff` or previewing a repair.

```json
{
  "revisionGoal": "Show the same control room from the corridor",
  "revisionChecks": {
    "beforeHash": "<selected contentHash>",
    "change": ["Doorway frames a distant view of the room"],
    "preserve": ["Four racks on the back wall", "Three chairs in a straight row"]
  }
}
```

Keep the prior blob in the run directory. Studio pairs it with the current original
and rendered page in the `revision` comparison. Check each requested change and each
preserved detail separately, then judge the overall goal. A frontal row of seats
still fails a side-view request even if the new wheelchair bay is visible. Mark
unclear evidence `uncertain`. A positive overall answer cannot override a failed
detail. Preserve these checks when repairing a failed result.

Copy `deck-review.json` to `work/checked-01.json`. Set `reviewer` to `human` or `vision`,
write an `overview` and supply concrete observations for all five page checks.
Also fill every `meaning/<placementId>` check. Identify what is visible and how
it supports the title, body claim and caption. A sea view cannot illustrate a cockpit
detail. After a swap or copy edit, inspect the new pixels and wording together.
Re-export older Studio forms and repeat the review before finalization.
Explain any inapplicable check. Preserve evidence, order and PNG hashes. Add findings
to the corresponding page, for example

```json
{
  "placementId": "closing",
  "code": "subject",
  "severity": "high",
  "observation": "The closing shot shows one hull. The approved vessel has two.",
  "disposition": "repair"
}
```

Use `meaning`, `subject`, `style`, `composition`, `rhythm`, `legibility`, `crop`, `quality` or `media`.
High and medium findings require repair. Only low findings may use `accept` with an
explanation. Omit the placement for page-level problems that require native editing.
For those, use `repair --slide 2 --revised-content shorter.json` with a copy of the
original unbound content. Change only that slide's `data`, preserving every picture
request and placement. Use one-based slide numbers. Changes outside that scope
require replanning.
Inspect `needs-repair` diagnostics and suggestions. Studio rechecks the exact PPTX,
binding and all rendered pages. A completed Studio review still requires the ordinary
Create visual review and finalization. A pending repair cannot be cleared by submitting
an empty review, reflowing the plan or selecting another image directly.

### Cross-page continuity

Studio adds a local `continuity` list when the bound deck has comparisons. Use the
numbered entries in `index.html`. Inspect each original above its rendered slide.
Open the pictures at full size to distinguish a missing detail from a clipped one.

- For each repeated subject compare the current appearance with the first and most
  recent preceding slide. Check each invariant even across long gaps. For example,
  a tool can rotate while its handle and switch must stay on the correct sides.
  Use `allowedChanges` to explain intentional variation. Review co-stars separately.
- For each recurring group compare palette, lighting and visual treatment. Explain
  deliberate changes. A group alone does not identify a character or a generation input.
- For a recurring location add a plan-level `scenes` array, for example
  `[{"id":"lab","landmarks":["Ring light"],"relations":["Bench below the ring"],"lighting":["Cool overhead light"],"allowedChanges":["Camera distance"]}]`.
  Use the same `continuityGroup` value (`lab`) on at least two slides. Compare fixed
  landmarks, spatial relations and lighting with the first and preceding views.
  Each list accepts up to twelve distinct observations. Both `lighting` and
  `allowedChanges` are optional. Scene and revision checks stay local by default.
- For each actual reference compare the selected original by role. Check shared
  subjects, style or composition as indicated. The first placement shows the source
  in context. An optional text fallback has no picture edge.

Keep all link fields and ordering. For each `checks[]` entry preserve `trait`, write
a concrete `observation` and set `result` to one of the following values.

| Result      | Meaning and action                                                                 |
| ----------- | ---------------------------------------------------------------------------------- |
| `match`     | The trait holds. Describe the evidence and any intentional variation.              |
| `drift`     | The original departs from the required trait. Compare approved alternatives first. |
| `obscured`  | The detail exists but the slide hides it. Try a different crop or layout.          |
| `uncertain` | The available view cannot establish continuity. Obtain a clearer view.             |

All except `match` request repair of the current placement. If the source itself
needs correction, also file a finding on its own slide. Preserve existing profiles,
group and active anchors during a scoped repair. Bind, render and review again.
Old Studio forms with missing comparisons require a fresh export. For pending repairs
on the same evidence, complete the added comparisons without changing previous answers.
Express without Studio keeps its existing review flow.

### Plan a semantic revision

Enable Studio and select the original first. Keep using the same trusted configuration.
Export to fresh private directories. These two commands preview the edit without
submitting a request or changing the selection.

```bash
node scripts/cli/images/revise.mjs --run-dir work/images --placement hall --export work/before --json
node scripts/cli/images/revise.mjs --run-dir work/images --placement hall --intent work/intent.json --export work/proposed --json
```

1. Inspect `before/advice.json`. Compare the current original with the related slides in
   `context`. Check each person separately, including people who appear together only
   later. Check the scene against both the establishing shot and the most recent view.
   Inspect full originals for uncertainty. Try reframing for obscured details and
   compare approved alternatives before spending another request.
2. Copy `before/intent.json` to `work/intent.json`. Keep its `schemaVersion`, `baseline`
   and `placementId`. Refresh it if the run changes. For example, fill in these fields
   for a generated picture.

   ```json
   {
     "kind": "viewpoint",
     "goal": "Show the same waiting room from the side",
     "change": ["Chair side profiles", "Visible wheelchair bay"],
     "preserve": ["Blue seats", "Pale wood partitions"],
     "allowedChanges": ["Camera distance"],
     "prompt": "View along the row from its end. Blue chairs in profile beside a wheelchair bay. Pale wood partitions behind them."
   }
   ```

3. Choose `viewpoint`, `action`, `lighting`, `detail` or `composition`. Specify at
   least one observable change and one detail to preserve. Use an empty array if
   no other variation is allowed. Check for semantic conflicts yourself. The tool
   detects repeated normalized phrases. For generation, provide a new approved
   prompt in the target language. Previous translations are discarded. With
   guidance, optional `shot` and `viewpoint` adjust the camera. For local replacements
   omit the prompt and generation options.
4. Inspect `proposed/prompts.json` and the impact in `proposed/advice.json`.
   For an exact edit, set `"referenceStrategy": "prefer"` on the intent. Inspect
   `referencePlan` in the advice. The first choice is the selected original from
   this run. It needs a completed selection across the run, a generation receipt,
   a compatible role, a free slot and explicit approval. When Studio and reference
   uploads are enabled, eligible generated originals have an optional
   `allowReference` field at review time. Leave it false for display only.
   If the original cannot be used, `prefer` tries one authorized related subject
   or composition anchor, then retains existing inputs or falls back to text.
   Choose `require` to stop unless the original itself is available. The default
   `suggest` adds no input. Local replacements still require a local file.

   For swaps, inspect the stationary object separately. Compare its base and top
   against a fixed edge on the oblique original. Correct left-to-right order can
   still hide drift. On a retry, describe only the two editable regions and give
   measured landmarks in the approved prompt when permitted. Verify the result
   visually. A prompt cannot guarantee pixel-level protection.

   The original uses a subject role for a declared subject when supported.
   A composition role can guide action or lighting changes. For other edits it
   requires authorized revision text. Check that the preview requests the intended
   framing. The plan pins the original by history and image hash. It follows live
   references in the request and stays fixed through repair. Keep the history and
   image files intact. Compare the original in `review --export` before approval.

   For manual control, omit the strategy and copy eligible `{ "role": "subject", "taskId": "cover" }`
   entries from the typed suggestions into an optional `references` array and preview
   again. Only previously authorized generated anchors qualify. Changing viewpoint
   or composition excludes new composition references. Lighting edits exclude new
   style references. Suggestions favor shared subjects and use each original once.
   Check existing references for conflicts. They remain in force. With authorized
   revision text, a lighting edit overrides the global lighting cue and a style
   reference keeps its medium and palette. A camera or composition edit keeps the
   spatial relationships in a composition reference while changing the framing.
   Scene invariants still apply. Only list lighting that must stay fixed in a scene.

5. Review `proposed/plan.json`. A shared image splits at the target. Remeasure
   protected regions on the replacement. Handle callouts in a separate measured plan.
   Run [a scoped diff](#recovery-and-scoped-changes) with the proposed plan and
   resolve its change hash. For pending findings use `repair --revision` instead.
   The original goal and checks stay fixed during repair. Rebind, run Create and
   inspect the new Studio comparisons. Verify every required change and protected
   trait against the previous original even on the first appearance. A new file
   hash alone cannot prove that an edit succeeded.

### Local edits on a fixed canvas

For an `action` or `detail` revision, keep the shot and viewpoint. Inspect the selected
original at full resolution and copy its oriented `sourcePixels` from `advice.json`.
Add this optional field to the intent alongside the semantic change and preservation
checks. In this example the two end objects may change and the middle vase must stay put.

```json
{
  "localEdit": {
    "width": 1536,
    "height": 1024,
    "editable": [
      [125, 530, 251, 250],
      [565, 536, 315, 366]
    ],
    "targets": ["red toy sailboat", "yellow rubber duck"],
    "protected": [[398, 718, 115, 65]],
    "tolerancePx": 8
  }
}
```

- Rectangles use integer `[x,y,width,height]` in the original, measured right and down
  from the top left. Right and bottom edges are exclusive. Provide 1–8 rectangles of
  each kind. Keep them in bounds and disjoint. Include both the old and new footprints
  and any intentional shadow changes. Each editable box must show a visible change.
  Optional `targets` name the intended result in each editable box in the same order.
- Mark a distinctive fixed detail at least 16×16 px in each protected box. Use an opaque
  original up to 8 million pixels. The replacement needs the same canvas. For API
  generation, include that exact size in the configured provider sizes. Set the
  maximum Euclidean displacement from 0 through 32 px. Flat or repetitive anchors can
  be impossible to track. Choose better landmarks before submitting.
- The checks run locally by default. To send coordinates and targets in a prompt, request
  `referenceStrategy: "require"` and `useRevisionText: true` with the permissions above.
  Check the preview for the original as the last reference. The provider receives
  instructions in text. Keep private details out of the free-form prompt.
- Inspect `review --export` before selection. In Studio compare cyan edit boxes, gold
  anchors and dashed red displacement estimates. Purple marks the worst outside tile
  when the changed pixel count triggers repair. Read `localEditReport` in the binding
  or Studio diagnostics. Signed offsets are in pixels. The detector compares translated
  patches within ±64 px per axis and screens the whole exterior and local tiles for
  large color changes. Noise, shadows, scaling and occlusion can affect the result.
  Verify each region and the semantic result visually even when the report is `stable`.
- Studio blocks `drift` and `uncertain`, including unconfirmed target changes. Inspect
  `advice.json` for `issues` and `localEditBaseline`. Use the retry template with the same original, boxes and tolerance.
  Reconfirm text sharing if needed. Run the normal repair, bind and Create cycle.

### Repair one failed placement

Preview an approved alternative first (optionally specify `--candidate <id>`).
For another crop, fit or layout, supply a plan copy with only that placement changed via
`--revision`. Legal framing changes reuse the bytes and require placement review.
If a picture is shared, split only the failing placement in the revision. If existing
options cannot solve the problem, submit a scoped revised prompt. Include `--reason`
when bypassing approved alternatives. Check the submission range, cost upper bound
(null means unknown), remaining budgets, changed fingerprints and downstream placements.

```bash
node scripts/cli/images/repair.mjs --config trusted.json --run-dir work/images --placement closing --json
node scripts/cli/images/repair.mjs --config trusted.json --run-dir work/images --placement closing --change <preview-hash> --json
```

Repeat the preview options exactly. Add `--cascade` only with permission for the listed
dependencies. The change consumes one repair and stages work locally. Locked pictures
and exceeded limits block changes. The estimate includes deferred candidates before
retries. Each actual submission and retry still uses the shared request and cost ledger.
For planned work run `resolve` explicitly. Review pending placements, select, bind in a
fresh directory, rebuild and export Studio again to compare before and after. Retain the
previous Create directory for the comparison. Review the **entire** new candidate.
Use `status` for repair history. Scoped `restore` retains spent budgets. It is available
outside a pending deck repair. Rebuilding after a restore
also requires a fresh deck review.

### Media accounting

Plan and status report selected local bytes, estimated raw RGBA bytes for pending API
pictures and unknown counts for unsized handoffs. Final package sizes come from
`image-readback.json`. Each embedded media part counts once at uncompressed size,
including duplicate files with equal bytes. Shared references add no extra parts.
The package limit uses actual PPTX bytes. Warnings default to 2 MiB per part, 20 MiB
total and 300 PPI across all tracked uses of a picture. Hard limits are opt-in and
block finalization. Prefer smaller approved originals and reuse. Never downsample,
spend or lower the required PPI automatically.

## Adapter verification

Local checks on 2026-12-19 used xdoc 0.50.0 (c28b9db8). The host did not disclose a model
version. The HTTP tests used a local server and a mock model. No API model is certified.

| Route                                           | Evidence                                                  | Limit                                                                     |
| ----------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------- |
| Manual and host                                 | Local receipts and real host PNGs, including transparency | Host tool invocation, rights and review remain the Agent's responsibility |
| OpenAI Images and explicit compatible endpoints | Loopback generation and multipart edit tests              | Ordered image inputs, one base64 image, no remote download                |
| Gemini Interactions                             | Loopback generation and inline reference tests            | Ordered inline inputs, one inline image from model output                 |
| Seedream via Volcengine Ark                     | Loopback inline, reference and download tests             | One image, ordered data URI inputs, explicit download origins             |

API modes are experimental. Do not automatically select them. For a user-authorized test set
`mode: api`, `allowExternal: true`, explicit count budgets, `provider` alias and a matching
`providers` entry. Configure `type` as `openai-images`, `gemini` or `seedream`, a tested model,
`apiKeyEnv`, and `sizes` with actual pixel width and height. For Gemini include nominal
`ratio` and `tier` in every size. Use a trusted HTTPS baseUrl without credentials or query.
Local tests may use loopback HTTP. Request JPEG only on supported opaque routes.
Enable `transparent` only for a verified PNG-capable model. API results still require review.
Strict `maxCostUSD` requires a verified `maxMicrosPerRequest` bound, including all charges.
Each attempt reserves that bound conservatively. It is not a billing statement.
Host usage is unknown and strict cost mode is unavailable. Keep raw credentials out of all files.

`doctor --init` creates a manual template with three inactive entries. Fill in only the chosen
entry. The default key variables are `OPENAI_API_KEY`, `GEMINI_API_KEY` and `ARK_API_KEY`.
`doctor` checks local configuration. A simulation date describes the adapter tests. A
configured route or a successful request does not certify a model. In `auto` mode,
`allowedModes` is ordered. API selection requires a matching maintainer verification record
for the endpoint, model, protocol revision and capabilities. There are currently none.
Host handoff requires external permission, count budgets and no strict monetary cap.
The fallback is manual.

For Seedream, set `model` to the authorized model or endpoint ID. Inline base64 is the default.
Use `fixedJpeg: true` for older JPEG-only routes that omit output format and background.
Only enable reference uploads for a supported model and authorized roles. To request URL
delivery, list exact trusted HTTPS origins in `downloadOrigins` without paths or trailing
slashes. The download shares the 180-second request timeout and is limited to 16 MiB.
It sends no API authorization and follows no redirects. Signed links are not saved.
After a failed download, reconcile the recorded request with the service before resubmitting.

Contracts: [configuration](../../assets/schemas/image-config.schema.json),
[plan](../../assets/schemas/image-plan.schema.json), [state](../../assets/schemas/image-state.schema.json),
[review](../../assets/schemas/image-review.schema.json), [binding](../../assets/schemas/image-binding.schema.json).
