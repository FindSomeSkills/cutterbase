# Preparing closed SVG artwork for Cutterbase

Cutterbase reads closed outlines. Many rejected files contain text, a stroke-only icon or an open path rather than an enclosed area. This guide describes the browser-side reader in [src/lib/svg-outline.js](src/lib/svg-outline.js) and the contour rules in [src/lib/geometry.js](src/lib/geometry.js). It covers input preparation, not print settings.

## Geometry the browser reads

| SVG element | What is read | Closure rule |
| --- | --- | --- |
| `path` | Each subpath in `d`, split at every move command | Every subpath must return to its starting point |
| `polygon` | The `points` outline | Already closed |
| `polyline` | The `points` outline | The last point must meet the first |
| `rect` | Position, size and optional rounded corners | Already closed |
| `circle` | Centre and radius | Already closed |
| `ellipse` | Centre and radii | Already closed |
| `line` | Nothing usable for a cutter | Rejected because it has no enclosed area |

Path data may use absolute or relative commands. A compound `path` such as `M... Z M... Z` is treated as two contours, not one combined outline. A last point that lands on the first one counts as closed even without `Z`. A visible gap is still a gap; the reader does not join nearly closed paths.

Supported shapes inside `<g>` groups are found recursively. A `transform` attribute on a shape or group is applied before its coordinates are sampled. Presentation attributes such as `fill`, `stroke`, `stroke-width` and CSS classes are not copied into the geometry.

## What the reader ignores or refuses

Text, raster images and referenced artwork are not turned into outlines. The reader does not descend into `defs`, `symbol`, `use`, `clipPath`, `mask`, `pattern`, `marker`, `style` or `image`. Convert type to outlines, unlink cloned symbol instances and export plain shapes before trying again.

Stroke width is not geometry. An open stroked line is rejected as open; a closed stroked path is read along its centreline, not along the outside of the stroke. To make a cutter from an icon drawn with strokes, expand the strokes to filled shapes in the design tool and export those shapes.

Files containing `DOCTYPE` or `ENTITY` declarations are refused. Scripts and embedded content such as `script`, `foreignObject`, `iframe`, `object` or `embed` are refused as well. A plain SVG export without those declarations and elements avoids both errors.

## Holes, overlaps and separate cutters

Each contour is treated as a solid area. Overlapping or contained shapes are merged before the cutter wall is made, so overlap does not leave an internal seam. Disconnected shapes stay separate cutter solids inside the same binary STL.

An inner contour does not punch a window through its outer contour. A ring drawn as an outer circle plus a smaller nested circle produces the solid outer silhouette, with the centre filled. The same applies to letter counters: an `O` or `A` is filled rather than embossed. If several separate shapes surround a gap, the union can produce an actual hole. That case is rejected with the "shapes enclose a hole" message instead of being guessed into a cutter.

A single contour that crosses or touches itself is rejected. Overlapping is allowed between separate contours; self-intersection inside one contour is not repaired.

## Dimensions and practical limits

- Finished width applies to the horizontal bounding box of the whole artwork. Separate shapes are scaled together, not one by one. The allowed range is 20 to 300 mm.
- Wall thickness is the inward offset from the silhouette and must be between 0.8 and 3 mm. Height is the cutter's Z dimension and must be between 5 and 30 mm.
- Thin necks and very small shapes can disappear when the wall is offset inward. Every separate shape has to survive the chosen wall. Increase the finished width, reduce the wall thickness or remove tiny shapes when a wall-collapse error is shown.
- The artwork's height can be at most 12 times its horizontal width. Rotate very upright artwork so its longer side runs horizontally, or redraw its proportions.
- SVG text over 500 KB, more than 48 contours, or more than 4000 points in total is rejected. Remove tiny specks and unnecessary nodes, and avoid tracing every pixel of a bitmap.

## What the errors mean

| Message or symptom | Cause | What to change |
| --- | --- | --- |
| "This outline is open" | A path or polyline does not return to its start, including a tiny gap | Close the final node on the first node, or expand strokes to filled shapes |
| "This SVG includes a straight line" | The file contains a `<line>` element | Replace it with a closed filled shape or remove it |
| "No path, polygon, polyline, rectangle, circle or ellipse was found" | Only text, images, symbol instances or skipped containers were present | Convert text to outlines, expand clones and export plain shapes |
| "The outline crosses or touches itself" | One contour intersects or touches its own edge | Move crossing nodes apart or redraw that contour; do not rely on overlap between its own segments |
| "The wall thickness collapses this outline" | The inward wall leaves no material in a thin feature | Increase finished width, reduce wall thickness or remove the tiny shape |
| "The cutter would be too long and narrow" | The bounding aspect ratio exceeds 12:1 | Rotate the artwork or redraw it with less extreme proportions |
| "The design contains an invalid outline" when the file has many separate shapes | More than 48 contours | Remove tiny pieces or combine shapes that belong together |
| "The design has more than 4000 points" or the SVG reports too much detail | The outlines exceed the total point budget | Remove specks and unnecessary nodes, and avoid auto-traced bitmaps |
| "The shapes enclose a hole" | Several shapes form a closed loop around an uncovered gap | Redraw the area as a solid silhouette; this version does not subtract multi-shape holes |

Nested contour holes are therefore a counter-filling rule, not a hole-cutting feature. The reader runs locally in the browser. A watertight mesh report only says the triangle edges close; it does not guarantee a clean slice, a durable cutter or food safety.

## Minimal examples

One closed triangle inside the SVG viewbox:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <polygon points="50,5 95,90 5,90"/>
</svg>
```

Two separate circles become two cutter solids in one STL. The finished width is the combined span across both circles, including the gap between them:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <circle cx="25" cy="50" r="18"/>
  <circle cx="75" cy="50" r="18"/>
</svg>
```

An open stroke is not an area. A path ending at a different point is refused even when it looks almost closed:

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <path d="M10 10 H90 V90 H10 V10.4" fill="none" stroke="black"/>
</svg>
```
