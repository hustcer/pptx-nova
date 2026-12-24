# Citron Press (`citron-press`) — Design Intent & Editing Boundaries

## Visual Identity

Citron Press is a print-magazine editorial deck system (`citron-press/v1`) adapted from the _Silk Yellow Magazine_ brand-campaign design language. It pairs warm editorial stone paper (`#E5E3DD`), pure black structural contrast (`#000000`), and Citron Yellow (`#FFD200`) signal highlights with a disciplined six-color chapter press palette and dark warm-charcoal halftone artwork plates.

- **Ground & Contrast Hierarchy**:
  - Default light editorial spreads use warm paper (`#E5E3DD`) with black (`#000000`) headlines/rules and muted warm charcoal (`#4A4945`, 7.02:1 vs paper) subtitles and metadata.
  - Inverse dark spreads (`citronVoicesSlide`), colophon/synthesis bars, and insight panels use pure black (`#000000`) with white (`#FFFFFF`) headlines, warm ash (`#B8B6B0`, 10.36:1 vs black) prose, and Citron Yellow (`#FFD200`, 14.47:1 vs black) callouts.
- **Six-Color Chapter Press Palette & Single-Hue Rule**:
  - `lime` (`#E2FDBE`), `peach` (`#F9B3A7`), `slate` (`#6E8EBE`), `coral` (`#DD5A50`, paired with accessible `coralInk` `#AE352C` at 4.89:1 for text on `#E5E3DD`), `sage` (`#99BBBD`), and `citron` (`#FFD200`).
  - All six colors appear together exclusively on `citronIndexSlide`. Every body slide allows **at most one** non-citron chapter hue (enforced by `citron-language`), reserving `citron` as the house signal accent on dark surfaces, callout tags, and focus markers.
  - On `slate` and `coral` index blocks, large display numerals/titles (`≥18pt`) use white while body copy uses black (`6.28:1` and `5.65:1`) to pass WCAG AA (`rendered-contrast standard`) cleanly.
- **Typography**: Upright `Inter` (Latin/numerals, matched Regular `400` and Bold `700` in the verified runtime) paired with `Noto Sans SC` (East Asian CJK; matched family with bold styling). Strict `10.5pt` font floor across tabs, tags, tables, charts, and footers. Zero italics, zero serif substitutions. Fonts are not embedded in the `.pptx`.
- **Geometry Discipline**: Razor-sharp square corners (`0in`) on all reading panels, index blocks, columns, tables, and photo plates; rounded pill corners (`rounded-rectangle`) are strictly reserved for chapter capsule tabs (`TabPill`, `TabInset`, `OutlookTab`). Zero shadows, gradients, glass cards, table banding, or vertical table borders.

## Responsibilities & Compositions (12 Roles, 24 Registered Layouts)

Every role offers two genuinely distinct geometric compositions selectable via `layoutId` or deterministic `auto`:

| Role       | Slide Type            | Registered `layoutId` Variants     | Primary Components                                                                                                                  |
| ---------- | --------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `cover`    | `citronCoverSlide`    | `split-right`, `split-left`        | 3-line display (`→ ACCENT`), curved-diagonal dark halftone plate, bottom black colophon bar + Citron tag                            |
| `index`    | `citronIndexSlide`    | `grid-3x2`, `grid-2x3`             | 4–6 flat sharp-corner chapter color blocks (`01`–`06`)                                                                              |
| `metric`   | `citronMetricSlide`   | `photo-right`, `photo-left`        | Hero numeral + claim, black divider, 3–4 flat chapter-tagged rows, vertical accent stripe + dark halftone column                    |
| `interval` | `citronIntervalSlide` | `insight-right`, `insight-left`    | Weight-proportional 3–5 block strip (1 focused block), axis ticks, commentary + inverse black Citron Insight box                    |
| `casebook` | `citronCasebookSlide` | `triptych-top`, `rows-split`       | 2–3 case plates with flat chapter tags, rules, and customizable `Action / Evidence / Takeaway` rows                                 |
| `chart`    | `citronChartSlide`    | `chart-left`, `chart-right`        | Single-series native OOXML `column`/`bar` chart (`#000000`, transparent ground) + black benchmark rail & 2 tagged notes             |
| `mix`      | `citronMixSlide`      | `ring-left`, `ring-right`          | Native OOXML `doughnut` ring (3–5 whole-% parts totaling 100) + open hairline behavioral rows                                       |
| `voices`   | `citronVoicesSlide`   | `quote-left`, `quote-right`        | Full-bleed `#000000` spread, white pill, Citron pull quote, monochrome plate, 2–3 square-marker pillars (optional `pillars[].icon`) |
| `ledger`   | `citronLedgerSlide`   | `ledger-wide`, `ledger-rail`       | Open hairline native table (4–5 cols, 3–6 rows, zero vertical rules/banding/icons) + black synthesis bar/rail                       |
| `timeline` | `citronTimelineSlide` | `waves-horizontal`, `waves-staged` | 3–4 seasonal waves (1 focus wave, optional `waves[].icon`), milestone spine/tracks + black pacing bar/rail                          |
| `playbook` | `citronPlaybookSlide` | `columns-trio`, `band-top`         | 3 sharp-bordered columns in White / Chapter Tint / Solid Black progression + black baseline bar with Citron marker                  |
| `outlook`  | `citronOutlookSlide`  | `panel-left`, `panel-right`        | Full-bleed dark halftone graphic spread, floating `#E5E3DD` panel with full-height Citron bar, 2 outlooks, 2×2 metric grid          |

Complete decks open with `citronCoverSlide` and close with `citronOutlookSlide`. Use `meta.designScope: "excerpt"` for standalone extracts or partial decks.

## Editable Artistic Picture Guides & Replacement

- Photographic plates appear on `citronCoverSlide`, `citronMetricSlide`, `citronCasebookSlide`, `citronVoicesSlide`, and `citronOutlookSlide` (7 plates across 5 slides in the 12-slide golden example).
- Setting `meta.photoMode: "placeholder"` tops each bespoke warm-charcoal editorial vector plate with a transparent fillable rectangle named `S<slide>_Picture<n>_Fill_<ratio>x1`.
- In PowerPoint, open the Selection Pane, pick the target `*_Fill_*` rectangle, and apply **Format Shape → Fill → Picture** to swap in an opaque photograph while preserving neighboring frames, foreground typography, and exact aspect boundaries. When inserting a transparent image, hide the sibling `S<slide>_Picture<n>*` guide shapes underneath.
- Omitting `meta.photoMode` or setting `"auto"` renders clean art-only editorial plates without empty fill shells. External `imageSlots` manifest binding is not registered for this kit.

## Semantic Icons

- Optional bundled Tabler outline icons (`strokeWidth: 1.2`) are registered on `citronTimelineSlide` (`data.waves[].icon`) and `citronVoicesSlide` (`data.pillars[].icon`). Omitting `icon` preserves full heading width with zero residual gap.
- `citronLedgerSlide` tables strictly default to zero icons.

## Native Editability, Synchronization Boundaries & Known Limits

- **Native Charts (`citronChartSlide`, `citronMixSlide`)**: Retain raw numeric categories and series values in native OOXML charts. Manually editing `MixRing` values in PowerPoint does not automatically update the independent center callout or percentage badges; regenerate from `content.json` to keep derived labels synchronized.
- **Data-Derived Proportional Strip (`citronIntervalSlide`)**: Block widths derive mathematically from `blocks[].weight`. Editing values manually in PowerPoint does not resize adjacent strip rectangles; regenerate from `content.json` to synchronize widths.
- **Native Tables (`citronLedgerSlide`)**: Every header and cell is native editable text with explicit horizontal rules and zero banding.
- **Known Limits**:
  - Migrated from `silk-yellow-magazine/design.md` and `silk-yellow-magazine.jpg` (16:9 canvas, expanded from 8 reference panels to 12 roles / 24 compositions with native charts, tables, timeline, and editable halftone picture guides).
  - Readability adaptations: deepened paper-ground coral ink to `#AE352C` (4.89:1 vs `#E5E3DD`), paired `#6E8EBE`/`#DD5A50` index body copy with `#000000`, and enforced a `10.5pt` font floor and `≥0.40in` text-edge margins.
  - Fonts (`Inter` and `Noto Sans SC`) are not embedded; `Noto Sans SC` resolves as weight `400` in PDF metadata with visible emboldened strokes for bold CJK runs. Hosts without these fonts require visual recheck.
  - Candidate readiness requires explicit selection; arbitrary existing-deck refurbishment and external `imageSlots` manifest ingestion are not registered.
