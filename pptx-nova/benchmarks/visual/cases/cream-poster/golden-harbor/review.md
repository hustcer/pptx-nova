# Visual Review — `cream-poster.golden-harbor`

- **DeckKit**: `cream-poster` (`cream-poster/v1`, version `0.1.0`, readiness `candidate`)
- **Runtime**: `xdoc 0.39.0 (a819d06c-dirty)` (frozen field date `2026-12-24`)
- **Benchmark Output**: `.tmp/deckkit-cream-poster/benchmark/02/cream-poster/golden-harbor/deck.pptx` (42 KB, 12 slides, 1,159 ops)

## Machine Verification Summary

- `validate-content --mode delivery`: 0 errors, 0 blocking fit diagnostics (only expected non-blocking `candidate` readiness notice).
- `slot-consistency`: 12/12 slide types `ok`, 0 ghost slots.
- `benchmark.mjs --repeat 3`: PASS (`dryRun=H0/M0`, `vision=H0/M0/L6`, `png=12/12`, `contactSheet=ok`, `p50=214.57ms`).
- `readiness.mjs --target candidate --benchmark-mode required-live`: PASS (`blockers: 0`).
- `design-readback`: PASS (`302` objects checked, `2` native charts checked, `1` native table checked, `0` issues).
- `check-reuse.mjs --picture-inspect`: PASS (`4` editable `pictureFill` rectangles verified on Slides 1 & 8, `0` issues); single-cell revision check (`--only 10`): `matches: true, changed: [10]`.
- `content-leak-audit.mjs` (non-reference Nordic Transit deck, 14-term denylist): PASS (`88` text carriers checked, `0` matches).
- `canonical visual-audit --visual-mode create --rendered-contrast standard`: `0` high, `0` medium, `0` review findings (`6` benign `arrangement-imbalance` lows retained on data-encoded pace tracks & proportion sub-note).
- `pptx-nova-enclosed-text-audit.mjs`: PASS (`4/4` checked badges/funnel/CTA boxes centered within tolerance).

## Per-Page Visual Acceptance (12/12 Pass, 0 Hard Defects)

All 12 canonical PNGs (`benchmark/02/canonical/candidate/slide-1..12.png`) plus contact sheet and 4 zoomed crops (`s1-date-badge.png`, `s7-proportion.png`, `s10-footer-gap.png`, `s11-stamps.png`) were reviewed and passed with `0` hard defects (`review-ledger.json`: `unfinished: []`, `missing: []`).

Additional visual coverage verified in `.tmp/deckkit-cream-poster/`:

- **Alternate layouts (all 12 second variants, including `dark-cta` with chartreuse `#D9F04A` CTA)**: `probes/alt-layouts/02` — readback PASS, vision H0/M0, canonical H0/M0/R0, all 12 PNGs reviewed.
- **Mixed-language (Chinese + English + numerals + horizontal bar chart + icons + dark-cta)**: `benchmark/mixed-language/02` — readback PASS, vision H0/M0, canonical H0/M0, all 6 PNGs reviewed (true upright Noto Sans SC regular/bold + Inter).
- **Stress-density (5-bar gap chart, 4 routes, 6-bar outcome chart, 5×6 dense table)**: `benchmark/stress-density/03` — readback PASS, vision H0/M0, canonical H0/M0, dense PNGs reviewed.
- **Opaque photo-fill swap**: `probes/photo-swap` — replaced `S7_Picture2_Fill_2.06x1` with test PNG via `set-shape` picture fill; slide 8 PNG verified clean crop with untouched sibling plates and captions.

## Native Host Verification Status

- **Microsoft PowerPoint (macOS)**: **Unverified** — headless AppleEvent automation timed out (`-1712`) in this terminal environment. OOXML validity, native chart/table readback, canonical PDF+PNG rendering, and opaque `pictureFill` swap were verified; interactive PowerPoint open/save roundtrip should be confirmed in a desktop GUI session prior to `production` promotion.
