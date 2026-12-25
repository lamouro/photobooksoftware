# 10. Data, technology and safety

Everything uses free, open parts that ship inside the installer. One page model feeds the screen, the print PDF and the Illustrator export, so they cannot drift apart.

## Parts

| Job | Choice | Trial result |
| --- | --- | --- |
| App shell | Electron 45, TypeScript | Opens on the build machine |
| Screens | React, with Konva for the page canvas | Not tried yet |
| Book file | SQLite, built into Electron | Available with nothing extra to install. A trial with the same database engine stored 200 photos of 4 MB in 3.8 seconds. |
| HEIC | libheif, as WebAssembly | Decoded a real sample |
| Image work | sharp | Windows files can be packaged from the Linux build machine. Color conversion to CMYK works. |
| PDF | PDFKit | A two-page PDF/X-3 style file with CMYK photos, an embedded font, trim boxes and a color profile was made and opened correctly |
| Fonts | fontkit | Not tried yet |
| Face finding | A 190 KB open model | Found, not tried yet |
| Installer | NSIS | A 158 MB setup file was built for a bare app. It has not been run on Windows. |
| Tests | Vitest and Playwright |  |

The usual packaging tool, electron-builder, failed on the build machine because its last step needs Wine, which crashes there. Calling NSIS directly works and is the chosen route.

**Licenses:** most parts are MIT, Apache 2.0 or similar. The HEIC decoder and the image engine inside sharp are LGPL, so each ships as a separate replaceable file with its license text. HEIC’s compression is also patented, which must be checked before the first public release. Segment 13 has the full list.

## How the program is divided

| Part | May do | May not do |
| --- | --- | --- |
| Main process | Files, database, network, keys, windows | Heavy image work |
| Page window | Draw screens, take input | Touch files, network or keys directly |
| Image workers | Decode, convert, analyze | Touch the network or the book file |
| Export worker | Build PDFs and packages in a temporary folder | Change the book |

The page window talks to the main process through a short fixed list of named requests. Each request is checked for shape and size before it runs.

## Code layout

```
photobook/
  packages/core      page model, commands, undo, units, limits
  packages/text      line breaking and measuring
  packages/layouts   layouts, themes, drafting
  packages/render    one page description for screen and export
  packages/export    print PDF, Illustrator, pictures, EPUB
  packages/photos    import, HEIC, analysis, enhance
  packages/ai        provider layer, prompts, costs
  apps/desktop       main process, screens, installer
  tests/             sample photos, sample books, full journeys
```

Everything under `packages` runs without a window, which is what makes fast unattended testing possible.

## Book file contents

| Table | Holds |
| --- | --- |
| `meta` | Format number, app version, book ID, title, author, created and changed dates |
| `spec` | Product, size, cover, paper and the copied printer profile |
| `photos` | ID, fingerprint, name, source path and kind, size, date and where the date came from, rating, favorite, hidden, analysis results |
| `photo_data` | Original, preview and thumbnail bytes, stored once per fingerprint |
| `albums`, `album_photos` | Albums and their order |
| `pages` | ID, order, side, layout, background, locked, chapter |
| `objects` | ID, page, kind, position, size, angle, order, group, locked, hidden, settings as JSON |
| `stories` | Text with its styling. Boxes point to a story, so text can flow. |
| `styles`, `theme` | Text styles and theme values used by this book |
| `layouts` | Custom layouts used by this book |
| `chapters`, `notes` | Chapter names and starts, private page notes |
| `accepted_warnings` | Which check items were accepted and for what state |
| `orders` | Order numbers and dates noted by hand |
| `backups` | Compressed page design at each backup |

- All measurements are stored in points, 72 to the inch, from the top left of the trimmed page. Units on screen are display only.
- Colors are stored as entered (RGB or CMYK) and converted at export.
- IDs are random and never reused, so copying between books is safe.
- Backups are also copied to the app’s own folder, so a damaged book file does not take them along. Photos that lived only in the damaged file, such as Google Photos imports, may be lost. “Save a complete copy” is the protection for those.

## Editing engine

Every change is a named command with an exact reverse. Undo, history, autosave and tests all use the same commands. A change is applied on screen first, then written within 1 second. AI and drafting produce ordinary commands too, so they get undo for free.

## Text engine

The engine takes a story, styles and boxes, and returns lines with exact positions. The screen, PDF and Illustrator script receive the finished lines, and none may break lines itself. For Illustrator, the paragraph text goes along as well, so it stays editable.

## Speed targets

| Action | Target |
| --- | --- |
| Open the app | 3 seconds |
| Open a 200-page, 1,000-photo book | 4 seconds |
| Drag on a page with 16 photos | 60 frames a second, never under 30 |
| Switch spreads | 150 milliseconds to first picture |
| Import 500 JPGs of 12 megapixels | 3 minutes |
| Import 500 HEIC photos | Set after T-12 measures the real speed |
| Memory while editing | Under 1.5 GB |
| Installer | Under 250 MB |

Figures are for the 4-core build machine and are checked again on a real Windows PC.

## Safety and privacy

- The page window has no direct system access, and loads nothing from the internet.
- The only addresses the app can reach are Google sign-in and Photos, and the AI provider the person set up. Everything else is blocked in code and tested. Two group 2 features stay off the internet: the phone page answers only devices on the home network, and Ollama runs on the same PC. Links such as a printer’s site open in the normal browser.
- Books, themes, layouts and photos from other people are treated as untrusted: sizes are limited, file types are checked by content, paths inside zip files cannot escape the target folder, and nothing in a book can run as code.
- Photo location is kept in the book for grouping but removed from every shared file.
- Exports never contain folder names, the Windows user name or keys.

## Upkeep

Versions of all parts are locked, so the same source always builds the same app. Nothing expires and no service has to stay up. The two outside connections can still change on their owners’ side. If they do, only that button stops working.
