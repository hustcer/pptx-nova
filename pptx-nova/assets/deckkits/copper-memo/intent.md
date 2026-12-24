# Copper Memo (`copper-memo`) — Design Intent & Author Guide

## Identity & Visual Language

`copper-memo` (`copper-memo/v1`) is an institutional investment-committee and executive review
memo DeckKit built on a continuous warm parchment ground (`#F4F0E7`), a full-height left
burnt-copper structural rail (`#A9472C`), interlocking 4–5 segment top chevron navigation
(`#22324B` active / `#D5D1C9` inactive), burnt-copper assertion titles (`#B14E31`) and section
band headers, deep slate-navy headers and tables (`#22324B`), cool steel-slate supporting data
(`#3E566E` / `#6D8298` / `#B2C0CC`), soft blush-copper callout blocks (`#EBDDD4`), and muted
institutional green (`#2D6A4F`) for positive semantic status.

### Design Precedence Decisions (vs Source Spec)

- **Palette**: Adopted the reference panels' burnt-copper + deep-navy palette (`#A9472C` / `#B14E31`
  / `#9A3D22` / `#22324B` / `#EBDDD4`) instead of neon `#FF6600`, ensuring WCAG AA rendered
  contrast (`>=4.5:1` for text `<18pt`, `>=3.0:1` for `>=18pt`) across parchment and blush surfaces.
- **Cover & Editable Picture Plates**: Preserved the reference cover's iconic diagonal terracotta
  slash + blush right panel (`slash-right`), and added an alternate cover variant (`plate-right`)
  plus `memoDossierSlide` (`triptych-plates` | `feature-split`) using lightweight editable native
  `pictureFill` architectural vector plates (`*_Fill_*` transparent rectangles) so authors can
  swap photos directly via PowerPoint `Shape Fill -> Picture` without bundling heavy bitmaps.
- **Dossier plate art stays quiet**: the three `memoDossierSlide` site plates are tone-on-tone
  elevations (enclosure row + lattice mast, quay + cable over water, ridge + peaking unit) built
  from `blush` / `mist` / `chevron` / `paper` surfaces with 0.75pt `steel` hairlines. Copper
  appears only as one thin roof strip on the equipment in scope when the plate's `emphasis` is
  true, so the copper band, metric and field note keep reading priority. Do not return to
  saturated navy / terracotta blocks there: they overpowered the page and read as unrelated
  abstract shapes. The cover plate keeps its louder diagonal slash because it is the signature
  opening; it is a different job from supporting evidence plates.
- **Typography & Margins**: Uses `Inter` + `Noto Sans SC` strictly upright (no italic runs,
  avoiding CJK oblique distortion) with a `10.5pt` minimum font floor across all labels, footnotes,
  tables, and chart ticks. Top chevron navigation sits at `y=0.40in` and footer bottom at `7.10in`
  to satisfy `xdoc` safe edge margins.
- **Domain Separation**: Zero reference business terms, currencies, entities, or financial policies
  are hardcoded in the kit. Navigation steps, units, sources, dates, assumptions, statuses, and
  thresholds are 100% content-driven.

## 12 Slide Responsibilities & 24 Registered Layouts

| Slide Type             | Role          | Layouts                            | Native Objects & Key Components                                                                                                                                                                           |
| ---------------------- | ------------- | ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `memoCoverSlide`       | `cover`       | `slash-right`, `plate-right`       | Diagonal terracotta slash + blush hero panel (`slash-right`), or editable `pictureFill` architectural plate (`plate-right`)                                                                               |
| `memoSummarySlide`     | `summary`     | `rail-right`, `rail-left`          | 3-column open findings/implications/response ledger (3–4 rows), conclusion line, copper mix band (3 items), KPI status rail (3–4 dots)                                                                    |
| `memoSectionSlide`     | `section`     | `slash-right`, `rail-index`        | High-whitespace chapter divider with giant copper numeral, deep-navy title, 2–3 scope questions                                                                                                           |
| `memoCompositionSlide` | `composition` | `charts-left`, `charts-right`      | Native Doughnut (`add-chart kind:"doughnut"`, centered dark callout) + Native Line (`add-chart kind:"line"`), proportional 2-segment split bar, commentary rail + blush cross-ref box with copper pointer |
| `memoSegmentSlide`     | `segment`     | `matrix-top`, `economics-rail`     | Multi-metric segment diagnostic board (3–4 rows: bars, margin bars, retention tracks, DSO, action), angled copper pointer to blush callout, unit-economics 2-segment bar                                  |
| `memoBridgeSlide`      | `bridge`      | `stack-left`, `bridge-top`         | Native 2-series trend column chart + progression callouts, data-derived editable waterfall bridge (5–7 items with reconciliation check) + itemized legend                                                 |
| `memoRiskSlide`        | `risk`        | `table-full`, `table-split`        | Open-hairline native table (deep-navy header, zero vertical borders, zero default icons), 2 vertical left category bars, tinted status column, synthesis                                                  |
| `memoValuationSlide`   | `valuation`   | `stack-classic`, `matrix-left`     | Football-field valuation range bar with copper/navy diamonds, 3-point scenario probability track, native 3x3 sensitivity matrix table, blush assumptions callout                                          |
| `memoBenchmarkSlide`   | `benchmark`   | `chart-left`, `chart-top`          | Native 2-series comparative column chart (3–5 categories) + open native comps table (3–4 peers) + blush takeaway                                                                                          |
| `memoPropositionSlide` | `proposition` | `pillar-left`, `pillar-right`      | Deep-navy thesis pillar + 4–5 stacked copper-circle propositions with blush evidence tags (optional Tabler `icon` replaces circle numbers)                                                                |
| `memoDossierSlide`     | `dossier`     | `triptych-plates`, `feature-split` | 2–3 lightweight editable `pictureFill` architectural vector plates (`*_Fill_*`) with copper bands, metrics, and field notes                                                                               |
| `memoApprovalSlide`    | `approval`    | `timeline-bottom`, `timeline-rail` | 3 color-coded vertical-bar governance groups (<=10 total rows, optional Tabler `icon` inset on group titles) + milestone timeline with terminal diamond                                                   |

## Authoring, Editing & Sync Boundaries

- **Complete decks** must open with `memoCoverSlide` and close with `memoApprovalSlide`,
  `memoPropositionSlide`, or `memoSummarySlide`. Set `meta.designScope: "excerpt"` for standalone
  extracts or single-slide probes.
- **Native charts** (`doughnut`, `line`, `column`) and **native tables** preserve editable OOXML
  data and cell text, verified by `design-readback`.
- **Data-derived editable shapes** (proportional split bars, segment diagnostic bars, waterfall
  bridge bars/connectors, football-field range markers, scenario tracks) are computed from raw
  numeric inputs in `content.json`. Editing labels or numbers manually in PowerPoint does not
  recompute derived bar widths/heights or totals; regenerate from `content.json` to resynchronize.
- **Editable picture plates**: Set `meta.photoMode: "placeholder"` to emit transparent
  `S<n>_Picture<k>_Fill_<ratio>x1` rectangles above the native architectural plates. In PowerPoint,
  select the transparent fill layer and apply `Shape Fill -> Picture`. Opaque images cover the
  underlying architectural vector layers cleanly; for transparent PNGs, hide or remove the underlying
  `S<n>_Picture<k>*` vector layers in the Selection Pane.
- **Semantic icons**: Optional bundled Tabler outline icons (`strokeWidth: 1.2`) are supported on
  `memoPropositionSlide` (`items[].icon`, replacing circle numbers) and `memoApprovalSlide`
  (`groups[].icon`, inset before group headings). Tables never emit icons by default.
- **Fonts**: `Inter` and `Noto Sans SC` are not embedded in the PPTX; verify rendering on target
  machines without those fonts installed.
- **Known Limits**: Candidate status requires explicit `--deckkit copper-memo` selection; no
  arbitrary external image manifest binding (`imageSlots`), animations, or existing-deck
  refurbishment mapping is registered.
