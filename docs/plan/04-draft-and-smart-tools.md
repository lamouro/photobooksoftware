# 4. Draft my book and local smart tools

These tools run on the PC with no key, no internet and no cost. Each makes a suggestion that one undo removes, and none ever deletes a photo.

## Draft my book

### What the person chooses

| Choice | Options | Default |
| --- | --- | --- |
| Photos | All, an album, favorites, or a selection | All not hidden |
| Theme | Any theme | Last used |
| Length | Slider in pages, or “fit my photos” | Fit my photos |
| Density | Airy, balanced, full | Balanced |
| Order | Date taken, file name, library order | Date taken |
| Chapters | Automatic by date, by album, none | Automatic |
| Skip blurry and duplicates | On or off | On |
| Captions | None, date, file caption | None |

A line below updates live: “184 photos, 6 chapters, about 62 pages”.

### How it works

1. **Collect.** Drop hidden photos and, if chosen, blurry ones and all but the best of each duplicate set. Dropped photos are listed as “left out”.
2. **Order** by the chosen order. Photos with guessed dates sit beside their neighbors by file name.
3. **Split into moments.** A new moment starts at a gap longer than 3 times the usual gap for that day, with a floor of 20 minutes and a ceiling of 6 hours.
4. **Join into chapters.** Moments on the same or next days join. A gap of 3 days or more starts a chapter. Chapters under 6 photos merge with the closer neighbor. The limit is 12 chapters.
5. **Score each photo** from 0 to 100: person’s rating 40, sharpness 20, faces 15, exposure 15, resolution 10. A favorite counts as 5 stars. With no ratings, the rest scale up to 100.
6. **Set the page budget.** Average photos per page: airy 1.5, balanced 2.5, full 4. Clamped to the book’s page limits and rounded to an even number.
7. **Pick full-page photos.** The top-scoring photo of each chapter opens it. About one spread in six gets a full-page photo, never two in a row, and only if it prints at 200 DPI or better.
8. **Fill the spreads.** For each group of photos, try every layout with that many frames. The cost adds up cropped area, faces cut, empty space, orientation mismatch and repeating the last layout. The cheapest wins.
9. **Balance.** Chapters start on a left-hand page where possible. A final spread with one leftover photo borrows from the one before it.
10. **Cover.** The highest-scoring photo that fits the shape and has calm space for a title. The title defaults to the book title, or the date range.

### Rules

| ID | Rule |
| --- | --- |
| DRA-1 | The same photos and choices always give the same book. “Try another” changes a stored seed, so earlier versions can be returned to. |
| DRA-2 | 200 photos draft in under 10 seconds once imported. |
| DRA-3 | No photo is used twice, except that the cover photo may also appear inside. |
| DRA-4 | Every photo is either placed or listed as left out with its reason. The counts must add up. |
| DRA-5 | Drafting into a book that has pages asks: add to the end, replace all, or a new book. New book is the default. |
| DRA-6 | Pages can be locked. Redrafting never touches a locked page. |
| DRA-7 | Fewer photos than 20 pages need: pages become airier, and remaining blank pages are placed at the end with a note. |
| DRA-8 | More photos than fit: density rises to full, then the lowest-scoring photos are left out and listed. |
| DRA-9 | “Redo this spread” cycles through the next best layouts for one spread. |
| DRA-10 | Autoflow is the plain version: fill the chosen layout by date, name or library order, with no scoring. |

## Smart tools

| Tool | Method | What the person sees |
| --- | --- | --- |
| Blurry photos | Edge sharpness on a 512-pixel copy, compared with other photos from the same camera, checking faces first | A “blurry?” filter with side-by-side view, Keep and Hide |
| Near-duplicates | A 64-bit picture fingerprint, at most 6 bits apart, taken within 2 minutes | Stacks with a suggested best, one click to change it |
| Faces | A 190 KB detector that ships in the app, finding where faces are and never who they are | Used for crops and scoring. No names, no matching. |
| Smart crop | Keep faces at least 5% from the frame edge and out of the center fold; otherwise use the most detailed area | Applied when a photo is placed, with “reset crop” |
| Enhance | Exposure, contrast, color balance and light sharpening, each with a cap | One button with a strength slider and a before-and-after view |
| Best print size | Pixels divided by frame size | A green, amber or red dot on the frame |
| Matching colors | Main colors of the photos on the spread | Suggested background and text colors |
| Find similar | The same picture fingerprint, looser match | “Similar unused photos” for the selected frame |

| ID | Rule |
| --- | --- |
| SMA-1 | Analysis runs after import at low priority, pauses while the person is dragging or exporting, and picks up where it left off. |
| SMA-2 | Target: under 150 milliseconds per photo on the build machine. 500 photos in under a minute with 4 workers. |
| SMA-3 | Enhance is stored as settings, never baked into the original. The screen and the print use the same math. |
| SMA-4 | If the face detector cannot start on a PC, everything else works and smart crop uses detail only. |
| SMA-5 | Accuracy is measured on a labeled set of freely licensed photos: at least 90% of clearly blurred copies caught, and at most 5% of sharp ones flagged. |
| SMA-6 | Wording is tentative: “looks blurry”, never “bad photo”. |
