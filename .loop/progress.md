# Progress

The plan is `docs/plan/`. The tasks are in `docs/plan/12-build-tasks.md`. Milestones are in `.loop/done.json`.

## Commands

Created by T-01 and required to exist after it:

- `npm run check`: types, lint, format, unused code
- `npm test`: every test, including the app tests under a virtual screen on Linux
- `npm run build`: the app, unpacked
- `npm run dist`: the Windows setup file

## Versions tried before the build

Electron 45.8.2, TypeScript 7.1.2, React 19.3.1, Konva 10.14 with react-konva 19.3.2, Vite 8.4.6, zustand 5.1.1, sharp 0.35.6, libheif-js 1.23.7, PDFKit 0.21.0, fontkit 3.1.1, exifr 7.1.3, @vladmandic/face-api 1.7.15, @anthropic-ai/sdk 1.25.0, Vitest 5.1.2, Playwright 1.66.1.

## What the trials found

- `node:sqlite` built into Electron works. better-sqlite3 has no Windows build for Electron 45, so it is not used.
- sharp cannot read HEIC from phones. libheif-js can, in about 0.2 seconds for a small sample.
- The Windows sharp package can be fetched on Linux with `npm i --os=win32 --cpu=x64`.
- electron-builder can make the unpacked Windows app on Linux, but its setup file step needs Wine and fails here. Calling `makensis` directly works (Ubuntu package `nsis`).
- Electron runs here with `xvfb-run` and `--no-sandbox`. The flag belongs in tests only.
- PDFKit writes CMYK images, embedded fonts and the PDF/X-3 entries. A full 10 by 8 inch photo page takes about 3 seconds to convert.
- The safeStorage async functions are used, because the older ones are going away in Electron 46.

Nothing has run on Windows yet. The GitHub Windows job is where that happens.

## Finished items

T-03, T-04 and T-05 are built in M2 and wait for their audit. The kill test in the real app lost 214 ms at worst over 50 kills. It has not run on Windows yet.
### M4, built and waiting for its audit: T-08 text engine, T-09 page description

- `packages/text` breaks lines and places glyphs. `packages/render` turns a page into one flat list of drawing instructions. The canvas, the PDF and the Illustrator script draw that list and never break a line or work out a crop themselves.
- A place in text is a paragraph and an offset. The offset counts characters of the stored runs, before capitals, and a field counts as one.
- Lines that do not fit stay in `lines` with `fits: false`, and `overflow` says how much is missing. `lineSpacing` times the text size is the full line height. Space before is ignored at the top of a column.
- An angle or a flip in `Crop` applies to what is seen: quarter turns, then flips, then the free angle. `placePhoto` keeps the crop point where the frame stays covered, and returns the point it used.
- A line object runs along the middle of its box, from left to right.
- Items with `editorOnly` are never exported. `printedItems` leaves them out.
- The cover needs a `Sheet` with its trim and bleed, passed as the last argument of `describePage`.
- Photo fields fill in only for the text box that a frame names in `captionId`.
- `applyLook` covers the filters and four sliders, on screen and in print. It ignores `enhance`, which T-33 adds there.
- `pagesPdf` is a plain RGB proof with transparency. T-10 extends it to PDF/X-3, using `shadowPicture` to flatten shadows.
- Fonts are in `packages/text/fonts` and are copied to `renderer/fonts` in the app. The page window fetches them from `/fonts/`, which needed `connect-src 'self'` and fetch on the `app:` scheme.
- `apps/desktop/tests/drawing.spec.ts` compares the canvas with the PDF inside the app. pdf.js draws the PDF from its embedded glyph outlines, so the result does not depend on the system's text smoothing.

## Shared shapes

`packages/core/src/book.ts` holds the shapes every part builds against. It was written first so that several milestones can be built at once.

- Measurements are points from the top left of the trimmed page. A spread's right page has its own origin.
- `Book.pages` holds inside pages in order: index 0 is page 1, a right-hand page. Side comes from the order and is never stored on its own.
- `Book.cover` is one flat sheet, `kind: 'cover'`. Objects on it are measured from the top left of the trimmed sheet.
- An object is drawn in list order, first at the back. `angle` is in degrees, clockwise, about the center of the box.
- `Crop.x` and `Crop.y` are the photo point shown at the frame center, from 0 to 1 of the upright photo. `zoom` 1 just covers the frame, up to 4. `quarterTurns` comes before the free `angle`.
- RGB channels are 0 to 255. CMYK channels are 0 to 100. Fades, opacities and look strengths are 0 to 1, and brightness, contrast, warmth and saturation run from -1 to 1 with 0 unchanged.
- `cornerRadius` is a percentage, 0 to 50, of the shorter side.
- `lineSpacing` is a multiple of the text size. `letterSpacing` is in thousandths of the text size.
- Pixels never travel with a `Book`. They are read by photo ID or fingerprint.
- Dates are ISO strings. `takenAt` has no time zone unless the photo states one.

## Editing a book (packages/core)

- A `Book` is never changed in place. `applyCommands(book, commands)` returns a new one or throws with a reason, and nothing is half applied. It also enforces page limits, value ranges and references.
- `Command` has 16 types: `changeBook` (title, author, spec, theme, albums, chapters, notes, page numbers, each replaced whole), `addPages`, `deletePages`, `movePages`, `swapPages`, `changePage`, `addObjects`, `changeObjects`, `deleteObjects`, `reorderObjects`, `groupObjects`, `putStories`, `putStyles`, `deleteStyle`, `putPhotos`, `deletePhotos`. In both moves, `to` is the place in the list after the moved items are taken out. The cover's page ID works wherever a page ID does, except to add, delete, move or swap.
- Commands given together are one undo step and are checked only at the end, so a draft may delete every page and add new ones, and a text box can move between pages without losing its story.
- Deleting mends the rest: a story whose last box went is deleted, a lost caption is unlinked, notes on a deleted page go, and a chapter moves to the next page left, or goes if another chapter starts there.
- `createEditor(book, save)` is what a screen uses. It holds the history and saves within 200 ms. `state()` and `subscribe()` fit `useSyncExternalStore`. `edit(commands, { name, merge })`, `undo`, `redo` and `jump(to)` return false while editing is paused after a failed save. `state().failure` says why; `retry()` tries again, and `retry((change) => window.books.saveElsewhere(id, change))` saves somewhere else.
- One drag shares one `merge.key`, new for each drag. Typing uses the story ID as the key with `pause: 1000`. Undo ends a merge.
- Results that arrive on their own, such as photo analysis or an import, go through `changePhotosQuietly`. They are saved but are not undo steps, and undo leaves them alone.
- A new field or kind in `book.ts` must also be added in `valid.ts`. Otherwise every edit that uses it is refused at once.
- `changedAt` is set by the main process when it saves. The page's copy stays as it was when opened.
- `createBook` gives eight text styles with fixed IDs: title, subtitle, chapter, heading, body, caption, quote, page-number. Everything else has a random ID from `newId()`.

## Book files (apps/desktop/src/main/books)

- The page uses `window.books` (typed in `src/shared/books.ts`). It is separate from `window.photobook` because an accepted test fixes that one's keys. It never sends a path; the main process asks with a file dialog.
- The main process opens a book with `library.open(path, webContents)`. `library.session(sessionId)` gives a `BookSession`. A new window needs `library.watch(window)`, so its last change is saved before it closes. The editor screen must call `window.books.onClosing(() => editor.flush())`.
- `alreadyOpen` names the session to bring forward. `viewing` is `inUse` or `cannotWrite`: offer `saveElsewhere` with `difference(book, book)`, after which the same session can be edited.
- The page never sees file bytes. Pictures are `app://photobook/photos/<sessionId>/<fingerprint>/thumbnail` or `/preview`, and only JPEG, PNG and WebP are served.
- Tables have the names in segment 10, each row holding JSON with a checksum. Album photos are inside `albums`. The tables `layouts`, `accepted_warnings` and `orders` are left to the milestones that use them. Pixels are in `photo_data` in parts of 1 MB.
- The format number is one more than the length of `upgrades.ts`. After the first release, any change to the stored shape needs an upgrade step there.
- While a book is open there is a `.pbook-lock` file beside it. If one is left behind, the app closed unexpectedly, and `crashedAt` has the time to show.
- Backups are gzip files ending `.backup` in `Backups` inside the app's data folder, never `.pbook`, because uninstall keeps those.

## Photo storage, for import

- The fingerprint is the SHA-256 of the original file in lowercase hex. `put` refuses an original that does not match.
- `session.photos.put(fingerprint, { thumbnail, preview, original })`: any of the three, in one step. Store the bytes first, then add the record with `putPhotos` or `changePhotosQuietly`.
- `session.photos.read(fingerprint, kind)` gives the bytes, or nothing if they are missing or damaged. `parts(fingerprint, kind)` gives them 1 MB at a time. `has` and `keys` look without reading.
- For BOOK-3, after a photo from a file is placed, call `session.storeOriginal(photoId)`. It reads the source path, checks the fingerprint and copies it in, or returns false. `session.originalsMissing()` lists photos that still need it, including every Google or phone photo without an original (BOOK-4).
- `put` runs in the main process and takes about 5 ms for a 0.3 MB original with its preview and thumbnail here. A very large file holds the main process for longer.
- An original that is no longer placed is deleted after 30 days only if its source file is still there with the same fingerprint. Network paths are never touched on their own, so those originals stay.
- After `window.books.compact`, start a new editor, because undo could ask for photos that are gone.
## Photos (M6)

`packages/photos` has three entries. The main process uses `@photobook/photos`. Only workers use `@photobook/photos/picture`, because it loads the image engine. `packages/photos/src/worker.ts` is bundled to `dist/app/photos/worker.js`.

- `importPhotos(paths, options)` takes files and folders and hands each finished photo to `options.add`, one call per photo. It waits for `add` before that worker goes on, and a failure there stops the import and is thrown. `options.has(fingerprint)` says what the book already holds. The fingerprint is the SHA-256 of the file, in hex.
- From the main process, `worker` is `join(import.meta.dirname, '../photos/worker.js')`.
- The result lists every file as added, duplicate, skipped with a reason, or cancelled. Words for the screen belong in the app.
- `fromRawPreview` and `tooSmallToPrint` come beside the `Photo` record, which has no field for them. `tooSmallToPrint` can be worked out from the size. `fromRawPreview` has to be stored if the label should last.
- `openPicture(bytes)` gives an upright full-size sharp picture that still has its color profile, for export.
- Previews are JPG, or WebP when the photo has see-through parts.
- sharp ignores `withIccProfile` on 16-bit input, and `withMetadata` after `withIccProfile` replaces the profile. Go through 8 bits and call `withMetadata` first.
- `npm run check` and `npm run build` on Linux fetch the Windows sharp package into `node_modules/.cache/windows-parts`, checked against the lock file.
- `packages/photos/tests/make-heic-samples.ts` draws the 12 HEIC samples and needs `heif-enc`.

Measured on the shared 4-core build machine while other work was running:

| What | Result |
| --- | --- |
| Decode one 12-megapixel HEIC, real iPhone 7 photo | 1.0 to 1.7 seconds |
| Decode one 12-megapixel HEIC, made with heif-enc | 0.8 to 1.3 seconds |
| Decode one 48-megapixel HEIC, made with heif-enc | 2.2 to 2.9 seconds |
| Import 150 HEIC of 12 megapixels, 3 workers | 104 seconds, 760 MB at most |
| Import 150 JPG of 12 megapixels, 3 workers | 14 seconds, so about 46 seconds for 500 |
| Import 12 HEIC of 48 megapixels | 41 seconds, 783 MB at most |

Proposed target for 500 HEIC photos of 12 megapixels: 8 minutes. The measured pace gives about 6 minutes. The plan is not changed; the owner decides.

Not tested: a real camera raw file, a real OneDrive file, anything on Windows. Raw files are tested with made-up ones.

Still open for T-13 until the book file is joined: the file and folder windows and dropping (IMP-1), dropping onto a page (IMP-2), and showing thumbnails and the summary (IMP-3, IMP-6).

## Export (M5), built and waiting for its audit: T-10 print PDF, T-11 Illustrator package

The main process uses `@photobook/export`. Only the worker loads the rest. `packages/export/src/worker.ts` is bundled to `dist/app/export/worker.js`, with the color profiles and the Illustrator script beside it in `assets`.

- `exportPrint(request)` writes `cover.pdf` and the pages file or files. `exportForIllustrator({ ...request, embedPhotos })` writes the package folder with those PDFs in it. Both work in a temporary folder inside `request.folder`, move the finished files at the end, and add " (2)" to a name that is taken.
- `request` is `{ book, folder, parts, readPhoto, profile, signal, onProgress }`. From the main process, `parts` is `{ worker: join(import.meta.dirname, '../export/worker.js'), assets: '../export/assets', fonts: '../renderer/fonts' }`, both folders also joined to `import.meta.dirname`.
- `readPhoto(fingerprint, 'original' | 'preview')` can be `session.photos.read`. Both kinds are needed, because the finished PDF is compared with the previews.
- `profile` is `{ bytes, name }` for an ICC file the user picked. It has to be a version 2 CMYK printer profile, or the result is `failed` with `profile`.
- The result is `done` with `paths`, `files` (quality and lowest density of each) and `coverLeftOut`, or `cancelled`, or `failed` with `missingPhoto`, `tooLarge`, `inspection`, `profile`, `full`, `cannotWrite` or `broken`. Words for the screen belong in the app.
- Faded photos, shadows and photos with see-through parts become one opaque 300 DPI picture of everything beneath them. Text above stays text.
- After writing, the PDF is read back with its own reader, drawn small and compared with the page description. A missing line, photo or color stops the export.
- `coverSheet(book)` and `printedPageSheet(book, page)` in `packages/render` give the sizes with bleed. `openPicture(bytes, true)` in `packages/photos` keeps the photo's own color profile unconverted, for one-step conversion to print colors.
- The Illustrator script is `packages/export/assets/illustrator.js`, written in ES3. The data line is plain ASCII. The tests parse it as ES3 and run it in a stand-in of the scripting objects.
- fontkit reads a data file from its own folder in Node, so `scripts/bundle-app.ts` points `#binary-trie` to the copy with the data inside.

Measured on the shared 4-core build machine, 12-megapixel photos filling 10 by 8 inch pages with bleed:

| What | Time | Most memory | File |
| --- | --- | --- | --- |
| 40 full-photo pages | 40 s, 26 s of it writing | 712 MB, 348 MB of it the test program | 213 MB |
| 440 full-photo pages, other work running | 448 s | 889 MB, 339 MB of it the test program | 2.34 GB |
| 8 pages with a faded photo over the whole page | 21 s | 736 MB | not noted |

Not tested: real Illustrator, Windows, a certified PDF/X preflight. Not built: the export window and its channel to the page (T-36), `order-notes.txt`, exporting a range of pages.

## Check, preview and export screens (M17), built and waiting for its audit: T-29, T-35, T-36, T-37

The screens are self-contained in `apps/desktop/src/renderer/check`, `preview` and `export`, and are not yet opened from the editor.

- `useCheck(book, sessionId, isFull)` gives `{ warnings, failed, busy }`. `CheckPanel` takes that with `onShow(warning)`, `onFix(fix)`, `onAccept(warning)`, `onHelp('findPhotos' | 'enterSize')` and `onClose`. A fix is `editor.edit(fix.commands)`; accepting is `editor.edit([acceptWarning(book, warning)])`.
- `ExportWindow` takes `book`, `sessionId`, `check` (from `useCheck`), `beforeExport` (`editor.flush`), `onShowCheck`, `onNext(files)` and `onClose`. `beforeExport` matters: the main process exports the saved book.
- `SendToPrinter` takes `book`, `sessionId`, `files`, `onOrders(orders)`, `onExport` and `onClose`. `PrintAtHome` takes `book`, `sessionId`, `beforeExport` and `onClose`. `Preview` takes `book`, `sessionId`, `startPageId` and `onClose`.
- The page calls `window.exporting` (`src/shared/exports.ts`). `answerExports(library, ownProfile)` answers it; `ownProfile` returns the chosen color profile or null.
- `Book` has three new optional fields: `acceptedWarnings`, `orders` and `aiTexts`. They are kept in the `meta` table instead of tables of their own.
- A print export is refused by the window while a warning has `blocks: 'print'`. One with `blocks: 'cover'` leaves the cover out.
- At the merge: delete `check/ui` and import from `../ui/`; take the Home branch's `requests.ts`; replace `packages/render/src/cover.ts` with the layout branch's `coverGeometry`; pass `ownProfile`.
- `aiTexts` has to be filled by the AI caption work, or CHK-16 cannot tell an unedited AI caption.

The app tests open these screens through `apps/desktop/screens/harness.tsx`.

Not tested: Windows, the real Windows print window and a real printer (the tests replace `webContents.print`), real Illustrator. Not built: the fixed-page EPUB (group 2).
