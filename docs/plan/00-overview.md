# Photo book desktop app: full plan

The app is a Windows program that turns photos into a printed-quality book, entirely on the PC. It has no server, no account, no running cost and nothing to maintain. AI writing help uses a key the person pastes in.

## Ground rules

| Rule | What it means |
| --- | --- |
| Local | Books, photos, drafting, editing and exports work with the internet unplugged |
| No cost | Only free parts. No paid signing, hosting or subscriptions. AI usage is billed to the person’s own key, and only if they add one. |
| No upkeep | No server, no update service, nothing that expires |
| Original | Own name, look, layouts, themes and wording. Blurb’s features are a checklist, never a design source. |
| Nothing lost | Everything is saved as it happens, every change can be undone, and original photos are never altered |
| Open source | Public on GitHub under the MIT license. GitHub holds code and setup files, never books, photos or keys. |

## The segments

| Segment | What it settles |
| --- | --- |
| 1 App, installer, files | Setup file, windows, home screen, saving, backups, settings |
| 2 Book setup and covers | Sizes, page limits, printer measurements, cover and spine |
| 3 Photos and Google Photos | File types, HEIC, library, phone, Google Photos |
| 4 Draft and smart tools | How a book is drafted, blur and duplicate finding, crop, enhance |
| 5 Page editor | Frames, cropping, arranging, pages, undo, shortcuts |
| 6 Text, layouts, themes | Text boxes, fonts, 80 layouts, 12 themes |
| 7 AI with your own key | Key setup, seven tools, privacy, spending limit, failures |
| 8 Checks, exports, printing | 17 checks, print PDF, Illustrator, sending to a printer |
| 9 Other formats, coverage | Every Blurb feature and where it lands; magazines, notebooks, wall art, long text |
| 10 Data, technology, safety | Parts used, book file contents, speed targets, safety |
| 11 Look, messages, access | Visual rules, message wording, keyboard and screen reader use |
| 12 Build tasks | 59 tasks in order, each with a pass or fail test |
| 13 Open source on GitHub | License, repository rules, free Windows testing, downloads |

Rules carry short codes such as FRM-3, and the build tasks point back to them.

## How it fits together

The app window talks to one book file on the PC. The export engine reads that file and writes the print PDF and the Illustrator set. The photo engine reads and writes photos in it. Only two things may cross the internet, both optional: photos picked from Google, and photos or text sent to the AI provider the person set up.

## What has been tried so far

| Piece | Result |
| --- | --- |
| Windows setup file built without a Windows PC | Works: a 158 MB file for a bare app. Not yet run on Windows. |
| HEIC decoding | Works on one sample |
| Print PDF with CMYK photos, embedded font, bleed and color profile | Works on a two-page test. Not yet through a printer’s check. |
| Book saved as one file | 800 MB of photos stored in 3.8 seconds |
| Illustrator script, Google sign-in, AI calls | Not tried yet |

## What staying local rules out

- **Checkout inside the app.** Printers need a server with a private key. The app makes the files and a checklist, and the person uploads them to the printer.
- **A hosted store and Amazon or Ingram listing.** These need a business and a server.
- **A silent first install.** Unsigned apps show a Windows warning with one extra click. Free signing for open source may be possible after the first release.
- **One-click Google Photos.** The person creates a free Google key once, or uses a Google download, which needs no setup.

## Defaults in use

These choices keep the build moving. Any of them can change later.

| Question | Default |
| --- | --- |
| App name | “Photo Book” as a working name |
| Who it is for | Anyone, as a free open source download. The HEIC patent position needs a check before the first public release. |
| First printer | Blurb’s PDF upload |
| AI provider | Claude, with room for others |
| Illustrator version | 2020 or newer |
| Language | English |

## Needed from a person, when convenient

None of these holds up the build.

- [ ] A Windows 10 or 11 PC to install and try each setup file
- [ ] Someone with Illustrator to run one exported script
- [ ] A Google key, following the guide in segment 3
- [ ] An AI key for one real test
- [ ] A name for the app
- [ ] One printed book before calling version 1.0 finished

## Change log

- 2026-12-25: The editor is arranged like the photo book programs people already know, with materials on top and pages on the left (segment 5). Auto-sort chooses by photos on each page (segment 4). Claude Haiku can pick the best photos (segment 7). Google setup reads the key file (segment 3). Tasks T-60 to T-63.
