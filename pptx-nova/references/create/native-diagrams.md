# Native diagrams

Start with the relationship the reader must understand. Use this path when the evidence is a
sequence, comparison, grouping, feedback loop or another relation below. For a quantitative
axis, editable workbook or a real table, choose a registered chart or table. For a depicted
object, use [native visuals](native-visuals.md). Keep an explicit DeckKit choice. If the kit
has no adapter, report the gap and use its supported evidence pages where appropriate.

## Try real input

From the skill root, use the [twelve examples](../../assets/examples/create/diagrams.json)
to see all kinds. For a task, write only the requested pages to a fresh run directory.
Replace every claim, date, label, source and highlight with the user's evidence.
A minimal task might use this synthetic service map.

```json
{
  "slides": [
    {
      "pageId": "routing",
      "label": "System",
      "title": "Two channels share a dispatcher",
      "body": "Both clients send jobs to the same queue.",
      "source": "Example system specification",
      "diagram": {
        "kind": "architecture",
        "layers": [
          { "label": "Clients", "nodes": ["Web", "Mobile"] },
          { "label": "Service", "nodes": ["Dispatcher"] }
        ],
        "emphasis": ["Dispatcher"]
      }
    }
  ]
}
```

```bash
node scripts/cli/create/diagram.mjs list
node scripts/cli/create/diagram.mjs schema architecture
node scripts/cli/design/context.mjs --workflow create --capability native-diagram --input task.json
node scripts/cli/create/diagram.mjs fit cartesian task.json
node scripts/cli/create/diagram.mjs content cartesian task.json > diagram-pages.json
```

Use the context trial before choosing a kit, or go directly to fit for a named kit.
`--require bound-links` on the trial requests actual bound connectors somewhere in the input.
A matrix alone has no connectors. Fit reports the selected layout, native counts and
`pages[].diagram` with primary targets, visible labels, type sizes and links. It does no rendering.
The content command produces a standard excerpt. For a larger deck merge only the relevant
slides into the real content and retain the full deck's metadata, order and narrative constraints.
Keep unique page IDs. Follow [standard Create](deckkit-mode.md#production-path) with the actual
outline, lock, review and delivery gates.

## Choose one relation per page

| Kind          | Payload and meaning                                                                                                                             | Primary labels for emphasis |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| process       | 2–6 ordered `steps`, connected forward                                                                                                          | steps                       |
| comparison    | two `columns`, 2–4 `rows` with a `label` and two ordered `values` each                                                                          | values                      |
| matrix        | two `columns`, two `rows`, four `cells` in reading order across the top then bottom row                                                         | cells                       |
| architecture  | 2–4 `layers`, each with a `label` and 1–4 `nodes`. Default top to bottom, optional `direction: "horizontal"` for columns. Shows membership only | nodes                       |
| timeline      | 2–6 ordered `events`, each with `date` and `label`. Equal spacing regardless of elapsed time                                                    | event labels                |
| cycle         | 3–6 ordered `steps`. Last returns to first                                                                                                      | steps                       |
| hierarchy     | one `root` and 2–5 direct `children`                                                                                                            | root or children            |
| funnel        | `unit` and 2–5 `stages` with `label` and positive, non-increasing numeric `value`. Common cohort                                                | stage labels                |
| decomposition | `unit` and 2–5 additive `parts` with `label` and positive numeric `value`. Width is share of sum                                                | part labels                 |
| spatial       | 2–9 `places` with `label` and distinct `position` from nw, n, ne, w, center, e, sw, s, se. Schematic only                                       | place labels                |
| mechanism     | 1–3 `inputs` feed one `action` producing one `output`                                                                                           | inputs, action, output      |
| annotated     | 2–4 stacked `parts` in physical order with `label` and `note` each. Native callouts                                                             | part labels                 |

All labels are short single-line strings. Optional `emphasis` takes 1–3 distinct exact primary
labels, each matching once. Choose it for the claim's evidence. Omit it when ambiguous.
Counts are upper bounds. Each host checks the actual frame, including CJK and wide letters.
Shorten copy, choose a wider legal layout or split the argument when it cannot fit at 13 pt.
Very small shares fail instead of inflating a bar. No coordinates, colors, raw patches or media
belong in the diagram. Values drive editable shapes. Rebuild from the input after data changes.

## Embed, revise and verify

| DeckKit         | Slide type           | Use with `data.diagram`, `label`, `title`, `body`                                         |
| --------------- | -------------------- | ----------------------------------------------------------------------------------------- |
| cartesian       | cartesianSceneSlide  | `source`, wide or rail. Omit `specimen`                                                   |
| editorial-photo | photoStorySlide      | `captions: [source]`, panoramic-band. Leave image slots, artwork and placeholder mode off |
| midnight-pulse  | pulseDiagramSlide    | `source`, diagramWide or diagramRail                                                      |
| sky-compass     | skyDiagramSlide      | `source`, diagramWide or diagramRail                                                      |
| teal-journal    | journalDiagramSlide  | `source`, diagramWide or diagramRail                                                      |
| paper-scholar   | scholarDiagramSlide  | `source`, diagramWide or diagramRail                                                      |
| blue-research   | researchDiagramSlide | `source`, diagramWide or diagramRail                                                      |
| mckinsey-blue   | mckDiagramSlide      | `source`, diagramWide or diagramRail                                                      |
| consulting-dark | diagramSlide         | `source`, diagramWide or diagramRail                                                      |

Prefer auto layout. To revise the example, add a third client to the first layer, keep
`pageId` and rerun fit. To compare styles, run content on the same task with another kit.
Inspect `quality.json` → `diagrams` after building the final order. Match `pageId` and label
to the current native object names before binding review or delivery targets. Page numbers
start at one. Object names include zero-based slide and item indices and can change after edits.

The Create runner checks native nodes, text, font sizes, frames, connector endpoints and arrow
direction against the semantic input in `diagram-readback`. It also compares fill, text and
connector colors with the host's patch. It reads node fills and effects from the candidate
PPTX to verify linear gradient angles and stops, RGB or theme references, opacity and shadow
settings. A saved theme reference does not prove legibility after changing themes in PowerPoint.
Inspect every PNG for reading order,
contrast, arrow direction and crossings, leader alignment and the intended emphasis. Verify
claims, units and actual source order independently. Readback cannot establish PowerPoint pixel
parity or the truth of the supplied relationships.
