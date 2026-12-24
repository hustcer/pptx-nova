# Carbon Zine (`carbon-zine`) — Design Intent & Editing Boundaries

## Visual Identity

Carbon Zine is a high-contrast darkroom editorial pictorial deck system (`carbon-zine/v1`) built for brand annual reports, urban/cultural trend archives, campaign retrospectives, and documentary product launches.

- **Ground & Palette**: Pure carbon black (`#000101`) on every slide. Body interface elements are strictly monochrome (`#FFFFFF` headlines/values, `#C2C5CC` secondary copy, `#969AA4` captions/chrome, `#4B4F58` / `#2F333A` hairlines). Zero floating cards, zero shadows, zero gradients, zero rounded photographs.
- **Cover-Only Accent Burst**: An 11-bar vertical equalizer stepping from crimson (`#EF1722`) to magenta (`#FD1AEE`) appears once on `carbonCoverSlide` and is enforced as prohibited on all body slides.
- **Typography**: Upright `Inter` (Regular + Bold) for Latin/numerals paired with `Noto Sans SC` for East Asian CJK. Font floor is `10.5pt` (`11pt` chrome/labels, `12.5pt` body, `21–38pt` display headlines, `34–44pt` hero numerals). User-authored casing and explicit line breaks are preserved; fonts are not embedded in the PPTX.
- **Signature Elements**: Top-left slash-separated masthead, bottom-left `NN / TT` page counter, right-edge rotated 2-digit issue stamp (`IssueStamp`), outlined pill capsules (`rounded-rectangle` with transparent fill and crisp white border), data-derived stepwise screening funnel (hollow white upper tiers, solid white final tier with carbon ink), white square nodes on hairline process/timeline spines, and an inverted solid white closing contact bar.

## Responsibilities & Compositions (12 Roles, 24 Registered Layouts)

Every slide role provides two genuinely distinct geometric compositions selectable via `layoutId` or deterministic `auto`:

| Role        | Slide Type             | Registered `layoutId` Variants             | Primary Components                                                                       |
| ----------- | ---------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `cover`     | `carbonCoverSlide`     | `split-left`, `split-right`                | Full-bleed darkroom guide, stacked title, cover-only 11-bar burst                        |
| `index`     | `carbonIndexSlide`     | `index-left`, `kpi-left`                   | 3–5 hairline index rows, 4-frame storyboard, 3-tier KPI stack                            |
| `feature`   | `carbonFeatureSlide`   | `hero-left`, `hero-right`                  | Tall hero + 2-frame diptych, big shift numeral, 2-column copy, capsules                  |
| `fullbleed` | `carbonFullbleedSlide` | `overlay-left`, `overlay-right`            | Full-bleed atmospheric darkroom scene + dark reading zone, capsules                      |
| `mosaic`    | `carbonMosaicSlide`    | `mosaic-left`, `mosaic-right`              | 5-frame unequal sharp-edged mosaic wall + hairline comparison metrics                    |
| `funnel`    | `carbonFunnelSlide`    | `funnel-left`, `funnel-right`              | Hero rate, proportional 3–4 tier screening funnel, edge-bleed photo, capsules            |
| `process`   | `carbonProcessSlide`   | `triptych-right`, `triptych-left`          | Staggered 3-frame vertical triptych + 3–4 step spine (optional `steps[].icon`), capsules |
| `chart`     | `carbonChartSlide`     | `chart-left`, `chart-right`                | Single-series monochrome native `column`/`bar` chart + editorial rail                    |
| `mix`       | `carbonMixSlide`       | `ring-left`, `ring-right`                  | Native monochrome `doughnut` ring (4–5 parts summing to 100) + hairline breakdown        |
| `ledger`    | `carbonLedgerSlide`    | `ledger-wide`, `ledger-rail`               | Open hairline native table (4–5 cols, 3–6 rows, zero banding/icons) + synthesis          |
| `statement` | `carbonStatementSlide` | `manifesto-band`, `contrast-split`         | Monumental manifesto, 3 open insights (optional `notes[].icon`), cinema strip            |
| `roadmap`   | `carbonRoadmapSlide`   | `roadmap-right-photo`, `roadmap-top-photo` | 3–4 wave horizontal timeline, 3 actions, darkroom photo, inverted white contact bar      |

Complete decks open with `carbonCoverSlide` and close with `carbonRoadmapSlide`. Use `meta.designScope: "excerpt"` for standalone extracts or single-slide builds.

## Editable Artistic Picture Guides & Replacement

- Set `meta.photoMode: "placeholder"` to emit bespoke darkroom monochrome vector compositions topped by transparent fillable rectangles named `S<slide>_Picture<n>_Fill_<ratio>x1`.
- In PowerPoint, open the Selection Pane, select the target `*_Fill_*` rectangle, and use **Format Shape → Fill → Picture** to insert an opaque photograph directly into the exact crop frame while preserving foreground typography and neighboring plates.
- Opaque photos cover the underlying darkroom guide completely; if inserting a transparent image, hide the sibling `S<slide>_Picture<n>*` guide layers below the fill rectangle.
- When `meta.photoMode` is omitted or `"auto"`, the deck renders clean art-only darkroom scenes without empty fill shells. `imageSlots` manifest injection is not registered for this kit.

## Semantic Icons

- Optional bundled Tabler outline icons (`strokeWidth: 1.2`) are registered on `carbonProcessSlide` (`data.steps[].icon`) and `carbonStatementSlide` (`data.notes[].icon`). Omitting `icon` preserves full heading width with zero residual gap.
- `carbonLedgerSlide` tables strictly default to zero icons.

## Native Editability & Synchronization Boundaries

- **Native Charts (`carbonChartSlide`, `carbonMixSlide`)**: Retain raw numeric series and category data inside native OOXML charts. Editing `MixRing` data manually in PowerPoint does not automatically recalculate the independent percentage labels or `centerValue`; regenerate from `content.json` to keep derived labels synchronized.
- **Data-Derived Funnel (`carbonFunnelSlide`)**: Horizontal bar widths are computed proportionally from `tiers[].count` (non-increasing positive integers), with a minimum floor to keep labels legible. Manual edits to funnel text in PowerPoint do not auto-resize bar widths; regenerate from `content.json` to synchronize geometry.
- **Native Tables (`carbonLedgerSlide`)**: Every header and data cell is native editable text with explicit horizontal hairlines and zero banding.
- **Known Limits**:
  - Migrated from `pine-soot-pictorial/design.md` and `pine-soot-pictorial.jpg` (16:9 canvas, expanded to 12 roles with native charts, tables, and editable darkroom picture guides).
  - Fonts (`Inter` and `Noto Sans SC`) are not embedded; hosts without these fonts will substitute and require visual recheck.
  - Candidate readiness requires explicit selection; arbitrary existing-deck refurbishment and external image manifest binding are not registered.
