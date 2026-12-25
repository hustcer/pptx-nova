# Mint Outlook (`mint-outlook/v1`)

Institutional annual-outlook and investment-committee presentation kit built on pure white paper
(`#FFFFFF`), deep midnight navy ink (`#000533`), electric cobalt emphasis (`#001AFF`), neon mint
focus markers (`#1EFF8F`), soft-mint rounded conclusion panels (`#A5FFD2` / `#D2FFE9`), and cool
lavender comparative tracks (`#A29AFF` / `#DAD7FF`).

## Design Identity & Source Adjudication

Migrated from `prospect-annual/design.md` and `prospect-annual.jpg` (8× `1920×1080` panels) with
four explicit design adjudications:

1. **16:9 Landscape Canvas**: Standardized to `13.333in × 7.5in` (resolving `design.md` PART B's
   historical 17:11 print-PDF note in favor of the 16:9 delivery mandate and 16:9 reference panels).
2. **Surface Discipline**: Continuous crisp `#FFFFFF` paper ground across the cover and all body
   slides; deep midnight navy `#000533` full-bleed ground with the signature `#1EFF8F` arrow tile
   and mint/lavender rounded-square mosaic is reserved strictly for `outlookSectionSlide`
   (`navy-mosaic`).
3. **Typography & Contrast**: Strictly upright `Inter` (Latin) + `Noto Sans SC` (CJK), zero italic,
   strict `10.5pt` floor (replacing unavailable `SharpGroteskBold-14` / `Anton` and lifting reference
   9pt footnotes). Lavender text on white is deepened to `#5147B8` (`7.13:1` WCAG AA) while
   preserving `#A29AFF` for bars, dashed lines, and square swatches.
4. **Native Tables, Charts & Editable Plates**: Open horizontal-rule native tables (heavy `1.5pt`
   `#000533` top/divider rules, zero vertical borders, zero default icons, single-paragraph cells)
   pair with native 2D line and column charts, data-derived waterfall/scenario/bar geometry, and
   lightweight editable `pictureFill` geometric plates (`*_Fill_*`) on `outlookCoverSlide`
   (`plate-right`) and `outlookDossierSlide`.

## Twelve Responsibilities & Twenty-Four Layouts

| Slide Type               | Role         | Variants                           | Primary Components                                                                                                                                           |
| ------------------------ | ------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `outlookCoverSlide`      | `cover`      | `executive-cover`, `plate-right`   | 2-tone `#000533`/`#001AFF` cover title, mint/lavender square KPIs, 3-square swatch, `#D2FFE9` decision bar or editable `pictureFill` plate                   |
| `outlookSectionSlide`    | `section`    | `navy-mosaic`, `mint-band`         | Full-bleed `#000533` divider w/ `#1EFF8F` arrow tile & rounded-square mosaic, or white open section with right mosaic strip                                  |
| `outlookBridgeSlide`     | `bridge`     | `bridge-left`, `bridge-top`        | Reconciled data-derived `#1783FF` waterfall bridge + drivers rail/columns (optional Tabler `icon` on `drivers[]`)                                            |
| `outlookTrendSlide`      | `trend`      | `chart-left`, `chart-right`        | Native 2D multi-series line chart + ranked increment list + rounded `#A5FFD2` conclusion panel                                                               |
| `outlookColumnSlide`     | `column`     | `chart-right`, `chart-left`        | Native 2D single/clustered column chart + structured argument + rounded `#A5FFD2` / `#DAD7FF` conclusion panel                                               |
| `outlookMatrixSlide`     | `matrix`     | `bars-inline`, `summary-rail`      | Open hairline native table + inline `#A29AFF`/`#1EFF8F` bars on `#DAD7FF` track + `#A5FFD2` conclusion                                                       |
| `outlookEconomicsSlide`  | `economics`  | `readout-rail`, `readout-band`     | 3 open structural columns (heavy `#000533` top rules) + 3–4 KPI readouts + bottom synthesis                                                                  |
| `outlookFourcolSlide`    | `fourcol`    | `four-columns`, `focus-panel`      | 4-column thematic survey w/ paired `#A5FFD2` & `#DAD7FF` judgment panels, or left lead + right `#D2FFE9` focus panel (optional Tabler `icon` on `pillars[]`) |
| `outlookScenarioSlide`   | `scenario`   | `fan-left`, `fan-wide`             | Data-derived `#DAD7FF` shaded scenario fan (upside/base/downside) + assumptions + open native sensitivity table                                              |
| `outlookRiskSlide`       | `risk`       | `rule-top`, `rule-rail`            | Rounded `#D2FFE9` downgrade-rule banner + 4–5 row open native risk register + `#1EFF8F`-on-`#DAD7FF` completion bars                                         |
| `outlookDossierSlide`    | `dossier`    | `triptych-plates`, `feature-split` | Quiet architectural/mosaic editable `pictureFill` plates (`*_Fill_*`) + captions & metrics                                                                   |
| `outlookResolutionSlide` | `resolution` | `gates-bottom`, `gates-right`      | Open native allocation table (`Total check`, semantic green/red) + mint-bordered execution gates + mint-square trigger                                       |

## Editable Picture Plates (`meta.photoMode: "placeholder"`)

- Zero bundled bitmaps keep generated `.pptx` files lightweight.
- When `meta.photoMode` is `"placeholder"`, each plate on `outlookCoverSlide` (`plate-right`) and
  `outlookDossierSlide` places a transparent rectangle named `S<n>_Picture<k>_Fill_<ratio>x1` above
  the vector guide layers. In PowerPoint, select that rectangle and choose **Shape Fill → Picture**
  to insert any opaque image; supporting plates on `outlookDossierSlide` use quiet tint layers so
  titles and metrics always lead visually.
- When replacing with a transparent PNG or leaving whitespace, hide or delete the sibling vector
  guide layers (`S<n>_Picture<k>_*`) in the Selection Pane while preserving the picture shape.

## Editing, Data Sync & Font Boundaries

- **Native editable objects**: All text boxes, rounded panels, open tables (`outlookMatrixSlide`,
  `outlookScenarioSlide` sensitivity table, `outlookRiskSlide`, `outlookResolutionSlide`), and 2D
  line/column charts (`outlookTrendSlide`, `outlookColumnSlide`) are native OOXML objects.
- **Data-derived shapes**: Reconciled waterfall bars (`outlookBridgeSlide`), scenario fan polygons
  and path lines (`outlookScenarioSlide`), inline deployment/progress bars (`outlookMatrixSlide`,
  `outlookRiskSlide`), and gate timelines (`outlookResolutionSlide`) are computed from the same
  source values in `content.json`. Editing cell text or chart values manually in PowerPoint does
  **not** automatically recalculate separate derived shapes or independent conclusion panels;
  regenerate from `content.json` to keep all derived visuals synchronized.
- **Semantic icons**: Optional Tabler outline icons (`stroke 1.2`, cobalt `#001AFF`) are supported
  on `outlookBridgeSlide.drivers[].icon` and `outlookFourcolSlide.pillars[].icon`. All native tables
  default strictly to zero icons.
- **Fonts**: `Inter` and `Noto Sans SC` are not embedded in generated PPTX files. On macOS with the
  tested `xdoc` runtime, `Inter` resolves independent Regular (`400`) and Bold (`700`) faces, while
  local `Noto Sans SC` resolves a single Regular (`400`) font file with size/layout hierarchy.
- **Domain separation**: All titles, entities, units, dates, bases, scenarios, risk thresholds,
  weights, and triggers come strictly from `content.json`. Complete decks open with
  `outlookCoverSlide` and close with `outlookResolutionSlide`, `outlookRiskSlide`, or
  `outlookScenarioSlide`; standalone excerpts set `meta.designScope: "excerpt"`.
