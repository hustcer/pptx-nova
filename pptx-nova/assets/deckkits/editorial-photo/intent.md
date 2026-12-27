# Editorial Photo

In 2.4.0 a `photoStorySlide` can place a [native diagram](../../../references/create/native-diagrams.md)
in the panoramic band. Supply one source caption, keep the region unbound and omit artwork and
placeholder mode. The diagram uses the selected palette. Existing photo inputs need no migration.

Use a long-form photo essay when scale, light or physical context carries the argument. Sequence a wide opening, a detail, an evidence page and a quieter return. Choose the subject's natural direction before selecting the side. Never mirror a site or a piece of equipment.

Use ivory paper and espresso ink for the reading pages. Reserve gold for the dark statement and orange for evidence. All palettes use the same editable print shapes behind the picture slots. Let the horizon continue across a pair or triptych while each picture remains independent. Put the ink plate on the quieter side of a full cover. Use short caption sentences that can stand alone as observations. Keep chart values and log rows native.

Use hero-right when the action is on the left. If both sides carry meaning, try hero-wide with the title below the scene and verify the top and bottom crop. Reserve portrait-left for an upright subject with room to look toward the copy. The two feature layouts preserve a wide photograph and leave a narrower column for a brief observation. Return to an editorial split for longer explanations. Verify hands, tools and signs separately from the principal subject.

Open with hero-fade when light or texture can dissolve into the title on the left. Try scene-fade for a return with the subject on the left. Keep faces, hands and signs clear of the entire fade. For a silhouette on cutout-stage, inspect the alpha edge across both colors. Compare a whole object with a magnified detail in paired-contrast when the original can support the extra crop.

Use inset-left or inset-right to keep both ends of a landscape scene inside the page margins. A process can lose its meaning when the destination falls outside a crop, even if the principal object is intact. Compare the edges of the original with the slide. Check any change of emphasis at thumbnail size, then inspect the caption, a long heading and the nearest line of body text at reading size.

Choose one palette for the essay. Give a dark opening room to breathe with a centered interlude. Use the left-aligned statement for a change of emphasis. Preserve deliberate echoes with explicit layouts.

Bind all ordered photo slots on a spread together. Without assets the captions become independent pull quotes by default. Use `meta.photoMode: "placeholder"` only for an unbound template to show the picture frames and their proportions. Replan a partial set as a pair, a single story or an entirely typographic spread. Use the right split cover or a scene to close. Inspect the full deck at reading size, including transparent edges, repeated viewpoints and the separation of text and subject.

## Editable artwork

Use `data.artwork` when an illustration can explain a relationship. Label reconstructed views as diagrams. Choose `photoCoverSlide` / `hero-split` for a subject beside a title, `photoStorySlide` / `panoramic-band` for a sequence or `photoTableSlide` / `illustrated-table` for a diagram above a three-column native table. Auto layout resolves these choices from the slide type. Keep the cover/story caption. Leave image slots unbound on the illustrated page and omit placeholder mode. The illustrated table fits 3–4 rows including the header and a single line of body copy.

Example slide:

```json
{
  "type": "photoTableSlide",
  "layoutId": "illustrated-table",
  "data": {
    "label": "ASSEMBLY",
    "title": "Center the load",
    "body": "Compare the clearances on both sides.",
    "artwork": [
      {
        "id": "base",
        "tone": "ink",
        "points": [
          [50, 750],
          [950, 750],
          [950, 950],
          [50, 950]
        ]
      },
      {
        "id": "load",
        "tone": "accent",
        "label": "Load",
        "restsOn": "base",
        "points": [
          [400, 750],
          [400, 100],
          [600, 100],
          [600, 750]
        ]
      }
    ],
    "rows": [
      { "item": "Part", "start": "Material", "duration": "Check" },
      { "item": "Base", "start": "Steel", "duration": "Level" },
      { "item": "Load", "start": "Wood", "duration": "Centered" }
    ]
  }
}
```

Draw 1–40 filled silhouettes, back to front. Each has 3–128 integer vertices in the local
0–1000 square, starting at top left with y increasing downward. The renderer scales x and y
independently and closes the contour. Omit the repeated closing point. Choose a palette role
from `ink`, `body`, `line`, `sea`, `mint`, `accent`, `signal` or `mist`. Give each subject a
unique ASCII id starting with a letter, then letters, digits, hyphens or underscores, up to 40
characters. Each becomes a separate native freeform named `S<zero-based slide>_Art_<id>`.

Use `restsOn` for an earlier support. Every lowest vertex must touch its upper edge within
one local unit. Recheck the actual contact and occlusion at reading size after moving objects.
Optional short labels reserve a shared bottom strip and follow their subject's horizontal center.
Inspect the gaps at full size. In a [static trial](../../../references/create/decision-proof.md#compare-two-static-layouts-only-when-the-choice-matters),
keep identities, text and support relationships fixed. Either vary vertices or tones in the
same order, or reorder intact objects to compare occlusion. Inspect both the full page and
the paired contact close-ups before choosing a drawing.
