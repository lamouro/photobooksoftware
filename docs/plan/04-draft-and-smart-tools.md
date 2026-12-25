# 4. Draft my book and local smart tools

These tools run on the PC with no key, no internet and no cost. Each makes a suggestion that one undo removes, and none ever deletes a photo.

## Auto-sort

The screen calls this “Auto-sort”. The plan and the code also call it a draft.

### What the person chooses

| Choice | Options | Default |
| --- | --- | --- |
| Photos | All, an album, favorites, or a selection | All not hidden |
| Theme | Any theme | Last used |
| Length | Slider in pages, or “fit my photos” | Fit my photos |
| Photos on each page | 1, 2, 3, 4, 5, 6, or Mix with the numbers to use ticked | Mix of 1, 2, 4 and 6 |
| Best photos | Use all, best ones picked on this PC, best ones picked by Claude Haiku. With a pick: how many to keep | Use all |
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
6. **Set the page budget.** The number of photos per page the person chose, or the average of the ticked numbers. Clamped to the book’s page limits and rounded to an even number.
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
| DRA-7 | Fewer photos than 20 pages need: the largest ticked numbers are used less, and remaining blank pages are placed at the end with a note. |
| DRA-8 | More photos than fit: the largest ticked number is used more, then the lowest-scoring photos are left out and listed. |
| DRA-9 | “Redo this spread” cycles through the next best layouts for one spread. |
| DRA-11 | With one number chosen, every inside page holds exactly that many photos. Only title and chapter pages, pages the book needs beyond the photos, and the last page of a chapter may differ. |
| DRA-12 | With Mix, every page holds one of the ticked numbers, with the same exceptions. Every ticked number is used when there are enough photos, and no more than three pages in a row hold the same number. |
| DRA-13 | The choices are shown as small pictures of pages, not as a list of words. The line of totals and the page count change at once. |
| DRA-14 | A page changes to 1, 2, 3, 4, 5, 6 or more photos in one click. Fewer: the lowest-scoring photos go to the tray beside the page. More: photos come from the tray first, then the unused photos nearest in time. One undo takes it back. Text on the page is never lost. |
| DRA-15 | “Try another arrangement” steps through other layouts for the same photos. Photos swap by dragging one onto another, also between pages through the page column. |
| DRA-16 | “Sort again from here” sorts the pages after the current one again with the same or new choices. Locked pages and pages before it stay as they are. |
| DRA-17 | When best photos are picked, the person sees the picked and the left-out ones before sorting, with the reason, and moves any photo between the two with a click. |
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
