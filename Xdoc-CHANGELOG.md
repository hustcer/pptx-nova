# Xdoc CLI CHANGELOG

Each tagged release is compared with the preceding `v*.*.*` version tag. Tagged dates are the dates of the commits referenced by the tags.

For current Agent workflows, use the installed executable's `xdoc schema` and `xdoc pptx <action> --help` to discover its actual contract. Names and examples below describe each historical release; follow later migration entries when upgrading. These notes highlight migrations, new operations, report changes, and failure boundaries. PDF rendering fixes also affect PPTX PNG previews produced through the PDF pipeline; static previews do not verify animation playback or PowerPoint fidelity.

## v0.50.0 - 2026/12/30

Compared with `v0.39.0` (`81bec861d`), through tag `v0.50.0` (`826f2aa8f`).

### PPTX delivery validation (CLI, MCP, and JSON-RPC)

- **Read-only delivery gate (`xdoc pptx validate`):** Added `xdoc pptx validate <deck.pptx> [--profile delivery] --json` to validate the exact whole-file PPTX bytes before publication without sidecars, slide filters, or daemon caching. Checks ZIP checksums, strict UTF-8 and XML well-formedness, OPC `[Content_Types].xml` and `.rels` declarations, missing relationship targets, Markup Compatibility effective markup and child-element ordering/membership (restricting numbered notes-master fallback to canonical notes-page relationships), DrawingML coordinate bounds (supporting integers and universal measures), animation time-node ID/reference consistency, chart cache point consistency, and physical cell counts across every DrawingML table row (including merged rows).
- **Report schema, exit codes, and readable summaries (`pptx-validation/v1`):**
  - Emits `pptx-validation/v1` with `schemaVersion`, `profile` (`"delivery"`, strict enum), `status` (`"passed"` or `"failed"`), `inputSha256`, `slideCount`, and `issues[]` (`severity`, `code`, `message`, plus optional `part`, `ruleId`, `element`, `attribute`, `slide`, `shapeId`, and `value`).
  - Exits `0` only when `status` is `"passed"`, `2` for invalid arguments, and `3` for a failed report or unreadable input. Only completed validations emit a `pptx-validation/v1` report; hitting the issue-collection cap emits `issue-limit` and fails delivery.
  - Non-JSON terminal output counts slides, errors, and warnings separately, prioritizes blocking errors (reserving a display slot for `issue-limit` when incomplete) within a 20-issue preview, and normalizes terminal control characters without altering JSON evidence.
- **MCP and JSON-RPC exposure (`pptx_validate` / `pptx.validate`):** Exposed the same read-only validation core over MCP (`pptx_validate`) and JSON-RPC (`pptx.validate`) with a closed `{ inputPath, profile?: "delivery" }` input schema (preserving filename whitespace and rejecting NUL bytes in native paths). Reads the exact file from disk on every call instead of routing through daemon session caches, preserves failed `pptx-validation/v1` findings, and distinguishes completed `validation_failed` outcomes from input or execution errors.
- **Agent guidance:** Run `xdoc pptx validate` (or `pptx_validate` / `pptx.validate`) as a static delivery gate on the final deck before publication, verify `inputSha256` against the target file, and inspect `issues[]` whenever exit code `3` or `validation_failed` is returned. A `passed` verdict covers static package and drawing integrity only—it does not certify PowerPoint playback, rendering, or full schema conformance—so continue using `xdoc pptx preview` or `xdoc pptx visual-audit` for visual checks.

### CLI action option allowlists and schema discovery

- **Strict per-action option validation:** All 39 PPTX subcommands now share a single option-admission table between `xdoc schema` discovery and CLI argument parsing. Unlisted explicit options are rejected before execution with targeted diagnostics that name the valid action(s) or replacement flag (such as `--output-dir`, `--recipe`, `--bindings`, `--from-sidecar`, or `--query`), while preserving conditional authorization and value checks (including empty option values and `--field-date`).
- **Agent guidance:** Query `xdoc schema --command pptx.<action>` or `xdoc pptx <action> --help` before assembling flags rather than carrying options across actions (for example, passing `--output` to `preview`/`visual-audit` or `--patch` to `recipe`/`template-fill`).

### Patch authoring, charts, themes, and animations

- **Write-time DrawingML coordinate bounds:** Patch creation and edit operations now reject newly introduced out-of-range DrawingML coordinates (`invalid-drawing-attribute`) before publishing modified packages, while continuing to inspect and preserve existing out-of-range coordinates in legacy decks.
- **Placeholder identity protection:** Duplicate layout, slide, and grouped placeholder identities (including same-slide shape copies) are now rejected before mutation; workflow schema examples are updated to fill cloned slots instead of duplicating placeholder identities.
- **Built-in layout slot scaling:** Built-in layout slots for `populate-slide` and layout bindings now scale horizontal and vertical geometry independently to fit the presentation's slide dimensions (including compact widescreen, standard, and portrait decks), while preserving existing template coordinates and keeping genuine off-slide placeholders visible in write-risk reports.
- **Theme remapping and background resolution:** `remap-theme`, static vision checks, and accessibility checks now resolve inherited page backgrounds and backing graphics (following `p:bgRef` style indices and substituting `phClr` only where the selected theme fill uses it), preserve explicit text colors over uncertain, translucent, or transformed backgrounds, allocate distinct RGB accents across slides while protecting neutral surfaces and overflow fills, and propagate XML and relationship parse errors during theme-layer resolution instead of silently swallowing them (while keeping missing-part fallbacks intact).
- **ChartEx and classic date-axis interoperability:**
  - Hierarchy ChartEx (`treemap` and `sunburst`) embedded workbooks now emit root-first level columns (`Level1..LevelN`, Value last), omit empty cells on shallow branches, emit multi-column category ranges in `<cx:strDim type="cat"><cx:f>`, and guard against cyclic node graphs with no leaves.
  - Compatible flat `{ categories, series }` ChartEx refreshes now share native layout defaults (`dataLabels`, `gapWidth`, axis, and legend defaults) with semantic ChartEx creation.
  - Date-axis embedded workbooks now write explicit Column A date number formatting (`numFmtId=164`, `s="1"`) so Excel preserves `<c:dateAx>`, and `preserveFormatting: true` refreshes now recognize PowerPoint-saved Column A date styles (including escaped `formatCode` literals and built-in Excel date `numFmtId`s 14–17 and 22) while failing closed on multi-sheet workbooks, `sourceLinked` date axes, mixed date category columns, or non-category formulas referencing Column A or invalid A1 ranges.
- **OMML `a:rPr` and `wipe`/`wipe-out` animations:** OMML `m:r` and `m:ctrlPr` validation now accepts DrawingML `a:rPr` alongside `w:rPr` (for both Transitional and Strict namespaces) while preserving child-order and choice cardinality checks. `wipe` and `wipe-out` filter values, `presetSubtype` bitfields, and inspection direction decoding now align with PowerPoint (`from-left` → `wipe(left)`, `from-right` → `wipe(right)`, `from-top` → `wipe(up)`, `from-bottom` → `wipe(down)`), and `wipe-out` emits a boundary hidden-visibility `<p:set>` (`fill="hold"`) whose delay stays synchronized across stable-ID duration updates so exiting shapes do not snap back to visible.

### Visual audit diagnostics and PDF/PNG rendering

- **Compact visual-audit font and pixel diagnostics:** Compact `pptx-visual-audit/v1` reports now expose optional `fontDiagnostics[]` (per-subject `substitutedSegments`, `glyphFallbackSegments`, `missingGlyphSegments`, `syntheticBoldSegments`, `truncated`, and sampled `examples[]`) and `pixelDifferences[]` (`slide`, `evidenceId`, `dimensionsMatch`, and nullable `diffRatio`) without changing audit verdicts. `renderedFont` adds optional `syntheticBold` to report stroke-emulated bold separately from program weight, and malformed `renderedFont` entries no longer falsely mark `truncated: true`.
- **Symbol glyphs and bold font selection:** PDF and PNG rendering now decodes Symbol and Wingdings glyphs consistently across lists, chart labels, and SVG text (including `U+25A3` and Wingdings square markers matched to their original metrics, while keeping generated numbering literal). Native bold font selection checks actual OS/2 program weights, caches weight verdicts, bypasses stale regular-weight cache entries, and probes remote fallback when local bold options are exhausted (retaining the original face on a miss).
- **Agent guidance:** Inspect `fontDiagnostics` and `pixelDifferences` in compact visual-audit responses to catch silent font substitutions, synthetic bold, or per-slide pixel drift without reading the full manifest, and regenerate affected PDFs/PNGs before comparing pixels against pre-`v0.50.0` baselines.

### Startup, memory, and runtime optimizations

- Replaced startup-allocated hash maps and closure tables with static sorted tables and direct enum dispatch across OOXML Markup Compatibility conformance lookups, preset shape path generators, PPTX action option tables, and report I/O schema references.
- Replaced multi-pass string-replacement chains and hot-path temporary allocations with single-pass scanning and pure-arithmetic Base64 decoding across math/LaTeX normalization, i18n unit-ID escaping and line-ending normalization, SVG `viewBox` parsing, delivery consistency/geometry audits, and font/diagram/MIME matching, and trimmed async font-lookup and CLI schema-builder frames with no changes to published report contracts or exit codes.

## v0.39.0 - 2026/12/24

Compared with `v0.38.0` (`820f58f6f`), through tag `v0.39.0` (`81bec861d`).

### Patch write risks and static vision checks

- **Untouched default empty shape exemption (`text-formatting-discarded`):** Creating an empty shape via `add-shape` (without initial `text`, `font`, or `format`) or `add-freeform` and writing its first text with `set-text-frame` no longer emits a false-positive `text-formatting-discarded` risk from the constructor's default centered paragraph (`<a:pPr algn="ctr"/>`). Tracking is scoped by slide part name and shape ID, stays intact across frame-only `set-text-frame` edits (without `text` or `font`), `move-slide`, `remove-slide`, `duplicate-shape`, and `duplicate-slide`, and rolls back if a `try` branch fails. Any text or paragraph/run styling edit (`set-paragraph`, `add-paragraph`, `add-run`, `set-run`, `replace-paragraph-text`, `replace-paragraph-text-range`, `fit-text`, `set-text-frame` with `text` or `font`, or raw `patch-ooxml`), as well as shapes already present in an input deck or duplicated from them, remain conservatively checked and still report `text-formatting-discarded`. **Agent guidance:** You no longer need workarounds for spurious `text-formatting-discarded` risks on the first `set-text-frame` write to newly created or duplicated empty shapes; continue using `set-run.text` or `preserveFormatting: true` when rewriting existing or styled shapes.
- **Unpainted picture placeholders in static overlap checks (`geometry-overlap`):** `xdoc pptx vision-check` and bounded static checks now treat empty picture placeholder slots (`p:sp` with `p:ph type="pic"`, no `useBgFill`, no `<p:style>`, and explicit local `<a:noFill/>` plus `<a:ln><a:noFill/></a:ln>`) as having no painted decoration area above guide text, removing false-positive `geometry-overlap` findings. Actual pictures (`p:pic`), placeholders with inherited styles or effects, text-against-text collisions, and off-slide bounds checks (`shape-out-of-bounds`) remain enforced. **Agent guidance:** Unpainted template picture slots no longer require manual filtering when triaging `geometry-overlap` findings, while filled/styled placeholders and off-slide bounds remain actionable.

### Authorization contract and schema discovery

- **Updated authorization registry (`authContract` `2026.12.23`):** Updated `xdoc schema`'s `authContract.version` from `2026.12.20` to `2026.12.23` to reflect the updated SDK profiles published in the shared authorization registry:
  - `converter-markdown-export-v3` now publishes `freeMaxInputBytes: null` and `freeQuotaSubjects: []` (unmetered commercial Markdown export in the Converter SDK, while signed restriction policies and resource budgets remain enforced).
  - `writer-pptx-export-v2` (`freeQuotaSubjects: ["final-output"]`) and `writer-pptx-basic-export-v1` (`features: ["pptx-basic-export"]`, `freeQuotaSubjects: ["final-output", "read-only-input"]`) replace `writer-pptx-export-v1` and add `writer_watermark_inherited` under the `writer` reason group.
  - Restriction-policy evaluation now strictly preserves `Deny` output dispositions so `forceWatermark` or inherited-watermark paths cannot downgrade a policy denial.
  - **Agent guidance:** Look up `authContract.profiles` by profile ID and `product` rather than assuming a four-entry array or a non-null `freeMaxInputBytes`. These changes update the shared Converter and Writer SDK profiles advertised in `xdoc schema`; native `xdoc` CLI Free limits and task authorization rules are unchanged.

### PDF and PPTX PNG preview rendering

- **Charts (classic, 3D, and ChartEx):**
  - Added category Pareto chart rendering (ranked columns and cumulative percentage line on distinct scales) and improved composite pie (`ofPieChart`) split pies/bars, point identities, overall percentages, connectors, and subtotal labels.
  - Updated treemap rendering to treat `"none"` or hidden outlines as invisible, separate leaves geometrically when outlines are hidden, and align PDF leaf gaps with overlapping mode; resolved ChartEx label colors and automatic axis, label, and legend sizes for waterfall, histogram, and treemap charts.
  - Improved pie callout and manual label placement with displaced leaders; aligned line, scatter, and radar marker paint, borders, spoke/tick layering, and radar label clearance; and corrected 2D/3D bar automatic ticks, bottom margins, automatic strokes, 3D line ribbon outlines, top-view surface series axes, and 3D depth-label placement outside the plot.
- **Text layout, decorations, and math:**
  - Aligned text decoration geometry with Office: underlines now stop at visible text on soft line wraps without dropping spaces or splitting links; percentage superscript/subscript sizes and signed offsets are quantized consistently in points, preserving single-strikethrough position and thickness alongside underlines and hyperlinks.
  - Improved vertical text layout (guarding upright East Asian column iteration, selecting translated vertical stops from font metrics, and refining mixed-script wrapping), canonical Latin accent composition across equivalent runs, and upright text/link geometry independent of shape rotation and flips.
  - Aligned Office math layout by removing excess display-math magnification, restoring inline fraction scale and clearance in paragraphs and tables, defaulting uncolored math runs to black, preserving repeated OMML spaces, prescripts, and vector accents, and stretching group braces across their base.
- **Shapes, strokes, fills, SmartArt, tables, and images:**
  - Preserved compound stroke profiles, sharp `rightArrow` miter joins, exact round/bevel/square stroke bounds, gradient stroke clips, straight-RGB DrawingML gradient interpolation for nonzero-alpha stops, 96-DPI Office pattern-fill lattices, and projected fill/stroke bounds for shape reflections.
  - Improved SmartArt bound-pyramid cache preservation vs. host-mismatch reflow, hyphenated compound-label fitting, local EMU path offsets, pentagon and custom-guide text frames, and adjusted connector curves.
  - Corrected table rendering (independent diagonal cell borders across merged cells, shared border resolution and crossing joints, RTL grid span mapping, and vertical headers) and image handling (bounded first-frame GIF decoding with end-of-image handling, picture bullets resolved from their declaring part, ordered color-key/biLevel/luminance recolor effects, and EMF cosmetic dash scaling).
  - **Agent guidance:** Because these rendering fixes affect `xdoc convert --to pdf`, `xdoc pptx preview`, and `xdoc pptx visual-audit`, regenerate affected PDFs and PNG previews before comparing pixels against pre-`v0.39.0` baselines or carrying forward manual chart/layout workarounds.

### Runtime, daemon, and CLI maintenance

- **Hardened daemon apply and dispatch:** Typed daemon apply outcomes (`Committed`, `DryRun`, `UncommittedFailure`, `PartialPublish`) and publish plans (`DryRun` vs. `Publish`) to keep sidecar identity freezing ahead of overwrite checks and tighten failure cleanup, and short-circuited `remove-slide` empty-shape tracking cleanup when no default empty shapes are tracked.
- **Unified patch-apply input loading and internal cleanup:** Consolidated repeated missing-argument and patch-builder error mapping across `xdoc pptx` patch-apply actions (`apply`, `template-fill`, `apply-brand`, `swap-theme`, `swap-style`, `remap-theme`), moved static patch and recipe schema examples to declarative JSON, separated synchronous phases from async CLI/daemon drivers, and deduplicated internal parser, renderer, and generator helpers with no changes to CLI flags, exit codes, or error contracts.

## v0.38.0 - 2026/12/20

Compared with `v0.37.0` (`9b2516fa9`), through tag `v0.38.0` (`820f58f6f`).

### Visual audits over MCP, JSON-RPC, and the daemon

- **Protocol and daemon support (`pptx_visual_audit` / `pptx.visual-audit`):** Visual audits are now exposed over MCP (`pptx_visual_audit`), JSON-RPC (`pptx.visual-audit`), and the daemon (`xdoc pptx visual-audit --daemon` / `--daemon-strict`), sharing typed audit settings, authorization, and transactional evidence publication into a fresh output directory. `--overwrite` remains restricted to one-shot CLI mode; daemon mode serializes visual audits to prevent concurrent conflicts and guards against duplicate execution after uncertain dispatch.
- **Compact stdout reports (`--detail summary|issues|full`):** Visual audits now support a strict `detail` enum for JSON stdout while always writing the complete `pptx-visual-evidence/v1` manifest to `manifest.json` on disk:
  - `summary` (default on MCP and JSON-RPC) returns `pptx-visual-audit/v1` with `decision`, check counts, `affectedSlides`, and `manifestPath`.
  - `issues` adds findings and linked evidence to `pptx-visual-audit/v1`.
  - `full` (default for CLI `--json`, including `--daemon`) returns the complete `pptx-visual-evidence/v1` manifest.
  - On oversized MCP responses, manifest receipts are preserved within frame budgets before publication fails.
- **Cancellable renders, preserved exit codes, and watermarked Free audits:**
  - Queued and active visual audits in MCP (`notifications/cancelled`) and JSON-RPC (`$/cancelRequest`) can be cancelled before publication is authorized (returning cancellation with phase `queued` or `rendering`); once publication is authorized, the server reports the actual write outcome.
  - Visual-audit CLI JSON and text reports now preserve converter exit codes directly instead of overriding them.
  - Rendering uses `convert/pdf` Task Authorization and now permits watermarked Free audits within per-deck slide and combined PPTX input limits (retaining CI restrictions and explicit fallback consent). When a demo layer is present, `decision.watermarkedSubjects` lists the affected subjects; demo marker text is excluded from layout and contrast grading while kept visible in PDF/PNG pixel comparisons, and mixed watermarked/unwatermarked pairs disable automatic acceptance and route to review.
  - **Agent guidance:** Always check `decision.action` even on exit code `0`, pass a fresh `outputDir` over MCP, JSON-RPC, or daemon mode, and start with `detail: "summary"` or `"issues"` before reading the persisted `manifestPath`.

### Rendered contrast, final text layout, and font evidence

- **Opt-in rendered text contrast (`--rendered-contrast off|standard|strict`):** Adds the `rendered-contrast` check on selected candidate slides at 72–288 DPI using the published PDF and PNG pixel grid while keeping the default check set unchanged when `off`. Measures independent opaque text fills (including matching opaque strokes) and borderless links without appearance or border overrides, excluding rasterized text and product demo markers. Text-free slide selections are skipped while unmeasured or unresolved text remains routed to review; high-risk contrast findings route to stop. Explicit single-page PDF geometry and contrast probes honor the native PDF byte limit while retaining the smaller reconstruction limit for multi-page ranges and whole files.
- **Final text measurements and rendered font fallback (`pdf-final-layout`, `font-resolution`):** Visual-audit render passes now capture aligned advances, line counts, stored font scaling, and remaining space alongside per-shape font substitutions, glyph fallback, requested vs. resolved font weights (with requested weight validated as a strict enum), and missing glyph coverage—without retaining raw text strings or host font paths. Table layout and font evidence are linked by zero-based cell origin and effective spans.
- **Font selection stability and layout fixes:** Native font discovery now sorts font listings deterministically within each source, preserves upright fallbacks, and prevents regular Office faces from masking real bold faces. PDF and PNG rendering now preserves hard line breaks in no-wrap text frames and aligns display math layout.
- **Static custom-path stroke classification:** Static vision checks now distinguish bounded independent custom-path strokes from filled text backdrops and use the actual solid stroke color when a thick line covers all four text corners, avoiding false-positive backdrop/overlap findings.

### Connector arrowheads, media pruning, and expanded inspection/diff

- **Editable connector arrowheads:** `add-connector`, `set-connector`, and `set-shape` now accept sparse `line.headEnd` (at `begin`) and `line.tailEnd` (at `end`) styles (`type`: `none`, `triangle`, `stealth`, `diamond`, `oval`, or `arrow`; optional `width` and `length`: `small`, `medium`, or `large`) without altering shape or site bindings. `set-connector` now accepts line-only edits alongside `begin` and `end`. Use `{ "type": "none" }` to clear one end and omit the other to preserve it; chart and table outlines continue to reject arrowheads. Inherited connector arrowheads resolve independently and are suppressed on invisible connector lines.
- **Opt-in unused PPTX media pruning (`--prune-unused-media` / `pruneUnusedMedia`):** `xdoc pptx apply` across CLI, daemon, JSON-RPC, and MCP now supports opt-in removal of unreferenced PPTX media parts, validating original and candidate OPC relationships (including malformed relationship rejection and normalized case-insensitive MIME matching) and reporting removed parts and uncompressed bytes under `mediaPruning` in both dry runs and writes. Sidecars recorded with pruning emit `patch.schemaVersion: "pptx-sidecar-patch/v2"` paired with `patchSource.pruneUnusedMedia: true` so `xdoc pptx replay` recomputes media usage safely. **Agent guidance:** Query `xdoc schema --command pptx.apply` before enabling pruning, and verify with `--dry-run --json` first when editing decks with custom extensions or shared media.
- **Embedded picture, connector, and chart semantics in `inspect` and `diff`:**
  - `pptx inspect` and `pptx diff` now compare resolved picture SHA-256 digests, crop, mask, and package reference counts without flagging unaffected shared pictures.
  - Native connector routes, endpoint site bindings, and explicit `headEnd`/`tailEnd` arrows are now inspected and compared in the immediate parent frame (including grouped connectors, counted in slide and document style summaries).
  - Classic chart inspection and semantic diff now report chart titles, classic axes (including value-axis `displayUnits` divisor and label changes), legend and data-label defaults, plot membership, stored series formulas without opening embedded workbooks, and read-only composite pie (`ofPieChart`) data.

### Task authorization, file alias deduplication, and runtime maintenance

- **Verified PPTX file alias deduplication (`authContract` `2026.12.20`):** Updated the executable authorization contract version from `2026.11.08` to `2026.12.20`. Before budgeting and freezing PPTX inputs, `xdoc` compares live open file handles on POSIX and Windows so verified aliases of the same regular file reuse one bounded snapshot and count once toward `total_input_bytes`, while independent copies and unverified aliases continue to count separately. Self-copy watermark obligations still apply to aliases of the target.
- **Strict parameter schemas and internal runtime optimizations:** Enforced strict JSON Schema validation for PPTX agent parameters (including strict enums for visual-audit `detail` and requested font weight); unified agent render worker, JSON-RPC, MCP, and bundle-staging paths; removed unused PNG render async paths; and reduced redundant XML scans, temporary allocations, and async state-machine overhead across parsing, authoring, PDF/image rendering, and diffing without altering existing command contracts.

## v0.37.0 - 2026/12/17

Compared with `v0.36.0` (`8219b80e1`), through tag `v0.37.0` (`9b2516fa9`).

### Conflicting outline edits and schema validation

- **Migration (conflicting `line` outline edits rejected):** Outline overrides across shapes, tables, and charts (`set-shape`, `add-shape`, `add-text-box`, `set-table` cell/border outlines, and `set-chart` / `set-chart-text` title, series, and data-point outlines) now reject mutually exclusive fields during schema validation:
  - Omit `noLine` (or set `noLine: false`) when setting `color`; `noLine: true` may still carry `width` and `dash`, but cannot be combined with `color`.
  - Omit `clearDash` (or set `clearDash: false`) when setting a concrete `dash` pattern; only `dash: "none"` can accompany `clearDash: true`.
  - On `set-shape`, `line` now references `#/$defs/lineChange`, so disabled outline flags alone (such as `{ "noLine": false }` or `{ "clearDash": false }` without `color`, `width`, `dash`, or a `true` clear flag) no longer count as a shape mutation.
  - **Agent guidance:** Query `xdoc schema --mode ops --ops set-shape` (or the target operation) before authoring outline patches. Remove `noLine: true` when setting a visible `color`, and omit `clearDash: true` when setting a dash pattern.
- **Validation ordering and clearer conflict diagnostics:** Patch schema validation now checks object and array properties before `allOf` constraints, evaluates direct `allOf` conflicts before `dependentRequired` checks, and runs `dependentRequired` before union (`anyOf`/`oneOf`) alternatives. Direct `allOf` conflict clauses now report their repair description (naming both conflicting fields) instead of a single branch's `const` mismatch, while preserving unknown-field and nested condition errors.
- **Self-contained field-projected schemas:** `xdoc schema --mode ops --ops <op> --fields <fields>` now simplifies unrequested single-field mutation branches in `constraints` to key-only `required` entries, keeping the complete list of valid mutation keys without pulling in unrelated nested definitions (such as `#/$defs/lineChange` when querying only name or geometry fields). The `add-text-box` schema description also documents binding with `as` and following up with `set-text-frame` (`shape: { "ref": "..." }`) when `verticalAnchor`, `wordWrap`, `autofit`, or `direction` is needed.

### Extended inspection for local transforms, hyperlinks, and ChartEx

- **Local shape transforms and group descendants (`pptx-inspect/v1`):** `xdoc pptx inspect <input> --json` now reports explicit local `rotation` (degrees, `rot / 60000`, preserving explicit `0`) and `flip` (`horizontal` and/or `vertical`, omitting absent attributes rather than defaulting to `false`) from each shape's own `<a:xfrm>`, never inheriting from layouts, masters, or parent groups and omitting invalid values. Group shapes also emit `groupChildTransforms` listing descendants in document order (`id`, `parentId`, `name`, plus optional local `rotation` and `flip` relative to `parentId`), traversing only the first `mc:Choice` inside `mc:AlternateContent`.
- **Shape and text-run click hyperlinks:** Top-level shapes now emit optional `clickAction` and `fontFacts[]` entries with `scope: "textRun"` emit optional `hyperlink`, resolved lazily from slide relationships (supporting both Transitional and Strict OOXML slide jumps) into three discriminated variants: `{ "type": "hyperlink", "url": "..." }`, `{ "type": "slide", "targetSlide": <0-based int> }`, or `{ "type": "action", "action": <string|null> }` for other PowerPoint actions and blank, mismatched, or unresolved relationships. **Agent guidance:** Non-blank `hyperlink` and `slide` values match the write-back patch format for text runs and non-group shapes; group containers do not accept `clickAction` edits, and `type: "action"` entries are read-only diagnostics.
- **Extended chart (`chartEx`) cached data and options:** `shapes[].chart` now inspects cached data and layout options for extended charts (waterfall, funnel, histogram, treemap, sunburst, and box-and-whisker) within the chart point allowance (exceeding the allowance falls back to empty `categories` and `series` arrays):
  - `categories` reports the first series's cached labels (leaf-most non-empty labels for multi-level hierarchies; empty for histograms and scatter charts).
  - `series[]` adds optional `categories` (per-series categories such as multi-series box-and-whisker), `categoryLevels` (root-to-leaf label arrays for treemap/sunburst), deduplicated `subtotals` point indices (waterfall), and per-series `statistics` (`quartileMethod`, `showMean`, `showOutliers`) when series settings differ.
  - Top-level `chart` adds optional `binning` (`binCount`, `binWidth`, `underflow`, `overflow`, `intervalClosed`) for histograms and shared `statistics` when all box-and-whisker series share the same options.

### Semantic diff coverage (`xdoc pptx diff`)

- **Expanded shape, hyperlink, and cached chart comparison:** `xdoc pptx diff` (`pptx-diff/v1`) now compares and fingerprints `rotation`, `flip`, `groupChildTransforms`, `clickAction`, `runHyperlinks` (per-paragraph/per-run text hyperlinks), and cached `chart` data/layout (including extended chart categories, series values, hierarchy levels, subtotals, binning, and statistics).
- **Updated unsupported-region scope:** `pptx-diff/v1` schema metadata (`chartData`, `nonGoals`, and report description) and `slides[].unsupported` disclosures (`chart-internals`, `group-internals`) now reflect that cached chart data/layout and group descendant local transforms are compared, while embedded chart workbooks, full chart styling internals, and other nested group internals remain unsupported. **Agent guidance:** `pptx diff` compares cached chart values rather than embedded workbooks; continue using `xdoc pptx preview` or `xdoc pptx visual-audit` to verify rendered chart and group appearance.

### Runtime, schema, and internal maintenance

- **Unified CLI routing, serializers, and rendering internals:** Consolidated PPTX subcommand dispatch, sidecar request builders, `pptx-inspect/v1` JSON serializers, and PDF subcommand schema builders (`pdf inspect` stdout schema now emits `schemaVersion` before `schemaRef`, matching other PDF subcommands); replaced dense PDF pattern-fill coordinate tables with parametric helpers; and streamlined daemon/preview async loops and indexed local-reference tracking with no changes to CLI flags or exit codes.

## v0.36.0 - 2026/12/15

Compared with `v0.35.0` (`bd07ae6c0`), through HEAD `8219b80e1` (source version `0.36.0`).

### Transaction-local slide and shape references (`as` / `{ref}`)

- **Bind newly created slides and shapes (`as`):** 16 creation and duplication operations now accept an optional `as` string (`#/$defs/localRefName`: 1–64 characters with at least one non-whitespace character, case-sensitive across slides and shapes, bound once per scope): `add-slide`, `duplicate-slide`, `populate-slide`, `add-shape`, `add-text-box`, `add-placeholder`, `add-image`, `add-equation`, `add-ole-object`, `add-table`, `add-chart`, `add-group`, `add-connector`, `add-freeform`, `add-video`, and `duplicate-shape`. On `populate-slide`, `as` is allowed only when `slide` is an integer equal to the current slide count at execution time (appending a new slide); filling an existing slide cannot create a binding.
- **Select bound objects in later operations (`{ "ref": "<name>" }`):** Follow-up operations in the same patch can target a bound slide wherever `#/$defs/slideSelector` is accepted (including `move-slide.from`, `if` conditions, and `bind-data` bindings) and a bound shape wherever `#/$defs/shapeSelector` is accepted (including `reorder-shape.anchor`, `add-group.shapes`, `add-connector`/`set-connector` `begin` and `end`, `set-slide-animations` targets, `if` conditions, and `bind-data` `shape`/`tableId`). Slide references track the underlying slide part across insertions and `move-slide` reorders. Shape references verify that the target belongs to the selected slide so a coincident shape ID on another slide is rejected instead of matched.
- **Scoping, rollback, and retirement rules:**
  - References exist only for the duration of one patch execution and are scoped per block; bindings created inside a control-flow body (`if`, `foreach`, `try`, or macro expansion) do not escape to outer scopes.
  - Inside `try`, a rolled-back branch discards its changes without retiring outer bindings, while a committed branch preserves any outer retirements it performed.
  - `remove-slide` retires the slide reference and all shape references on that slide; `remove-shape` retires the shape and any grouped descendants; `ungroup-shapes` retires the group reference while keeping child shape references valid; and raw `patch-ooxml` mutations (outside the guarded repair actions) retire all active references. Retired names remain occupied for the rest of the scope so a later object reusing the same OOXML ID cannot rebind or hijack an old reference.
- **Source-guarded text edits reject local references:** Guarded `set-run` (carrying `sourceText`, `sourceHash`, or `unitId`) and `replace-paragraph-text` validate against the original input snapshot and require a zero-based integer `slide` index and a stable numeric shape ID (`shape.id` or integer). Passing `{ "ref": "..." }` (or any non-integer or out-of-range value) for `slide` or `shape` on a guarded edit fails immediately with `invalid_parameter` (`details.reason: "unsupported"`) instead of a source-guard mismatch. **Agent guidance:** Use unguarded text edits (`set-text-frame`, `set-paragraph`, or unguarded `set-run`) when editing shapes created in the same patch, and reserve source guards for existing shapes inspected from the input deck.
- **Discovery, dry-run, and sidecar replay:** `xdoc schema --mode examples` now includes an executable local-reference example (`add-slide` → `add-text-box` → `set-text-frame`), and `xdoc schema --mode ops` exposes `slideSelector`, `shapeSelector`, and `localRefName`. Local references are supported across `xdoc pptx apply`, `--dry-run --explain`, and `xdoc pptx replay --from-sidecar` against the original input.

### Operation reports, shape identity, and XML boundary fixes

- **Consistent `opResults` failure entries and report budgets:** Deferred `{ref}` resolution errors, duplicate `as` names, and binding failures now emit a `status: "error"` entry in `opResults` at the authored `opIndex` (matching ordinary selector and mutation errors), and top-level `changedParts` is merged only after binding succeeds. Failed control-flow operations (`if`, `foreach`, `try`, `use-macro`, `populate-slide`) now also check active report-budget guards before publishing their enclosing `opResults` entry, and a terminal guard rejection inside a control body suppresses any unreserved parent entry while preserving the original error and source path.
- **Direct created-shape identity:** `opResults[].createdObjects` and `as` bindings for all created and duplicated shapes (including empty and populated `add-group` and `duplicate-shape`) now read directly from the created shape object rather than predicting shape IDs before mutation.
- **ChartEx counting and opaque extension isolation:** Top-level shape counting now matches shape indexing for wrapped ChartEx frames (counting each frame once without its compatibility fallback). Shape search and removal-ID collection now skip `<extLst>` vendor extension subtrees so foreign elements cannot be counted as shapes, targeted by selectors, or mistakenly trigger timing cleanup or reference retirement for live shape IDs.

### Bundled PDFium runtime

- **Static PDFium upgrade (`155.0.8039.0` → `161.0.8216.0`):** Updated the bundled static PDFium pin to `161.0.8216.0-static` across Linux x64/arm64, macOS arm64, and Windows x64. Because PDFium backs `xdoc pdf` commands and PPTX-to-PNG previews, regenerate and verify affected PDF/PNG artifacts if automation compares rendered pixels across releases.

## v0.35.0 - 2026/12/13

Compared with `v0.33.0` (`8396e9a38`), through tag `v0.35.0` (`bd07ae6c0`).

### Measured `fit-text` with embedded fonts and preview mode

- **Migration (`font-metrics` no longer falls back to estimates):** `fit-text` with `strategy: "font-metrics"` now executes synchronous glyph-advance measurement using the presentation's embedded TrueType fonts (raw TrueType sfnt, face 0 of a TrueType collection, or uncompressed EOT payloads) instead of silently falling back to the heuristic estimator. `xdoc` never scans system fonts or downloads remote fonts for `fit-text`. Update automation that checked for `"font-metrics-fallback"` in `opResults[].analysis.strategy`: the report schema enum is now `["estimate", "font-metrics"]` and adds a boolean `fallback` field (`xdoc schema --mode ops --ops fit-text` and `xdoc schema --command pptx.apply`).
- **Preview mode (`apply: false`):** `fit-text` adds an optional boolean `apply` field (default `true`). Pass `apply: false` to evaluate `chosenFontSize`, `chosenFontSizePt`, `overflow`, `lineCount`, `strategy`, `fallback`, and `evidence` in `opResults[].analysis` without modifying the shape (`applied: false`, `status: "skipped"`, and no changed parts). Because `apply: true` writes the smallest representable size in range even when `overflow` is `true`, Agents that want to reject overflowing minimums should preview with `apply: false` first.
- **Measured sizing rules and writeback:**
  - Searches on the OOXML centipoint grid (`0.01 pt` steps, bounded to `1..4000 pt`) across constant-kerning intervals, re-resolving percentage line spacing (`100%` = `1.2×` font size) and character bullets (inherited bullet font and size, hanging indent, and a `0.3em` gap when no left margin is set) at each trial size.
  - `lineHeightFactor` must be positive and finite (non-positive, `NaN`, and infinite values are rejected as invalid arguments). Under `font-metrics`, a custom `lineHeightFactor` applies only to paragraphs without explicit authored line spacing and adjusts the solver condition without rewriting paragraph line spacing.
  - When `apply: true` runs on a frame with content (including bullet-only empty paragraphs or blank paragraphs inside a multi-paragraph box), `fit-text` disables autofit (`noAutofit`) and writes the chosen size (plus Latin `fontFamily`, when supplied) onto `<a:endParaRPr>` for empty paragraphs as well as runs. Completely empty frames (no text runs and no bullet markers) still validate structure, bounds, and embedded-font budgets, then skip mutation (`applied: false`, `lineCount: 0`, `status: "skipped"`).
- **Failure boundaries and measurement budgets:**
  - Missing required glyphs, invalid embedded font metrics, unsupported layouts (missing size, non-rectangular shapes, vertical text, multiple columns, rotated text bodies, text warps, tabs/carriage returns, fields, math, auto-numbered or picture bullets), invalid frame/paragraph/run bounds, or exceeded budgets fail the operation atomically. Error messages distinguish missing glyphs, invalid layout bounds, and invalid embedded fonts with zero-based `slide` and `shape` IDs rather than collapsing layout failures into embedded-font messages.
  - Per-request limits cap embedded font loading at 16 face records (counting duplicates; the first parseable record per family and style wins) and 64 MiB total bytes, 131,072 cmap or kerning entries per face, 8,192 resolved spans and 262,144 source UTF-16 code units per frame, 1,048,576 serialized UTF-16 units per probe, and 8,388,608 cumulative probe units per task.
  - **Agent guidance:** Keep the default `strategy: "estimate"` on presentations that do not embed TrueType fonts, and confirm final layout with `xdoc pptx preview` or `xdoc pptx visual-audit`. Use `strategy: "font-metrics"` only when the target deck embeds the fonts referenced by the shape.

### Theme edits and no-op preservation

- **`set-theme` preserves unchanged theme parts:** `set-theme` now compares serialized theme XML against each existing theme part's bytes and skips writing byte-identical parts (omitting them from `changedParts`), avoiding unnecessary invalidation of slides that already match the requested theme slots.

### Layout parity and runtime optimizations

- **Shared TrueType measurement and PDF parity:** Extracted a shared TrueType measurement, line-breaking, and uncompressed-EOT parsing layer used by both embedded-font `fit-text` and PDF/PNG rendering, aligning list-bullet first-line text offsets, ignorable zero-width codepoints, and automatic line-height rules across both paths.
- **Allocation and dispatch optimizations:** Removed temporary font-table maps and invalid cmap allocations during TrueType parsing; moved 62-operation patch dispatch, paragraph range-formatting attribute lookups, and non-painting SVG element filtering onto sorted binary search tables; eliminated JSON serialization roundtrips during native `fit-text` probes; and separated synchronous execution cores from async I/O wrappers across PPTX CLI action handlers (`slide-copy`, `vision-diff`, `refurbish-audit`, `chrome-detect`, `extract-style`, and `audit`).

## v0.33.0 - 2026/12/12

Compared with `v0.32.0` (`827dd5220`), through tag `v0.33.0` (`8396e9a38`).

### Bulk token replacement diagnostics and hardening

- **Migration (`token-missing` reason):** `replace-tokens` with `onMissing: "error"` now emits `details.reason: "token-missing"` instead of `"target-not-found"` (reserving `"target-not-found"` for unresolved selectors). Update automation that branches on `details.reason` for missing tokens. Failure `details` include `missingTokenCount` and up to the first 16 names in `missingTokens`; when `missingTokenCount > 16`, the error message appends `, ... (showing first 16)`.
- **Unreplaceable-token location details and indexing:** `onUnreplaceable: "error"` now emits `details.reason: "token-unreplaceable"` with zero-based `slide` and `paragraph`, plus `location`, `target`, and `token`. Error messages now report zero-based `slide` and `paragraph` to match `details` and `onUnreplaceable: "skip"` entries, so Agent retry loops can correlate text diagnostics directly with structured fields without index conversion.
- **Expanded-operation analysis in control flow:** Adopted `replace-tokens` entries inside `opResults[].expandedOps[]` (in `apply` and `dry-run` reports) now carry `analysis` plus either a JSON Pointer `sourcePath` (when the authored origin is unique) or `sourcePathAmbiguous: true`. Read `opResults[].expandedOps[].analysis` when `replace-tokens` executes inside control-flow blocks or recipes; `recipe-compile` `expandedOps` remain name-only.
- **Delimiter validation and notes scanning:** With the default `["{{", "}}"]` delimiters, `tokens` keys containing `{{` or `}}` are rejected during schema validation (check `xdoc schema --mode ops --ops replace-tokens`). Speaker notes scanning traverses both `mc:AlternateContent` branches independently, excludes unknown XML extensions from token matching, reuses scans for shared notes parts, and meters slide, notes, and relationship scans against active resource budgets even when no parts change.

### Patch reports and ZIP packaging

- **Unified patch report projection:** `apply`, `dry-run`, sidecar, `chrome-remove`, and `chrome-apply` reports (`pptx-apply/v1`, `pptx-dry-run/v1`, `pptx-apply-sidecar/v1`; inspect via `xdoc schema --command pptx.apply`) now share the canonical operation-result serializer and report byte-budget counter, preserving exact EMU literals, non-finite spacing values, and last-wins normalization for repeated token counts.
- **ZIP passthrough and large-archive fallback:** Editing a PPTX passes unchanged ZIP entries and already-compressed media streams through without re-compression when explicit recompression is not requested, and preserves stored-only packing when archive size exceeds the signed 32-bit classic ZIP limit (`0x7FFFFFFF`) and falls back to the fallback ZIP writer.

### Conversion and delivery reliability

- **Frozen conversion writes:** Multi-format conversion freezes all planned binary and text writes—including the exact serialized manifest text charged during output-budget preflight—before touching any destination file.
- **Shared PDF/PNG staging and cleanup:** PDF-backed PNG rendering avoids redundant PDF file reads when both PDF and PNG or contact-sheet outputs are requested, and rooted and rootless delivery staging share a single failure-cleanup exit path for temporary files.

## v0.32.0 - 2026/12/10

Compared with `v0.31.0` (`83b075818`), through tag `v0.32.0` (`827dd5220`).

### Bulk token replacement

- Added the `replace-tokens` patch operation for single-pass, non-recursive placeholder replacement across a presentation. Supply a non-empty `tokens` map of bare token names to single-line replacement strings (no line breaks, tabs, or control characters), optional `delimiters` (default `["{{", "}}"]`), optional zero-based `slides`, optional `scope` (`["shapes", "tables", "notes"]` by default), `onMissing` (`"ignore"` by default or `"error"` when any token has zero replacements), and `onUnreplaceable` (`"error"` by default or `"skip"`). Query `xdoc schema --mode ops --ops replace-tokens` before authoring.
- Token matching scans original paragraph text once using longest leftmost matches with UTF-16 surrogate-pair boundary safety, preserves formatting and links across compatible runs, fills both `mc:AlternateContent` `Choice` and `Fallback` branches, and skips demo watermark shapes. Notes scanning targets the speaker notes body only.
- Writes are staged atomically per operation and enforce active XML, ZIP, and processing budgets before rebuilding runs. Equal-value matches are counted without rewriting runs or marking parts changed. When `slides` selects a subset of slides, rewriting a slide or speaker notes part shared with an unselected slide is rejected before any write is committed.
- `opResults[].analysis` emits a `replace-tokens` report containing `totalReplacements`, `matchedSlides`, `tokenCounts`, `missingTokens`, and `skipped` (each skipped entry includes `slide`, `location`, `target`, `paragraph`, `token`, and `reason`). With `onUnreplaceable: "skip"`, only match-level unreplaceability errors are skipped; resource-limit, XML, ZIP, and package errors still fail the operation. Check rendered previews after replacement, as `replace-tokens` does not verify text fit inside frames.

### Media, OLE, and picture-fill asset handling

- **Sidecar replay migration:** Unified expanded inline-asset replay tracking under `patchSource.expandedInlineAssets: "inline-asset/v1"` paired 1-to-1 with `patch.schemaVersion: "pptx-sidecar-patch/v1"`, replacing the earlier `patchSource.expandedInlineImages` (`inline-image/v1`–`v3`) markers. Sidecars produced by earlier releases that carry `expandedInlineImages` are rejected by `xdoc pptx replay`; regenerate sidecars with `v0.32.0` if replay is required. Replay validation now inspects all retained inline asset slots across an operation rather than only single-slot image operations.
- **Video container sniffing and `add-video` validation:** `add-video` enforces a single video source, valid legacy MIME pairings, and explicit poster resolution (failing closed on an unresolved `posterFrame` or an orphan `posterFrameMimeType` instead of silently substituting the default 1×1 GIF). Video MIME inference sniffs MP4, M4V, QuickTime MOV, WebM, AVI, and WMV/ASF signatures from the first 64 bytes (supporting 64-bit `ftyp` box sizes, rejecting HEIF/AVIF image brands and audio-only M4A/M4B/M4P containers while allowing compatible `M4A ` tracks when `major_brand` declares a specific video container such as `M4V ` or `mp42`), and inline base64 sniffing decodes only the leading 66-byte prefix without falling back to image/SVG sniffing. `.webm` and `.m4v` media parts now retain their real file extensions.
- **Unified asset slots for OLE, layouts, recipes, and picture fills:** Inline and file-backed asset preparation in `xdoc` now covers `add-ole-object` (`assetSource` with `application/octet-stream` default MIME, plus optional `icon`), `populate-slide` (`picture-with-caption` `content.image`), `add-slide` recipes (`image-caption` and both columns of `two-column`), and `set-slide-background` picture fills. Unresolved `add-ole-object` `assetSource` or `icon` references fail closed instead of falling back to built-in icons.
- **Picture-fill validation and preflight diagnostics:** Supplying `tile` options (including an empty object) on a picture fill in `set-shape` or `set-slide-background` now requires explicit `mode: "tile"`. Combining a canonical `assetSource` (or `posterFrame` / `icon`) wrapper with legacy sibling `bytesBase64` or `mimeType` fields is rejected before reading host assets, reporting the conflicting field names with `details.reason: "invalid-value"`. Top-level CLI and daemon asset preflight errors now consistently forward `opIndex` and source path metadata.

### Text rendering and daemon reliability

- **Automatic list marker fonts:** PPTX parsing now resolves automatic list marker fonts from the first authored run containing content, ignoring empty placeholder runs while keeping legacy symbol fallbacks so generated numbering stays readable in PDF and PNG previews.
- **Daemon dry-run budget checks:** In `xdoc pptx apply --dry-run` through the daemon, stdout size and elapsed-time budget checks now run before releasing the uncommitted session on the registry lock, preventing lock contention during cleanup from skewing dry-run timeout or budget verdicts.

## v0.31.0 - 2026/12/06

Compared with `v0.30.0` (`d3e19de53`), through tag `v0.31.0` (`83b075818`).

### Image and OCR workflows

- On macOS arm64, `xdoc image` can normalize PNG and JPEG files to straight-alpha sRGB PNGs, then crop, fit, compare, or compose images on the oriented pixel grid. Coordinates start at the top left, and rectangles are half-open. Run `xdoc image capabilities` for platform support and input limits, and `xdoc image <action> --help` for the options accepted by each action.
- `xdoc image ocr` returns Apple Vision observations as `image-ocr/v1`. Use `xdoc image ocr-batch normalized.png --regions '[null,[0,0,320,120]]'` to include the full frame and a crop in one call. The batch report (`image-ocr-batch/v1`) binds ordered results to the same input digest. Supply 1–8 regions and up to four distinct language tags. Language matching ignores case and uses the backend's supported language list. Review OCR observations before authoring editable text.
- `xdoc image compare --regions` reports the whole-grid comparison and 1–512 ordered regional comparisons using the same selection rules. A mask and `--changed-from` can be combined to select only pixels that pass both conditions. Use either `--regions` or `--rect`. White pixels in a comparison mask select pixels to measure.
- For layer work, `register-layer` checks a foreground against an observed crop and an aligned clean background. It can use 3–32 explicit anchor pairs. If registration is ambiguous or lacks enough visible evidence, the report gives a reason and no layer is written. `decontaminate` uses an aligned background and alpha channel to recover foreground colors. `repair` handles a bounded rectangular region with a sufficiently uniform perimeter and supports an optional protection mask. For actions that write PNGs, provide a new output path.

### PDF inspection and text plates

- `xdoc pdf text-geometry` returns `pdf-text-geometry/v1` with page and character geometry. Use `--text-style` for font, paint, baseline direction, and eligible independent text-object ordinals. Page selections are one-based and object ordinals are zero-based. Carry an ordinal forward only with the same PDF, page, and runtime. An ordinal alone conveys no editability or visibility verdict.
- On macOS arm64, `xdoc pdf text-plate` can render a new PNG with selected independent text objects suppressed for one page. Supply `--text-objects`, an exact reference PNG from the same page and DPI with `--with`, and an opaque binary PNG `--mask`. Use `--protect` for pixels that must stay unchanged. The command can reject overlapping or clipped text and refuses to publish if pixels change outside the mask or inside the protection area. `--object-evidence` measures the isolated pixel changes and bounds for individual objects within its budget and permits a verified no-op. The returned `pdf-text-plate/v1` report describes the PNG output.
- Image and PDF actions preserve whitespace in input and output filenames. Use `xdoc pdf <action> --help` to assemble arguments, and pass the input either positionally or with `--input`. For report validation, `xdoc schema --report pdf-text-geometry/v1` and `xdoc schema --report image-ocr-batch/v1` select the corresponding report schemas by versioned ID.

### PPTX editing and verification

- `reorder-shape` moves a top-level shape `before` or `after` a different top-level `anchor` on the same zero-based `slide`. It preserves the shape ID, geometry, relationships, and timing. An already-adjacent shape in the requested position is a no-op. Inspect the deck for selectors and query `xdoc schema --mode ops --ops reorder-shape` before authoring the patch.
- `set-slide-background` accepts a picture fill as a slide background, so the picture is stored outside the shape stack. Use `followMaster: true` by itself to inherit the layout or master background. A request that sets `followMaster: true` together with `fill` is rejected. Use `xdoc schema --mode ops --ops set-slide-background` for the accepted fields.
- `xdoc pptx diff` now reports `shapeOrder` changes for uniquely matched top-level shapes and `backgroundPicture` changes for picture-fill settings and embedded media digests. When the background media is unavailable, the report marks that part of the comparison as unsupported. Additions and removals are reported separately from relative order changes.
- `xdoc pptx visual-audit` can report final-PDF glyph samples and point bounds for text extending past a page edge. Confirm findings that involve uncertain gradient paint or have only page-level attribution before changing a shape. Identical reference pixels can still require confirmation if candidate checks raise a finding.
- Edited PPTX files remain readable when ZIP compression would exceed the reader's expansion-ratio limit. In that case, xdoc writes the archive without compression, which can make the output larger.

### Agent previews, exports, and packaging

- When an MCP preview approaches the 8 MiB stdio response limit, the server keeps the longest fitting prefix of eligible inline images in manifest order and may omit optional image details first. Read the complete preview report for the remaining file paths. If the report still exceeds the limit with inline images removed, use the bounded error receipt to check which artifacts were confirmed before retrying.
- PDF exports use more effective compression for repetitive streams and reuse matching image and font streams after checking their bytes and dictionaries. This can reduce output size for decks with repeated artwork or assets across slides. Savings depend on the input deck.
- Cancellation now closes HTML fetch and daemon client connections and cleans up temporary directories used by font probes and downloads.
- The bundled license and command help now describe self-serve local evaluation under the Free limits and the written agreement and signed `xdoc-cli` credential required for commercial production use. See the [CLI license](s8fy/LICENSE).

## v0.30.0 - 2026/12/02

Compared with `v0.26.0` (`82d63a7f5`), through tag `v0.30.0` (`d3e19de53`).

### Patch migration

- **Shape geometry.** Replace `set-shape.position` and `set-shape.size` with independent `x`, `y`, `w`, and `h` fields. Omitted fields keep their effective values. Use `dx` and `dy` to move a shape relative to its current position in the parent coordinate space. Use only one of `x` and `dx` and one of `y` and `dy`. Relative moves require a resolvable starting coordinate. Group edits preserve the group's orientation and its children's coordinate space. Supplied widths and heights must be at least one EMU after conversion.
- **Mutation requirements.** Supply a field that performs an edit. For example, `set-slide-background` requires `fill` or `followMaster`, and `set-run` requires `text`, `font`, or `hyperlink`. For axis lines, gridlines, trendlines, and error bars, use `color` or `width`. Title, series, and point outlines also support dash edits and explicit clears. Query the specific operation with `xdoc schema --mode ops --ops set-shape`, substituting the operation name as needed.
- **Classic chart refresh.** `set-chart-data` and chart bindings in `bind-data` now preserve supported formatting by default, including titles, legends, axes, data labels, and series styles. Pass `preserveFormatting: false` to rebuild a classic chart and check the report for `chart-formatting-reset`. Omit this field for ChartEx targets, including when using legacy flat category data. For classic date axes, use `YYYY-MM-DD` category labels on or after the chart's date-system epoch. A preserving refresh can refuse unsupported workbook-linked formatting, opaque markup, or incompatible combination-chart layouts before replacing the workbook.
- **Saved patches and sidecars.** The patch schema ID remains `pptx-patch/v1`. Review saved edits before retrying or replaying them. A sidecar containing the removed shape fields can fail, and a classic chart refresh with no explicit `preserveFormatting` uses the new default when replayed.

### Agent preview and static checks

- **Preview.** `xdoc json-rpc` now serves `pptx.preview`, and `xdoc mcp` exposes it as `pptx_preview`. Pass `inputPath` and a fresh `outputDir` to render PNGs and receive the `pptx-preview/v1` manifest. Use a one-based `slides` selector such as `"1,3-5"` to select pages, and `contactSheet: true` to request a contact sheet. An explicit `contactOutputPath` must also be unused. If you supply `intent`, use `feature: "convert"` and `outputType: "png"`. Selecting fewer pages still counts the whole input toward Free limits.
- **MCP image content.** `inlineImages` defaults to `none`. Set it to `slides` with an explicit `slides` selector, or to `contact-sheet` with `contactSheet: true`. Returned images follow manifest order without gaps, up to four images, 720 KiB of original PNG bytes in total, and 3,000 pixels per side. Read the manifest for paths to the other PNGs. The full response has a separate 8 MiB frame limit. If it returns `response_frame_too_large`, check `error.data` for `previewExitCode` and any confirmed artifacts before retrying with fewer slides or with inlining disabled.
- **Cancellation and partial output.** Cancel a queued or rendering preview with `$/cancelRequest` in JSON-RPC or `notifications/cancelled` in MCP. Once the host permits publication, use the returned result to determine what was written. On partial publication, both protocols report verified files in `artifacts`. Use a new destination for a retry when a failed call has already written files.
- **Static checks and discovery.** `pptx.vision-check` in JSON-RPC and `pptx_vision_check` in MCP return `pptx-vision/v1`. A slide selection scopes the layout findings, while package checks still cover the full deck. Use preview separately to review rendered pixels. `xdoc schema --command pptx.preview` and `xdoc schema --command pptx.vision-check` expose `agentAccess`. Both actions run through the CLI and stdio protocols. The daemon supports `inspect` and `apply` for its PPTX actions.

### Text, shapes, and tables

- **Replace one literal match across runs.** Use `replace-paragraph-text-range` with `slide`, `shape`, `paragraph`, `find`, and `replace`. Slide and paragraph indices are zero-based. `find` must have exactly one case-sensitive occurrence, counting overlapping occurrences. Pass the exact inspected paragraph as `sourceText` to guard against stale edits. Use an empty `replace` to delete the match. Cross-run edits require equivalent formatting and link behavior and stop at breaks, tabs, fields, formulas, or unrecognized markup. The operation preserves stored frame geometry. Check the result visually for text fit.
- **Replace paragraph or frame text with a style template.** On `set-paragraph` and `set-text-frame`, use `preserveFormatting: true` with `text` to carry over first-run formatting and the corresponding paragraph properties. Use `set-run.text` for individual runs with distinct styles. Replacement can be refused when it would move or discard structured content such as fields or extensions. Review `text-formatting-discarded` risks when rebuilding text without preservation.
- **Create styled objects in one operation.** `add-shape` accepts fill, line, initial text, font, paragraph format, and rotation. `add-text-box` accepts fill, line, bullets, and either plain `text` or structured `paragraphs` with per-run fonts and hyperlinks. `add-paragraph` accepts `format`, and `add-run` accepts `hyperlink`. `add-table` accepts `style` and can infer both dimensions from non-empty rectangular `data` when `rows` and `columns` are omitted.

### Images and asset replay

- **Size and replace pictures.** For `add-image`, use `sizing: "auto-aspect"` to derive an omitted dimension, or `sizing: "contain"` to fit and center the image within both supplied dimensions. If intrinsic dimensions are unavailable, check for `picture-intrinsic-size-unavailable`. The operation uses the supplied bounds and fills omitted dimensions with the 2-inch fallback. `set-image` accepts replacement media through `assetSource` or `bytesBase64` with `mimeType`. Replacement keeps the shape ID, transform, stacking order, animations, and click actions. Crop and mask are retained unless supplied in the same edit.
- **Validate assets after substitution.** Inline `assetSource` images can infer MIME when it is omitted. Expanded pictures, picture fills, and image bullets go through asset preparation after substitution, and SVG resource limits cover supported picture slots and layout bindings. Use `--asset-root` for file-backed sources. Sidecars that need newer image or inline equation asset rules carry a versioned captured patch. An executable that lacks support for that patch version rejects it before editing. Replaying captured media uses the recorded bytes.

### Inspection and diagnostics

- `xdoc pptx inspect deck.pptx --json` includes layout placeholders and text-frame paragraph counts. Run font facts can include resolved size, bold, italic, and color alongside direct values. Classic chart series can include cached `xValues` for scatter and bubble charts and `bubbleSizes` for bubble charts. Treat missing cache entries as unavailable and use the inspected shape ID when names are ambiguous.
- Patch diagnostics give more context for missing shape names and out-of-range indices. Dry-run reports can flag off-slide geometry, chart series with a different number of values than categories, and formatting that would be lost. `pptx i18n-text-plan` continues to take one-based slide numbers and emit zero-based patch indices. Generated `set-run` operations omit `unitId` when the translation has none.
- Validate a proposed edit with `xdoc pptx apply --input deck.pptx --patch patch.json --dry-run --json`. Inspect the written deck before relying on its geometry or formatting in a subsequent patch.

### Conversion and preview cleanup

- Reduced temporary allocations in PPTX parsing and PDF rendering, including chart-cache and gradient processing. Layout previews release their temporary workspace before publishing the PNGs and reporting results.

## v0.26.0 - 2026/11/24

Compared with `v0.25.0` (`838a61af6`), through tag `v0.26.0` (`82d63a7f5`).

### Link inspection and PDF navigation

- **Link reports.** `xdoc extract deck.pptx --parts links --output links.json` includes clicks from rich chart titles with `source` set to `chart-title`, as well as direct shape links and links on visible inherited elements. Direct shape links use `source: "shape"`. The `links/v1` schema adds an optional `action` field, and action-only slide navigation can have an empty `url`. Refresh validators with `xdoc schema --report links/v1` and read `kind` for the classification. First, last, next, and previous actions use the selected page order. At a boundary, an authored fallback URL determines `kind` when present. An action-only jump can still be classified as `internal` even when there is no destination.
- **Link classification and checks.** Relative file paths such as `manual.pdf` and `docs/manual.pdf`, and Windows drive paths such as `C:/manual.pdf` and `C:manual.pdf`, count as file links. Network references such as `//cdn.example.com/file.pdf` count as external; a network reference with no host is classified as unknown and suspicious. `xdoc check deck.pptx --checks links --output check.json` can emit `file_link_present` for file links, including in chart titles and shapes. Resource link totals and policy checks use the same classification. Run checks with the same `--slides` selection as the export when reviewing a subset; classification does not verify reachability.
- **PDF annotations.** Supported rich chart-title clicks become PDF links. Direct slide jumps resolve by their source slide part and are omitted when the destination is outside the export. Directional jumps use the exported page order and can fall back to an authored URL. Inherited text click and hover targets are resolved independently using relationships from the part that defines each target. The link report covers clicks, not hover actions; test hover behavior and named-show routes in slideshow playback.

### Slide comparison

- **`pptx contact-diff` discovery.** `xdoc schema --command pptx.contact-diff` now advertises both source and candidate positionals and shares the command's existing 72 DPI default. Run `xdoc pptx contact-diff old.pptx new.pptx --output diff.png --json`, or use `--source` with `--candidate` or `--final`. Omit `--map` for same-number pairing. Argument errors now identify `contact-diff` and `refurbish-audit` as accepting `--map` and direct `--assume-one-to-one` to `refurbish-audit`.

### Charts in PDF and PNG

- **Main chart titles.** Rich titles preserve paragraph boundaries, alignment, spacing, and supported run styling, including capitalization and gradients on a single centered run. Percentage paragraph spacing uses the resolved font size. Hard shadows can inherit from title defaults, and an explicitly empty effect list clears the inherited shadow. Supported gradients retain their stops, scaled linear geometry, and radial focus. Adjacent runs with matching styles can share a gradient, with fields, links, and line breaks separating paint spans. Automatic plot layout reserves the measured height of non-overlay titles.
- **Axis titles.** Horizontal and rotated axis titles preserve paragraph boundaries and explicit line breaks within the title, including consecutive breaks. Titles placed outside the plot with overlay disabled reserve space using the same multiline dimensions as the renderer.
- **Scatter charts.** Supported trendlines use paired numeric X and Y values and are clipped to the plot. Scatter axes honor valid authored logarithmic bases and omit invalid log coordinates. Enabled equation and R-squared labels with automatic positioning use the last drawable segment and are omitted when no segment is drawable. Explicit label positions take precedence.
- **Category axes and line charts.** Multi-level labels preserve sparse leaf positions and fit parent labels to their category spans in separate bands. Non-stacked 2D line charts honor the gap, span, and zero settings for blank values while keeping category positions. Major and minor category gridlines follow their respective tick positions on line and area charts, including on ordinal scales. Combo charts draw category grids behind the series, draw shared grids once per axis, and keep independent axes separate. A drawable line or area layer supplies the shared grid when a bar layer has fewer cached categories. An empty line or area layer leaves the bar layer free to draw it.
- **Other chart layouts.** Box-and-whisker outliers use their series color, with extra room for visible outliers at automatic axis bounds. Treemap tiles preserve relative leaf areas. Sunburst labels wrap or are omitted according to the available room, and automatic label colors can adapt to the sector's contrast. Compact radar charts refine automatic tick intervals for fixed ranges and honor explicit major units.

### Text and equations in exports

- **WordArt.** PDF and PNG render eligible single-line `textArchUp` and `textDeflateBottom` text with supported tracking, kerning, underlines, strikethroughs, and hard shadows. Multiple paragraphs, right-to-left or bidirectional text, lists, text gradients, outlines, glow, reflection, and blurred shadows use ordinary text layout instead of the warp. Wrapped `textDeflateBottom` paragraphs also use ordinary multiline layout. Check affected slides visually, since ordinary layout does not preserve the warp. `textArchUp` stays visible in vertical clip and ellipsis modes, and render audits measure overflow from the warped ink. PDF link rectangles follow the warped lettering, and PDFium can extract the source text without duplicating the shadow text.
- **Visual comparison.** `xdoc pptx vision-diff` uses individual WordArt ink bounds where available when checking for chart-title collisions. The render audit now projects text and chart-title bounds through the same transforms used to paint them, including shape and enclosing-group rotation. Rerun the comparison for rotated slides. Downgrading an estimated text-fit issue still requires rendered evidence that the text fits inside its frame.
- **Text layout.** Line fitting uses corrected advances for Arabic contextual ligatures. Right-to-left text handles numeric hyphens across runs and aligns default tabs from the reading edge across explicit line breaks. Vertical text honors disabled East Asian punctuation restrictions, while sentence-ending punctuation can stay with its word even when those restrictions are disabled. When authored Geeza Pro lacks a glyph, the renderer can use Cambria for covered Latin characters and Cambria Math for the minus sign if those fonts are available.
- **Equations.** Inline fractions use their logical advance for text layout. Rendered PPTX matrices use one em between columns at the matrix's effective size and fit brackets to the visible ink. Tabs and line breaks in equation text marked `xml:space="preserve"` contribute spacing in rendered math and produce `\space` in exported LaTeX. Regenerate affected JSON, Markdown, plain text, and resource exports if automation consumes their formulas. Slide titles and outlines in map exports can also change when they contain equations.
- **Pattern fills.** PDF and PNG use the corrected 8 pt by 8 pt repeat tile for `pct40`.

### Checking upgraded output

- Regenerate affected pages with `xdoc convert deck.pptx --to pdf --output out.pdf` or `xdoc pptx preview deck.pptx --output-dir previews --json` before carrying forward layout workarounds or comparing with stored images. For linked or shadowed WordArt, verify the PDF link destinations and check the extracted text with `xdoc pdf extract-text out.pdf --engine pdfium`.

## v0.25.0 - 2026/11/21

Compared with `v0.23.0` (`812138203`), through tag `v0.25.0` (`838a61af6`). These notes cover CLI behavior and shared engine changes used by the CLI.

- **Default tab spacing in PDF/PNG increased from 36 pt to 72 pt** for paragraphs without authored tab stops or a `defTabSz` setting. Explicit `tabLst` stops and `defTabSz` values, including `0`, are respected. Regenerate PDF or `xdoc pptx preview` output to check alignment on slides that rely on default tabs.
- Newly authored fade exits retain their final opacity on completion. For `fade-out` or `effect: "fade"` with `phase: "exit"`, `set-slide-animations` writes `fill="hold"` on `p:animEffect/p:cBhvr/p:cTn`.
- PDF/PNG exports now space points by elapsed days on continuous date axes in 2D line and area charts, including compatible combo layers, and fit trendlines using cached date serials. Calendar axes support the 1904 workbook epoch (`c:date1904`), separate day, month, or year units for major and minor ticks and grid lines, and tick and label placement at explicit crossings.
  - Supported source-linked formats control date labels. Unsupported formats fall back to ISO `YYYY-MM-DD`, and month and weekday names are rendered in English.
  - Missing dates leave gaps. A nonempty invalid or out-of-range date invalidates the layer's date coordinates. A shared axis can still use dates from other layers and omit the affected layer's points. Two valid explicit bounds can also keep a calendar axis visible without data points. Without a usable date range, rendering falls back to ordinal categories.
  - Line and area layers with the same category axis ID share a calendar scale. If a bar or column layer uses that ID, those layers share ordinal category slots and ignore day-based trendline forecast offsets.
- Corrected PDF/PNG chart painting and value/category scaling across multiple chart families:
  - Zero-length bar and column segments (such as zero values in clustered, stacked, or percent-stacked charts) no longer paint 1-point bars, fills, shadows, or outlines, while preserving categories, data labels, and minimum nonzero bar sizes.
  - Bubble charts now preserve fill and outline opacity in PDF graphics state without leaking alpha to subsequent strokes or points.
  - Style 10 stock charts (`upBars`/`downBars`) now resolve theme-tinted automatic fills and theme text outlines (matching style 2 defaults) while honoring explicit fill, `noFill`, and line width.
  - Combo charts with automatic line markers use the global series theme palette for marker fills and outlines in both plots and legends, keeping explicit marker overrides and connecting line pens.
  - Crowded horizontal histogram interval labels stagger into two rows when measured bin width and frame height permit (reserving the extra row in plot layout), preserving single-row layouts, explicit rotations, and existing narrow-frame fallbacks.
  - Box-and-whisker charts ignore nonfinite values, derive automatic value-axis domains from visible marks only (whiskers plus mean markers and outliers only when enabled), and size box widths from the authored category gap width.
  - Compact radar charts with explicit finite `min`/`max` bounds and no explicit `majorUnit` fit radial numeric tick labels more closely when an outer partial interval leaves the rim unlabeled; explicit `majorUnit` values remain authoritative.
  - 2D contour charts with centered category slots (`crossBetween="between"`) and no explicit plot-area outline now draw the two outer closing frame lines opposite the category and series axes. Single-interval 2D contour and 3D surface legends (linear and logarithmic) now include the terminal swatch and preserve authored `bandFmt` settings and legend-entry deletions.
  - 3D horizontal bar charts draw enclosing back/side wall frame strokes behind the bars based on projected face visibility (omitting edges already drawn by the floor). 3D category labels with explicit `low`/`high` placement honor reversed value axes, and 3D surface depth labels choose horizontal side placement from camera and projected depth direction while respecting explicit rotations and collapsed depth axes.
  - 2D column corner legends budget top clearance against final axis-label bands and fall back to top padding plus side reservation when reserving the full legend block above the plot would leave too little vertical room. Manual `factor`-positioned plot areas clamp to keep axis-label insets inside the chart frame without distorting explicit `edge` far boundaries or shrinking the authored inner plot size when the frame is exhausted.
  - Regenerate affected PDF or `xdoc pptx preview` output before applying manual axis, legend, or label workarounds.
- Improved PDF/PNG text layout, Arabic/RTL shaping, mixed-script wrapping, decorations, and emoji selection:
  - Arabic contextual forms and lam-alef ligatures now inform line wrapping and bidirectional layout, while preserving logical Unicode text.
  - Mixed-script runs whose embedded font covers only part of the text (for example, an Arabic font missing Latin glyphs) now fall back per character to standard PDF WinAnsi fonts for missing WinAnsi letters, digits, and punctuation while keeping supported glyphs in the authored face.
  - Mixed-script line wrapping keeps digits grouped across ASCII and fullwidth numeric and clock separators (including `:`, `：`, `．`, `，`, and `／`, while still ending an alphanumeric identifier before a fullwidth comma) so clock times wrap as a unit, and allows a fresh Latin token after CJK closing punctuation.
  - Hanging list markers clamp to the frame's reading-start edge with their reserved first-line gap while preserving continuation margins. Tab stops stay aligned across hard line breaks, including RTL text on the default tab grid.
  - DrawingML wavy underlines (`u="wavy"`) are now preserved and rendered as a bounded filled zigzag vector path in PDF output, independent of strikethrough. Superscript and subscript runs retain their authored nominal point size in the parser while PDF applies baseline scaling (`0.65x`, leaving `0%` shifts unscaled) and calibrated vertical shift at render time.
  - PDF text glow now uses a rounded spread kernel with calibrated blur and spread below selectable foreground text.
  - Bitmap emoji in PDF can now be selected, copied, and extracted as Unicode text for sequences up to 512 UTF-16BE bytes.
- Improved OMML equation extraction and PDF vector math typesetting:
  - OMML whitespace marked `xml:space="preserve"` on `m:t`, including whitespace-only runs, is retained in rendering and exported as `\space` in LaTeX.
  - In display equations, n-ary operators honor explicit `m:limLoc` values (`undOvr` for above/below, `subSup` for side limits). With no explicit setting, integrals use side limits and other large operators use above/below limits. Exported LaTeX can wrap Unicode operators in `\mathop{...}` with `\limits` or `\nolimits`. Inline formulas and nested script positions can use `\nolimits` even for explicit `undOvr`.
  - The LaTeX changes affect `xdoc convert` with `--to json`, `--to md`, or `--to text`, and `xdoc extract --parts resources` (`resources.math[].latex`). Slide titles and outlines in `xdoc extract --parts map` can also change when they contain formula text.
  - PDF display equations can use larger glyph variants from fallback fonts with OpenType `MATH` tables. Multi-glyph assemblies remain unsupported. Short radicals keep proportional hooks, nested fractions use tighter spacing, and tall delimiters retain their stroke weight. Inline formulas use their measured width so surrounding text can wrap more accurately.
- Corrected preset shape geometry, Office pattern fills, and SVG picture strokes in PDF/PNG output:
  - `roundRect` now draws four quarter-circle corner arcs derived from the shorter side and the clamped DrawingML adjustment (`0`–`50000`, falling back to a rectangle at `0`). `leftRightCircularArrow` now dispatches to the shared circular-arrow geometry generator; both circular arrows join at exact ellipse crossings and handle collapsed zero radii. `upDownArrow` derives head height from the shorter side (capped at half height) and closes cleanly to a diamond when the heads meet. Malformed, underscore-containing, or nonfinite `a:gd` adjustment values are ignored so preset defaults stay in effect.
  - Pattern fills `wdUpDiag`, `ltDnDiag`, `ltUpDiag`, and `pct40` (alongside `pct20`) now match Office's physical lattice and 1pt square sample tiles, and disjoint opaque rectangular pattern cells are batched into a single PDF fill operator to avoid viewer subpixel seam thickening.
  - Non-scaling strokes (`vector-effect="non-scaling-stroke"`) in SVG pictures with explicit absolute root `width`/`height` (and no inline CSS size overrides) resolve their pen in the SVG viewport before the Picture frame's anisotropic fit; responsive SVGs, converted EMF/WMF metafiles, and fill consumers retain assigned-viewport behavior.
- Development builds using the repository trust profile report a new `authContract.trustProfileSha256` in `xdoc schema` because the profile adds a local SDK development issuer key. Refresh pinned digests for automation that uses those builds. Production builds derive their digest from the approved trust manifest.

## v0.23.0 - 2026/11/19

Compared with `v0.22.0` (`80bf93e7e`), through tag `v0.23.0` (`812138203`). These notes cover CLI behavior and shared engine changes used by the CLI.

- HTML-to-Markdown conversion now uses the embedded parser for legacy HTML normalization. If compact serialization fails, conversion continues with the decoded HTML and emits `html_legacy_normalization_skipped`. For example, Windows-1252 text keeps its accents when an attribute name prevents serialization. Use `--report` to capture the warning in batch automation and review the resulting Markdown.
- Slide backgrounds now resolve solid and gradient theme fills referenced by `p:bgRef`. Layout and master references to the theme's background fill list can also resolve pictures using the selected theme's image relationships, with raster fallback when the referenced SVG is missing. Inherited backgrounds use the slide's effective color map, including for picture duotone. A slide without an explicit color-map override keeps the layout mapping.
- An explicit `p:bgRef` that cannot be resolved, a reserved index (`0` or `1000`), or an explicit no-fill background now produces white. A missing background definition still allows inheritance. PDF output also uses white when a background gradient has no resolvable stops. When normalizing DrawingML gradient stops at the same position, the PDF renderer keeps the last authored color. PPTX-to-JSON summaries can now report a `background` where a theme reference previously went unresolved.
- Classic charts using style 2, including when the style is omitted, use the effective theme's `tx1` color for automatic axis lines and ticks in supported 2D Cartesian and contour charts, and for automatic radar ticks. Chart-local color mappings override the matching slide mappings. Color resolution now supports DrawingML HSL and recognized preset colors in theme slots.
- PDF rendering preserves stroke opacity on the affected axis lines and tick marks, including supported 3D ticks. A zero-width contour axis stays hidden along with its ticks. Regenerate PDF or `xdoc pptx preview` output for affected slides before applying manual color or visibility workarounds.

## v0.22.0 - 2026/11/13

Compared with `v0.21.0` (`dcce9c1cb`), through tag `v0.22.0` (`80bf93e7e`). These notes cover CLI behavior and shared engine changes used by the CLI.

- `pptx i18n-text-plan` now considers complete local paragraph and run style declarations, including nested color, font and effect properties, when identifying visible style boundaries. Translations previously planned as a single style may now require review or explicit mapping. Differently authored inherited styles are not assumed equivalent; inspect the plan before applying its patch.
- **Translation input migration:** an explicit `targetSegments` entry for a source run group containing non-whitespace text must itself contain non-whitespace text. A previously accepted empty segment is rejected; redistribute the translated phrases among the source groups instead of erasing a meaningful style boundary.
- `pptx i18n-style-diff` independently checks text occupancy in changed mixed-style paragraphs, including supported slide, table, chart, notes and shared-template parts. A meaningful source style group emptied in the candidate produces a `visible-style-emptied` blocker even if the remaining style XML is unchanged. Unreadable paragraph structure and changed paragraph counts can also block the check. Same-style continuation runs may still be consolidated without emptying the group.
- The `pptx-i18n-style-diff/v1` report now includes `textStyleMapping`, with a mapping ID, part, paragraph index, referenced slides, source and candidate text, and style-group details for changed mixed-style paragraphs. Update strict report consumers to accept the expanded schema. Review every mapping's phrase-to-style alignment against the source and candidate previews; non-empty groups and `status: pass` do not establish semantic alignment. Embedded workbook contents remain outside this style check and require separate validation.

## v0.21.0 - 2026/11/12

Compared with `v0.20.0` (`918276739`), through HEAD `dcce9c1cb` (source version `0.21.0`). These notes cover CLI behavior and shared engine changes used by the CLI.

- `add-equation` now typesets supported LaTeX into SVG vector paths in the default and `rendered` modes, replacing the previous SVG containing literal LaTeX text. One-shot and cooperative daemon patch execution use the same typesetter. The obsolete `formula-fallback-svg` risk is no longer emitted; this does not establish visual fidelity for a particular equation.
- Expanded `native-omml` equation creation to compose sequences, grouped expressions, fractions, square roots, paired parentheses/brackets, combined subscripts/superscripts in either order, and sum/product/integral bodies and limits. For example, `E=\frac{a}{b}+x_i^2` retains all terms. Native editable math and built-in rendered math use the same bounded parser. A sum or integral body stops at the next top-level additive or relation operator; use braces when a larger expression belongs to the body.
- **Equation migration:** built-in parsing rejects unknown commands, malformed syntax, trimmed input longer than 65,536 UTF-16 units, and nesting deeper than 64 without output bytes. Rendered mode no longer falls back to drawing source text. Full TeX, environments, and user-defined macros are unsupported. Use `mode: "rendered"` and supply externally typeset SVG with `bytesBase64` or `assetSource` when the built-in subset is insufficient; supplied SVG bypasses LaTeX parsing and retains its bytes. Rendered `w`/`h` now define a centered contain box that preserves a known SVG aspect ratio; SVG without an intrinsic ratio keeps the explicit frame. Recheck equation placement after upgrading. The schema's derivative example also now uses the correct LaTeX escaping.
- Corrected equation extraction to retain combined subscripts/superscripts, group compound script bases, and escape literal reserved characters such as `%` in generated LaTeX. Removed duplicate operator spacing in vector math rendering and adjusted upper side limits to clear operator outlines. Recheck extracted math and affected PDF/PNG previews before adding manual spacing workarounds.
- New marker-only scatter charts now explicitly suppress connecting series lines while keeping marker borders independently styleable. Imported marker-style charts retain their existing connection visibility; replacing XY data preserves that visibility by series position, and newly added series default to unconnected markers. Data replacement rebuilds chart XML and does not preserve other chart formatting. Inspect and preview the result when replacing data in a styled chart.
- Scatter and bubble chart PDF rendering now chooses automatic horizontal numeric tick density using the chart frame and label measurements. Explicit major units remain authoritative; axes with both finite endpoints explicitly set retain the existing automatic interval budget. Re-render affected PDF/PNG output before retaining manual tick-density workarounds.
- Native PDF font preparation now supplements the primary Unicode fallback with complementary local or cached font faces that cover missing glyphs, including relevant slide and chart text. The supplementary search does not download fonts and does not replace the primary math fallback. Coverage still depends on available fonts; preview multilingual output rather than assuming every Unicode character is supported.
- Fixed `populate-slide` and layout bindings in `bind-data` when they append slides: image content-type declarations and layout overrides written during the fill are retained instead of being overwritten by a stale batch snapshot. Presentation metadata and slide IDs remain batched during repeated appends. Retry affected patches and check the resulting package before applying raw XML repairs.
- `xdoc schema` now exposes authorization contract version `2026.11.08`, including the independent `writer-pptx-export-v1` SDK profile (`pptx-writer`, feature `pptx-export`). SDK profiles identify the quota subjects through `freeQuotaSubjects`: Converter uses `compressed-input`; Writer uses `final-output` and `read-only-input`. Read profiles by ID and product rather than assuming a three-entry array or treating Writer quotas as native CLI quotas.

## v0.20.0 - 2026/11/06

- Corrected `pdf` and `pptx` help routing when options precede the action. For example, `xdoc pdf -i - render --help` returns render help; help before the action, or a lone `-` in the action position, returns command help. Tokens after `--` remain literal, so `--help` there does not prevent execution.
- Unified integer option reads with the command parser and aligned completion handling. Regenerate scripts with `xdoc completions <shell>` (`bash`, `zsh`, or `fish`) after upgrading; Bash falls back to filenames when no command or option matches, while Zsh also supports attached option values and paths containing spaces.
- Restored matching examples in non-minimal operation views, such as `xdoc schema --mode ops --ops set-shape`. The index documents required/optional fields and constraints; request the operation view for its level and full schema. Minimal or explicitly field-filtered views still omit examples.
- Corrected disclosure of existing 3D model host geometry editing: recognized object-mode hosts can move or resize while retaining scene and cached raster content; window-mode resizing requiring a new raster is rejected. Inspect and dry-run the existing host before changing it. Scene, camera, and material authoring remain unsupported.
- Corrected Shape/Text 3D and surface-chart rendering limits to describe the implemented bounded paths. Reading or preserving 3D declarations does not grant a 3D writer; verify important visible results against an independent reference.
- Clarified `patch-ooxml` safety in capability discovery: ordinary raw mutations require `--allow-raw-xml` opt-in and have no source-digest guard. Guarded repairs do not require that opt-in and have action-specific preconditions; existing relationship parts require `expectedPartSha256`, retargeting additionally requires `expectedTarget`, and creating a missing relationship part accepts only add without a part digest. Validation does not establish semantic or visual safety.

## v0.19.0 - 2026/11/05

- Added `xdoc completions <shell>` for Bash, Zsh, and Fish, generated from command/action contracts, option aliases, and supported value choices. The command writes a script to stdout; loading or installing it is a separate shell operation.
- A bare `xdoc` now displays root help. Nested help topics and help requested with an unfinished integer option, such as `xdoc pptx preview --dpi --help`, are handled as discovery requests.
- Hardened integer syntax and overflow checks before dispatch, preserving product-specific range checks and published exit codes. Explicit option intent is taken from supplied arguments rather than parser defaults.
- Improved default conversion routing for leading options and literal filenames, including filenames resembling command names. Use `--` for literal operands that could otherwise be interpreted as flags.
- Restricted single-value operands such as the daemon action and completion shell to one value; remove surplus operands instead of retrying an unchanged argument error.

## v0.18.0 - 2026/11/02

- Corrected projected and top-view surface rendering for continuous gradients, alpha, lighting, reflections, camera transforms, category slots, and reversed category/depth axes. PDF rendering reuses gradient resources within each chart.
- Corrected ordinary 3D chart axis origins and category crossings, authored axis pens, deleted frame strokes, negative bar colors, and accumulation of imported stacked line ribbons.
- Adjusted automatic 3D plot fitting and surface legend rows. Re-render affected charts before retaining manual camera, axis, or label workarounds; compare the actual chart with a reference when fidelity matters.
- Restored native size optimization and kept Linux x64 release builds and packaged-executable checks on the Ubuntu 24.04 baseline.

## v0.17.0 - 2026/10/28

- Improved automatic 3D plot fitting, surface legends, tick density, and label rotation using projected reading space. Restored legacy automatic dark chart backgrounds and retained dark chart text.
- Corrected categorical label sides, horizontal bar titles and tick density, compact histogram boundary labels, logarithmic contour band density, and signed area profiles and negative domains.
- Preserved distributed text alignment and inherited Latin word-break policy, and improved table-cell paragraph layout and scaled arrowheads. Recheck wrapping and line boundaries in affected PDF/PNG output.
- Improved picture handling for supported RGB/RGBA TIFF assets, EMF alpha bitmaps, direct picture fills, and embedded SVG raster images; retained authored text frames and corrected symbol colors and mappings.
- Reduced native font discovery I/O by reading font metadata without loading complete font files during discovery.

## v0.16.0 - 2026/10/26

- Added `xdoc pptx set-font deck.pptx --chinese "Font Family" --output normalized.pptx` and the `set-font` patch operation. Choose exactly one of `--chinese` and `--east-asian`; use `--dry-run --json` to examine selections before publication.
- Chinese font selection follows inherited language and Han-text evidence while preserving Japanese/Korean text; normalization covers supported native text, table, chart, and theme font slots. Review `selectionStatus`, `inferredSelections`, `ambiguousSelections`, and `findings`: `fontAvailability` and `visualFit` remain `not-evaluated`, so preview the result.
- Preserved opaque extension payloads during font edits and language inference, and reused style snapshots during normalization.
- Corrected surface fill/outline ownership, wireframe and automatic pens, legacy gray palettes, edge-on mesh outlines, and independent axis crossings. Area paint is clipped and true out-of-range line markers are suppressed while near-boundary markers are retained.
- Improved horizontal category label fitting and explicit label spacing after plot reservations; retained ordinary-shape no-fill inheritance and direct-fill overrides.

## v0.15.0 - 2026/10/24

- Improved column, line, area, and horizontal chart label fitting, automatic narrow positive/logarithmic domains, ticks anchored to explicit bounds, and signed percentage area/3D stacks. Category abbreviation retains the underlying source labels and data positions.
- Corrected grouped text transforms and reflections, SmartArt rendering, complete glyph outlines, and legacy symbol blanks in PDF output. Review affected pages before applying additional geometry or font substitutions.
- New standard and exploded doughnut charts explicitly write a hole size of 50. Use `set-chart.plot.holeSize` to change it; 50 is the xdoc authoring default.
- Explicit doughnut data-label positions are rejected. Omit the position field and use the supported chart defaults rather than supplying a position intended for another chart family.

## v0.13.0 - 2026/10/20

- Improved PDF text tabs, saved glyph sizing, language-based font fallback, and vertical anchors for shape autofit. Corrected merged table anchors and MathType baseline handling.
- Corrected EMF picture/font semantics and WMF text alignment, viewport mapping, and font sizing under mirrored coordinates.
- Corrected contour chart geometry and lighting, and no-fill style-reference parsing. Regenerate previews of affected imported artwork and charts before deciding whether content needs editing.

## v0.12.5 - 2026/10/18

- Added `pptx apply --detail summary`, including dry runs, to limit report size. Semantic before/after strings over 1024 UTF-8 bytes are replaced with `valueSummaries` containing their JSON Pointer, byte count, SHA-256, and a preview of at most 128 Unicode scalars. Full remains the default; patches, candidate validation, and sidecars retain complete values.
- Improved daemon responsiveness through cooperative inspection, patch execution, conformance checks, and audits, while retaining serialized mutation and failure atomicity. Reused scoped theme data, byte-budgeted inspect reports, and exact-input baseline audits.
- Reloaded input bytes after external same-inode writes and serialized cold inspect model construction to bound concurrent memory. Cache hits can bypass the work lock.
- Changed large daemon response buffering to avoid repeated full-prefix copies, preserving response decoding/error behavior. Session removal also releases derived caches; existing daemon workflows can benefit without changing their report consumers.

## v0.12.3 - 2026/10/17

- Added `textLayout` to `set-run` and `replace-paragraph-text`; other text operations do not accept it. The default `respect-autofit` keeps normal authoring behavior. Both translation patch serializers explicitly emit `preserve-geometry` to retain stored coordinates, sizes, and autofit settings without requesting new implicit reflow.
- A reflow already pending for the shape, from explicit autofit or an earlier ordinary edit, still measures the final text. `preserve-geometry` does not cancel that request or guarantee text fit; inspect overflow and preview the translated deck.
- Reduced repeated XML parsing during text reflow while retaining candidate validation and atomic failure handling.

## v0.12.2 - 2026/10/16

- Applied caller intent and strict authorization constraints to PPTX slide previews through PNG conversion. Use `--require-entitlement` and `--require-unwatermarked` when required, or an explicit `--intent` document instead of those flags; argument failures are resolved before creating preview output.
- Disclosed the two modes in help and schema: ordinary slide preview binds to `convert/png`; `preview --layout` also creates an editable candidate, uses its admitted `modify/pptx` intent, and carries those frozen constraints into PNG rendering. Choose the binding for the requested mode rather than assuming every preview is an authorization-free read.

## v0.12.0 - 2026/10/16

- Improved slide-copy preservation of presentation text defaults, language, and selected slide navigation; isolated copied chart data and notes, and SmartArt data during shape duplication. Preflight and execution now share inherited-text preparation, so unsupported inherited relationships are reported before allocation.
- Resolved connector bindings from native preset/custom geometry. Each `add-connector` endpoint requires either both coordinates or a shape/site binding; a binding takes precedence over fallback coordinates. Improved group/connector geometry and synchronized existing model-host fallback bounds.
- Corrected OLE preview identities and displayed bounds, and removed unreferenced OLE relationships on removal. Ungrouping that would discard alternate content is rejected before mutation.
- Added `patch-ooxml` action `repair-preset-adjustments` for explicitly adopted, unambiguous constant-guide repairs. Supply the unchanged `expectedPartSha256` and explicit `repairs`; unknown or ambiguous content is rejected. The shared element-repair definition also supports an optional element digest for child-order repair.
- Tightened authoring validation: layout types use canonical tokens such as `cust`; ordinary slide placeholders reject notes/handout-only `hdr` and `sldImg`; invalid underline values, explicit area-chart label positions, and duplicate XML attributes are rejected. Refresh generated patches against the installed operation schemas before retrying.
- Improved chart title font updates and classic chart palette ownership, and PDF output for hierarchy text, surface outlines/height/intervals, error labels, automatic negative/zero ceilings, legend wrapping, and numerical precision.
- Reduced visual-audit false positives by excluding invisible/clip-only text and synthetic chart positioning frames from authored-frame checks while retaining visible glyph checks.

## v0.11.0 - 2026/10/14

- Added focused discovery: use `xdoc schema --command pptx.preview` for one command/action, `--report pptx-diff/v1` for one report, or `--mode capabilities` for a workflow inventory. Command/report slices include transitive root schema references and a full-contract `schemaDigest`; the inventory is not a validation schema. Command/report selectors cannot be combined with operation-mode selectors.
- Added `--field-date YYYY-MM-DD` and `XDOC_FIELD_DATE` to freeze dynamic document date fields for reproducible renders; the flag takes precedence. Render context is recorded in reports/manifests and does not change authorization time. Native bitmap cache identities are bound to actual PDF SHA-256 content.
- `pptx diff before.pptx after.pptx --json --output evidence.json` now retains full evidence from the same comparison even when stdout is a summary. Reports include input hashes and `fullEvidence` path/hash metadata. Existing evidence is left untouched: choose a new output path; this action does not accept `--overwrite`.
- Updated authorization discovery to `commands.auth.subcommands.<action>.ioContract.stdout.schemaRef` and root report references, replacing the former auth report locations. Comparison schemas now accept signed extents and describe typed summary/full structures. Refresh cached schemas; historical sidecar report objects remain embedded historical data.
- Improved PDF charts for histogram bins/counts/palettes, axis titles, hierarchy labels, negative headroom, logarithmic/reversed surfaces, 3D bar defaults, marker inheritance, and number formats with literal affixes and General sections.
- Corrected text decorations, list marker paint, grouped/overflow text geometry, regional table borders, per-picture opacity/outlines, raster tiles, short/curved endpoint markers, non-scaling SVG strokes, formulas, and complete emoji-cluster fallback. Preserved cached SmartArt text frames and margins during host reflow.
- Updated demo watermark wording to `structurify.io`. Watermarked output remains demo output; a visual comparison must account for that visible change.

## v0.10.0 - 2026/10/11

- Improved radar scale/legends, blank contributions in stacked lines, rounded SVG clips, blurred shape reflections, gradient weights, pattern/picture fill coordinates, and depth-axis font coverage in PDF output.
- Preserved explicit formula limit placement, inherited text numbering/styles, and preset arc angles on unequal ellipses.
- Improved cached pyramid fitting only for admitted complete layouts; conditional child layouts and unsupported cases retain cached geometry. Re-render resized diagrams to decide whether any manual layout adjustment is still necessary.

## v0.9.0 - 2026/10/09

- Preserved multi-column shape text and grew overflowing PDF text columns to a shared height. Retained line-break controls and authored ASCII-hyphen break opportunities; recheck long text and column admission before changing font sizes.
- Resolved shared table borders once and corrected their paint order, avoiding conflicting cell-edge rendering.
- Corrected automatic chart domains and horizontal 3D bar axes/series geometry, and reflowed supported cached SmartArt when its host is resized.
- Preserved authored fonts in plain text boxes and explicit placeholder identities during parsing.

## v0.8.0 - 2026/10/08

- `pptx inspect` now aggregates logical animation effects at effect boundaries, retaining all shape targets and raw source metadata and reporting unattributed timing separately. Use the returned effect IDs and editability diagnostics when planning updates; logical effect counts do not establish safe mergeability.
- Extended `set-slide-animations` with fixed whole-shape `box` and `dissolve` entrance/exit profiles and finite modifiers. Direction, paragraph/level builds, and indefinite repeat are outside these profiles; inspect imported variants before attempting stable-ID edits.
- Hardened safe-edit checks for complete timing sequences, duplicate IDs, surviving time-node references, wrapped/foreign/multiple timing carriers, and group compatibility. Unsupported carriers remain preserve-only; rejected shape removal and animation edits do not publish partial mutations.
- Preserved timing coordinates, conditions, exit boundaries, and unrelated extension metadata during supported edits, and restored native SmartArt hierarchy spacing.

## v0.7.0 - 2026/10/06

- **Migration:** `convert`, `extract`, and `check` use `--slides`/`-s`; the singular `--slide` is removed. Font `letterSpacing` now requires an explicit point string, such as `"1.25pt"`, or null to clear the local value. Numeric raw values are rejected; decimal values round to centipoints with exact halves away from zero.
- Resolved `slide-copy` and `apply-brand` inputs by argument position rather than equality with option values. Supply the target/input once, either positionally or with `--input`; duplicate or empty identities are rejected.
- Sidecar paths must differ from inputs and the primary PPTX, including aliases, and existing sidecars require `--overwrite`. If a late sidecar write fails, inspect `primaryOutputPublished`, `outputUntouched`, `output`, and `blockedOutput` before recovery: the primary output may already exist, and publication is not a two-file transaction.
- Preserved symlink/parent traversal semantics within asset containment checks and literal backslashes in POSIX output paths, including newly created parent directories.
- Clarified that an explicit no-fill background stops inheritance. Improved PDF rendering of stock/bubble/hierarchy charts, deleted and percentage labels, supported uncached SmartArt processes and organization layouts, authored audio icons, implicit kerning, text gradients/glow/reflections, shape effects, and bounded 3D projection.

## v0.6.1 - 2026/10/01

- Materialized requested shape autofit during native authoring using resolved font metrics. Supported horizontal single-column rectangular frames preserve constrained width and anchors; unsupported requested layouts or missing glyph metrics fail atomically, including dry runs. Untouched imported frames and theme-remap geometry stay preserved.
- Guarded `set-run` operations carrying `sourceText`, `sourceHash`, or `unitId` require a stable UInt32 shape ID from inspect, not a name/query or array index. Errors distinguish selector prerequisites from stale-content conflicts and expose `field`, `reason`, `opIndex`, and optional `unitId` details.
- Guarded text edits must be top-level operations: reached nested guarded `set-run` and nested `replace-paragraph-text` fail before mutation, including macro/loop/recipe expansion. Unguarded nested edits and normal unchosen-branch/try behavior remain supported; place translation guards in top-level `ops`.
- Routed path-backed patch assets through a bounded canonical-root reader and tightened missing/symlink/root-change diagnostics. Keep assets inside the admitted root and resolve path errors before retrying publication.
- Preserved slide-owned SmartArt identities during copying, encoded histogram bin values for Office, corrected table RGB styles/banding and WMF ellipse centers, and improved Office font resolution and exact font-collection face matching. Invalid text box lengths now identify the failing field more precisely.

## v0.6.0 - 2026/09/29

- **Migration:** use `--to md`, `--to text`, and `--checks compat`; the retired `markdown`, `txt`, and `compatibility` tokens are rejected.
- Replaced `add-freeform`'s points/scale representation with explicit `x/y/w/h` and a local `path` viewport containing integer `move`, `line`, `cubic`, and optional `close` commands. Inspect exposes modeled paths and semantic diff detects control-point changes; unmodeled geometry remains preserve-only. SVG strings, quadratic/arc commands, clipping, and automatic fitting are outside this contract.
- Added sparse `font.kern` point thresholds across supported text/table/chart targets, including direct/effective inspection. Use a point string from `0pt` through `4000pt`, or clear the local value to inherit; actual kerning depends on the font and renderer, and zero does not guarantee enabled kerning.
- Added inspection and preservation of local shape/group/text-body 3D declarations with owner identity, raw units, and diagnostics. Added bounded surface, bevel/extrusion, lighting, and text-shadow rendering paths; declaration recognition does not enable 3D authoring or complete Office visual parity.
- Extended `set-slide-animations` with finite grow/shrink, signed spin, native fly, and straight motion-path profiles. Supply the effect-specific scale, degrees, or slide-fraction offset; omit `effect` on timing-only stable-ID updates to preserve amplitude. Imported complex timing remains preserve-only.
- Extended `set-slide-transition` with 19 additional P14 types and type-specific parameter validation, including honeycomb, flash, directional families, ripple, glitter, shred, flythrough, reveal, prism, and wheel-reverse. Query each type's parameters before generation; inspection retains raw/provenance diagnostics and full UInt32 `advanceAfterMs`. Authoring, preservation, and playback coverage are separate capabilities.
- Improved OPC-based part/theme resolution, including nonstandard paths, and added full-package integrity facts to compatibility preflight. Read `checks.compat.details.packageIntegrity.scanStatus`, `passed`, and nullable `issueCount`; Markup Compatibility readability alone does not certify package/schema validity.
- Bound translation planning and anchor drafting to the source package's ordered slide parts. Shape text-plan units must retain the scan's non-empty top-level `part`; do not infer it from slide numbers or candidate filenames. Stale part identities, including equal-text slide reorders, are rejected before planning artifacts are written; rescan the changed source before rebuilding a plan.
- Improved slide-copy owner isolation, shared-image cleanup on shape removal, and layout-copy preflight. `set-theme` finds ordinary themes by OPC content type while preserving theme overrides and explicit object formatting.
- Corrected PDF chart data/labels/layouts, SVG Unicode/strokes/clipping, picture/pattern/gradient fills, table geometry/borders, mixed-script text and overflow, formulas, video posters, EMF/WMF artwork, shadows, and bounded 3D surfaces. Preview fixes apply to the supported cases; use independent visual evidence for important delivery decisions.

## v0.5.0 - 2026/09/11

- Added ISO Strict support when reading namespaces and relationships, including Strict percentage values and renamed/default namespace prefixes. Parsing, inspection, editing, and compatibility checks use the same namespace identities.
- Inspect now reports `presentation.conformance`; compatibility preflight reports conformance separately from readability. Existing relationship spellings are retained. New content uses Transitional forms and can make a Strict package mixed; inspect the result when conformance matters.
- Added `part-graph` findings for invalid part relationships, missing required parts, forbidden duplicates, content types, and data references. Apply/dry-run report newly introduced issues; full semantic/vision checks report remaining package issues. These findings do not automatically repair the file.
- Corrected repeated core-properties relationship creation for package-absolute targets and reduced avoidable contract, border, and SVG allocations.

## v0.3.12 - 2026/09/10

- Added `xdoc auth install license.json`, `auth status`, `auth uninstall`, and `auth reset-clock`. Installation validates and publishes the same captured license bytes. A late failure can report uncertain publication, so check the result before retrying. Status reports credential health, with `taskAuthorization: not-evaluated`; it does not authorize a document task.
- Enabled a permission-restricted file clock for production use with non-device-bound offline Licenses. The file state is unauthenticated: device-bound credentials remain rejected, and saving it does not establish trusted time for the expiry of signed restriction policies. Resetting it is a recovery action, not an authorization override.
- Raised the Free/trial compressed PPTX input limit from 3 MiB to an inclusive 5,242,880 bytes, retaining the 10-slide limit. Existing signed limits, unlimited entitlements, and the older default for omitted signed fields retain their own semantics. Read the task decision rather than inferring limits from a plan label.
- Tightened authorization options for supported PPTX actions, including explicit intent validation during dry-run. JSON-RPC and MCP apply now accept Feature Intent objects. Intent must match the action/output and cannot be combined with the convenience authorization flags. JSON-RPC can also retrieve schema in the same session.
- Captured patch requests before execution, detecting duplicate keys and recording canonical request identity, input-byte identity, and source locations. CLI, stdio, and daemon execution share asset preparation while retaining the client's asset root and stricter resource limits.
- Separated suggestions that replace a request from repairs that apply to a document, binding each to its intended input and bytes. Follow the returned target and revalidate before execution. Unavailable identity/context or an exhausted budget produces a reason instead of an executable repair. Executable repair payloads share a 1 MiB compact UTF-8 budget per report; this is not a total report-size limit.
- Tightened chart and control-flow inputs: `add-chart.kind` determines the `dataEx` shape, hierarchy replacements must match the existing chart kind, and conditions accept only their declared operators/fields. Retired chart discriminants, combo values, gradient keys, and singular/null trendline forms are rejected. Refresh patches against the installed schemas.
- Unified `select` bounding-box lengths with explicit-unit patch lengths and retained exact integer EMU echoes. Missing/unknown bounding-box fields and negative radii are argument failures; echoed EMU numbers are output facts, not accepted unitless length inputs.
- Added shared Markup Compatibility evaluation for Choice/Fallback selection, scoped namespaces, and extension directives, while retaining the original XML branches. Preflight distinguishes Office-version support from what the parser understands; blocked content can return diagnostics without a parsed model. Readability alone does not certify rendering.
- Published complete schemas for nested operation, creation, i18n, replacement, vision-diff, and runtime-error reports. PDF actions share option/help definitions and reject inapplicable options or malformed integers before file access or output. Invalid boolean configuration returns a structured failure instead of aborting.
- Replaced `created`/`createdIds` with `createdObjects`, describing object kind, slide-scoped shape identity, parent shape IDs, and layout indexes where applicable. Update report consumers; historical reports embedded in sidecars retain their old shape.

## v0.3.11 - 2026/09/04

- Enabled local Free editable PPTX output for translation and refurbishment, using ordinary content watermarks. These Free outputs no longer require a provenance signer. Signed trial credentials and documents with existing signed watermark requirements keep their separate signature/preservation rules.
- Defined task input bytes as the sum of captured primary and secondary-source compressed PPTX files. Identical path strings count once; different aliases count separately. Patch/data/bindings files and image/video/OLE assets are excluded from this entitlement total but retain their own resource limits.
- Hardened clock, revocation-receipt, device-identity proof, and multi-credential checks before execution and at final output. PDF/PNG handoff revalidates credential sources and bindings. This does not add a live online lease, renewal, or signing service.
- Standalone production rejects commercial credentials when its required trusted clock is unavailable; Free remains available. File permissions alone are not treated as a trusted clock anchor. v0.3.12 subsequently enables a narrower offline path.
- Rejected development issuers in production authorization and tightened provenance response bounds and output-boundary checks. Credential diagnostics are not a substitute for task authorization.
- Set the macOS native release deployment target to 13.0 and added packaged-binary metadata/symbol checks for that baseline.

## v0.3.10 - 2026/08/29

- Added `--to pptx`, `--to pdf`, and `--to png` to `replace-text`, `replace-chart-text`, and `refurbish-skin`; editable PPTX remains the default. For PNG, `--output` names an output directory. PDF/PNG export does not publish an editable candidate deck.
- PDF/PNG export uses conversion authorization and watermark handling, including inherited signed watermark requirements. In this release, editable translation/refurbishment tasks needing a new provenance signature still return `provenance_signer_required`. Selecting another format still requires authorization for that output.
- `visual-audit` now authorizes its evidence rendering as a measured convert task and requires unwatermarked output. Free or other watermarked modes fail before evidence publication. This action does not expose the ordinary strict/fallback flags; follow its credential-specific denial rather than retrying with unsupported switches.
- Aligned CLI/Viewer credential diagnostics with their respective schemas and kept credential health separate from task permission. Added bounded provenance transport code without installing a production signer; its presence is not an available online service.

## v0.3.9 - 2026/08/24

- Migrated signed watermark requirements (Watermark Obligations) to the `/v2` hash-then-sign profile, without retaining the earlier obligation signature format. CLI License signatures keep their existing profile. Use the disclosed version and signing rules when verifying either document type.
- Tightened provenance request/response binding, envelope construction, malformed-input limits, and signing-core disclosure. The signing service remains reserved and not connected to the CLI host; tasks requiring new signatures still fail closed.
- Corrected Markdown export reading order, math symbols, and prose escaping. Regenerate affected exports before adding downstream text-reordering or escaping workarounds.

## v0.3.8 - 2026/08/20

- Unified editable PPTX writing around checks before execution and publication: capture inputs, measure the candidate, recheck limits, and write required watermarks. Daemon apply now performs the same final-output checks, including limits on slides added by a patch.
- Added local handling of signed watermark requirements: verify document metadata, preserve permitted signed envelopes exactly, and reject tampered, unverifiable, or unsafe rewrite/import cases. Existing requirements also follow PDF/PNG export and can require a watermark despite an otherwise unwatermarked entitlement.
- Tasks requiring a new obligation signature return `provenance_signer_required` before publication because production has no installed signer. Inspect the actual denial and preservation plan; do not remove carrier metadata to retry.
- Checked caller intent against the actual action to prevent unrelated entitlement substitution. Schema now identifies `preview --layout` as an editable product write through `productWriteCondition`. The daemon independently validates the caller's intent and execution context.
- Hardened malformed/ambiguous authorization and watermark JSON handling. Cancellation is delivered after protected publication work completes. Quality checks exclude the product's reserved Free marker shapes from user-content findings; the marker can still affect rendered comparisons.

## v0.3.7 - 2026/08/17

- Added task authorization to PPTX conversion and writing, with signed CLI credential verification and a watermarked Free limit of 3,145,728 input bytes and 10 slides. Use `--require-entitlement` or `--require-unwatermarked` for strict requirements, or `--allow-fallback` when automation permits Free fallback. Supported PPTX writes also accept `--intent`; it carries its own constraints and cannot be combined with those flags. `convert` does not accept `--intent`.
- Added PPTX/resource limit checks and stricter production trust, signed restriction-policy, and output rules. Schema exposes these through `authContract`; credential metadata or a successful dry run does not grant permission to publish output.
- Added `xdoc auth verify --license license.json` for CLI credential diagnostics, reporting verification outcome and trusted facts. A verified credential still needs to authorize the requested task and output.
- **Input migration:** patches require `schemaVersion: "pptx-patch/v1"`; recipes require `schemaVersion: "pptx-recipe/v1"`. Earlier integer or omitted versions are rejected. General lengths require unit strings such as `"12pt"` or `"1in"`. The separate numeric font-spacing compatibility form remains until v0.7.0.
- **Action migration:** `visual-verify` became `visual-audit`, `copy-from` became `slide-copy` with report `pptx-slide-copy/v1`, `from-data` became `template-fill`, and `list-themes` moved to `catalog themes`. Retired action names are rejected.
- **Option migration:** use `--units-file` and `--unit-id` instead of `--units` and `--unit`. Theme/style packs use `--theme`/`--style`; the donor deck uses `--source`. Recipes use `--recipe`, template bindings use `--bindings`, and `--patch` is reserved for apply.
- **Output migration:** `convert`, `html2md`, `extract`, and `check` use `--output-dir` instead of `--out-dir`. Preview requires `--output-dir` and rejects its old `--output` alias; `import-template` also uses `--output-dir`. Preview's `--contact-sheet` is now boolean and its path moves to `--contact-output`. Discover each action's `outputKind` before choosing output flags.
- **Index migration:** CLI `--layout`, `--from-slide`, and `--to-slide` are now 1-based, and slide copying uses 1-based `--slides` or `--all` instead of its old 0-based `--slide`. Patch indexes remain 0-based; placeholder `idx` is an OOXML identity, not a position.
- **Patch field migration:** use `add-shape.kind` instead of `preset`, transition `kind` instead of `type`, font `language` instead of `lang`, and `letterSpacing` for run tracking. Layout-placeholder styling uses `font.size`/`font.color` and `lineSpacing`; table fields spell out `columns`, `column`, `startColumn`, and `endColumn`. MIME fields use `mimeType`, `iconMimeType`, and `posterFrameMimeType`.
- **Report migration:** top-level `status` describes command completion (`success|error`); gate/audit verdicts use `outcome`. Shared PPTX failures use `pptx-error/v1`, `error.code`, and `suggestions[]`. Semantic/contact/refurbish comparisons use `baseline`/`target` path, identity, and count names. Read `agentGate.semanticStatus`; duplicated counts and policy prose have been removed from diff reports.
- **Discovery migration:** select `--mode index`, `--mode ops`, `--mode examples`, or `--mode full` with `xdoc schema`; `--ops` and `--fields` belong to ops mode, and `--defs` requires a field projection. Earlier `--index`, `--examples`, and `--op` flags are removed. RPC discovery uses `xdoc.capabilities` and `xdoc.schema`. PDF `render`, executable since v0.2.3, now has an explicitly declared subcommand contract.
- Replaced `--verbose` with `--log-level` (`trace`, `debug`, `info`, `warn`, or `error`), retaining `--quiet` as error-level shorthand. Renamed limit settings to `XDOC_MAX_*`, scoped HTML settings by purpose, and fixed daemon connections to loopback with port configuration. Check the environment contract when migrating old configuration.
- Made `--checks all` include accessibility while retaining the declared ordinary default check set. Capability outputs now separate `convertTargets`, `extractParts`, and `diagnostics`; document kinds carry status records. Reserved/future entries are not executable support.

## v0.3.6 - 2026/08/11

- Added `xdoc mcp` over stdio with protocol negotiation, schema discovery, and inspection/apply tools using the shared Agent dispatcher. Read the advertised tool schemas and negotiated version; reserve stdout for protocol messages.
- Added bounded daemon connections, separate data/control loopback ports, per-session FIFO work, and stopping/draining states. Filesystem aliases share session history. Shutdown and cancelled refreshes release session resources; inspect lifecycle status before retrying or using an allowed one-shot fallback.
- Completed cross-deck template registration for `copy-from`: `register-source` retains source layout/master/theme inheritance; `rebind-target` explicitly selects target inheritance. Inspect the dependency fingerprints with `--dry-run --json` and use `--size-strategy require-match`. Layout previews retain a one-slide candidate for review.
- Added Morph authoring and `morph-check` for exact case-sensitive `!!` name pairing. Authoring, pairing diagnostics, and fallback preservation do not establish implicit PowerPoint matching or in-house Morph playback. Pair/layout CLI indexes were still 0-based here and migrate in v0.3.7.
- Added animation timing modifiers and separate capability fields for creation, editing, inspection, preservation, rendering, and verification. Check the relevant field and its limits: recognizing an effect does not establish that it can be edited or played.
- Added schema-backed `xdoc pptx <action> --help` for action usage, options, and examples, with safer help handling before execution.
- Remote-font disabling now blocks Google Fonts CSS/binary requests while retaining local caches, system/Office fonts, and explicit font URLs. Added process-local font inventory caching and strict boolean parsing, and centralized native license discovery.

## v0.3.5 - 2026/08/05

- Added `xdoc json-rpc` with newline-delimited JSON, frame limits, progress, cancellation, and shutdown support. It shares PPTX operations/reports with the daemon. Keep the process alive for session reuse and use request IDs for mutations: notifications receive no reply, while rejected notifications are logged on stderr.
- Added read-only cross-deck copy preflight with dependency/registration evidence before writing. Use the preflight to identify incompatible layouts, masters, themes, or slide sizes before attempting a structural copy.
- Added `set-chart.view3D` scene authoring and PDF projection for supported legacy 3D bar, line, area, pie, and surface charts, plus contour rendering and axis tick marks. Inspect explicit scene settings and compare affected previews against a reference; camera/material/layout support remains bounded.
- Added `set-image` preset masks, shape picture fills, text-frame margins/anchor/wrapping, script-aware font patches, and shape title/description/decorative metadata. Fields differ in how omission and null behave; use each field's schema when preserving or clearing local settings.
- Added opt-in `xdoc check --checks a11y` for accessibility findings, with slide-scoped findings and deck-wide coverage. It is outside `--checks all` in this release. Description suggestions use `patchTemplate` placeholders that need authored text before applying; unresolved background contrast remains inconclusive.
- Centralized environment parsing and clarified blank/path rules, preserved grouped contrast evidence, rejected unsupported group formatting, and improved picture-fill rendering and 3D chart geometry/paint.
- Daemon state now identifies its process and CLI revision; foreign-revision sessions report stale and can be retired before reuse. Check the lifecycle report rather than assuming an unreachable daemon is stopped.

## v0.3.3 - 2026/07/30

- Added `pptx visual-verify` to collect a structured evidence manifest and PDF/PNG artifacts, separate command completion from check results, and reject incomplete raster output. Same-renderer comparisons support regression review, not independent Office fidelity claims. The action is renamed in v0.3.7.
- Added read-only `i18n-anchor-draft` for mixed-style planning blockers. Review ordered, unique, high-confidence anchors, merge approved draft translations by unit ID, and rerun the planner; drafts are not executable patches.
- Added capability descriptions by feature/subset, with limits, evidence, associated operations, and recommendations. Use the declared subset when choosing an operation; partial or preserve-only support does not imply full authoring support.
- Added explicit date-axis chart creation using Excel 1900 date semantics and materialization of supported ChartEx titles. Improved ordered multi-slide copying with transactional dependency reports and contrast/chrome collision handling.

## v0.3.2 - 2026/07/28

- Added staged delivery with payload checks before replacing output files, including PNG signatures/dimensions, page counts, and safe filenames. Reports also use staged writes. Build and batch reports now record PDFium provider/version/commit/hash/link mode to help reproduce rendering differences.
- Added static PDFium linking and release bundling support. Inspect the packaged build's PDFium provenance rather than assuming an external runtime library is required.
- Added guarded `patch-ooxml` relationship repair and more checks across package parts. Apply the returned repairs with their source preconditions; stale or structurally invalid proposals are rejected.
- Added date-axis time units, ordered trendline collections and labels, chart color styles, and ChartEx data-label/font edits. Ambiguous label scopes are rejected; classic and extended chart options retain separate applicability rules.
- Added SmartArt semantic summaries to inspect and explicit embedded-workbook coverage in translation gates. Visible chart-text replacement does not prove workbook synchronization; review any workbook-dependent residual separately.

## v0.3.1 - 2026/07/24

- Added Office-version compatibility checks with `--target-office`, including namespace availability, Markup Compatibility fallbacks, and structured results. Inspect the selected target and fallback evidence; version availability does not certify rendering.
- Added guarded `patch-ooxml` action `repair-child-order` for provable ordering violations, using part/rule hashes and element paths. It does not require raw XML opt-in, but rejects stale state, unknown extensions, ambiguous alternate content, and choice/cardinality conflicts. Rerun the check to obtain a fresh repair if its source has changed.
- Expanded XML child-element and semantic checks and deterministic repair suggestions. Writes distinguish new issues from existing baseline issues; a successful unrelated edit does not certify the original package clean.
- Expanded chart authoring/rendering for axis titles/ticks/gridlines, display units, trendlines, error bars, data tables, blank handling, and no-fill semantics. Unsupported date-axis tick-skip setters are rejected.
- Used rendered frame-fit evidence to downgrade applicable estimator-only overflow findings and added optional cached Agent review contact sheets. Retain actual rendered evidence when deciding whether an estimated overflow requires editing.

## v0.3.0 - 2026/07/21

- **Migration:** standardized patch operation/field names and rejected legacy aliases. This release requires integer `schemaVersion: 1`; v0.3.7 later requires a string version. Refresh patches from the operation schema before replaying older inputs.
- Centralized patch definitions and extended existing schema queries with `--fields` and `--defs summary|full`. Summary definitions help discover fields; request full referenced definitions or run dry-run to validate nested inputs.
- Control-flow operations now evaluate against the document being edited, including substitutions and recoverable branches. Added stricter chart-target and duplicate-target checks; compiling a recipe remains a separate static step.
- Added checks for attribute bounds, XML child order, relationships/content types, and semantic issues during writing. Some out-of-range values return a validated clamp/wrap `fixPatch` suggestion. Use the returned proposal and revalidate; cases without a definite valid repair remain rejected.
- Made `i18n-scan --mode candidate` an authoritative target-consistency check using source units and translations: each resolved current text must equal its target text. It no longer uses language guessing as the candidate verdict. In this version candidate mode requires `--units` and `--data` and rejects source-language/slide filters.
- Added compact persisted scan/plan workflows: `--output` retains the full report, `--json` returns a compact result, and `--json-full` is for complete stdout output. Explicitly approved review units can enter planning; a completed candidate report with blockers still fails its delivery gate.
- Preserved structured paragraph boundaries, inventoried short/generated chart titles, and improved target-segment repair information. Added rendered text/chart collision evidence, source slide numbers and input hashes to comparisons, scoped bitmap caching, and large-deck refurbishment support.
- Fixed `XDOC_FONT_CACHE` use and repeated font-discovery blocking, added scoped read-only inspection caches, and corrected percentage line spacing, connector/symbol rendering, and theme remapping that previously introduced outlines.

## v0.2.9 - 2026/07/12

- Expanded translation inventory/planning for table paragraphs, unmatched runs, uncertain chart text, ChartEx labels, and segmented replacements. Preserve the inventory's selectors and review uncertain units instead of dropping unrecognized text.
- Added configurable `--dpi` to `contact-diff`, atomic image publication, and structured render failures. Read the report before reusing an output after a failed comparison; unsupported actions reject the contact-diff-only DPI option.
- Corrected sparse chart point identities/styles, stacked bar/column and per-point labels, horizontal axes, bubble labels, and table fills/borders/row sizing. Improved slide/layout stacking order, cached SmartArt connectors, callout insets, and offline font fallback in PDF output.
- Tightened table-style identifiers and output-race handling. Re-render affected decks before compensating for old chart, layering, or font-metric defects in authored content.

## v0.2.8 - 2026/07/05

- Added `i18n-scan`, `i18n-plan`, and `i18n-text-plan`, including mixed-source-language scans. Build translations from `i18nUnits` identities and source hashes, retain units marked for preservation, and review ambiguous units before translating them.
- Added `replace-text` for guarded changes to existing OOXML text nodes/attributes without rebuilding paragraph/run structure, and `replace-chart-text --visible-cache-only` for chart-visible text. The latter does not update embedded workbooks, relationships, external paths, or number-format codes.
- Added `i18n-style-diff` to distinguish text changes, explicitly allowed text-attribute changes, style blockers, and layout repairs. Use it after editing; a successful text replacement alone does not prove visual preservation.
- Compared vision findings against a source baseline and added scoped contact-diff checks, reporting remaining deck risk outside the selected slides. A successful slide-pair integrity check still needs visual review.
- Improved multi-column overflow diagnostics, ChartEx text coverage, and output-exists recovery. Generated retry arguments retain the original comparison options; review them before permitting overwrite.

## v0.2.7 - 2026/07/03

- Added `set-chart-text` for supported title, category, and series text updates without recreating the chart. Use chart/series identities from inspect and check which chart families the operation supports.
- Corrected `vision-check --slides` JSON scoping so selected-slide issues and residual deck risk are distinguished.
- Improved ChartEx palettes/styles and cycle colors, chart label separators, sparse point identities, pie outlines, stock up/down bars, and table style/border overrides. PDF output gained vector box-drawing/marker glyphs and improved Unicode fallback; recheck affected previews before adding manual substitutes.

## v0.2.6 - 2026/06/29

- Added safe stable-ID animation-step updates and exit-animation creation, plus paragraph/level text builds. Supported edits retain effect identity and unrelated timing; unsupported timing structures are preserved or rejected instead of being silently rebuilt.
- Improved transition/animation timing inspection, scoped targets, motion-path units/transforms, and normalization of safe edits. Check inspected targets and editability before scheduling a mutation.
- Added actionable output-collision and preview error signals, including suggested retry arguments, and exposed visual-review counts more directly. Use the structured error to decide whether overwrite or a new path is appropriate; retry guidance is not overwrite consent.

## v0.2.5 - 2026/06/27

- Added read-only `pptx select` with inline/file-backed shape queries, slide scope, text/name regex, placeholders, and nearby bounds. Reports include match context and `patchSelector` hints; validate the chosen match before mutation. Bounding-box lengths also accept mm and px.
- Added `pptx preview deck.pptx --output-dir shots/ --json` for per-slide PNGs and optional contact sheets. Use the manifest to locate review artifacts; rendering alone does not establish content preservation.
- Added semantic `pptx diff before.pptx after.pptx --json`, defaulting to summary detail with explicit `--detail full` for evidence. The Agent gate separates reliable, uncertain, and unsupported changes; unstable same-kind matches are not deterministic change facts.
- Added ChartEx data authoring and PDF rendering for waterfall, funnel, histogram, treemap, sunburst, and box-whisker charts. Extended-chart `dataEx` and per-series layout options differ from classic chart settings. During `add-chart`, classic `title`/`legend` settings are skipped for ChartEx parts in this release; do not treat a successful apply as proof that those settings were written.
- Added repair-oriented parse error hints and avoided unnecessary detail/style/geometry work in summary comparisons.

## v0.2.3 - 2026/06/24

- Added PDF-to-PNG conversion and `xdoc pdf render` with 1-based `--pages`, DPI, prefix, and contact-sheet controls, plus PDF glob collection. `--pages` requires PDF sources, cannot combine with slide selection, and cannot be used for PDF passthrough output; choose PNG when extracting selected pages.
- Expanded `pdf inspect` with document metadata and per-page dimensions, rotation, page boxes, and annotation counts. Header hints and nullable metadata are diagnostics, not proof that every PDF feature can be edited.
- Added bubble/stock chart authoring and PDF rendering and improved series-scoped labels, markers, axes, legends, and layout. Rejected known-invalid area/radar label-position combinations before writing chart edits that could trigger repair.
- Added `refurbish-skin` using the native DeckKit catalog: copy the source, replace chrome/background, restyle retained objects, and check preservation metrics and new vision findings. Unsupported DeckKits and excessive complexity are rejected; run contact-diff separately for manual review.
- Added scoped PNG/contact review and vision gates with out-of-scope residual risk. Corrected SVG text/arcs, subscript baselines, Symbol text, PDF string handling, compression, and watermarking on blank output.

## v0.2.2 - 2026/06/20

- Added `vision-diff` to classify source/candidate static findings as new, resolved, inherited, or changed. It compares diagnostic issues, not rendered pixels.
- Added `contact-diff` for side-by-side source/candidate PNGs and changed/unchanged/missing/added slide pairs, including mapped split/merge/reorder comparisons. Use it for manual visual inspection alongside semantic checks.
- Added `refurbish-audit` to compare visible-text coverage, slide mapping, shape-type counts, notes, and external links. A reference map describes split/merge/reordered slides; without one, slides are paired one to one. Preservation metrics do not certify visual fidelity.
- Added `remap-theme` to restyle supported text, shapes, tables, and charts while retaining object data. Reports distinguish changed, skipped, and unsupported objects; review dry-run analysis before restyling mixed content.
- Added `chrome-detect`, `chrome-remove`, and `chrome-apply`. Detection reports evidence/confidence; removal compiles role-matched high-confidence shapes into real deletion operations. Check candidates before removing chrome and use a supported DeckKit for deterministic additions.
- Added radial gradient fills, improved SmartArt fallback/style handling, read actual presentation dimensions on open, and corrected Unicode handling in refurbishment auditing.

## v0.2.1 - 2026/06/17

- Added basic `set-slide-transition` and `set-slide-animations` authoring, including explicit timing/duration and schema disclosure. At this release the transition effect field is `type`; it becomes `kind` in v0.3.7. Supply content or `clear: true`; negative times and unsupported push/wipe corner directions are rejected.
- Corrected native animation timing, wipe entrance subtypes, and leading on-click behavior so an initial click effect waits for its click. Static previews are not playback verification.
- Added successful-slide totals and average slide throughput to batch summaries, preserving duration-only output when no successful slides are available.
- Preserved selectable math text, smoothed PNG fallbacks in PDF output, improved SmartArt classification/fallback layouts, and exposed shape-style signals useful for inspecting visual tables.

## v0.2.0 - 2026/06/15

- Added local and remote HTML-to-Markdown conversion through `xdoc html2md` and `convert --from html --to md`. Controls cover relative-link base URLs, charset/redirect handling, download limits, timeouts, User-Agent/TLS settings, and URL-based output names.
- Remote HTML fetching validates each destination and redirect and blocks private/loopback/link-local/metadata/multicast targets by default. A trusted deployment can opt into private-network access; charset/fallback warnings remain evidence to review before accepting extracted content.
- Added `xdoc pdf extract-text input.pdf --engine pdfium --pages 1,3-5 --json` with `pdf-text/v1` reports and natural/layout modes. `auto` selects PDFium here; the advertised `pdflite` alternative returns `engine_unavailable` in this release. Page numbers are 1-based.
- Changed default apply sidecars to `<output>.xdoc.json` and multi-format bundle roots to `<stem>.xdoc/`. Resolve artifacts from reports instead of assuming the older suffixes.
- Replaced the PDF output backend while retaining native streaming export, handled PPTX session-open failures, and rejected invalid presentation/shape/table geometry before authoring output.
