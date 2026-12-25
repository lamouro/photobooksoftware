# 12. Build tasks

The build is 59 small tasks in a fixed order, each with a test that says pass or fail. The feedback loop in `.claude/skills/feedback-loop` builds them in the milestones listed in `.loop/done.json`.

## Rules for every task

- A question the plan does not answer gets the simplest option that can be undone, and is listed in `.loop/questions.md`.
- No paid service, purchase or real AI call. Stand-ins replace the AI provider and Google in every test.
- Code goes only to this repository. Releases stay drafts until a person publishes them. Nothing is sent to a printer.
- A missed speed or quality target is reported as missed, never lowered.
- Tests run on Linux with the same Electron version the Windows app ships. Results that need Windows come from the Windows job on GitHub.

## Phase A: foundation

| Task | Covers | Passes when |
| --- | --- | --- |
| T-01 Project skeleton, tests, one build command | 10 | The app opens in a scripted test, all checks run with one command, and the license, notices and secret scan of segment 13 are in place |
| T-02 Windows setup file and zip | INS-1 to 10 | Both build. Their contents include the Windows version of every part, and no developer files. Once the repository exists, GitHub’s Windows machine installs, opens and uninstalls it |
| T-03 Book file and autosave | BOOK-1 to 10 | The app is killed at 50 random moments; every book reopens with at most 1 second lost |
| T-04 Commands and undo | Segment 5, Undo | 1,000 random edits undo to the exact start and redo to the exact end |
| T-05 Backups and recovery | BAK-1 to 8 | Damaged, half-written and full-disk cases each recover as described |
| T-06 Home, windows, opening files | APP-1 to 7, Home | Every state in segment 11 is pictured and reviewed |
| T-07 Settings, logs, offline switch | Settings | With all features used, no request goes to an address not on the list |

## Phase B: prove the exports early

| Task | Covers | Passes when |
| --- | --- | --- |
| T-08 Text engine | 10, Text engine | 200 sample paragraphs break the same on screen, in PDF and in the script; positions agree within 0.5 pt |
| T-09 One page description for screen and export | 10 | 30 sample pages match between screen and PDF with under 1% visible difference |
| T-10 Print PDF | PDF-1 to 13 | The inspector confirms size within 0.01 in, embedded fonts, CMYK only, black-only text, no transparency, correct boxes and profile |
| T-11 Illustrator package | ILL-1 to 11 | The script runs in the stand-in, builds every object in the right place, and survives hostile text and file names |

## Phase C: photos

| Task | Covers | Passes when |
| --- | --- | --- |
| T-12 HEIC decoding | HEIC | 12 samples with different sizes, turns and bit depths match a reference; the 12-megapixel time is recorded |
| T-13 Import | IMP-1 to 11 | A folder of 500 mixed files, including broken and disguised ones, gives exact counts while the window stays usable |
| T-14 Library | LIB-1 to 8 | 5,000 photos scroll smoothly; all filters combine correctly |
| T-15 Missing and changed photos | LIB-9 to 11 | A moved folder of 100 photos is relinked with one choice |
| T-16 Google download import | Route A | A made-up multi-part download keeps albums and dates and drops duplicates |
| T-17 Google Photos picker | Route B, GOO-1 to 7 | Against a stand-in: normal run, early close, expired link, expired sign-in and lost network all behave |

## Phase D: setup and editor

| Task | Covers | Passes when |
| --- | --- | --- |
| T-18 New book and printer profiles | Segment 2 | Every size, cover and paper pair allows only legal page counts |
| T-19 Canvas, zoom, guides, rulers | Segment 5 | Guides are within 0.5 screen pixel at 10 to 800% zoom; dragging meets the speed target |
| T-20 Photo frames and crop | FRM-1 to 13 | Each behavior has a scripted test; no crop ever shows an uncovered corner |
| T-21 Arrange, snap, layers, copy | ARR-1 to 12 | Snapping picks the nearest target at every zoom; grouping and undo stay exact |
| T-22 Typing and text boxes | TXT-1 to 12 | Typing, pasting and undo work on the page; text that does not fit is always flagged |
| T-23 Styles, fields, find and replace | 6 | A style change updates every use; hand edits are kept |
| T-24 Pages, strip, numbers, chapters | PAG-1 to 9 | Moving spreads keeps numbers and sides right; limits hold |
| T-25 80 layouts | LAY-1 to 8 | Every layout in three shapes: nothing outside the safe area, no overlaps unless intended, all pictured and reviewed |
| T-26 12 themes | THE-1 to 6 | Contrast and print-color checks pass; each theme is pictured on a sample book |
| T-27 Cover | COV-1 to 10 | Changing page count moves only the spine; every cover type exports at the exact size entered |
| T-28 Side panel, simple and precise | 5 | Every setting reachable; switching levels changes nothing on the page |
| T-29 Preview | 5 | Matches the exported PDF; works by keyboard |
| T-30 Change size or paper | 2 | All 30 size-to-size changes keep every photo and all text |

## Phase E: smart tools

| Task | Covers | Passes when |
| --- | --- | --- |
| T-31 Blur and duplicates | SMA-1, 2, 5, 6 | At least 90% of blurred samples caught, at most 5% of sharp ones flagged |
| T-32 Faces and smart crop | SMA-4 | No detected face is cut in 95% of sample crops; still works with the detector off |
| T-33 Enhance and colors | SMA-3 | Screen and print match; good photos change little; strength 0 changes nothing |
| T-34 Draft my book | DRA-1 to 10 | 20 photo sets from 5 to 1,000 photos: legal page counts, every photo accounted for, same result each time, under 10 seconds for 200 |

## Phase F: check and hand over

| Task | Covers | Passes when |
| --- | --- | --- |
| T-35 Book check | CHK-1 to 17 | One broken sample per check is caught, and a clean book shows none |
| T-36 Export window, sharing PDF, pictures, complete copy | 8 | Files open and match; cancel leaves nothing behind; nothing is overwritten |
| T-37 Send to a printer, print at home | 8 | The checklist matches the book in every size and cover |

## Phase G: AI with a key

| Task | Covers | Passes when |
| --- | --- | --- |
| T-38 Key storage and test button | KEY-1 to 6 | A search of every file the app writes never finds the key in readable form |
| T-39 Provider layer, costs, limits | AIR-1 to 5 | Estimates are within 20% of the recorded usage; the limit stops a run |
| T-40 Captions, chapter names, titles, intro | AIR-6 to 10 | All failure cases in segment 7 behave; accept all is one undo |
| T-41 Tidy, fit text, help me choose | 7 | Only selected text is sent; edits show as changes to accept |

## Phase H: finish version 1.0

| Task | Covers | Passes when |
| --- | --- | --- |
| T-42 Every message and state | 11 | All states pictured, reviewed and free of placeholder text |
| T-43 Accessibility | ACC-1 to 9 | A whole book is made by keyboard alone; automatic checks show no failures |
| T-44 Visual polish | 11 | A second look at all screens finds nothing misaligned, cut off or inconsistent |
| T-45 Sample book, tour, help | 1, 11 | Help pages match the real buttons |
| T-46 Large books | 10, Speed targets | A 440-page book opens, edits and exports within the memory limit |
| T-47 Final setup file | 1 | Built twice from clean with the same contents; under 250 MB |
| T-48 Full journey | All | Install contents, import 200 mixed photos, draft, edit, caption, check, and export both ways, all by script |

## Phase I: group 2

| Task | Covers | Passes when |
| --- | --- | --- |
| T-49 Phone import by QR | 3 | Works from a second device on the network; refuses wrong codes and non-photos |
| T-50 Linked text boxes | LNG-2, 3, 6, 7, TXT-5 | 300 pages reflow in 2 seconds and no word is lost |
| T-51 Word, RTF and text import | LNG-4, 5 | 15 sample files keep the listed formatting |
| T-52 Trade books | LNG-1, 8 | A 200-page text book exports with correct margins |
| T-53 Magazines | 9 | A 32-page issue exports cleanly |
| T-54 Notebooks and planners | 9 | A dated year is right, leap years included |
| T-55 Wall art | 9 | Every edge style is correct at each size |
| T-56 EPUB | 8 | Passes the standard EPUB checker |
| T-57 Check or place a finished PDF | 9 | Ten deliberately wrong PDFs are each diagnosed |
| T-58 ISBN barcode | 9 | The drawn barcode is read back correctly by a scanner library |
| T-59 Local AI model through Ollama | 7 | Same tests as T-40, using the stand-in |

## Phase J: the familiar arrangement

| Task | Covers | Passes when |
| --- | --- | --- |
| T-60 New editor arrangement | WRK-1 to WRK-8 | Every earlier app test passes through the new arrangement, and pictures at 100 and 200% show nothing cut off |
| T-61 Photos on each page | DRA-11 to DRA-16 | 200 photos sorted at each number and as a mix keep the counts; every page can be changed and undone |
| T-62 Best photos with Claude Haiku | DRA-17, AIR-11 to AIR-13 | With a stand-in service: the scores decide the pick, a second sort sends nothing, a broken run still sorts |
| T-63 Easier Google Photos setup | GOO-8 to GOO-10 | A made-up key file sets it up; a wrong file is explained |

## What the loop cannot prove alone

| Needs | Why | Until then |
| --- | --- | --- |
| A Windows PC | The build machine runs Linux and cannot run Windows programs | GitHub’s free Windows machines cover installing, running and key encryption. Narrator, scaling and the download warning stay marked “not tested on a real PC”. |
| A copy of Illustrator | No free stand-in is exact | The script is checked command by command |
| A Google key | It must be created by the account owner | A stand-in copies Google’s documented replies |
| An AI key | It costs a little and belongs to the person | Recorded replies |
| Printer measurements and one printed book | Real paper, trim and color | Checks against published numbers |

Each takes the person a few minutes, except the printed book. None stops the loop.

**About timing.** The list is ordered by risk, not by a promised finish time. All 63 tasks should not be expected in one night. The loop continues on later nights from wherever it stopped.
