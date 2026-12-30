# Native diagrams

Start with the relationship the reader must understand. Use this path when the evidence is a
sequence, comparison, grouping, feedback loop or another relation below. For a quantitative
axis, editable workbook or a real table, choose a registered chart or table. For a depicted
object, use [native visuals](native-visuals.md). Keep an explicit DeckKit choice. If the kit
has no adapter, report the gap and use its supported evidence pages where appropriate.

## Quick relationship check

`node scripts/cli/create/express.mjs scout --brief "From intake via review to dispatch"`
checks a single process in memory across eligible diagram hosts. It recognizes explicit
arrow chains or a separate “from … via … to …” clause in English or Chinese. Other
relationship cues can return `needs-labels`. Supply a trusted `--trace` in the same call
when possible. A cue alone supplies no nodes. The author must check that the order,
direction and condition are true. For two-way communication use chronological turns
with named senders and recipients, or compare two labelled rows instead.

Add `--dir FRESH` for at most one selection PNG and scout.json on a fit. The first
fitting default host has preview priority. Use `--title` for the intended heading
and `--xdoc-bin` to pin the renderer. Only the nodes, branch and optional heading
are tested with real copy. The excerpt's surrounding text is for inspection only.
The subprocess budget is eight seconds, shared across probe, apply and audit.
Missing, timed out or flagged previews do not approve a layout. Always check the
complete authored deck through Create. Use the full path below for other diagrams.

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

| Kind          | Payload and meaning                                                                                                                                                                     | Primary labels for emphasis |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------- |
| process       | 2–6 ordered `steps`, connected forward; optional 1–2 `branches` (`from`, 1–3 `steps`, optional forward `mergeTo`) routed with elbow connectors                                          | main steps or branch steps  |
| comparison    | two `columns`, 2–4 `rows` with a `label` and two ordered `values` each                                                                                                                  | values                      |
| matrix        | two `columns`, two `rows`, four `cells` in reading order across the top then bottom row                                                                                                 | cells                       |
| architecture  | 2–4 `layers` (`label` + 1–4 `nodes`), optional `direction: "horizontal"`, and optional 1–8 cross-layer `links` (`from`, `to`) routed with elbow connectors                              | nodes                       |
| timeline      | 2–6 ordered `events`, each with `date` and `label`. Equal spacing regardless of elapsed time                                                                                            | event labels                |
| cycle         | 3–6 ordered `steps`. Last returns to first                                                                                                                                              | steps                       |
| hierarchy     | one `root` and 2–5 `children`, each either a string or `{ label, children }` (1–3 third-level leaves per branch, max 8 leaves total)                                                    | root, branches, or leaves   |
| funnel        | `unit` and 2–5 `stages` with `label` and positive, non-increasing numeric `value`. Common cohort                                                                                        | stage labels                |
| decomposition | `unit` and 2–5 additive `parts` with `label` and positive numeric `value`. Width is share of sum                                                                                        | part labels                 |
| spatial       | 2–9 `places` with `label` and distinct `position` from nw, n, ne, w, center, e, sw, s, se. Schematic only                                                                               | place labels                |
| mechanism     | 1–3 `inputs` feed one `action` producing one `output`                                                                                                                                   | inputs, action, output      |
| annotated     | 2–4 `parts` (`label`, `note`): stacked callouts by default, or an annotated photo when `imageSlot` is bound with normalized `[u, v]` `pin` coordinates (`editorial-photo`, `cartesian`) | part labels                 |

All labels are short single-line strings. Optional `emphasis` takes 1–3 distinct exact primary
labels, each matching once. Choose it for the claim's evidence. Omit it when ambiguous.
Counts are upper bounds. Each host checks the actual frame, including CJK and wide letters.
Shorten copy, choose a wider legal layout or split the argument when it cannot fit at 13 pt.
Very small shares fail instead of inflating a bar. No raw patches or absolute slide coordinates
belong in the diagram; only photo-backed `annotated` diagrams take a bound `imageSlot` and
normalized `[u, v]` pin anchors verified against the fitted photo crop. Values drive editable
shapes. Rebuild from the input after data changes.

## Embed, revise and verify

| DeckKit         | Slide type           | Use with `data.diagram`, `label`, `title`, `body`                        |
| --------------- | -------------------- | ------------------------------------------------------------------------ |
| cartesian       | cartesianSceneSlide  | `source`, wide or rail. Omit `specimen`                                  |
| editorial-photo | photoStorySlide      | `captions: [source]`, panoramic-band. Omit artwork and placeholder mode. |
| midnight-pulse  | pulseDiagramSlide    | `source`, diagramWide or diagramRail                                     |
| sky-compass     | skyDiagramSlide      | `source`, diagramWide or diagramRail                                     |
| teal-journal    | journalDiagramSlide  | `source`, diagramWide or diagramRail                                     |
| paper-scholar   | scholarDiagramSlide  | `source`, diagramWide or diagramRail                                     |
| blue-research   | researchDiagramSlide | `source`, diagramWide or diagramRail                                     |
| mckinsey-blue   | mckDiagramSlide      | `source`, diagramWide or diagramRail                                     |
| consulting-dark | diagramSlide         | `source`, diagramWide or diagramRail                                     |

For an annotated photograph, bind the one image slot on both the slide and the diagram.
For excerpts with a photograph, `content` converts structured input without loading images or checking layout fit.
Pass `--assets assets_manifest.json` to the context trial when selecting a kit for a photo.
Run `node scripts/cli/create/diagram.mjs fit cartesian task.json --assets assets_manifest.json`
or use `editorial-photo` with the same arguments. Pass the same manifest to the Create build.
Check the visible crop before placing pins. Leave room for the numbered badge and follow
each elbow to its label. Check nearby faces, other numbers and the feature itself. A valid
coordinate alone does not guarantee a readable annotation.

For architecture, align dependent nodes in the same order across layers and specify
`links` when the task is tracing. Try `direction: "horizontal"` for parallel routes.
If a shortcut crosses an intermediate node, move it to a clearly identified note only
when secondary. Preserve required paths in the graphic or split the view. For a process
that stops early, branch from the decision with no `mergeTo` unless the paths really rejoin.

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
