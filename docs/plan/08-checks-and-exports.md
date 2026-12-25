# 8. Checks, exports and printing

Export produces files a printer or Illustrator can use, after a check that lists every problem with a button to go to it. All of it happens on the PC.

## Book check

The check runs quietly while editing and in full before export. **Stop** items block a print export. **Warning** items can be accepted one by one, and stay accepted until that item changes.

| ID | Check | Level |
| --- | --- | --- |
| CHK-1 | Page count is odd, under the minimum or over the paper’s limit | Stop |
| CHK-2 | Original photo missing or unreadable | Stop |
| CHK-3 | Cover size or spine out of date for this page count and paper | Stop for cover |
| CHK-4 | Printer measurements are still estimates | Stop for the Blurb-style profile, warning otherwise |
| CHK-5 | Font missing or not allowed to be embedded | Stop |
| CHK-6 | Text does not fit its box | Stop |
| CHK-7 | Photo prints under 150 DPI | Warning, red |
| CHK-8 | Photo prints at 150 to 199 DPI | Warning, amber |
| CHK-9 | Text or a face within the safe margin or across the fold | Warning |
| CHK-10 | A background or photo reaches the trim but not the bleed | Warning, with “extend to bleed” |
| CHK-11 | Empty frame, empty text box, sample text left in | Warning |
| CHK-12 | Text under 6 pt, lines thinner than 0.25 pt | Warning |
| CHK-13 | Very low contrast between text and what is behind it | Warning |
| CHK-14 | Colors that will print noticeably duller | Warning |
| CHK-15 | Same photo used on more than one page | Note |
| CHK-16 | Hidden objects, blank pages, accepted AI captions never edited | Note |
| CHK-17 | Substituted characters or emoji drawn as pictures | Note |

## Export window

Pick what it is for, see one summary line, then Export. Details sit under “More options”.

| Choice | Files made |
| --- | --- |
| Print at a book printer | `pages.pdf`, `cover.pdf`, `order-notes.txt` |
| Open in Illustrator | A folder with a PDF, a script and the photos |
| Share or proof | One smaller PDF, pages or spreads, optional watermark |
| Pictures | JPG or PNG per page or spread, 72 to 300 DPI |
| E-book | A fixed-page EPUB that looks like the book (group 2) |
| Move to another PC | A complete copy of the book with all photos |

All exports can cover the whole book or a page range, except print. Default folder: next to the book, in `<title> exports`. Existing files are never overwritten; a number is added.

## Print PDF

| ID | Rule |
| --- | --- |
| PDF-1 | Single pages in reading order, never spreads, unless the profile asks for them. |
| PDF-2 | Page size exactly as in the printer profile, to within 0.01 in. Trim and bleed boxes written on every page. |
| PDF-3 | No printer marks for book printers. Crop marks are an option for the home and generic profiles. |
| PDF-4 | Format [PDF/X-3:2002](https://www.blurb.com/pdf-to-book): PDF version 1.3, output color profile included, all fonts embedded, no transparency, no encryption, no links or forms. |
| PDF-5 | Photos converted from the original file and its own color profile to the output profile in one step, at most 300 DPI, never enlarged. |
| PDF-6 | JPEG quality 92 with full color detail. If the file passes the printer’s limit, quality drops in steps to 80, then the export stops and says why. |
| PDF-7 | Black text is 100% black ink only. Large black areas use 60C 50M 50Y 100K, [the mix Blurb specifies](https://support.blurb.com/hc/en-us/articles/207792946-PDF-to-Book-specifications-and-checklist). Total ink is held to the profile’s limit. |
| PDF-8 | Text stays as text and shapes stay as shapes. |
| PDF-9 | Shadows, faded photos and soft edges cannot exist in this format. Those parts of a page are merged into one 300 DPI picture, and any text above stays sharp text. |
| PDF-10 | The cover is its own one-page PDF: back, spine, front, plus flaps if any. |
| PDF-11 | The finished file is reopened and inspected before “Done” shows: page count, sizes, fonts, color, resolution and a picture comparison with the editor. |
| PDF-12 | Written to a temporary name and renamed only when complete. Cancel leaves nothing behind. |
| PDF-13 | Target: 40 full pages in under 4 minutes on the build machine. One full 10 × 8 page photo took 3 seconds in a trial. |

The color profile is built in, or the person can load the one their printer supplies. Blurb offers its own as a download. The app does not include it, since it is Blurb’s file.

**What this cannot promise.** No free tool fully certifies PDF/X. The app checks everything it can. The real proof is a printer’s upload check, then one printed copy.

## Open in Illustrator

The export folder holds both routes, with a short `HOW TO OPEN` note:

| File | How it opens | Result |
| --- | --- | --- |
| `book.pdf` | Open directly in Illustrator and choose pages | Exact look; long text may split into separate lines |
| `Build in Illustrator.jsx` and `photos` | File, Scripts, Other Script | A true `.ai` with real text boxes, one artboard per page and named layers |

| ID | Rule for the script |
| --- | --- |
| ILL-1 | Works with Illustrator 2020 and newer. Older versions get a message, not a crash. |
| ILL-2 | One artboard per page at trim size with bleed set, named “Page 12”. The cover is a separate file. |
| ILL-3 | At most 100 pages per `.ai` file; longer books become several numbered files, because Illustrator’s canvas is limited. |
| ILL-4 | Layers from the top: Text, Photos, Background, and Guides, which is locked and does not print. |
| ILL-5 | Photos are the print-resolution copies, clipped by an editable mask, so a crop can still be adjusted. |
| ILL-6 | Each text box becomes an area text object with font, size, color, spacing and alignment. If line breaks differ, the box is marked in the finishing report. |
| ILL-7 | Shadows are separate semi-transparent pictures beneath the photo. |
| ILL-8 | A missing font uses a substitute and is listed at the end. The script never stops halfway for one. |
| ILL-9 | Photos are linked by default, with “embed photos” as a choice at export. |
| ILL-10 | Ends by saving the `.ai` beside the script and showing pages built, fonts replaced and problems found. |
| ILL-11 | Accents, quotes and unusual file names are escaped safely. Text from a book can never run as script. |

**Status:** neither route has been opened in a real copy of Illustrator yet. The build tests the script against a stand-in that records every command. A true pass needs someone with Illustrator.

## Getting it printed

With no server, the app prepares everything and the person places the order. A “Send to a printer” page shows:

1. The two PDF files, with Show in folder.
2. A checklist of the size, cover, paper and page count to choose, from this book.
3. A button that opens the printer’s upload page in the browser.
4. What to look at in the printer’s preview: edges, spine and fold.
5. A place to note the order number and date, kept in the book.

**Print at home** uses the normal Windows print window, with scale to fit, booklet order and a two-up proof.
