# Ivory Yearbook (`ivory-yearbook/v1`) — Design Intent & Boundaries

## 1. Visual Identity

`ivory-yearbook` is an institutional annual yearbook and operational research DeckKit built on warm rice paper (`#F2EFE6`), pure black assertion typography (`#000000`), darkened warm-taupe metadata (`#57534A`), deep institutional navy (`#05225A`), royal cobalt (`#1058E2`), sky blue (`#A4C9FE`), warm stone (`#B8B2A2`), and seven curated editorial highlighter accents (`gold #F4D266`, `emerald #08BC51`, `blush #FE94BA`, `lilac #E29FFF`, `rose #E0A3AC`, `peach #FBC1AB`, `mint #53DA95`) that always carry high-contrast `#000000` ink (`>= 8.3:1`).

### Non-Negotiable Identity Rules

- **Warm rice paper chassis**: All body slides and the cover sit on `#F2EFE6`. Solid deep navy (`#05225A`) slide grounds are strictly restricted to `yearbookSectionSlide` (`navy-stepped`).
- **Editorial highlighter discipline**: Each body slide opens with an upper-left colored accent square + uppercase section eyebrow, a single-line bold assertion title (`23.5pt`), and a muted scope/basis line (`10.5pt`). At most 1–2 rectangular marker highlights appear per page, always behind `#000000` ink.
- **Flat, zero-card institutional structure**: No gradients, no shadows, no 3D charts, no default content cards. Subtle warm-sand (`#EAE6D8`) rounded-corner (`0.10in`) containers are reserved exclusively for conclusion and annotation callout boxes.
- **Open hairline native tables**: Zero vertical borders, zero zebra banding, zero default icons (`yearbookRankingSlide` and `yearbookDecisionSlide`).
- **Typography & font floor**: `Inter` + `Noto Sans SC` upright geometric sans-serif throughout, with `Georgia` italic strictly restricted to the cover epigraph. Minimum font size is `10.5pt` across all body copy, chart labels, table cells, and source footers. Fonts are not embedded in the PPTX; on hosts without a static bold CJK font file, `Noto Sans SC` bold renders via synthetic bold (`resolvedWeight: 400`).
- **Visual skin decoupled from domain policy**: All claims, metrics, units, dates, sources, scenarios, risks, and governance stances come strictly from `content.json`; no financial-committee assumptions or sector vocabulary are hardcoded.

## 2. Twelve Slide Roles & Twenty-Four Compositions

Every `yearbook*Slide` role provides two genuinely distinct layouts (`auto` selects deterministically while avoiding consecutive repetition; explicit `layoutId` enforces the same capacity bounds):

| Slide Type               | Role        | Layouts                            | Primary Purpose                                                                                                                                                                     |
| ------------------------ | ----------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `yearbookCoverSlide`     | `cover`     | `art-right`, `art-left`            | Annual opener: header bar, eyebrow square, 2-line display title, Georgia italic epigraph, scope/coverage, thesis + bar, 5–7 item `CHAPTER INDEX`, stepped-paper `pictureFill` plate |
| `yearbookJudgmentSlide`  | `judgment`  | `charts-left`, `charts-right`      | Dual headline deltas (1 highlighted) over two native 2-series clustered column charts (stone prior vs navy current) + open hairline 3–4 KPI rail                                    |
| `yearbookGrowthSlide`    | `growth`    | `column-left`, `column-right`      | Highlighted net-add strip + native multi-period navy column chart (3–6 periods) + data-derived 100% stacked composition bar, shift stat, and 2 comparison multiples                 |
| `yearbookMixSlide`       | `mix`       | `plot-left`, `plot-right`          | Full-width data-derived 100% horizontal mix strip + 2D proportional bubble coordinate plot + 2 warm-sand rounded conclusion boxes                                                   |
| `yearbookRankingSlide`   | `ranking`   | `table-wide`, `table-rail`         | Native OOXML open-hairline corridor/segment table (sand header, zero vertical rules/icons) + aligned proportional rank bars (navy + accent focus) + synthesis                       |
| `yearbookGapSlide`       | `gap`       | `bars-left`, `conclusion-left`     | Two paired demand-vs-supply deficit bars (navy supply + accent gap) + 2 outcome KPIs + data-derived 2-point trajectory arrow slope + warm-sand Conclusion card                      |
| `yearbookRiskSlide`      | `risk`      | `register-left`, `register-wide`   | Open black-ruled 3–5 row risk register (accent probability bars + 3-square impact severity meters + mitigation + quantified targets) + contract stance callout                      |
| `yearbookOutlookSlide`   | `outlook`   | `fan-left`, `fan-right`            | Data-derived 3-path scenario fan (Upside/Base/Downside + highlighted Prob.-weighted readout) + 3 stakeholder action blocks (optional semantic icons) + review triggers              |
| `yearbookSectionSlide`   | `section`   | `navy-stepped`, `paper-stepped`    | Part divider: solid deep-navy or warm-paper ground with upper-right stepped geometric blocks + giant section numeral + chapter focus items                                          |
| `yearbookTimelineSlide`  | `timeline`  | `alternating-axis`, `stepped-rail` | 4–6 dated milestone gates alternating above/below a horizontal navy spine (or vertical stepped spine + warm-sand governance rail)                                                   |
| `yearbookSpotlightSlide` | `spotlight` | `triptych-plates`, `dossier-split` | 2–3 field dossiers pairing lightweight editable stepped-paper `pictureFill` geometric plates with numbered indices, highlighted metrics, claims, and proof                          |
| `yearbookDecisionSlide`  | `decision`  | `ledger-pillars`, `stance-rail`    | Institutional closing resolution: explicit highlighted stance badge + native OOXML open-hairline decision ledger (zero icons) + 3 governance pillars (optional semantic icons)      |

Complete decks (`meta.designScope: "complete"`, default for 2+ slides) must open with `yearbookCoverSlide` and close with `yearbookDecisionSlide` or `yearbookOutlookSlide`. Set `meta.designScope: "excerpt"` for standalone excerpts or single-slide tests.

## 3. Editable Picture Guides & Native Editability Boundaries

- **Lightweight artistic stepped-paper picture guides (`pictureFill`)**: Cover (`CoverArt`) and Spotlight (`CaseArt0..2`) render bespoke domain-neutral stepped-paper vector artwork beneath a transparent named rectangle (`S{n}_Picture{k}_Fill_{ratio}x1`) when `meta.photoMode: "placeholder"` is set (keeping PPTX ~45–65 KB with zero bundled bitmaps). In PowerPoint, select `S{n}_Picture{k}_Fill_*` in the Selection Pane and use **Shape Fill → Picture** to swap in photography; opaque images cover the underlying artwork while preserving bounds and sibling columns. If inserting transparent imagery, hide the companion `S{n}_Picture{k}*` layers. `imageSlots` manifest binding is not registered; omit `imageSlots`.
- **Native OOXML charts & tables**: `yearbookJudgmentSlide` (dual 2-series clustered column charts), `yearbookGrowthSlide` (single-series column chart), `yearbookRankingSlide` (open-hairline table), and `yearbookDecisionSlide` (open-hairline decision ledger) emit real native OOXML objects verified by `design-readback`. Tables default to zero icons.
- **Data-derived shapes & manual-edit sync**: Stacked composition bars (`growth`, `mix`), 2D bubble coordinates (`mix`), aligned proportional rank bars (`ranking`), paired supply-vs-gap bars and trajectory slope (`gap`), probability bars and 3-square impact meters (`risk`), and scenario fan rays (`outlook`) are computed deterministically from numeric content fields. Editing labels or table cells manually in PowerPoint does not automatically resize or reposition those shapes; regenerate from `content.json` to keep values and geometry synchronized.
- **Semantic icons**: Optional bundled Tabler outline icons (`strokeWidth: 1.2`) are supported on `yearbookDecisionSlide` (`pillars[].icon`) and `yearbookOutlookSlide` (`actions[].icon`). Omitting `icon` emits zero icon assets.

## 4. Authoring & Revision Workflow

- Validate content: `node <skill-root>/assets/deckkits/validate-content.mjs content.json --deckkit ivory-yearbook --mode delivery`
- Build patch: `node <skill-root>/scripts/cli/create/build.mjs --deckkit ivory-yearbook content.json -o patch.json`
- Single-field edits in `content.json` rebuild cleanly and touch only the target slide's operations while keeping sibling slides unchanged.
- When content exceeds declared capacity, select the alternative `layoutId`, tighten copy, or split slides rather than shrinking fonts below `10.5pt`.
