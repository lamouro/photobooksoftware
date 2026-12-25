# 2. Book setup, sizes and covers

Setup takes three choices, and all of them can be changed later. Exact printer measurements are entered once and then drive every guide, check and export.

## New book

1. **Size.** Six shapes drawn to scale beside each other, with inches and centimeters.
2. **Cover and paper.** Softcover, printed hardcover, hardcover with dust jacket, or layflat; then paper.
3. **Start.** “Draft it from my photos”, “Pick a theme”, or “Blank pages”.

Title is optional and defaults to “Untitled book”. Create opens the editor in under 2 seconds. Back keeps every choice.

## Sizes and page limits

| Size | Trimmed page | Hardcover board | Covers offered |
| --- | --- | --- | --- |
| 5 × 5 in | 5.00 × 5.00 in | none | Softcover |
| 7 × 7 in | 6.75 × 6.63 in | 7.00 × 7.00 in | Softcover, printed hardcover, dust jacket, layflat |
| 8 × 10 in portrait | 8.00 × 10.00 in | 8.25 × 10.25 in | Softcover, printed hardcover, dust jacket, layflat |
| 10 × 8 in landscape | 9.50 × 8.00 in | 9.75 × 8.25 in | Softcover, printed hardcover, dust jacket, layflat |
| 12 × 12 in | 11.75 × 11.75 in | 12.00 × 12.00 in | Printed hardcover, dust jacket, layflat |
| 13 × 11 in landscape | 12.50 × 10.63 in | 12.75 × 10.88 in | Printed hardcover, dust jacket, layflat |

All widths come first. The numbers are [Blurb’s published rounded dimensions](https://www.blurb.com/book-dimensions), read in December 2026, and are the starting values for the Blurb-style profile. Some books print smaller than their name, and setup shows the real trimmed size beside the name.

| Rule | Value |
| --- | --- |
| Minimum pages | 20 |
| Maximum, 5 × 5 in | 80, whatever the paper |
| Maximum, standard paper | 440 |
| Maximum, premium paper | 240 |
| Maximum, layflat | 110 |
| Page count | Always even. Adding or deleting works in pairs. |
| First page | Right-hand, on its own |
| Last page | Left-hand, on its own |

## Printer profiles

A printer profile is a small set of numbers saved in the app and copied into the book, so an old book never changes when a profile is edited.

| Field | Starting value |
| --- | --- |
| Exported page width and height | Trim plus bleed, marked “estimate” until entered |
| Bleed: top, bottom, outside, inside | 0.125, 0.125, 0.125, 0 in |
| Safe margin inside the trim | 0.25 in |
| Safe margin on a printed hardcover | 1 in from the cover edge |
| Exported cover width and height | Empty until entered |
| Spine width | Empty until entered |
| Flap width, hinge width, cover wrap | Empty until entered; shown only for covers that have them |
| Page count and paper these numbers are for | Set when entered |
| Color | CMYK or sRGB |
| File limits | Pages 2 GB, cover 90 MB |

**Why numbers are entered by hand.** Blurb tells people to [take measurements from its calculator and not work out bleed themselves](https://support.blurb.com/hc/en-us/articles/207792946-PDF-to-Book-specifications-and-checklist). The calculator’s results could not be read automatically. A side panel therefore lists the exact fields to copy, in the calculator’s order, with a button that opens it in the browser. It takes about a minute per book.

**Profiles included:** Blurb-style photo book, Generic print shop (0.125 in bleed all round), Home printer (no bleed, optional crop marks), and Custom. Any profile can be duplicated, renamed, exported and imported.

**When the page count or paper changes,** the spine and cover size are marked out of date. The editor keeps working, and the cover export is blocked until the new numbers are entered or “use estimate” is chosen on purpose.

**Spine estimate before numbers are entered:** page count × sheet thickness ÷ 2, plus board allowance, labeled as an estimate wherever it appears. An estimate is good enough to design with, never to order with.

## Changing size or paper later

- Same shape: everything scales, with text scaled to match and rounded to 0.5 pt.
- Different shape: each page is matched to its closest layout for the new shape. Photos, captions and order are kept. Pages edited by hand are scaled to fit and listed for review.
- The app always offers to do this on a copy, and the copy is the default.
- Over the new page limit: the change is refused, with the number of pages to remove.

## Cover

| ID | Behavior |
| --- | --- |
| COV-1 | The cover is edited as one flat sheet: back, spine, front. Dust jackets add a flap at each end. |
| COV-2 | Folds, spine, trim, safe areas and any barcode zone are labeled guides that never print. |
| COV-3 | One photo can run across the whole sheet, or front, spine and back can each have their own background. |
| COV-4 | The spine has its own title, subtitle and author fields, linked to the book’s details. Text reads top to bottom, with a switch for bottom to top. |
| COV-5 | Spine text shrinks to fit. Below 6 pt it is turned off with an explanation. Spines under 0.25 in carry no text by default. |
| COV-6 | When the spine width changes, front and back artwork stays fixed relative to its own panel. Only the spine and artwork that crosses it stretch. |
| COV-7 | Twelve cover layouts per shape, filled with the chosen cover photo and the title. |
| COV-8 | Changing cover type keeps the front and adapts the rest. Flap content is kept in the book when switching away from a dust jacket and returns when switching back. |
| COV-9 | A 3D-style preview shows the closed book from the front and spine. It is a simple drawn view for checking, not a photo-real render. |
| COV-10 | Endpapers: plain white, or a color where the printer offers it. Shown in the preview, never exported as pages. |

## Layflat

Layflat spreads print as one unbroken surface. The editor hides the fold warning for photos and still warns when text sits within 0.25 in of the fold. Export remains single pages unless the profile says spreads.
