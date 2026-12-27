# Narrative Quality

Use this file for customer, investor, board, roadshow, strategy, product, market,
or other formal create workflows where the deck must persuade rather than merely
format content. For tiny internal drafts, apply only the short checklist at the
end unless the user asks for polish.

This layer does not replace DeckKit, `content.json`, xdoc patching, dry-run, or
vision-check. It defines what the deck is trying to prove before DeckKit renders
it, then checks whether the rendered deck still proves it.

The separate [design floor](design-quality.md) applies to every Create, including short Express
decks. Narrative scores do not prove visual craft. Record actual observations, and do not copy the
example's all-4 scores into a report merely because machine gates passed.

## When It Is Required

Read and apply this file when any of these are true:

- The audience is external, executive, investor, customer, board, or sales.
- The deck is a roadshow, pitch, strategy narrative, product/platform story, or
  reference-quality deliverable.
- The deck has 6+ slides and the prompt expects more than a raw outline.
- A reference deck is supplied as a quality bar.
- The user asks for polish, high-end output, Studio mode, or precise narrative.

For Express drafts under 6 slides, do not add extra ceremony. Still avoid topic
titles and obvious card-grid repetition.

## Deck Profile

Choose one `deckProfile.primary` in `deck_lock.json`. Add `secondaryGates` only
when they materially affect proof requirements.

Common profiles:

| profile                | Use when                                         | Required proof bias                                          |
| ---------------------- | ------------------------------------------------ | ------------------------------------------------------------ |
| `finance-ir`           | earnings, board, operating, investor metrics     | exact numbers, units, footnotes, bridges, tables             |
| `product-platform`     | SaaS, infra, workflow, developer, AI platform    | platform map, workflow, adoption/efficiency/business linkage |
| `gtm-growth`           | growth, marketing, sales, subscription, consumer | growth loop, segment/cohort proof, monetization bridge       |
| `engineering-platform` | technical architecture, security, data, AI infra | concrete system diagram, technical labels, metric linkage    |
| `strategy-leadership`  | market strategy, transformation, investor day    | thesis arc, market frame, strategic bets, roadmap            |
| `consumer-retail`      | brand, campaign, lifestyle, visual/product-led   | real assets/provenance, editorial hierarchy, image quality   |
| `appendix-heavy`       | dense tables, source packs, disclosures          | readable density, index markers, table grammar               |

If no profile fits, write `general-business` and keep the quality gates below.

## Claim Spine

For formal create workflows, every non-appendix slide in `deck_lock.slides[]`
should carry:

```json
{
  "title": "Product overview",
  "claimTitle": "A single PPTX engine now powers browser preview, PDF export, and AI-native workflows.",
  "purpose": "Show that the product is a system, not isolated features.",
  "proofObject": {
    "kind": "platform-map",
    "proves": "Shared parser/render core supports multiple commercial surfaces"
  },
  "source": "user brief / source_brief.md",
  "omissionNotes": ["No revenue or customer count provided; do not invent."],
  "rhythm": "anchor",
  "layoutIntent": "platform-map",
  "visualDensity": "medium"
}
```

Rules:

- `claimTitle` is the internal conclusion the slide must prove, not necessarily
  the exact on-slide title. Avoid topic-only claim titles such as
  `Product Overview`, `Market`, `Roadmap`, or `Competitors` unless the deck is
  intentionally a raw appendix.
- Display `title` and `subtitle` should be short, scannable, and compatible with
  the selected DeckKit slot. If the full claim is too long, keep it in
  `claimTitle` and split evidence or qualifiers into subtitle, callout, body, or
  `proofObject`. Do not make the page title long merely to sound conclusive.
- Display `title` and `subtitle` should not end with a period. Use `?` or `!`
  only when the page is intentionally framed as a question or emphatic call.
- User-specified outline titles/subtitles have priority over this style rule.
  Preserve them as display text, mark the source in `deck_lock`, and use
  `claimTitle` separately for the fuller conclusion.
- `proofObject.kind` should be concrete: `timeline`, `platform-map`,
  `workflow`, `comparison-table`, `customer-map`, `roadmap`, `metric-rail`,
  `bar-chart`, `matrix`, `source-table`, etc.
- Do not invent metrics, customers, competitors, market size, quotes, or source
  dates to make a slide feel stronger. Put missing facts in `omissionNotes` or
  `deck_lock.assumptions[]`.
- If a slide only has bullets, either convert it into a proof object or mark it
  as `appendix` / `transition` with a reason.

## Contact Sheet Plan

`deck_lock.slides[].rhythm` uses `anchor`, `dense`, `breathing` or `appendix` to describe viewing
rhythm. Catalog groups such as `evidence`, `judgment` and `process` describe page responsibilities;
they are not valid lock rhythm values. Put the responsibility in `proofObject` / `layoutIntent`.

Before writing `content.json`, create either `contact_sheet_plan.json` or embed
equivalent fields in `deck_lock.slides[]`:

```json
{
  "index": 3,
  "rhythm": "anchor",
  "layoutIntent": "platform-map",
  "visualDensity": "medium",
  "macroLayout": "platform-map",
  "density": "medium",
  "proofObject": "shared-engine-flow"
}
```

Gates:

- No 3 consecutive slides should share the same `layoutIntent` / `macroLayout`.
- In a 10-slide formal deck, no more than 2 slides should be plain card grids.
- A repeated DeckKit slide type must vary rhythm, accent, density, title shape,
  or proof object.
- A slide can be visually sparse only when the claim is strong enough to carry
  the space.
- Boxes, arrows, badges, and icon marks must encode hierarchy, grouping,
  direction, or data. Remove decoration that only fills space.

## DeckKit Integration

Keep the DeckKit-first path. Do not hand-author a large coordinate patch just to
make one slide look bespoke.

Use the selected DeckKit's slots to express the claim spine:

- Derive the strongest title/headline slot from `claimTitle` only when it fits
  the layout; otherwise use a shorter display title/subtitle and keep the full
  claim in `deck_lock`.
- Map `proofObject` to a DeckKit-supported visual field such as chart data,
  table rows, stages, timeline items, map nodes, or comparison columns.
- Keep `purpose`, `source`, `omissionNotes`, `rhythm`, `layoutIntent`,
  `visualDensity`, and `macroLayout` in `deck_lock.json` even when the DeckKit
  schema does not expose those fields.
- If no production/default DeckKit can express the required proof object, extend
  a DeckKit instead of hiding the proof in generic bullets.

## Comeback Review

After `vision-check` and PNG/contact-sheet review, create
`narrative_quality_review.json` for formal decks:

```json
{
  "schemaVersion": "pptx-nova-narrative-review/v1",
  "deckProfile": "product-platform",
  "profileGate": "pass",
  "scores": {
    "story": 4,
    "specificity": 4,
    "rhythm": 4,
    "proof": 4,
    "typography": 4,
    "restraint": 4,
    "coherence": 4,
    "precision": 4
  },
  "weakestSlides": [5],
  "acceptedTradeoffs": ["No customer logos provided; used text categories only."]
}
```

Use 0-5 scoring. A formal deck should have no score below 4 before delivery.
If the score is lower, fix the weakest 1-3 slides first. Prefer rebuilding a
weak slide with a better proof object over cosmetic nudges.

Score definitions:

- `story`: sequence has a clear arc and each slide advances it.
- `specificity`: the slide would fail a generic noun-swap test.
- `rhythm`: contact sheet has distinct macro-layouts and density changes.
- `proof`: each claim has a visible proof object strong enough to carry it.
- `typography`: hierarchy is intentional and readable.
- `restraint`: no filler boxes, decorative arrows, or low-value badges.
- `coherence`: the deck feels like one authored system.
- `precision`: numbers, sources, and omissions are explicit.

## Blocking Anti-Patterns

Fix these in formal decks before delivery:

- Claim title is only a topic label.
- Proof object is too thin to support the claim.
- Product/platform slide is just feature cards without workflow, adoption,
  efficiency, or monetization logic.
- Chart has a legend when direct labels would be clearer.
- Connector or arrow floats, crosses unrelated content, or is decorative.
- Equal-role boxes differ in padding, height, or hierarchy without meaning.
- A repeated KPI rail omits value, label, or context on any item.
- Contact sheet reads like a template pack after replacing the product name.
- Body copy exists mainly to fill whitespace.
- Third-party logos, screenshots, app icons, or brand marks lack provenance.

## Express Checklist

For quick drafts, keep this tiny:

- Titles should make claims where possible.
- Avoid 3 repeated layouts in a row.
- Do not invent facts.
- Contact sheet must not show obvious clutter, weak contrast, or generic card
  grids dominating the deck.

## Decision story

Use this optional Create route for a short operations decision with supplied measures, a single
ordered process with feedback and specific action owners. Choose it when Clear Impact suits the
brief. Follow the ordinary narrative workflow for branching networks, unsupported evidence types,
a different visual direction or a fixed user outline. For a missing source, measure or owner,
ask for the missing fact or choose a less specific narrative. Keep a simulated example labelled.

Start from the [structured brief](../../assets/examples/create/decision-story.json). Read the
source first. State the decision, one reason, its limits and the audience. Turn an observed
difference into a question for the process page. Identify where a handoff happens and how
exceptions return. Use a second measure when needed to challenge the proposal. End with who
should do what, by when and what a delay changes. Read the opening findings on their own,
then read every bridge against the previous conclusion. Remove repetition and unsupported
causal language before generating slides.

From the skill root, choose a fresh directory under an existing parent.

```sh
node scripts/cli/create/story.mjs assets/examples/create/decision-story.json pilot
node scripts/cli/create/run.mjs --deckkit clear-impact --content pilot/content.json \
  --lock pilot/deck_lock.json --run-dir pilot --output pilot/output.pptx --json
```

The example is a static review handout so operators can compare the complete route with the
chart. For a live presentation prepare choreography per [presentation expression](presentation-expression.md)
and pass it to the runner. Continue with [candidate review and finalization](create-runner.md#delivery-boundary).

- The brief uses the keys in the example. Only `check` is optional. One source statement appears
  throughout. Use separate workflows for unrelated datasets. Supply 2–6 ordered, distinct categories
  and 2–3 explanatory notes per series. Both native column charts use the same categories in the
  same order. Use the same measurement basis within a series. Set `direction` to `increase`,
  `decrease` or `flat` for last versus first. This check does not establish a monotonic trend.
- Write `{{baseline.first}}` or `{{baseline.last}}` in prose to reuse a value and unit.
  The equivalent `check` references are available on the opening, check and decision pages
  when the second series exists. Use literal units, series names and category labels.
  The opening and route reuse the baseline endpoints. Recheck literal numbers and interpretations
  yourself after a revision.
- Provide 3–4 unique steps and a path visiting each once. The path determines reading order.
  Each of 1–3 decisions names a step ID. Its visible request includes that step's title.
  The route uses native triangle arrows attached to consecutive step titles or vertical
  step numbers. The feedback curve is a separate editable path. Recheck it after layout edits.
- The opening connects each section label to its claim on the same slide. The lock maps
  each arrow to a zero-based destination slide, section and title in
  `decisionStory.visual.handoffs`. Create checks both copies, the route text, connector
  endpoints and arrowheads in the exported PPTX. These are reading cues without hyperlinks.
  New stories need [native arrow support](../runtime/schema-discovery.md#native-connector-arrows).
  Existing static locks still replay. Regenerate from the brief to adopt bound arrows.
- The planner writes content, outline and a lock containing the brief. The lock records each
  preceding page, claim, proof, bridge, rhythm and shared type and position roles. The standard
  lock check regenerates the whole static patch and permits the standard choreography suffix.
  Edit the brief and regenerate in a fresh directory when the story changes. Recheck source
  accuracy, visual rhythm, actual PNG text and arrows. A successful replay checks agreement
  with the supplied brief and cannot establish real-world truth or PowerPoint rendering parity.

## Long-form evidence review

Use this optional [worked example](../../assets/examples/create/README.md#long-form-review)
for a freeform 16:9 review comparing two alternatives on a higher-is-better rate.
Keep the normal DeckKit workflow for kit content. For other freeform decks,
`check-lock.mjs` also flags loose arrows and multi-series charts with uncertain
axis or legend sizes. Review warnings against rendered pages.

1. Read the supplied material and write the actual decision question. Keep it identical
   in the lock objective, `reviewPlan.question` and a standalone opening text frame.
   Choose `reviewPlan.kind` and matching `flow.kind` from the requested proof.
   An evaluation of a support agent needs a replay and an independent check against
   the system of record. A diagram of how the agent issues refunds answers a different question.
2. Map distinct claims to three or more pages including the flow page. Each citation has a
   one-based `page`, a unique Markdown ATX `heading` (omit the hashes), a verbatim `anchor`
   from its body before the next heading and a `claim` from one text frame on that page.
   Use at least six non-whitespace characters for each excerpt and claim. Fenced code is
   skipped. Set `minimumSections` to the requested coverage, with a floor and default of three.
   Check that each passage supports the claim in context. Identify simulated data, proposals
   and hypothetical failures explicitly. Matching excerpts cannot establish entailment.
3. Write four short steps with distinct titles, an action and an observable output.
   Use these ordered roles and show the exception trigger and response in order in a single
   text frame. Explain what could be lost at a handoff and who corrects it.

   | Kind         | Step roles                           |
   | ------------ | ------------------------------------ |
   | evaluation   | sample → replay → verify → decide    |
   | coordination | split → dispatch → verify → merge    |
   | operations   | receive → execute → verify → deliver |
   | causal       | cause → mechanism → effect → impact  |

   Ordinary flows use solid triangle arrows. Choose `causal` only for an explicit hypothesis.
   Include uncertainty in `flow.hypothesis`, repeat it verbatim in one visible text frame and
   use it as the cited claim on that page. Explain the dashed arrows in the page copy.
   Each arrow is a proposed dependency. Verify the mechanism and alternatives with the author.
   Matching a source passage and drawing a chain cannot prove causation.

4. Supply two to four short categories, baseline then candidate values and a common
   threshold, all integer percentages from 0 to 100. The minimum candidate value determines
   approval at or above the threshold. Place `{{decision}}` alone and `{{minimum}}` in copy
   on both the opening and closing pages. Show the metric and `{{threshold}}` on the chart
   page. Use zero-based `{{baseline.0}}` and `{{candidate.0}}` for repeated values.
   Percent signs are included. Recheck literal figures, interpretations and actions after edits.
5. Use named shapes with plain `set-text-frame` text on a flat Create patch. Reserve the
   `review.` prefix. On separate chart and flow pages keep empty exhibit rectangles
   (x, y, width, height in inches) of (0.68, 2.40, 7.40, 4.06) and (0.62, flow.y, 12.06, 2.40).
   Give other added objects on those pages explicit inch bounds. Match the optional
   `palette` to the lock using dark ink, distinct accent and secondary series, light tint
   and a visible line. Check label fit and contrast on the actual background.

Recompose from the original inputs in a fresh directory for each revision. The lock check
detects plan and patch drift. Run `evidence.mjs verify` with the original Markdown and base
patch to check source identity, text, embedded data, chart defaults and both endpoints of
each numbered connection in the exported file. New locks also check line style, direction
and attachment geometry. Old plain connectors count as zero native arrows. Recompose to
upgrade, then dry-run and verify against the exact executable.
Review the full deck and follow the normal delivery gates.

## Quarterly request story

Use this opt-in path for a six-slide Chinese Cartesian review of quarterly traffic,
success rate and **estimated** failures. It supports one year, all requests per quarter,
static reading and native charts. Use the ordinary Create workflow for other measures,
denominators, decks with external assets, or custom page structures.

Prepare a separate source file such as `requests.json`. Replace the synthetic values,
opening question, source pointers and label with verified inputs. The pointers identify
observations for review. The runner does not fetch them. Each row may override `source`.
Keep both periods identical, supply ratios between 0 and 1, and declare the input decimal
precision. Each key must occur exactly once per series. Row order may differ.

```json
{
  "sourceLabel": "合成数据",
  "keys": ["Q1", "Q2", "Q3", "Q4"],
  "requests": {
    "source": "example#/volume",
    "period": "FY2025",
    "population": "all requests in each quarter",
    "unit": "thousand_requests",
    "decimals": 0,
    "rows": [
      { "key": "Q1", "value": 100 },
      { "key": "Q2", "value": 110 },
      { "key": "Q3", "value": 125 },
      { "key": "Q4", "value": 150 }
    ]
  },
  "success": {
    "source": "example#/success",
    "period": "FY2025",
    "population": "all requests in each quarter",
    "unit": "ratio",
    "decimals": 3,
    "rows": [
      { "key": "Q1", "value": 0.96 },
      { "key": "Q2", "value": 0.97 },
      { "key": "Q3", "value": 0.98 },
      { "key": "Q4", "value": 0.985 }
    ]
  },
  "statements": [
    { "kind": "verbatim", "text": "请求量增加时，失败次数是否也增加了？" },
    { "kind": "computed", "metric": "estimatedFailures", "from": "Q1", "to": "Q4" },
    { "kind": "review", "text": "能把变化归因于一次升级吗？" }
  ]
}
```

Use `合成数据` for synthetic values or `业务数据` for business data. Start with one
verbatim statement and include one computed Q1 to Q4 comparison. The planner keeps
the original wording in the evidence and uses a neutral question on the cover.
Mark causal interpretations and proposed actions as `review`. They stay out of the
deck. Counts are rounded once after multiplying requests by the failure ratio.
Check the original figures and rounding limits before relying on a small difference.

```bash
node scripts/cli/create/story.mjs --requests requests.json review-01
node scripts/cli/create/run.mjs --request-source requests.json \
  --content review-01/content.json --lock review-01/deck_lock.json \
  --run-dir review-01 --output review-01/output.pptx --json
```

Add `--technical` after `--requests` to introduce the denominator first, or `--single`
to show only the failure chart on slide 4. Inspect `request-evidence.json` for keyed
observations, calculated claims and zero-based object bindings. The runner binds the outline, mapping and
`request-source.json` snapshot. It also checks the independent file and reads back the notes
on slides 4 and 6 and the Q4 emphasis on slide 4. Check all canonical PNGs and answer
`request-verbatim`, `request-action` and every `request-review-N` in `designReview.comparison.responses`,
where N indexes the original statements from zero. Explain the evidentiary limits.
Use the [standard finalization steps](create-runner.md) with the same source arguments.

For a revision, save the revised input separately, rerun the planner in a **new**
directory and pass both `--previous-deck current.pptx` and
`--previous-binding review-01/create-binding.json` to the runner and again on finalize.
Use the user's actual current file and a trusted local binding from the original run.
Keep the old run intact and use the same options. Before publication, only the exact
bound candidate path qualifies as a draft. After publication, supply the current working
PPTX. Always choose a new output. Keep the previous design contract, plan and complete
canonical evidence directory with the binding. The runner verifies the source snapshot,
Cartesian version and contract, deck bytes and prior render artifacts. It compares
slide order, fonts, timing and unaffected shapes. Revisions require canonical Create.

Review `requestRevision` in `create-run-summary.json` alongside `changedObjects`.
`rows` includes the old and new source pointers, values and estimates for changed quarters.
`claims` compares statements by zero-based index. `objects` uses the zero-based slide
indices from the evidence bindings and lists the inputs for each change.
`affectedSlides` and `unchangedPages` use **one-based** page numbers.
At build and finalize, each page outside the changed bindings must match its previous
canonical PNG SHA-256. Investigate any drift, including font or renderer changes, before
retrying. Review all six pages for delivery.

If the current PPTX differs or provenance cannot be verified, stop Create. Use the
reported `edit-handoff.json` and its current inspect result, refreshing inspect if
missing or stale. Check proposed targets against the current file. Follow [the Edit contract](../edit/edit-contract.md), resolve targets
again, and stop on ambiguous or missing objects. Preserve unrelated edits. Never replay
the previous patch or substitute an old candidate for the user's working file.

For `stop-unresolved-targets`, the handoff returns `targets: null` and the first
`conflict` with its reason and, when available, zero-based slide, name and kind.
Check for duplicate names on that slide, a missing object, a moved group member,
changed object type or an ambiguous ID. Resolve the conflict and inspect again.
Even when every selector resolves, compare the current values with the prior evidence
before editing. A matching name alone cannot authorize overwriting a user's revision.
