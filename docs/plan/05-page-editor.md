# 5. Page editor

The editor shows a two-page spread in the middle, photos on the left, settings for whatever is selected on the right, and a page strip along the bottom.

## Screen areas

| Area | Contents |
| --- | --- |
| Top bar | Home, book title, saved status, undo, redo, Add (photo frame, text, shape, line), Draft, Preview, Check, Export |
| Left panel | Tabs: Photos, Layouts, Themes, Backgrounds, Text styles. Collapses with Ctrl+\. |
| Canvas | The current spread at any zoom from 10 to 800%, plus Fit spread and Fit page |
| Right panel | Settings for the selection. With nothing selected: page settings. |
| Page strip | Every spread as a thumbnail, with cover first and chapter marks. Collapses. |
| Status bar | Page number, zoom, guide switches, print-quality dot, warnings count |

Two levels of control: **Simple** (default) shows layouts, photos, text and themes. **Precise** adds exact position, rulers, grid, layers and guides. The switch hides controls, never features already used on a page.

## Photo frames

| ID | Behavior |
| --- | --- |
| FRM-1 | Drop a photo on an empty frame to fill it, on a full frame to replace it, on blank page to make a new frame. |
| FRM-2 | Dragging one frame’s photo onto another swaps them, each re-cropped to fit. |
| FRM-3 | Double-click enters crop: drag to move, wheel or slider to zoom, handle to rotate, Enter to accept, Esc to cancel. The hidden part shows dimmed. |
| FRM-4 | A photo always covers its frame unless “fit whole photo” is chosen, which shows the frame background around it. |
| FRM-5 | Zoom runs from cover to 400%. The quality dot updates live. |
| FRM-6 | Rotate 90°, free-angle straighten with automatic zoom to avoid empty corners, flip across or down. |
| FRM-7 | Border: width 0 to 36 pt, color, inside or outside. Rounded corners 0 to 50%. Shapes: rectangle, rounded, oval. |
| FRM-8 | Shadow: off, soft, strong. Opacity 10 to 100%. |
| FRM-9 | Look: none, black and white, warm, cool, faded, plus brightness, contrast, warmth and saturation sliders and Enhance. |
| FRM-10 | “Fill page” and “Fill spread” extend a photo to the bleed on the right edges. |
| FRM-11 | Empty frames show a faint icon in the editor and never print. The check lists them. |
| FRM-12 | A photo across the fold shows a shaded band where the center is lost in the binding, and a warning if a face sits there. |
| FRM-13 | Link a caption to a frame so both move together. |

## Selecting, moving and arranging

| ID | Behavior |
| --- | --- |
| ARR-1 | Click selects, Shift-click adds, dragging on empty space draws a selection box. Alt-click reaches the object underneath. |
| ARR-2 | Drag moves; Shift keeps it straight; Alt-drag copies. |
| ARR-3 | Eight resize handles. Photo frames resize freely and re-crop. Shift keeps proportions. Alt resizes from the center. |
| ARR-4 | Snap to page edges, bleed, trim, safe area, center, fold, other objects’ edges and centers, equal gaps, guides and grid. Range is 6 screen pixels at any zoom. Ctrl held turns snapping off. |
| ARR-5 | Pink lines and distances show what it snapped to. |
| ARR-6 | Align left, center, right, top, middle, bottom to the selection, page or safe area. Distribute evenly or by an exact gap. |
| ARR-7 | Make same width, height or size. |
| ARR-8 | Group and ungroup, one level of nesting. Double-click enters a group. |
| ARR-9 | Layers list: rename, reorder, hide, lock. Hidden objects do not print, and the check mentions them. |
| ARR-10 | Exact X, Y, width, height and angle fields accept units and sums, such as `3in + 5mm`. |
| ARR-11 | Copy, cut, paste across pages and books. Paste keeps the position; paste in place is separate. Photos come along. |
| ARR-12 | Copy style and paste style between frames or text boxes. |

## Pages

| ID | Behavior |
| --- | --- |
| PAG-1 | Add a spread before, after or at the end. Delete, duplicate, or move by dragging in the strip. |
| PAG-2 | Pages move in pairs. Moving a single page is offered as “swap left and right”. |
| PAG-3 | Limits are enforced with a reason: “Premium paper holds up to 240 pages”. |
| PAG-4 | Page numbers: position, style, start number, hide on chosen pages. They move to the outside edge automatically. |
| PAG-5 | Running header or footer with book title or chapter name. |
| PAG-6 | Background per page or spread: color, photo with fade, or theme pattern. “Apply to all” has its own undo. |
| PAG-7 | Lock a page against drafting and theme changes. |
| PAG-8 | Chapters: name, start page, and an optional contents page that updates itself. |
| PAG-9 | Notes pinned to a page for the person’s own use, never printed. |

## Guides and rulers

- Bleed in red, trim in black, safe area in green, fold in gray. Each has a text label as well as a color.
- Drag guides from the rulers, per spread or for all pages. Lock or clear them.
- A layout grid with adjustable columns, rows, gap and margin.
- “Trimmed view” (W) hides everything outside the trim and all guides.

## Undo

- At least 200 steps, and history stays until the book closes.
- A drag, a slider move or a burst of typing is one step.
- Applying a theme, drafting and AI results are one step each, even when they change every page.
- A History list names each step and can jump back to any of them.

## Preview

Full screen, one spread at a time, trimmed, with a page-turn that respects the reduced-motion setting. Arrow keys, a page slider and a cover view. “Print colors” approximates the result using the print color profile, with a note that screens differ.

## Keyboard shortcuts

| Keys | Action | Keys | Action |
| --- | --- | --- | --- |
| Ctrl+N, O | New, open | Ctrl+Z, Y | Undo, redo |
| Ctrl+C, X, V | Copy, cut, paste | Ctrl+Shift+V | Paste in place |
| Ctrl+D | Duplicate | Delete | Remove selection |
| Arrows | Nudge 1 pt | Shift+arrows | Nudge 10 pt |
| Ctrl+G, Shift+G | Group, ungroup | Ctrl+\] and \[ | Forward, backward |
| Ctrl+L | Lock | Ctrl+A | Select all on the page |
| Ctrl+0, 1 | Fit spread, 100% | Ctrl+wheel | Zoom at the pointer |
| Space+drag | Pan | PgUp, PgDn | Previous, next spread |
| T, P | Add text, photo frame | W | Trimmed view |
| Ctrl+; | Guides on or off | Ctrl+F | Find and replace text |
| F5 | Preview | Ctrl+E | Export |
| F1 | Shortcut list | Esc | Leave crop, text or group |

Single letters do nothing while typing. All shortcuts appear in menus and tooltips.
