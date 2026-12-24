# Cream Poster (`cream-poster/v1`) — Design Intent & Boundaries

## 1. Visual Identity

`cream-poster` is a hard-edged editorial poster and campaign promotion DeckKit built on continuous warm cream paper (`#F3E8D4`), near-black charcoal ink (`#171717`), tomato vermilion (`#F05A39` graphic fill / `#C93E22` solid text block / `#B83319` paper ink), and cobalt blue (`#2657D7`). Fluorescent chartreuse (`#D9F04A`) is strictly reserved for the cover date badge and the dark closing CTA bar; soft pink (`#E9A7B3`) appears only as a restrained geometric cut-paper corner accent inside collage art.

### Non-Negotiable Identity Rules

- **Hard-edged flat geometry only**: zero rounded rectangles, zero pill badges, zero drop shadows, zero gradients, zero glow, zero card borders around content blocks. Only timeline dots and circled deadline stamps use `ellipse`.
- **Upright geometric sans-serif only**: `Inter` (Latin display, body, and numerals) paired with `Noto Sans SC` (East Asian). No italic, no serif, no handwritten fonts. Fonts are not embedded in the PPTX; verify regular/bold resolution on target hosts.
- **Accessible contrast discipline**: Pure vermilion (`#F05A39`) is used exclusively for graphic fills (bars, dots, rules, chart focus columns, collage polygons, and the tilted cover title strip under `#171717` ink at 5.32:1). Text-bearing solid red blocks/CTAs use `vermilionBlock` (`#C93E22`, white text 5.01:1), red text on cream paper uses `vermilionInk` (`#B83319`, 4.91:1), and descriptors/captions use `muted` (`#595246`, 6.36:1).
- **Signature chrome**: Top-left assertion titles, short colored accent underlines (`0.045–0.05in`), full-width `#171717` bottom takeaway bands (`0.64in` tall), circled deadline stamps whose `ellipse` directly owns centered text, and lower-right `01 / 12` page numbering inside safe margins (`>=0.40in`).

## 2. Twelve Slide Roles & Twenty-Four Compositions

Each of the 12 registered `poster*Slide` roles provides two genuinely distinct layouts (`auto` selects deterministically while avoiding consecutive layout repetition; explicit `layoutId` is supported and still enforces capacity):

| Slide Type            | Role       | Layouts                             | Primary Purpose                                                                                                                               |
| --------------------- | ---------- | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `posterCoverSlide`    | `cover`    | `collage-right`, `collage-left`     | Campaign opener: org header + cobalt underline, chartreuse date badge, tilted vermilion title strip, 3 headline stats, editable collage plate |
| `posterGapSlide`      | `gap`      | `bars-left`, `chart-left`           | Audience/market gap: hero figure, 2 data-derived scale bars (solid vs dashed), native 3–5 column chart, dark takeaway band                    |
| `posterBlocksSlide`   | `blocks`   | `four-up`, `staggered-grid`         | 3–4 borderless solid color blocks (`vermilionBlock`/`cobalt`/`ink`) with large figures & optional semantic icons + dark takeaway band         |
| `posterPathwaySlide`  | `pathway`  | `cobalt-columns`, `banded-rows`     | 2–3 hard-edged cobalt entry pathways with oversized `01/02/03` numerals & optional semantic icons                                             |
| `posterPaceSlide`     | `pace`     | `proportional-bars`, `summary-rail` | 3–4 themed tracks with data-derived proportional segmented horizontal arrow bars                                                              |
| `posterTimelineSlide` | `timeline` | `single-line`, `staggered-band`     | 4–7 node horizontal milestone axis with enlarged vermilion/cobalt peak nodes + dark takeaway band                                             |
| `posterKpiSlide`      | `kpi`      | `grid-left`, `bar-top`              | Card-free 2×2 oversized KPI array + data-derived 2-segment proportion bar + revenue/budget takeaway band                                      |
| `posterCasebookSlide` | `casebook` | `triptych-top`, `feature-split`     | 2–3 structured campaign case studies (Context / Action / Implication) with editable cut-paper collage plates                                  |
| `posterChartSlide`    | `chart`    | `chart-left`, `chart-right`         | Native single-series OOXML column/bar evidence chart (3–6 categories) + open hairline outcome rail                                            |
| `posterLedgerSlide`   | `ledger`   | `ledger-wide`, `ledger-rail`        | Native OOXML open-hairline table (4–5 cols × 3–6 rows, zero vertical borders/banding/icons) + synthesis band or rail                          |
| `posterActionSlide`   | `action`   | `checklist-left`, `funnel-left`     | 3–4 stakeholder action-deadline rows (with circled deadline stamps) + 3-step conversion funnel                                                |
| `posterClosingSlide`  | `closing`  | `cream-grid`, `dark-cta`            | Four-audience action close (`01–04`), CTA button (vermilion on cream or chartreuse `#D9F04A` on dark `#171717`), and next-year direction      |

Complete decks (`meta.designScope: "complete"`, the default for 2+ slides) must open with `posterCoverSlide` and close with `posterClosingSlide`. Set `meta.designScope: "excerpt"` for standalone excerpts or single-slide tests.

## 3. Editable Picture Guides & Native Editability Boundaries

- **Lightweight artistic collage picture guides (`pictureFill`)**: Cover (`CoverArt`) and Casebook (`CaseArt0..2`) render bespoke hard-edged cream-collage vector artwork beneath a transparent named rectangle (`S{n}_Picture{k}_Fill_{ratio}x1`) when `meta.photoMode: "placeholder"` is set (keeping PPTX size ~40–60 KB with zero bundled bitmaps). In PowerPoint, select the `*_Fill_*` shape in the Selection Pane and use **Shape Fill → Picture** to insert real photography; opaque images cover the underlying vector art while preserving crop bounds and sibling columns. If inserting transparent imagery, hide the companion `S{n}_Picture{k}*` vector layers. `imageSlots` manifest binding is intentionally not registered; omit `imageSlots`.
- **Casebook plates stay quiet**: the three `posterCasebookSlide` scenes (`kiln`, `loom`, `harbor`) are small cut-paper elevations (kilns by the dock, indigo cloth on a drying rail, a timber stage on piles). Large masses use the `rule` tan, ink appears only as hairlines, cobalt as one thin water band or a few narrow strips, and vermilion as one small focal mark, so the case title and metric keep reading priority. Do not return to full-bleed cobalt / vermilion polygons there; they overpowered the evidence and read as unrelated abstract shapes. Only the cover plate keeps the louder collage. Plates use hard-edged rectangles and straight or cubic paths only; ovals remain reserved for timeline/stamp ellipses by the design check.
- **Native OOXML charts & tables**: `posterGapSlide` (mini column chart), `posterChartSlide` (column/bar chart), and `posterLedgerSlide` (open-hairline table) emit real native OOXML objects verified by `design-readback` for categories, series, raw numeric values, and literal cell text. Tables default to zero icons.
- **Data-derived shapes & manual-edit sync**: Scale bars (`posterGapSlide`), segmented duration arrow bars (`posterPaceSlide`), 2-segment proportion bars (`posterKpiSlide`), and 3-step conversion funnel widths (`posterActionSlide`) are computed deterministically from numeric content fields. Editing text labels manually in PowerPoint does not resize those shapes; regenerate from `content.json` to keep geometry and values synchronized.
- **Semantic icons**: Optional bundled Tabler outline icons (`strokeWidth: 1.2`) are supported on `posterPathwaySlide` (`pathways[].icon`) and `posterBlocksSlide` (`blocks[].icon`) via `semanticIcons.bindings`. Omitting `icon` produces zero icon assets.

## 4. Authoring & Revision Workflow

- Validate content: `node <skill-root>/assets/deckkits/validate-content.mjs content.json --deckkit cream-poster --mode delivery`
- Build patch: `node <skill-root>/scripts/cli/create/build.mjs --deckkit cream-poster content.json -o patch.json`
- Single-field edits (for example updating one title, metric, or table cell in `content.json` and rebuilding) touch only the target slide's operations while keeping sibling slides stable.
- Do not exceed declared slot capacities or shrink text below 10.5pt; choose the alternative `layoutId`, tighten copy, or split slides when content exceeds capacity.
