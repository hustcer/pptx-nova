# Cerulean Note (`cerulean-note/v1`) — Design Intent & Author Guide

`cerulean-note` is an institutional research-note and investment-memo DeckKit grounded in crisp paper white (`#FFFFFF`), deep grape plum assertions (`#490E5A`), lake cerulean evidence (`#00A1C7` / WCAG-AA `#007696`), deep lake navy ink (`#072535`), and cool ice table/quadrant tints (`#EEF3F8`). It separates visual skin from domain policy: every claim, unit, basis, threshold, date, and figure comes from `content.json`.

## Identity Invariants

- **Ground & Accent Discipline**: Pure white (`#FFFFFF`) on all slides. Solid deep lake navy (`#072535`) is permitted only in `noteSectionSlide` (`sidebar-right`) and negative waterfall deductions. Bright cerulean (`#00A1C7`) marks non-text data fills, agenda bullets, timeline diamonds, scatter highlights, and assumption borders. Wherever white text sits on a cerulean fill (open-table headers, waterfall totals), `ceruleanDk` (`#007696`, `5.21:1` WCAG AA) replaces `#00A1C7` (`3.03:1`).
- **Typography**: Upright `Inter` (Latin) + `Noto Sans SC` (East Asian), strictly non-italic, `10.5pt` readability floor. `Inter` resolves native Regular (400) and Bold (700) faces; on hosts where `Noto Sans SC` ships as a single Regular face, CJK bold relies on font-weight metadata and scale/color contrast rather than an independent bold glyph file. Fonts are not bundled.
- **Anti-Card Open Structure**: No rounded cards, shadows, gradients, 3D charts, or vertical table borders. Open native tables use `#007696` header bands, alternating `#EEF3F8` rows, thin horizontal rules, and zero default icons. Only explicit governance/assumption boxes (`Assumptions`, `Boundary`, `Precondition`, `Red Lines`) carry crisp 1pt sharp-corner borders.

## Slide Roles & Compositions (12 Roles, 24 Registered Layouts)

| Slide Type             | Variants                               | Core Evidence & Role                                                                                                                                           |
| ---------------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `noteCoverSlide`       | `memo-index`, `plate-right`            | Pure-white memo cover with plum title, cerulean-square agenda strip, and cobalt hero metric (`plate-right` adds an editable architectural `pictureFill` plate) |
| `noteSectionSlide`     | `sidebar-right`, `open-split`          | Giant plum section number, committee questions (optional Tabler `icon` replacement), and deep lake-navy scope sidebar                                          |
| `noteThesisSlide`      | `evidence-left`, `evidence-right`      | Native 2D column chart + horizontal payback/margin bars paired with giant plum numbered viewpoints (`1`–`3`) and verdict                                       |
| `noteMatrixSlide`      | `bars-inline`, `summary-rail`          | Open cerulean-header native table + data-derived inline proportional bars + ice total strip + plum synthesis                                                   |
| `noteBridgeSlide`      | `side-by-side`, `bridge-wide`          | Reconciled data-derived waterfall bridge + native 2D scenario column chart + cerulean/navy bordered Assumptions & Boundary boxes                               |
| `notePositioningSlide` | `scatter-top`, `scatter-left`          | 2D positioning scatter with dashed cerulean dual thresholds & ice advantage quadrant + 4-metric mini-bar evidence strip                                        |
| `noteCatalystSlide`    | `timeline-horizontal`, `timeline-rail` | Quarterly catalyst timeline with cerulean diamonds (`◆`), quantified before→after plum shifts, and navy-bordered Precondition box                              |
| `noteRiskSlide`        | `map-top`, `table-left`                | 2D probability×impact risk map + navy-bordered Red-Line box + 5-column open native Risk/Threshold/Direction/Mitigation table                                   |
| `noteTradeoffSlide`    | `columns-paired`, `quote-rail`         | Semantic green (`▲`) constructive drivers vs red (`▼`) headwinds + borderless plum pull quote                                                                  |
| `noteQaSlide`          | `chart-right`, `chart-left`            | Solid orange dot (`●`) question header + two-block editorial answer + borderless plum pull quote + native 2D dual-series line chart                            |
| `noteDossierSlide`     | `triptych-plates`, `feature-split`     | 2–3 field/site dossiers with quiet ice-tint vector plates + transparent editable `*_Fill_*` rectangles for direct PowerPoint picture swap                      |
| `noteDecisionSlide`    | `reviews-right`, `reviews-bottom`      | 5-column open native Allocation/Decision table + `01`–`04` numbered Quarterly Review track (optional Tabler `icon` replacement) + closing action rule          |

## Picture Placeholders & Swap Workflow

When `meta.photoMode` is `"placeholder"`, `noteCoverSlide` (`plate-right`) and `noteDossierSlide` emit quiet tone-on-tone cerulean/ice architectural vectors (keeping titles and metrics visually primary) topped by transparent named rectangles (`S<n>_Picture<k>_Fill_<ratio>x1`). In PowerPoint, select that rectangle and choose **Shape Fill → Picture** to swap in an opaque site photograph without inflating the base kit with bundled bitmaps. For transparent images or whitespace, hide the underlying `Picture<k>*` layers in the Selection Pane.

## Optional Semantic Icons

Tables default to zero icons. Optional bundled Tabler outline icons (`stroke=1.2`) are registered via `semanticIcons.bindings` on `noteSectionSlide` (`questions[].icon`, replacing `Q1`–`Q3`) and `noteDecisionSlide` (`reviews[].icon`, replacing `01`–`04`). Omitting `icon` preserves the classic typographic markers.

## Native Editability & Synchronization Boundaries

- **Native editable objects**: Column charts (`noteThesisSlide`, `noteBridgeSlide`), line charts (`noteQaSlide`), and all open hairline tables (`noteMatrixSlide`, `noteRiskSlide`, `noteDecisionSlide`) are native PowerPoint charts/tables verified by readback.
- **Data-derived editable shapes**: Inline proportional bars (`noteMatrixSlide`), horizontal payback/margin bars (`noteThesisSlide`), reconciled waterfall bridges (`noteBridgeSlide`), 2D scatters and 4-metric mini-bars (`notePositioningSlide`, `noteRiskSlide`), and catalyst nodes are computed from the same numeric content source. Manually editing numbers in PowerPoint does **not** auto-sync derived shapes or independent text callouts; regenerate from `content.json` to keep them synchronized.
- **Scope**: Complete decks must open with `noteCoverSlide` and close with `noteDecisionSlide`, `noteTradeoffSlide`, or `noteThesisSlide`; use `meta.designScope: "excerpt"` for standalone extracts.
- **Refurbish**: Generator creation support does not imply native skinning or arbitrary existing-deck preservation.
