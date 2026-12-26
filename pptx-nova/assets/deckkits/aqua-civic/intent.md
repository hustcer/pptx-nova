# Aqua Civic · 1.0.0 · production

Use this for a field report, public programme review or an operational retrospective. Begin with
[the synthetic example](examples/content.json). Replace the proposition, dates, labels, units,
observations and source on each page. Keep prose and numbers consistent yourself. This skin
neither checks field methods nor imposes funding or performance thresholds.

## Reading order

Lead with a blue serif line and one short title. The yellow edge meets the summary band.
Inside the white mat, read the small rubric, claim, method and evidence in that order. Yellow
marks focus, never polarity. Keep the middle of the report varied by alternating observations,
measures and actions. Sequence is editorial guidance. Excerpts work independently. Use a
different role or the other field layout after two consecutive identical compositions.

| Slide type        | What belongs here                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| aquaCoverSlide    | A four-digit year, short title, context and one line summarizing scale.                                                         |
| aquaReachSlide    | Ordered stations and four observations. The curved path shows sequence only. No geographic distances or region fills.           |
| aquaPhasesSlide   | Three phases, each with three short facts. Supply duration in one common unit. Width is proportional to duration.               |
| aquaFieldSlide    | Two labelled observations and three to five facts. Use left to lead with the scene or right to lead with measurements.          |
| aquaOutcomesSlide | Four headings, two to five rows, two notes. Put the priority comparison first. Word changes and units explicitly.               |
| aquaJourneySlide  | Four ordered observations, three side measures and a takeaway. Positions indicate order, not magnitude.                         |
| aquaMixSlide      | Four tasks in an editable ring and three origins in a segmented column. Use the same unit and state what is counted.            |
| aquaPlanSlide     | Three short milestones with compact codes, three actions and a four-part resource strip. Optional Tabler names in notes[].icon. |

Only the field comparison has distinct left/right variants. Set slide.layoutId to auto or omit it.
Explicit selections must fit. Consult [design.json](design.json), the per-slide schemas and
the slots CLI for exact regions, minimum shares and capacities. The resolver checks complete
labels, actual phase widths and cells. Shorten a phrase with the author's agreement, change
the organization or split the evidence if it cannot fit. Never round a small segment up to fit.
Use whole positive counts up to 9999 for duration and breakdowns. Use the table for fractional,
negative or zero readings. Table entries are formatted strings.

## Pictures and edits

The showcase uses meta.photoMode = "placeholder". Its three native picture placeholders sit
above editable, frame-local contours. The ratio on the cover is on the right, clear of the
curved mask. The two panoramas use independent horizons, with captions outside the picture.
Choose an opaque image that fills its rectangle. For transparent or letterboxed images hide
the corresponding Picture1 or Picture2 backing shapes and Guide in the selection pane.
Keep the unsuffixed control and caption. Recheck the title mask and year after inserting.

Remove photoMode or set it to auto for a reading copy. Without assets the opening uses native
contours and the paired observations use large readings. For photographs use an approved
asset manifest and slide.imageSlots with cover.photo or both field.before and field.after.
Preframe the subject for the wide crop. Include measured sourcePixels and use cover for the
documentary version. Do not put text into the source image. The real-photo path emits no guides.

The ring and table use PowerPoint chart and table objects. The adjacent amount list, stage
widths, ranked fills, sidebar and allocation strip are editable shapes derived at build time.
The largest component gets yellow, with ties resolved in input order. Editing an embedded
chart workbook does not recalculate separate shapes or rewrite a narrative. Change content,
rebuild and review all derived labels. Typography uses Georgia and Songti SC for display,
Arial and Microsoft YaHei for prose. Fonts are not embedded. Check substitutions in the
target environment. Native source-preserving refurbishment is not registered.

## Migration decisions and evidence

The supplied eight panels are each 1920 × 1080. The explicit landscape adaptation supersedes
an older 792 × 612 specification. The actual right-hand image, vertical year, inset paper,
serif claims and paired views take precedence over the conflicting left-photo cover and
sans-only interior proposal. The year has an opaque blue backing. Black captions clear the
photos and table notes stay outside the rules. The ordered schematic replaces invented
geography. The native ring has direct values plus a keyed amount list to keep category names
off thin arcs. No inferred full-bleed interludes, branded artwork or source photos ship here.

The shared design resolver utilities, text planner, native evidence renderer, picture guides,
semantic icons and readback gates handle common behavior. This family adds the single arc,
ordered river, duration bands, split observations and matched composition rail. See the
[golden review](../../../benchmarks/visual/cases/aqua-civic/golden-river/review.md) for
verification scope and host limitations.
