# Three-page visual pilots

Use this before scaling a rejected direction, a professional visual benchmark, or an unfamiliar
illustration-led deck where the sample does not demonstrate the hard page. Keep quick requests,
local edits, user templates and approved directions within scope. A redesign still requires
authorization. This is an author checkpoint. No score or command grants audience approval.

## Start from the subject

Find two strong works that solve this _specific_ reading problem. Read
[source safety](../policies/source-content-safety.md) first. Inspect the actual spread or plate
at reading size. Prefer an original museum record, scientific atlas, issuer report or printed
edition. Exclude generic slide galleries, renderings of your own candidates and images that
only share a palette. Save the source locator and a local review image for each. Never infer
redistribution rights. When external retrieval is unavailable or prohibited, use supplied
examples. Disclose a missing comparison and keep it unverified rather than inventing it.

Name three visible choices in each reference. State what the eye finds first, how it reaches
the evidence and which detail still works when small. Choose one structural idea to transfer,
one that would distort this subject and one way to tell if the new work falls short.

| Task      | Look at                                                        | Draw or typeset                                                                                                                                                 | Reject when                                                                                                 |
| --------- | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Art       | Museum plate and conservation detail                           | Preserve one complete view. Repeat a distinctive contour in the crop and show where it came from. Let the work supply color.                                    | A viewer cannot relocate the detail, a crop erases the evidence or retouching invents it.                   |
| Mechanism | Historical cutaway and modern instrument diagram               | Start with an identifiable object. Reuse its asymmetric features through a section and a changed state. Draw the receiving surface and endpoints before arrows. | Hiding the headline leaves a diagram equally suitable for another mechanism.                                |
| Business  | Annual report and an editorial chart with the same denominator | Lead with the decision. Keep series identity beside the marks and labels linked to source values. Compare at a common scale.                                    | Grayscale loses the current period, the comparison needs a remote legend, or the native workbook disagrees. |
| Type      | A real letter and an editorial spread in the target script     | Preserve the document's salutation, date, reading edge and signature. Break at a change in meaning. Give the amended words more weight.                         | Only the background changes, key conditions sit in tiny footnotes or a decorative break splits a phrase.    |

## Compose across the turn

Draw an opening, the hardest explanation and a quieter test with the actual copy. Keep facts,
reader tasks, material and dimensions fixed across A and B. Vary the viewpoint, the evidence
that dominates or the reading order on the middle page and at least one other page. Test
one relationship on each page. Let a reader predict what changes on the next one.

The [lighthouse example](../../assets/examples/create/lighthouse.mjs) starts at sea level.
The lantern and door survive the change to a section. The image is rotated on a visible screen.
The last page removes the rays so the viewer has to locate the dimmed end. The alternate
opening starts inside the projection. Its flat explanation lacks a surface to receive the image.
Use the transfer of identity, not a reusable nautical theme. A different mechanism needs its
own silhouette and physical landmarks.

For example, compare the cut wall in [Kircher's room](https://commons.wikimedia.org/wiki/File:1646_Athanasius_Kircher_-_Camera_obscura.jpg)
with the light and dark spaces in [Ayscough's garden view](https://commons.wikimedia.org/wiki/File:1755_james_ayscough.jpg).
Follow one ray from the lamp to the lower screen. Check the other from the door back through
the same opening. Trace both with the title covered. This is a schematic, not a scale drawing.

Use one display face for the subject and a quieter, legible family for functional labels.
Set the East Asian face explicitly. Use a shared baseline or edge to relate separate lines.
Specify width, height, size and weight for each role and inspect the rendered glyphs, including
the last line. Enlarge frames or edit copy before reducing size. Keep a label close to its
referent. Retain empty space where it separates ideas or anticipates movement.

## Render the studies

For ordinary content run [Create](create-runner.md) twice with separate three-slide inputs,
locks and run directories. Keep the canonical evidence and source inputs accessible. Do not
use selection-only trial directories. For original illustration or type studies outside a kit,
use the bounded scene compiler below. Do not outline text, tables, charts or connected graphs.
Keep native data, photos, notes and motion on their supported production workflows.

Run from the skill root. Use a fresh experiment directory and a consistent xdoc, font set and
field date. Pin the executable with trailing `--xdoc-bin <path>` on render when needed.
The following reproduces the example with Node and an xdoc supporting standard
rendered contrast.

```bash
mkdir study
node --input-type=module -e "
import { lighthouse } from './assets/examples/create/lighthouse.mjs'
import { writeFileSync } from 'node:fs'
for (const id of ['a','b']) writeFileSync('study/'+id+'.json', JSON.stringify(lighthouse(id==='b')), {flag:'wx'})"
node scripts/cli/create/pilot.mjs render study/a.json study/a
node scripts/cli/create/pilot.mjs render study/b.json study/b
```

A scene has a `slides` array. Each page has a six-digit RGB `background` and ordered
`objects`. Each object has a unique `name`, RGB `color` and integer `box` [left, top, width,
height] on a 1600 × 900 canvas. Supply either single-line `text`, `font`, `eastAsian`,
`size` in points and optional `bold`, or a local `path` with [M,x,y], [L,x,y],
[C,x1,y1,x2,y2,x,y] and [Z] arrays using quoted command letters. Fit control points inside
the box. Limit each path to 128 commands and each slide to 96 objects and 1,600 commands.
Use descriptive part names and shared source coordinates for repeated subjects. The output
has separate editable parts, without automatic semantic grouping.

## Compare and decide

Create `study/brief.json` using the following shape. Replace all example values. Paths inside
the brief resolve from the brief. Use PNG or JPEG review images up to 16 MiB, at least 480 pixels
on the long side. Keep reference files local to the study.

```json
{
  "subject": "Pinhole projection",
  "questions": ["Which object is upright?", "Where does the top ray land?", "Which end goes dark?"],
  "references": [
    {
      "file": "room.jpg",
      "source": "Kircher, 1646, room plate",
      "observations": ["Open roof", "Hole in wall", "Person establishes scale"]
    },
    {
      "file": "garden.jpg",
      "source": "Ayscough, 1755, garden plate",
      "observations": ["Dark room", "Visible projection plane", "Bright exterior"]
    }
  ],
  "a": "a",
  "b": "b"
}
```

```bash
node scripts/cli/create/pilot.mjs prepare study/brief.json study/worksheet.json
# Inspect worksheet.json.html and original PNGs. Complete a copy named reviewed.json.
node scripts/cli/create/pilot.mjs decide study/reviewed.json study/decision.json
```

Inspect both rows beside the references, in grayscale and at full size. Hide the answer and
read the image before the notes. For each direction fill `composition`. For every page record
`firstSight`, `trace` (the reader's route and answer), `gap` (specific remaining disadvantage
against a reference) and `verdict` (`keep` or `redo`). Name the weakest page in `reason`.
Choose `choice` equal to `a`, `b` or `neither`. Record `repair` with the symptom, one main
change, invariant and retest. Reject both when both need explanation, lack a specific
identity, or still look like the rejected deck. A geometry change alone proves nothing.

- Exit 1 means invalid or missing evidence. Stop at the earliest failed phase, fix the source
  and rerun in a fresh directory. Do not substitute a prior candidate.
- Exit 2 records a valid refusal. Retain both renders and the decision. Keep all numbered
  decisions in one study directory. Its `rejected-*.json` files identify both renders for
  `neither` and directions with a redo page for other refusals. Changing a verdict alone
  cannot revive those PNGs in that directory. This check is local, not a global registry.
  Change the failed
  representation, render again, inspect affected details and neighbors and repeat prepare and
  decide. Keep the earlier direction as control when suitable. If a repair creates a hard
  failure, return to the last sound source. After two unsuccessful redesigns, report the gap
  and keep the result as a study. Technical fixes do not count as new design directions.
- Exit 0 from decide permits expansion only. Keep the reviewed inputs and evidence unchanged.
  A reviewer supplies judgment. The command detects stale evidence, repeated pages, identical
  layout geometry, incomplete comparisons and rejected pages. It cannot certify taste.

## Protect the selected pages

For a DeckKit winner put `{"decision":"/absolute/path/to/decision.json","pages":[1,6,9]}`
in `lock.artDirection.pilot` before the full build. Use actual ordered 1-based page positions.
The runner rechecks the review, kit and selected content (except page ids), then compares
native object names, order and exact frames, allowing generated slide prefixes to renumber.
Preserve the field at finalize. Review renumbering, images, theme,
notes and animation against the complete sequence; geometry does not verify these.

For a scene winner put that same object in a separate `approval.json` and pass it as the
last argument to `pilot.mjs render expanded.json new-dir approval.json`. Scene anchors must
also match their reviewed PNGs byte for byte. Re-pilot any changed anchor. An expanded scene
remains a study. To use the illustration in a production exhibit retain the approved objects,
follow the [manual native extension checks](create-runner.md#named-deckkit-with-native-feature-specimens)
and re-review the full deck. Do not transfer a scene approval to a different kit, use it as a
delivery review or silently drop the brand, source or editable-object requirements.
