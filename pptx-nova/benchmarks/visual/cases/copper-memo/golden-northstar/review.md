# Copper Memo — Golden Visual Review (`copper-memo.golden-northstar`)

- **DeckKit**: `copper-memo` `0.1.0` (`copper-memo/v1`)
- **Readiness**: `candidate` (`manualHardDefects: 0`)
- **Runtime**: `xdoc 0.39.0 (81bec861)`, SHA256 `33b2b0bf3d2790d31585b7085891c13bfb7f20bb7d84aa3111c9a8d035cce9c4`
- **Frozen `XDOC_FIELD_DATE`**: `2026-12-24`
- **Benchmark out**: `.tmp/deckkit-copper-memo/benchmark/02`
- **Candidate PPTX**: `.tmp/deckkit-copper-memo/benchmark/02/copper-memo/golden-northstar/deck.pptx` (`58,439` bytes; synced to `pptx-nova/assets/examples/deckkits/copper-memo/deck.pptx`)

## Machine Checks

| Gate                                                          | Result           | Details                                                                                                                                                                                           |
| ------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validate-content --mode delivery`                            | Pass             | 0 errors, 0 fit diagnostics (only expected `candidate` readiness warning before promotion)                                                                                                        |
| `slot-consistency`                                            | Pass             | All 12 slide types `ok`, 0 ghost slots, 0 dynamic errors                                                                                                                                          |
| `generate-pptx-design-projections --check`                    | Pass             | Budgets, capacities, layouts, and `semanticIconSlots` synced                                                                                                                                      |
| `design.mjs` readback                                         | Pass             | 515 objects, 4 native charts (`doughnut`, `line`, 2x `column`), 3 native tables, 0 issues                                                                                                         |
| `check-reuse --picture-inspect`                               | Pass             | Golden: 3 transparent `*_Fill_*` slots on Slide 11; Alt-12: 4 slots (Slide 1 + Slide 11)                                                                                                          |
| `check-reuse --only 2`                                        | Pass             | Single-slot edit isolated strictly to Slide 2                                                                                                                                                     |
| `content-leak-audit` (second-topic EN+ZH)                     | Pass             | 0 denylist hits across 444 emitted texts (`MedFlow` medical cold-chain logistics)                                                                                                                 |
| `benchmark --all --repeat 3`                                  | Pass             | `ops=1903`, dryRun `H0/M0`, vision `H0/M0/L6`, `png=12/12`, `contactSheet=ok`, `p50=149.12ms`                                                                                                     |
| `readiness --target candidate --benchmark-mode required-live` | Pass             | `status: pass`, 0 blockers                                                                                                                                                                        |
| Canonical `visual-audit --rendered-contrast standard`         | Pass (0 H/M/Rev) | 0 high, 0 medium, 0 rendered-contrast issues across golden, alt-12, stress-density, mixed-language, and photo-swap decks (6 benign `arrangement-imbalance` low notices verified visually aligned) |

## Per-Page Canonical PNG & Zoomed Crop Inspection (`review-ledger.json`: 12/12 `pass`, 0 `unfinished`)

| Slide | Role & Layout                           | Verdict | Key Visual Observation                                                                                                                                                                                                                                 |
| ----- | --------------------------------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1     | `memoCoverSlide` (`slash-right`)        | pass    | Left rail flush, bilingual sector baseline clean, deep-navy title crisp, zero seam between terracotta slash and blush right panel, hero EV aligned right.                                                                                              |
| 2     | `memoSummarySlide` (`rail-right`)       | pass    | 5 chevrons centered at `y=0.40in` (verified in zoomed crop `s2-chevrons.png`), 3-col open ledger readable, copper mix band and KPI status rail balanced.                                                                                               |
| 3     | `memoSectionSlide` (`slash-right`)      | pass    | Bilingual kicker crisp, giant copper `02` + 2-line deep-navy title well spaced with zero overflow, 3 scope questions cleanly ruled, zero diagonal seam.                                                                                                |
| 4     | `memoCompositionSlide` (`charts-left`)  | pass    | Native doughnut with dark center callout (`Tolling 79%`) + bottom legend passes rendered contrast; native line labels (`89/91/93`) crisp; horizontal copper pointer cleanly meets blush cross-ref box.                                                 |
| 5     | `memoSegmentSlide` (`matrix-top`)       | pass    | Proportional segment bars, gross % bars, uptime tracks, DSO, and color-coded actions clean; angled copper arrow hits Peaking Sites without crossing text; unit-economics bar clean.                                                                    |
| 6     | `memoBridgeSlide` (`stack-left`)        | pass    | Upper 2-series native column chart clean; lower 7-bar waterfall bridge connectors touch corners accurately and reconciliation sits cleanly above footer (verified in `s6-bridge.png`).                                                                 |
| 7     | `memoRiskSlide` (`table-full`)          | pass    | Open-hairline native table with deep-navy header, zero vertical borders, left `TERMS`/`CASH` vertical bars aligned, tinted status column centered, blush `RISK SYNTHESIS` badge cleanly spaced below (verified in `s7-risk-table.png`).                |
| 8     | `memoValuationSlide` (`stack-classic`)  | pass    | Football-field copper/navy diamonds vertically centered on range bar, scenario dots centered on track, native 3x3 sensitivity table with blush `420` base cell paired cleanly with 4-line blush assumptions box (verified in `s8-football-field.png`). |
| 9     | `memoBenchmarkSlide` (`chart-left`)     | pass    | Native 2-series comparative column chart paired cleanly with 4-row open native comps table (blush Target row highlight) and blush benchmark takeaway.                                                                                                  |
| 10    | `memoPropositionSlide` (`pillar-left`)  | pass    | Deep-navy thesis pillar high contrast; 5 burnt-copper circles (`01`–`05`) optically centered and blush tags padded cleanly (verified in `s10-circles.png`).                                                                                            |
| 11    | `memoDossierSlide` (`triptych-plates`)  | pass    | 3 architectural vector plates under copper site bands with transparent `*_Fill_*` swap rectangles; opaque photo swap verified clean on Plate 2 (`photo-swap/canonical/candidate/slide-11.png`).                                                        |
| 12    | `memoApprovalSlide` (`timeline-bottom`) | pass    | 3 vertical-bar governance groups (10 rows) aligned to `STATE`/`DUE`/`OWNER`; horizontal copper milestone timeline with 3 circles + terminal diamond cleanly spaced above footer (verified in `s12-timeline.png`).                                      |

## Reuse, Variant, Density, Bilingual & Photo-Swap Verification

- **All 12 Alternate Layouts** (`alt-layouts/`): `plate-right`, `rail-left`, `rail-index`, `charts-right`, `economics-rail`, `bridge-top`, `table-split`, `matrix-left`, `chart-top`, `pillar-right`, `feature-split`, `timeline-rail` verified with 0 high/medium/review canonical findings and distinct geometry fingerprints.
- **Stress Density** (`benchmark/stress-density/`): Max-capacity 4-slice doughnut, 6-point line, 4-segment board, 5-year trend, and 5-category benchmark passed with 0 high/medium/review findings.
- **Mixed EN/ZH & Second Topic** (`benchmark/mixed-language/`): Medical Cold-Chain Diagnostics (`MedFlow`) with Chinese chevrons, titles, headers, and optional Tabler outline semantic icons (`shield-check` on Slide 10, `gavel` on Slide 12) passed with 0 high/medium/review findings and 0 reference leaks.
- **Photo Swap** (`photo-swap/`): Applied opaque PNG via `set-shape` picture fill to `S10_Picture2_Fill_*`; Plate 2 rendered edge-to-edge cleanly while Plates 1 & 3 and text remained intact.

## Native Host Verification (Microsoft PowerPoint 16.115.3 on macOS)

- **Verified**: Opened both `deck.pptx` (golden) and `swapped.pptx` (photo-swap) in Microsoft PowerPoint `16.115.3` with zero Repair dialogs and `12/12` slides intact; exported native PDFs (`native/golden-ppt.pdf`, `native/swapped-ppt.pdf`) and visually inspected all 12 golden pages + Slide 11 swapped photo against canonical PNGs — charts, tables, chevrons, CJK/Latin typography, and swapped picture fill match cleanly with zero trailing decimal defects or broken objects.
- **Not Verified (Explicitly Disclosed)**: Interactive PowerPoint Save-As/re-open round-trip and live in-app Excel worksheet chart editing were not automated under macOS sandboxed AppleScript; manual edits to data-derived shapes (bridge/split/segment/football-field) require regenerating from `content.json`.
