# cartesian.golden-html Review

Source: HTML template from `beautiful-html-templates/templates/cartesian`.

Expected result:

- 10 slides render with warm sandstone paper, Playfair/Inter typography, taupe rules, and sparse editorial geometry.
- Browser-only navigation, counters, transitions, keyboard handlers, and hover states are absent.
- Chart.js canvases are represented as native editable PPTX charts with content-driven data.
- High and medium vision issues must remain 0.
- Small accent labels are intentionally darkened from the HTML source where needed for PPTX readability.
- Cartesian 2.0 resolves all ten roles through `cartesian/design.json` and registered component plans.
- Labels, chart ticks and roles use at least 10pt; paragraphs clear the KPI rule. The canonical Create gate takes precedence over historical micro-label styling.
- Chart unit/source are explicit synthetic metadata; both series retain their exact source numbers. Automatic axes replace the old fixed 0–60 line range.
- Final source golden candidate SHA-256: `f8353d9e23cd5d8d0e7f928a642d3dfc255c35acae6e5c32fd50ee69ba25d212`.
- All ten canonical pages were individually reviewed. The wider 42-page matrix covers all eighteen compositions, CJK/mixed text, capacity limits, native paragraphs and real contain/cover image slots.
- PowerPoint 16.114 opened, saved and reopened all six matrix decks without Repair. Saved-file readback passed; title, owned-circle text and embedded chart data edits were independently verified.
- See migration results (not included in this repository: `cartesian-v2-migration-results.md`) for scope, evidence paths and unverified capabilities. This is candidate readiness, not automatic production/default qualification.

## Picture template 2.2.0 · 2026-12-24

Reviewed the 10 canonical pages with xdoc 0.39.0 (7ffd11a5). On page 5, the empty pic control sits above the ratio label with no fill. The label is visible in the empty template and covered by an opaque test fill. The low static findings leave the Create decision at `require-human-confirmation`. No high or medium vision issues. PowerPoint insertion and photographic crop were not tested in this run.
