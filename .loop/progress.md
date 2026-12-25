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

The app runs on Windows only in the GitHub Windows job. No real PC has been used.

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
- M1 (T-01, T-02): the workspace with `packages/core` and `apps/desktop`, the commands above, an app window that opens to an empty Home, and a Windows setup file and zip with checksums. The Windows job installs, opens, upgrades and uninstalls it.
- `npm run check` also fails on private details in files, in git history and in commit addresses. It needs a full clone. The build stops at a part with a license that does not fit.
- The page has no network access. Requests are cancelled in `closeOff`, and WebRTC, which skips that, is blocked by the `Connection-Allowlist` header in `serve`. The addresses in that header are left open on purpose, because a narrower list replaces the page with an error page when a link is refused.

## Home, windows, settings and library (M3 and M7)

- Home and each book have their own window. `window.books.create` or `open` gives a session, `window.books.show(sessionId)` opens its window or brings it forward, and `window.books.showHome()` shows Home. `main/windows.ts` holds them all. The page works out which one it is from `window.books.current()`.
- Home, New book and Settings are the hash addresses `#home`, `#new-book` and `#settings`. Settings is a link, because an accepted test fixes the buttons on Home.
- `BookWindow` makes the editor and shows the bars for importing, saving and damage. `editor/Editor.tsx` takes only `editor`. Inside it, `useBook()` gives `sessionId`, `readOnly`, `importer` and `sources`. Both `Editor.tsx` and `setup/NewBook.tsx` are small on purpose and will be replaced. `NewBook` takes `onBack` and `onCreate(choices)`.
- `<Library editor onShowPage>` goes in the left panel. A drop on a page reads `draggedPhotos(event)` for library photos, and otherwise `await importer.drop(event.dataTransfer.files)`, which gives the IDs to place, including photos the book already had. Call `stopPropagation`, or the window adds the files again.
- The summary of an import can reach the page before the last photo records do. `useImport` waits for `sentIds` before it gives IDs out. Keep that.
- The library draws only the rows in view (`useRows`). Do not subscribe `PhotoGrid` to anything that changes while scrolling.
- Settings are read with `useSettings()` and changed with `changeSettings()`. Folders and the color profile change only through a dialog in the main process. Guides, snapping, the arrow-key step, enhancing and the print profile (`print-profile.icc` in the data folder) are stored for the tasks that use them.
- `main/addresses.ts` is the list of addresses that may be reached. `fetch` in the main process goes through it too.
- `Log.write(what, error)` keeps the error's name, code and places in the code, never its message.
- Every request to the main process goes through `handle(channel, guards, work)` in `main/requests.ts`.
- `Photo` has five new optional fields: `addedAt`, `camera`, `tags`, `fromRawPreview` and `sourceFile`.
- App tests share `apps/desktop/tests/app.ts`. Start the app with its `start`, and do not call `app.evaluate` before the first window has loaded: it can interrupt Node while it loads and leave that window blank. `books.spec.ts` and `home.spec.ts` start the app their own way. `capture(page, name)` puts the pictures in `dist/screens`.

Measured with 5,000 photos on the shared 4-core build machine, three runs: opened in 0.5 to 0.8 seconds, 95% of frames under 17 ms, search in 64 to 119 ms.

Still open: AI and Google Photos in Settings, the sample book, the question about a running export when closing, adding from Google Photos, and buttons for compact and complete copy inside a book. Not run on Windows.

## M9 and M10: new book, canvas, photo frames, arranging

- `Editor` needs only the object from `createEditor`. Optional: `sessionId` (photos are read and copied through it), `settings`, `library` (a function that is given `place(photoIds)`), `tabs`, `actions` for the top bar, `onHome`. Photo drops use the type `application/x-photobook-photos` with a JSON list of photo ids.
- `NewBook` calls `onCreated(opened, start)` with `photos`, `theme` or `blank`. Printer profiles made by a person are in the page's local storage under `printer-profiles`. The book holds its own copy.
- Everything on the canvas is measured in spread coordinates: points, with the fold at 0, so the left page has negative x. `packages/core/src/spread.ts` turns them into page coordinates. `changeOnSpread` moves an object to the page that holds its center, along with its group and caption.
- A gesture returns a `Preview` with commands for every pointer move. The canvas draws the book with those commands applied and commits them once, when the pointer is released. That is one undo step.
- `describePage` draws objects that reach over the fold on both pages, so the screen and the PDF agree. `placePhoto`, `pageSheet` and the matrix functions moved from render to core. Render still exports them.
- New in the book: `Book.guides?` (guides on all pages, lock, layout grid) and `Page.guides?`. Old books open without them.
- `window.editing` pastes, copies photos between two open books and opens the printer's instructions.
- `apps/desktop/src/renderer/editor/ui/` holds copies of the shared controls. At the merge, point the imports to `../ui/` and delete the folder. Keep `key={index}` in `Menu`: with the name as the key, a menu whose names change on a click stays open.
- App tests run the editor through `apps/desktop/tests/editor/harness.html`, built by the tests and never shipped. `desk.ts` opens a real book file in it.
- Guides stay within 0.5 px of the drawn page from 10 to 800%. Dragging one of 16 photos gave 59 to 60 frames a second. When other work kept the 4 cores busy, up to 7 of 619 frames were slower than 30 a second, so the test allows 2%, which is looser than the target. A quiet machine and Windows have not been measured.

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

## Layouts, themes, covers, sorting and drafting (T-25, T-26, T-27, T-31, T-34)

`packages/layouts` is pure code. Everything that changes a book returns commands, and one `applyCommands` call makes one undo step.

- Layouts: `layouts`, `layoutsFor`, `applyLayout` (gives `commands` and the photos left over as `extra`), `respace`, `mirrorPage`, `shufflePhotos`, `shrinkToFit`, `layoutFromPage`, `writeLayoutFile`, `readLayoutFile`.
- Themes: `themes`, `applyTheme`, `recolorTheme`, `themeFromBook`, `writeThemeFile`, `readThemeFile`, `contrast`, `hardToRead`.
- Cover: `coverGeometry`, `coverSheet` (a sheet for `describePage`), `estimateSpine`, `spineText`, `changeSpec`, `paintPanel`. Pass commands that change the page count through `withCover`, so the cover follows the new spine.
- Sorting: `analysePhotos` in `@photobook/photos` measures in the worker. `blurryPhotos`, `photoStacks`, `scorePhotos` and `similarPhotos` read the result.
- Drafting: `planDraft` for the numbers before drafting, `draftBook`, `redoSpread`, `autoflow`. The caller keeps the choices and seed.
- A photo across a spread is two frames on facing pages with one `groupId`.
- The core has four additions: `Page.spacing`, `Theme.margin`, `Theme.styles` and the field `bookSubtitle`. All but the field name are optional.
- Spine, board, flap, hinge and wrap sizes are estimates when the printer profile has no value.
- Blur limits follow the usual sharpness of photos with the same pixel size, because `Photo` does not record the camera.
- Blur does not look at faces first, because `analysis.faces` stays empty until T-32.
- `apps/desktop/tests/layouts.spec.ts` draws every layout, cover and theme into `dist/screens`.
- Not done: keeping custom layouts in the book file (LAY-6), drawing cover guides (COV-2), the cover preview (COV-9), endpapers (COV-10), low system priority for the analysis, and any run on Windows.
