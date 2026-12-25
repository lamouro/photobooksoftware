# Progress

The plan is `docs/plan/`. The tasks are in `docs/plan/12-build-tasks.md`, the milestones in `.loop/done.json`, open questions in `.loop/questions.md`.

## State

All of this is joined into one app:

| Milestone | Tasks | State |
| --- | --- | --- |
| M1 | T-01, T-02 | shipped |
| M2 book files, M4 text and page drawing | T-03 to T-05, T-08, T-09 | built, waiting for audit |
| M3 windows and settings, M5 print, M6 photo reader, M7 library | T-06, T-07, T-10, T-11, T-12 to T-15 | built, waiting for audit |
| M9 and M10 new book, editor, frames, arranging | T-18 to T-21 | built, waiting for audit |
| Layouts, themes, cover shapes, sorting, drafting | T-25, T-26, T-27, T-31, T-34 | code and tests, no screens |

A person can make a book, add photos, place, move and crop them, close the book and find everything again. `apps/desktop/tests/journey.spec.ts` does exactly that.

Not connected yet:

- New book hands on `draft`, `theme` or `blank` as the start, and all three open blank pages.
- Layouts, themes, drafting, photo analysis and custom layouts have no screen. Drawing cover guides (COV-2), the cover preview (COV-9), endpapers (COV-10) and storing custom layouts in the book (LAY-6) are not built.
- The editor cannot type text or edit the cover.
- Printing and the Illustrator package have no window (T-36). `order-notes.txt` and exporting a range of pages are not built.
- Settings that are stored and not used: `autoEnhance` and the print color profile. AI and Google Photos have no settings, and nothing uses the network.
- There is no sample book, no question about a running export when closing, and no button for a compact or complete copy inside a book.

Never run: a real Windows PC, Illustrator, a certified PDF/X preflight, a real camera raw file, a real OneDrive file. Windows runs only in the GitHub job, and not yet with this joined version.

## Commands

- `npm run check`: types, lint, format, unused code, licenses, notices, and private details in files and git history. It needs a full clone.
- `npm test`: every test, including the app tests under a virtual screen on Linux
- `npm run build`: the Windows app, unpacked
- `npm run dist`: the Windows setup file and zip

On Linux, check and build fetch the Windows sharp package into `node_modules/.cache/windows-parts`, checked against the lock file.

## Where things are

| Place | What it holds |
| --- | --- |
| `packages/core` | The book, every change to it, sizes, sheets, cover shape, crops, snapping, spreads. Pure code. |
| `packages/text` | Line breaking, glyph places, the font files |
| `packages/render` | One page to a flat list of drawing instructions, and the canvas that draws it |
| `packages/export` | Print PDF and Illustrator package, from the same list |
| `packages/photos` | Reading photo files, dates, analysis |
| `packages/layouts` | Layouts, themes, covers, drafting. Pure code that returns commands. |
| `apps/desktop/src/main` | Windows, book files, settings, network rules |
| `apps/desktop/src/renderer` | `ui` shared controls, `setup` new book, `book` the book window, `editor`, `library`, `settings` |

There is one home for each thing. Sizes of a page sheet are in core `sheet.ts`, the cover in core `cover.ts`, the spine estimate in core `setup.ts`, crops in core `crop.ts`, matrices in core `matrix.ts`. Render and layouts do not export them again. Shared controls are only in `renderer/ui`. `renderer/bridges.d.ts` is the one list of what `window` offers.

## The book (packages/core)

- Measurements are points from the top left of the trimmed page. `Book.pages[0]` is page 1, a right-hand page. The side comes from the order and is never stored.
- `Book.cover` is one flat sheet, `kind: 'cover'`, measured from the top left of the trimmed sheet.
- Objects are drawn in list order, first at the back. `angle` is in degrees, clockwise, about the center of the box.
- `Crop.x` and `Crop.y` are the photo point at the frame center, 0 to 1 of the upright photo. `zoom` 1 just covers the frame, up to 4. Quarter turns come first, then flips, then the free angle.
- RGB is 0 to 255, CMYK 0 to 100. Fades, opacities and look strengths are 0 to 1. Brightness, contrast, warmth and saturation are -1 to 1.
- `cornerRadius` is 0 to 50 percent of the shorter side. `lineSpacing` is a multiple of the text size, `letterSpacing` thousandths of it.
- Dates are ISO strings. `takenAt` has no time zone unless the photo states one.
- Pixels never travel with a `Book`.
- Optional additions made while building: `Book.guides`, `Page.guides`, `Page.spacing`, `Theme.margin`, `Theme.styles`, the field `bookSubtitle`, and on `Photo` `addedAt`, `camera`, `tags`, `fromRawPreview`, `sourceFile`.
- A new field or kind in `book.ts` must also go in `valid.ts`, or every edit that uses it is refused.
- `createBook` gives eight text styles with fixed IDs: title, subtitle, chapter, heading, body, caption, quote, page-number. Everything else has a random ID from `newId()`.

### Changing it

- `applyCommands(book, commands)` returns a new book or throws with a reason. Nothing is half applied. Commands given together are one undo step and are checked only at the end.
- `Command` has 16 types: `changeBook`, `addPages`, `deletePages`, `movePages`, `swapPages`, `changePage`, `addObjects`, `changeObjects`, `deleteObjects`, `reorderObjects`, `groupObjects`, `putStories`, `putStyles`, `deleteStyle`, `putPhotos`, `deletePhotos`. In moves, `to` is the place after the moved items are taken out. The cover's ID works wherever a page ID does, except to add, delete, move or swap.
- Deleting mends the rest: stories without a box, lost captions, notes and chapters of deleted pages.
- `createEditor(book, save)` is what a screen uses. `state()` and `subscribe()` fit `useSyncExternalStore`. `edit(commands, { name, merge })`, `undo`, `redo` and `jump(to)` return false while editing is paused after a failed save. `state().failure` says why, `retry()` tries again, and `retry((change) => window.books.saveElsewhere(id, change))` saves somewhere else.
- One drag shares one `merge.key`. Typing uses the story ID as the key with `pause: 1000`. Undo ends a merge.
- Results that arrive on their own, such as an import or analysis, go through `changePhotosQuietly`. They are saved and are not undo steps.
- `changedAt` is set by the main process when it saves.

### Cover

- `coverGeometry(book)` gives the sheet, the panels, their safe areas, the hinge, the barcode and `measurements`: `entered`, `estimate`, `outOfDate` or `impossible`. `coverSheet(book)` is its sheet, for the last argument of `describePage`. `printedCoverSheet(book)` is for export: nothing without an entered cover size, and it throws when the sizes cannot be right.
- An entered cover size always keeps its exact total. Without a spine width, the estimate is used for the spine and the panels take the rest.
- Board, flap, hinge and wrap sizes are estimates when the profile has no value.

## Drawing (packages/text, packages/render)

- `describePage(book, page, fonts, sheet?)` makes the list that the canvas, the PDF and the Illustrator script draw. None of them breaks a line or works out a crop.
- Items with `editorOnly` are never exported. `printedItems` leaves them out.
- An object that reaches over the fold is drawn on both pages. One that reaches no further than the inside bleed is not, so a layout's spread photo, which is two frames on facing pages with one `groupId`, is never drawn twice.
- A place in text is a paragraph and an offset. The offset counts characters of the stored runs, before capitals, and a field counts as one. Lines that do not fit stay in `lines` with `fits: false`, and `overflow` says how much is missing.
- Photo fields fill in only for the text box that a frame names in `captionId`.
- `applyLook` covers filters and four sliders and ignores `enhance`, which T-33 adds.
- The page window reads fonts with `readFont` in `renderer/fonts.ts`, from `/fonts/`.

## Book files (apps/desktop/src/main/books)

- The page uses `window.books`, typed in `src/shared/books.ts`. It never sends a path, because the main process asks with a dialog. It is separate from `window.photobook`, whose keys an accepted test fixes.
- `library.session(sessionId)` gives a `BookSession`, and `library.own(sender, sessionId)` one that this window may use. `alreadyOpen` names the session to bring forward. `viewing` is `inUse` or `cannotWrite`.
- Pictures are `app://photobook/photos/<sessionId>/<fingerprint>/thumbnail` or `/preview`.
- Each row holds JSON with a checksum. The tables `layouts`, `accepted_warnings` and `orders` wait for the milestones that use them. The format number is one more than the length of `upgrades.ts`. After the first release, a change to the stored shape needs a step there.
- An open book has a `.pbook-lock` file beside it. If one is left behind, `crashedAt` has the time.
- Backups end in `.backup` and are in `Backups` in the app's data folder.
- The fingerprint is the SHA-256 of the original file, in lowercase hex. `session.photos` has `put`, `read(fingerprint, kind)`, `parts`, `has` and `keys` for `thumbnail`, `preview` and `original`. Store bytes first, then the record.
- Saving stores the original of every placed photo. `originalsMissing()` lists what could not be found. An original that is no longer placed goes after 30 days, only if its source file is still there.
- After `window.books.compact`, start a new editor, because undo could ask for photos that are gone.

## Photos (packages/photos)

- The main process uses `@photobook/photos`. Only workers use `@photobook/photos/picture`, because it loads the image engine. The worker is `dist/app/photos/worker.js`.
- `importPhotos(paths, options)` calls `options.add` once per photo and waits for it. The result lists every file as added, duplicate, skipped with a reason, or cancelled.
- `openPicture(bytes)` gives an upright full-size picture with its color profile, and `openPicture(bytes, true)` leaves that profile unconverted.
- `analysePhotos` measures in the worker. `analysis.faces` stays empty until T-32.
- sharp ignores `withIccProfile` on 16-bit input, and `withMetadata` after it replaces the profile. Go through 8 bits and call `withMetadata` first.
- `packages/photos/tests/make-heic-samples.ts` draws the HEIC samples and needs `heif-enc`.

## Windows, settings and the network

- Home and each book have their own window, kept in `main/windows.ts`. `window.books.create` or `open` gives a session, `show(sessionId)` opens its window, `showHome()` shows Home, and `current()` tells a page which one it is. A new kind of window needs `library.watch(window)`, so its last change is saved.
- Home, New book and Settings are `#home`, `#new-book` and `#settings`. Settings is a link, because an accepted test fixes the buttons on Home.
- Every request to the main process goes through `handle(channel, guards, work)` in `main/requests.ts`.
- Settings are read with `useSettings()` and changed with `changeSettings()`. Folders and the color profile change only through a dialog in the main process. The profile is `print-profile.icc` in the data folder.
- `main/addresses.ts` lists the addresses that may be reached, and `fetch` in the main process goes through it. Work offline blocks them all.
- The `Connection-Allowlist` header in `main/index.ts` blocks WebRTC, which skips the request rules. Its addresses are open on purpose: a narrower list replaces the page with an error page when a link is refused.
- `Log.write(what, error)` keeps the error's name, code and places in the code, never its message.
- Printer profiles a person makes are in local storage under `printer-profiles`. The book holds its own copy.

## Book window and editor

- `BookWindow` makes the editor with `createEditor`, shows the bars for importing, saving and damage, and gives `sessionId`, `readOnly`, `importer` and `sources` through `useBook()`.
- `Editor` takes `editor`, `sessionId`, `settings`, `renderLibrary({ place, showPage })` and `onFiles(files)`, and optionally `readOnly`, `tabs` for the left panel, `actions` for the top bar and `onHome`. New panels for layouts and themes go in `tabs`.
- `settings` drives units, guides, the three kinds of snapping and the arrow step. Ctrl+; turns the guides over for this window only.
- `NewBook` takes `units`, `onBack` and `onCreated(opened, start)`.
- `<Library editor onPlace onShowPage>` is the Photos tab. `library/dragging.ts` is the only code that knows how photos travel in a drag. A file drop on the canvas places what `importer.drop(files)` returns, which includes photos the book already had, and stops there so the window does not add the files again.
- An import's summary can reach the page before its last photo records. `useImport` waits for `sentIds` before it gives IDs out. Keep that.
- The library draws only the rows in view (`useRows`). Do not subscribe `PhotoGrid` to anything that changes while scrolling.
- The canvas works in spread coordinates: points with the fold at 0, so the left page has negative x. Core `spread.ts` turns them into page coordinates, and `changeOnSpread` moves an object to the page that holds its center, with its group and caption.
- A gesture returns a `Preview` with commands for every pointer move. The canvas draws the book with them applied and commits once, on release.
- The list for screen readers over the canvas selects on focus, and the editor's keys work from it.
- `Menu` keeps `key={index}`. With the name as the key, a menu whose names change on a click stays open.

## Export (packages/export)

- `exportPrint(request)` and `exportForIllustrator({ ...request, embedPhotos })` work in a temporary folder inside `request.folder`, move finished files at the end, and add " (2)" to a name that is taken.
- `request` is `{ book, folder, parts, readPhoto, profile, signal, onProgress }`. From the main process, `parts` is `{ worker: '../export/worker.js', assets: '../export/assets', fonts: '../renderer/fonts' }`, each joined to `import.meta.dirname`. `readPhoto` can be `session.photos.read`, and needs both originals and previews.
- `profile` is `{ bytes, name }` for an ICC file the person picked. It has to be a version 2 CMYK printer profile.
- The result is `done` with `paths`, `files` and `coverLeftOut`, or `cancelled`, or `failed` with `missingPhoto`, `tooLarge`, `inspection`, `profile`, `full`, `cannotWrite` or `broken`. Words for the screen belong in the app.
- Faded photos, shadows and photos with see-through parts become one opaque 300 DPI picture. Text above stays text.
- The finished PDF is read back and compared with the page description. A missing line, photo or color stops the export.
- The Illustrator script is ES3, in `packages/export/assets/illustrator.js`, tested in a stand-in.

## Layouts, themes and drafting (packages/layouts)

- Layouts: `layouts`, `layoutsFor`, `applyLayout` (`commands`, and photos left over as `extra`), `respace`, `mirrorPage`, `shufflePhotos`, `shrinkToFit`, `layoutFromPage`, `writeLayoutFile`, `readLayoutFile`.
- Themes: `themes`, `applyTheme`, `recolorTheme`, `themeFromBook`, `writeThemeFile`, `readThemeFile`, `contrast`, `hardToRead`.
- Cover: `spineText`, `changeSpec`, `paintPanel`. Pass commands that change the page count through `withCover`, so the cover follows the new spine.
- Sorting: `blurryPhotos`, `photoStacks`, `scorePhotos` and `similarPhotos` read the analysis. Blur limits follow the usual sharpness of photos with the same pixel size.
- Drafting: `planDraft` for the numbers before drafting, then `draftBook`, `redoSpread`, `autoflow`. The caller keeps the choices and the seed.

## Panels: draft, pages, layouts, themes, cover and size (T-24 to T-27, T-30, T-34)

- `Editor` hands every panel one `Desk` (`editor/design/desk.ts`): the book, the spread, the page last clicked, and `commit`, `open`, `tell` and `flush`. `commit` returns false and shows the reason when a command is refused, such as a page limit.
- Spread index -1 is the cover. `spreadAt`, `spreadIndexOf`, `coverSpread` and `sheetOf` in core work for pages and cover alike.
- Every small picture is a `Scene` (book, spread, part) drawn by `drawPage` through `editor/pages/draw.ts`, only when near the visible area. `looksSame` decides whether a picture has to be drawn again.
- New optional book fields: `Page.tray`, `Book.header`, `Book.layouts`, `Book.endpapers`, and the field name `contents`. Layout types moved from packages/layouts to core.
- Photos that do not fit a layout wait in `Page.tray`. `layOut` and `withTray` keep it right; use them instead of `applyLayout` for the person's own changes.
- Saved layouts and themes live in the window's local storage (`editor/design/saved.ts`). A saved layout is copied into `Book.layouts` when it is used.
- `books.copyWith(sessionId, change, name)` writes a changed copy beside the book. The name is for the file only, because the title is printed on the cover.
- `resizeBook` maps every edge between bleed, trim and folds. Pages that still match their layout are laid out again when the shape changes; others are scaled and listed.
- The last analysis message can arrive after the reply to `photos:analyse`, so the window ends its progress on whichever comes first.
- Measured: a strip of 200 pages scrolls at 17 ms a frame, 19 ms at the 95th percentile. Applying a layout in that book takes 32 ms.

## Tests and tools

- App tests share `apps/desktop/tests/app.ts`. Start the app with its `start`. Never call `app.evaluate` before the first window has loaded: it can leave that window blank. `capture(page, name)` puts pictures in `dist/screens`, and `layouts.spec.ts` draws every layout, cover and theme there.
- The editor tests run in `tests/editor/harness.html`, which is never shipped. `desk.ts` opens a real book file in it.
- App tests run one at a time. They share one screen, and a window opened by another test takes the focus and ends a drag. `scripts/test-app.ts` fetches Electron before the first test, so the download does not use up its time.
- Electron needs `--no-sandbox` here. The flag belongs in tests only.
- better-sqlite3 has no Windows build for Electron 45, so `node:sqlite` is used. The safeStorage async functions are the ones to use, because the others go away in Electron 46.
- electron-builder's setup step needs Wine, so `makensis` is called directly.
- fontkit reads a data file from its own folder, so `scripts/bundle-app.ts` points `#binary-trie` to the copy with the data inside.

## Measured on the shared 4-core build machine

| What | Result |
| --- | --- |
| Most work lost over 50 kills of the app | 214 ms |
| Import 150 HEIC of 12 megapixels, 3 workers | 104 s, 760 MB at most. 500 would take about 6 minutes. |
| Import 150 JPG of 12 megapixels, 3 workers | 14 s, about 46 s for 500 |
| Import 12 HEIC of 48 megapixels | 41 s, 783 MB at most |
| Library with 5,000 photos | opens in 0.5 to 0.8 s, 95% of frames under 17 ms, search under 120 ms |
| Dragging one of 16 photos | 59 to 60 frames a second. With the machine busy, 7 of 619 frames were slower than 30 a second, so the test allows 2%, looser than the target. |
| Print 40 full-photo pages | 40 s, 712 MB, 213 MB file |
| Print 440 full-photo pages, machine busy | 448 s, 889 MB, 2.34 GB file |

Proposed target for 500 HEIC photos: 8 minutes. The plan is not changed; the owner decides.
