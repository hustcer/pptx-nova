# Native visuals in place of generated images

Use [Nova Images](nova-images.md) for authorized Create tasks in its registered slots.
Native PowerPoint composition remains the default offline route for decorative pictures,
illustrations, image holders and image-led layouts. Use the current xdoc contract to create a finished
visual; a colored rectangle, crossed shell or caption alone is not a delivered picture replacement.
This does not replace supplied photographs, approved brand assets or source-deck pictures during edits.

Maintained DeckKit inspection examples may deliberately show clearly labelled image holders so their
asset regions remain discoverable. These examples describe the slot, not a finished visual for a new
user deck. For each delivery, inspect the actual page and classify every picture responsibility:
authorized supplied asset, explanatory native illustration, or decorative native composition. A sample
holder or a kit's historical shell default never satisfies the latter two. Extend a missing registered
adapter before building that page; choose the subject for its content instead of repeating one motif.

## Choose what the visual should communicate

For a relationship such as a flow, feedback loop, matrix or hierarchy, first try the
[native diagram components](native-diagrams.md). They take semantic content and bind links for you.

Record the subject and whether the visual is explanatory or decorative in the existing
`deck_lock.artDirection` / slide `layoutIntent`. Build from a few recognizable parts with a clear
silhouette, hierarchy and negative space. Examples include a document opening into output surfaces,
connected peers around a shared object, an editorial landscape, or a rhythmic field of contours.
Choose the treatment for the subject; do not repeat one generic symbol in every image region.

The route is broader than shape and path. Use supported native shapes, custom geometry, connectors,
groups and text; registered icons can complement the composition. Charts, tables and numeric diagrams
are suitable when actual supplied data supports them. Discover authoring support before using other
PowerPoint elements: render/preserve support for SmartArt, media or 3D is not authoring permission.
Do not fabricate screenshots, official marks, faces, certificates, customers or measured data to make
a drawing appear authoritative. An abstract decorative visual is not evidence of a product feature.

## Keep the composition in the maintained workflow

The common implementation is `assets/deckkits/shared/native-artwork.mjs`, independent of every
DeckKit. `createNativeArtwork()` accepts a frame, motif, palette-role mapping and line widths and
returns native-evidence components. Any kit can place those components in its own registered region;
use a distinct component `prefix` when one slide has multiple regions. Do not copy the drawing logic
into a kit. `createNativeArtworkPatch()` emits the same drawing as typed
xdoc operations, using a supplied RGB palette and unique object-name prefix.
Each path carries its fill, line and explicit 2D effect override in one `add-freeform` operation. The source-preserving Edit gate
also resolves referenced theme effect styles and rejects inherited 3D properties, which an empty local
effect list does not disable. Kit adapters retain responsibility for their own paint and design contracts.

For a standalone authoring input, prepare a spec and call the shared CLI:

```json
{
  "slide": 0,
  "frame": [8.8, 2.1, 3.0, 2.8],
  "kind": "documents",
  "prefix": "HeroVisual",
  "palette": { "surface": "FFFFFF", "ink": "246B81", "accent": "F8AA98", "secondary": "F8DFD7" }
}
```

```bash
node <skill-root>/scripts/cli/assets/native-artwork.mjs \
  --spec <run-dir>/native-artwork.json --output <run-dir>/native-artwork.patch.json
```

This works without selecting a kit. Add an optional `groupName` to select the generated motif as
one object. For a subject already drawn with named native parts, use a separate spec with the
same CLI, for example `{"slide":0,"groupName":"Boat","members":["Hull","Mast","Sail"]}`.
For existing members, pass `--source <current.pptx>` to the CLI. This is required even for older
specs. It checks unique adjacent top-level names in paint order and restores the group before
the next foreground object. If the members already end the stack, no reorder is needed.
Regenerate the patch after source changes. Check runtime support for `add-group.shapes` and,
when emitted, `reorder-shape`. Compare the grouped page before moving anything.
Use zero-based slide indexes. Compose the
group operation after drawing and styling adjacent parts in paint order. Keep foreground masks,
captions, reflections and independently animated parts separate. Group meaningful movable subjects
where useful. Texture strokes can remain independent. Avoid grouping an entire illustration just
to reduce the count. Inspect the group and its children and compare a test move on a copy with
the original PNG, checking occlusion, timing targets and unrelated pages. Use the
[group translation check](../edit/native-shape-editing.md#verify-group) for a named top-level
group with independent members. Respect kit restrictions.

Use the same palette roles as the deck and compose through its owned layout/patch contract before
check-lock, dry-run and canonical review. The shared motifs are starting points; new subjects extend
this shared layer or use other supported native objects, rather than duplicating kit-specific implementations.

- Prefer the selected DeckKit's registered native-artwork slot. For Teal Journal covers, use
  `data.artwork: "documents" | "connections" | "contours"`; omission renders contours. The kit owns
  geometry and colors. `assetCaption` remains the content-owned caption, rather than an empty-holder label.
  Its anatomy specimen image region also uses shared contours in both layouts, retaining `sample.imageCaption`.
- When a named kit has no suitable native composition, extend its maintained schema, component,
  contract and tests before delivery. Preserve its visual identity. Do not switch the named kit,
  inject arbitrary geometry through choreography or put undeclared `customOps` into content.
- Derive positions and connector endpoints from the owning region and object bounds. Fit the entire
  painted composition inside the region; a freeform bbox does not clip control points or strokes.
  Use kit palette and line-weight roles, keep captions readable, and retain native editability.
- Native objects live in the patch/design plan, not in a fictitious image file or `assets_manifest`
  entry. Register an external asset only when a real authorized file is actually used. No image search,
  generated raster, downloaded decoration or whole-slide screenshot is an alternative generation route.

If a real photograph, identity or product screen is necessary to support a claim, a drawing can only
be labelled as a conceptual illustration; it cannot close that factual proof requirement. Preserve
the actual supplied evidence or disclose the missing input instead of presenting decoration as proof.

## Review the actual replacement

Use the ordinary dry-run, semantic, design-readback and canonical PNG gates. Inspect the full image
region and the slide at presentation size: the visual should occupy a useful area, communicate its
chosen subject, retain clear lines at small scale and avoid caption/chrome collisions. Check different
registered layout variants and unrelated topics when extending a kit. Review a representative native
PowerPoint export only when requested and available; static PNGs do not prove playback or cross-device font fidelity.

Treat `arrangement-imbalance` as a suggested row to inspect. Check the intended row members and
their shared top edge in the layout plan and PNG before moving a panel. Keep a card's separate
labels and icons with it. Preserve intentional offsets in textures and illustrations. For custom
outlines, mixed shapes or uneven gutters, verify alignment directly against the planned coordinates
even when the report is quiet. Keep overlap, clipping and text checks independent.

Shared generation is available to every kit; existing content schemas do not automatically acquire
new fields. Keep the drawing engine shared and add only a thin region/slot adapter when a kit needs
one. Teal Journal is an initial adapter and validation example, not the owner of this capability.

## Keep circles round in Editorial Photo

For [editable artwork](../../assets/deckkits/editorial-photo/intent.md#editable-artwork),
use the bundled [radialPoints helper](../../scripts/lib/create/radial-artwork.mjs) in
your draft generator. It returns ordinary integer vertices for one filled freeform.
Run this example from the skill root or resolve the import relative to your generator.

```js
import { radialPoints } from './scripts/lib/create/radial-artwork.mjs'

const frame = { layout: 'panoramic-band', center: [500, 500], labels: false }
const disk = radialPoints({ ...frame, radius: 270 })
const band = { ...frame, radius: 440, thickness: 80 }
const artwork = [
  { id: 'island', tone: 'mint', points: disk },
  { id: 'north', tone: 'ink', points: radialPoints({ ...band, start: 180, sweep: 180 }) },
  { id: 'south', tone: 'accent', points: radialPoints({ ...band, start: 0, sweep: 180 }) },
]
```

Put the result in `data.artwork`. Choose `hero-split`, `panoramic-band` or
`illustrated-table`. The center uses local 0–1000 coordinates. Outer radius and
thickness are thousandths of the **shorter physical side**. If any artwork object
has a label, set `labels: true` for every contour on that page. Slide captions
do not count. Regenerate points after changing layout or label presence.

Zero degrees points right. Positive angles turn clockwise. Omit thickness for a
disk. Use a signed sweep shorter than one turn for a band and two bands for a ring.
Split an over-budget arc or enlarge a collapsed shape. These are sampled polygons,
so inspect the final PNG, especially thin gaps and arrow tips. A round subject
may leave substantial space in a wide frame. Use that space for comparison or
choose the split cover instead of stretching the subject.

For a dial, check every numeral at its final position before judging the arc.
For small disks, compare the rendered edges at the same zoom. Integer rounding
can flatten a side even with many vertices. Inspect the actual path before
attributing an improvement to a higher point count.

## Add artwork to an existing deck

Use the existing deck's actual region, palette and inspect-proven identities; do not select a new kit
or regenerate other slides. The standalone shared CLI emits editable additions. Retain existing labels;
when necessary, declare their exact new offsets before applying the patch.

The reviewed Edit finalizer supports a bounded `operationKind: "native-artwork"` profile described in
[Edit Contract](../edit/edit-contract.md#native-artwork-additions). It requires source-object XML
preservation, declared text-free freeforms inside their owned regions, unchanged package parts outside
the reviewed slide XML, and the ordinary machine and actual PNG review gates. Other structural edits
retain their own workflow; the native oracle decision is preserved in the final report.

## Native inventory

For an object-level handoff, run this read-only check on the exact candidate after edits.
Keep the report private with the review files. It contains slide text and object names.

```sh
node scripts/cli/review/native-inventory.mjs --candidate final.pptx --out inventory.json
```

- Leave ordinary business and authorized mixed-media decks in inventory mode. For image-free
  or all-native work add `--native-only`. Include `--patch plan.json` for generated work
  to scan the actual pptx-patch/v1 operations for image, picture fill and video inputs.
  A null plan means only the package was checked. Keep the apply evidence linking the plan
  and candidate hashes. A scan alone cannot establish that a patch produced these bytes.
- For required editable labels or titles, add `--expect-text labels.json` in either mode.
  Use an independent list such as `[{"slide":1,"id":"7","text":"Ferry"}]` from the brief
  and intended shape IDs. Slides are one-based, IDs are local to the slide. Match the full
  shape text across runs, using LF for breaks. Missing, ambiguous, hidden, locked, field-based or outlined
  replacements fail. Without this list, no text requirement is inferred from path counts.
  Check table cells, chart data and visible placement separately.
- Read `parts` by slide, layout and master path. Counts include group containers and
  descendants separately. Follow `parents` from outer group to inner group. Use
  `editScope` to distinguish native geometry with a replaceable picture fill from a
  whole-picture replacement. In `findings`,
  inspect the part, object, background or preview role and relationship. Pure-native
  checks block pictures (including SVG), media references, unresolved fills, unknown
  objects, empty slide placeholders and planned media. Unused resources, unreferenced
  relationships and package thumbnails are listed separately. External review PNGs are
  outside this scan. External links are never fetched.
- Exit 1 writes a blocked report. Resolve blocking findings and rerun to a fresh path.
  Exit 2 means the scan or write failed. Exit 0 covers only the requested checks.
  Keep all workflow and visual checks. A native type alone cannot establish editability
  in the target host, visibility, source rights or absence of a duplicate subject.

For authorized mixed work, record each backdrop's source, permission, crop, maximum zoom
and replacement path in the [asset manifest](design-lock-and-assets.md). Explain which
layers can only be replaced as a whole. On a copy, hide and move the foreground,
replace the background and change one label. Check for ghosting, gaps, contrast and
sharpness at the intended zoom. Use [group verification](../edit/native-shape-editing.md#verify-group)
for grouped subjects. Do not switch to images to reduce object count on a native-only task.
