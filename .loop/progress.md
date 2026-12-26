# Progress

The plan is `docs/plan/`. The tasks are in `docs/plan/12-build-tasks.md`, the milestones in `.loop/done.json`, open questions in `.loop/questions.md`.

## State

All of this is joined into one app:

| Milestone | Tasks | State |
| --- | --- | --- |
| M1 | T-01, T-02 | shipped |
| M2 book files, M4 text and page drawing, M6 photo reader | T-03 to T-05, T-08, T-09, T-12, T-13 | audited, fixes joined |
| M3 windows and settings, M5 print, M7 library | T-06, T-07, T-10, T-11, T-14, T-15 | built, waiting for audit |
| M9 and M10 new book, editor, frames, arranging | T-18 to T-21 | built, waiting for audit |
| M17 check, preview, export, printing | T-29, T-35, T-36, T-37 | built, waiting for audit |
| M18, M19 AI key and writing help | see `packages/ai` | built, waiting for audit |
| M11 and side panel | T-22, T-23, T-28 | built, waiting for audit |
| M8 Google download and Google Photos | T-16, T-17 | built, waiting for audit |
| M15 faces, smart crop, Enhance | T-32, T-33 | built, waiting for audit |
| M12 to M15 pages, layouts, themes, cover, sorting, drafting | T-24 to T-27, T-30, T-31, T-34 | built, waiting for audit |
| Linked text, Word import, trade books | T-50 to T-52 | built, waiting for audit |
| Magazines, notebooks, wall art, EPUB, PDF check, barcodes | T-53 to T-58 | built, waiting for audit |
| M20, M21 messages, accessibility, sample book, help, large books | T-42, T-43, T-45, T-46 | built, waiting for audit |
| M22 phone import, local AI model | T-49, T-59 | built, waiting for audit |
| M26 new editor, photos on each page, best photos with Claude Haiku, shorter Google setup | T-60 to T-63 | audited, fixes joined |

A person can draft a book from photos or start blank, change layouts, themes, backgrounds and the cover, type on pages and the cover, get writing help, check, preview and export it, close it and find everything again. `apps/desktop/tests/journey.spec.ts` does both ways in, and reads the PDF files. `book-tools.spec.ts` covers the File menu and closing during an export.

Not built:

- Spell check (TXT-8), font collections and variable fonts from Windows, country flag emoji.

Never run: the real Google, a real Windows PC and its encryption, the Windows print window and a real printer, a real AI key or reply, Illustrator, a certified PDF/X preflight, a real camera raw file, a real OneDrive file. Windows runs only in the GitHub job, started by hand from the `ci` workflow. The Linux job stays on Ubuntu 24.04: on 26.04 the photo analysis process crashes (exit 139). The cause is not known. The same test passes on 24.04 and on Windows.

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
| `packages/ai` | AI tasks, prompts, reply checks, costs, limits, and the commands that accept a suggestion |
| `packages/layouts` | Layouts, themes, covers, drafting. Pure code that returns commands. |
| `apps/desktop/src/main` | Windows, book files, settings, network rules |
| `apps/desktop/src/renderer` | `ui` shared controls, `setup` new book, `book` the book window, `editor`, `library`, `check`, `preview`, `export`, `ai`, `settings` |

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

- `coverGeometry(book)` gives the sheet, the panels, their safe areas, the hinge, the barcode and `measurements`: `entered`, `estimate`, `outOfDate` or `impossible`. `coverSheet(book)` is its sheet, for the last argument of `describePage`. `printedCoverSheet(book)` is for export: nothing without an entered cover size or when it is out of date, and it throws when the sizes cannot be right. `isCoverReady(book)` says whether a cover can be printed at all.
- `profileFor` in core empties the numbers entered for another size or cover type. `PrinterProfile.measuredFor` says what a saved profile was measured for.
- An entered cover size always keeps its exact total. Without a spine width, the estimate is used for the spine and the panels take the rest.
- Board, flap, hinge and wrap sizes are estimates when the profile has no value.

## Drawing (packages/text, packages/render)

- `describePage(book, page, fonts, sheet?)` makes the list that the canvas, the PDF and the Illustrator script draw. None of them breaks a line or works out a crop.
- Items with `editorOnly` are never exported. `printedItems` leaves them out.
- An object that reaches over the fold is drawn on both pages. One that reaches no further than the inside bleed is not, so a layout's spread photo, which is two frames on facing pages with one `groupId`, is never drawn twice.
- A place in text is a paragraph and an offset. The offset counts characters of the stored runs, before capitals, and a field counts as one. Lines that do not fit stay in `lines` with `fits: false`, and `overflow` says how much is missing.
- Photo fields fill in only for the text box that a frame names in `captionId`.
- `applyLook` covers filters and four sliders and `enhance`. It needs the width of the picture, because Enhance also sharpens.

## Book files (apps/desktop/src/main/books)

- The page uses `window.books`, typed in `src/shared/books.ts`. It never sends a path, because the main process asks with a dialog. It is separate from `window.photobook`, whose keys an accepted test fixes.
- `library.session(sessionId)` gives a `BookSession`, and `library.own(sender, sessionId)` one that this window may use. `alreadyOpen` names the session to bring forward. `viewing` is `inUse` or `cannotWrite`.
- Pictures are `app://photobook/photos/<sessionId>/<fingerprint>/thumbnail` or `/preview`.
- Each row holds JSON with a checksum. `acceptedWarnings`, `orders` and `aiTexts` are rows in `meta`. The table `layouts` waits for the milestone that uses it. The format number is one more than the length of `upgrades.ts`. After the first release, a change to the stored shape needs a step there.
- `BookFile.open` refuses a file whose tables, indexes, triggers and views are not exactly those in `schema`. Only spacing may differ. A milestone that adds a table changes `schema` and needs an upgrade step that makes the table in older books. The `meta` table must never change, because an older app reads the needed version from it.
- An open book has a `.pbook-lock` file beside it. If one is left behind, `crashedAt` has the time.
- Backups end in `.backup` and are in `Backups` in the app's data folder. They are ordered by `changedAt`, which only ever grows, never by the clock. A packed backup may hold up to 64 MB of text.
- After opening, `session.checking` reads every needed original once in the background. A damaged one then counts as missing in `originalsMissing()` and `has`, and `put` or `storeOriginal` replaces it.
- The fingerprint is the SHA-256 of the original file, in lowercase hex. `session.photos` has `put`, `read(fingerprint, kind)`, `parts`, `has` and `keys` for `thumbnail`, `preview` and `original`. Store bytes first, then the record.
- Saving stores the original of every placed photo. `originalsMissing()` lists what could not be found. An original that is no longer placed goes after 30 days, only if its source file is still there.
- Work that takes time on an open book goes through `library.using(id, work)`. A window that closes meanwhile lets go of the book, and it is closed when the work ends. A person who opens it meanwhile takes it over.
- Photo paths enter a book only through the main process. An import, a relink and a paste call `session.allowPaths`, and `withoutStrangePaths` empties any other path in a change from a page.
- `main/places.ts` keeps the network folders this person has added or chosen photos from, in `network-places.json` in the data folder. The one rule is `sourcePathOf(photo, session.knowsPlace)` in `main/books/copy.ts`, which `readSource`, opening, saving, copies, sources and exports all use: any other network or device path in a book is never contacted and is listed as `unchecked`.
- After `window.books.compact`, `BookWindow` starts a new editor, because undo could ask for photos that are gone.

## Photos (packages/photos)

- The main process uses `@photobook/photos`. Only workers use `@photobook/photos/picture`, because it loads the image engine. The worker is `dist/app/photos/worker.js`.
- `importPhotos(paths, options)` calls `options.add` once per photo and waits for it. The result lists every file as added, duplicate, skipped with a reason, or cancelled.
- The caller reserves memory before a worker reads a file. When the file and its decoded picture need more, the worker answers `needs`, and the file is read again once there is room. Anything that would not fit alone is skipped as `too-large`: files over 512 MB, HEIC files over 256 MB, and HEIC pictures over about 76 megapixels.
- Every worker step has the time limit. It is ten times longer for a file that is still in the cloud.
- A real link inside a chosen folder is skipped with the reason `link`. A cloud file that Windows reports as a link is imported.
- `openPicture(bytes)` gives an upright full-size picture with its color profile, and `openPicture(bytes, true)` leaves that profile unconverted.
- `analysePhotos` measures in the worker. A photo is analysed when `isAnalysed` is false, which includes one analysed before `tones` existed.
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
- `Editor` takes `editor`, `sessionId`, `settings`, `renderLibrary(tools)` and `onFiles(files)`, and optionally `readOnly`, `renderTabs(tools)` for more tabs in the left panel, `renderActions(tools)` for the top bar, `renderSide(tools)` for a panel that covers the right panel, `status` for the status bar, `tabsKey` and `onHome`. `tools` is `{ pageIds, place, showPage, enterSize }`. The layout, theme, background and style tabs are in `Editor` itself; `BookWindow` adds the writing help through `renderTabs`.
- Messages at the bottom go through `Message` in `ui/Messages.tsx`, never a bare `Banner`. Only the newest shows. A good message with nothing to choose leaves after 6 seconds, unless the pointer or the focus is on it, and lies over the status bar so the page does not move.
- `Preview.madeOn` holds the pages a drag began on. `previewOn` and `usePreview` drop it when those pages have changed.
- New printer measurements go through `changeSpec`, so the cover follows its new spine.
- `BookTools` holds the Preview (F5), Check, File menu and Export (Ctrl+E) buttons and every window they open. The editor's own keys stay quiet while a dialog or a menu is open.
- `settings` drives units, guides, the three kinds of snapping and the arrow step. Ctrl+; turns the guides over for this window only.
- `NewBook` takes `units`, `onBack` and `onCreated(opened, start)`.
- `<Library editor onPlace onShowPage>` is the Photos tab. `library/dragging.ts` is the only code that knows how photos travel in a drag. A file drop on the canvas places what `importer.drop(files)` returns, which includes photos the book already had, and stops there so the window does not add the files again.
- An import's summary can reach the page before its last photo records. `useImport` waits for `sentIds` before it gives IDs out. Keep that.
- The library draws only the rows in view (`useRows`). Do not subscribe `PhotoGrid` to anything that changes while scrolling.
- The canvas works in spread coordinates: points with the fold at 0, so the left page has negative x. Core `spread.ts` turns them into page coordinates, and `changeOnSpread` moves an object to the page that holds its center, with its group and caption. One that reached over the fold before and after stays on its page, so the order holds. `carryCaptions` adds linked captions to a move.
- CSS is shared by all screens, so a class name belongs to one file.
- A gesture returns a `Preview` with commands for every pointer move. The canvas draws the book with them applied and commits once, on release.
- The list for screen readers over the canvas selects on focus, and the editor's keys work from it.
- `Menu` keeps `key={index}`. With the name as the key, a menu whose names change on a click stays open.

## Check, preview and export screens

- `useCheck(book, sessionId, isFull)` gives `{ warnings, failed, busy }`. A fix is `editor.edit(fix.commands)`; accepting is `editor.edit([acceptWarning(book, warning)])`. It looks for missing originals again when a photo's path changes.
- Export stops while a warning has `blocks: 'print'`. A new book with estimated sizes is blocked until the printer's numbers are entered. `blocks: 'cover'` only leaves the cover out.
- The main process exports the saved book, so every export goes through `beforeExport`, which is `editor.flush`.
- `useRun` holds the window with `holdWindow` while files are made. `BookWindow` asks `isHeld()` before it lets the window close.
- `window.exporting` is typed in `src/shared/exports.ts`. `answerExports(library, ownProfile, fonts)` answers it, and `ownProfile` gives the color profile from Settings or null.
- `acceptCaptions` and `placeIntro` fill `aiTexts` with the text as it was suggested, under a photo or story ID. CHK-16 uses it to find an AI text that nobody changed. A suggestion that was typed over before accepting is not recorded.

## Google Photos (M8)

- Route A: `importPhotos` unpacks `.zip` files when it gets `unpackIn`, inside chosen folders too. `unpack.ts` lists a zip and checks its paths, sizes and growth before it writes anything, then streams each file and checks its CRC. Videos are never written to disk. `Unpacked` in the data folder is emptied at each start.
- `download.ts` knows Google's names: parts, side files with numbers or cut names, edited copies, year folders and `metadata.json` titles. Parts of one export are matched by the path after `Takeout`, so a side file may be in another part.
- An outcome has `album`, the summary has `albums`, and `useImport` joins them to albums of the same name as one undo step. Inside a download, exact duplicates are always dropped, whatever the setting says. Photos from any zip count as `google` and are stored whole.
- Route B is `main/google/`: `loopback.ts` (the only listener, one sign-in long), `sign-in.ts` (PKCE and tokens), `account.ts` (the only holder of the key and tokens), `picker.ts` (the documented requests), `adding.ts` (one run) and `requests.ts`. `main/sealed.ts` is the one encrypted file, used by the AI key too.
- The page sees the last 4 characters of the client ID, whether there is a secret, and whether it is signed in. Paste makes the main process read the clipboard, as text or as Google's downloaded JSON.
- `key-file.ts` reads the key file Google offers: 16 KB at most, only a lone `installed` part with an ID and a secret. A web client, a service account, a file without a secret and anything else each have their own words. Nothing about the file is kept, and the test starts by itself.
- The guide uses Google's Personal mode page, which makes the project and the client in one step (documentation read on 25 December 2026). Google shows the secret only then. An older file without a secret can't be used, because people report that Google's token address refuses a Desktop client without one.
- Photos are downloaded and added 24 at a time. After a problem the choice is kept for that window, and `google.add()` carries on with what is left. It is deleted at Google when done, cancelled or the window closes.
- The app cannot see that the browser was closed. The bar offers to open it again at once, and the run ends as `closedEarly` when Google's `timeoutIn` passes, or after 10 minutes on the sign-in page.
- Google gives the same error for an expired and a revoked sign-in. An access token refused before its time counts as `revoked`, otherwise `signInEnded`.
- `=d` keeps the photo's own date. `createTime` is written as a side file for photos without one. No screen groups photos by place yet. Until one does, the note that Google removes the place is in Settings and the guide.
- `tests/google/stand-in.ts` is the made-up Google for unit and app tests. Its replies follow the documentation read on 25 December 2026. Never run: the real Google, its real sign-in pages, and the wording of the console pages in the guide.

## AI with the person's own key

- Only the main process imports `@photobook/ai/claude`, which wraps the official library. `main/ai/` holds the key, choices, spending and finished captions, in the `AI` folder of the app's data.
- The page never gets the key. Paste key makes the main process read the clipboard. The page sees the last 4 characters.
- `AiTools` is the whole tab: the link to add a key, consent, costs and suggestions. Keep `pageIds` the same array between renders. The first of them gets the intro. `selection` is `{ storyId, from, to }` with `{ paragraph, offset }` ends, or null. `onEdit(commands, name)` is one `editor.edit`, so each accept is one undo.
- `onShowPhotos(ids)` fills the `suggested` prop of `Library`, which becomes a filter.
- The run lives outside the component, so changing tabs does not lose it, but edits typed into a suggestion are lost.
- `packages/ai/no-webhooks` stands in for `standardwebhooks`, whose dependency has a license that is not allowed.
- `packages/ai/src/models.ts` is the one price table, with the date shown on screen.
- App tests answer `https` inside the app with `protocol.handle`, and on Linux need `--password-store=basic`.
- Assumed: $5 a book until changed; the test button counts toward the month only; finished captions are reused for the same photo and wording; batches of 8, titles up to 12 photos, choosing the first 200 by date; accepting a caption fills its linked box when that is empty.
- The promise that the real cost stays within 20% of the estimate was checked with made-up usage only, so it needs one real run.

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
- `applyLayout` with `skipEmpty` leaves out the subtitle and author boxes when the book has none. Drafting and resizing use it.
- Drafting: `planDraft` for the numbers before drafting, then `draftBook`, `redoSpread`, `autoflow`. The caller keeps the choices and the seed.

## Auto-sort and best photos (T-61, T-62)

- In the code a sorted book is still a draft. `DraftChoices.perPage` holds the numbers. `page-sizes.ts` cuts the photos into pages, `fill.ts` picks a layout for each, `one-page.ts` changes one page (`changePhotoCount`, `tryAnother`).
- `choices.picked` limits the sort to those photos. `choices.after` sorts only the pages after that page.
- `pickPhotos` in `pick.ts` gives picked and left-out photos with a reason. `scorePhotos` weighs stars at 50, the AI score at 35 and the PC's measures at 15.
- `photo.aiScore` is `{ score, reason }`. The history puts paid scores back on every undo and redo, so they cost nothing twice.
- `renderer/ai/useSending.tsx` holds the agreement and the question above $1 for every AI request. `editor/design/scoring.ts` saves scores after each batch.

## Panels: draft, pages, layouts, themes, cover and size (T-24 to T-27, T-30, T-34)

- `Editor` hands every panel one `Desk` (`editor/design/desk.ts`): the book, the spread, the page last clicked, and `commit`, `open`, `tell` and `flush`. `commit` returns false and shows the reason when a command is refused, such as a page limit.
- Spread index -1 is the cover. `spreadAt`, `spreadIndexOf`, `coverSpread` and `sheetOf` in core work for pages and cover alike.
- Every small picture is a `Scene` (book, spread, part) drawn by `drawPage` through `editor/pages/draw.ts`, only when near the visible area. `looksSame` decides whether a picture has to be drawn again.
- New optional book fields: `Page.tray`, `Book.header`, `Book.layouts`, `Book.endpapers`, and the field name `contents`. Layout types moved from packages/layouts to core.
- Photos that do not fit a layout wait in `Page.tray`. `layOut` and `withTray` keep it right; use them instead of `applyLayout` for the person's own changes.
- No action may lose a typed word or a placed photo without listing it. `lostBetween(before, after)` in `packages/layouts/src/lost.ts` is that rule. `nothing-lost.test.ts` holds random runs of every layout, theme, cover, size and draft action to it, and checks that undo is exact. Add new actions there.
- `Page.flaps` keeps what a cover type without flaps hides or narrows. `Page.numberStyleId` keeps a locked page's number as it was. `contentsPage` lays out a contents page beside typed text. `withCover`, `changeSpec` and `resizeBook` shrink spine text or turn it off, and `commitCover` in `editor/design/desk.ts` tells the person when it was turned off.
- A layout or box that names a text style the book lacks uses Body. A page with a hidden number still shows its running header.
- Saved layouts and themes live in the window's local storage (`editor/design/saved.ts`). A saved layout is copied into `Book.layouts` when it is used.
- `books.copyWith(sessionId, change, name)` writes a changed copy beside the book. The name is for the file only, because the title is printed on the cover.
- `resizeBook` maps every edge between bleed, trim and folds. Pages that still match their layout are laid out again when the shape changes; others are scaled and listed.
- The last analysis message can arrive after the reply to `photos:analyse`, so the window ends its progress on whichever comes first.
- Measured: a strip of 200 pages scrolls at 17 ms a frame, 19 ms at the 95th percentile. Applying a layout in that book takes 32 ms.

## Text and the side panel (M11 and T-28)

- `packages/text` holds the pure work: `edit.ts` (change, style and measure a story), `caret.ts`, `paste.ts`, `tidy.ts`, `find.ts`, `emoji.ts`. A position is `{ paragraph, offset }`, where a field counts as 1.
- `renderer/editor/text/useTyping.ts` holds the caret, the selection and every edit while typing. `TypingLayer.tsx` draws the caret and selection over the page and holds the hidden input. The words themselves are always drawn by the page.
- `textSelection()` in `renderer/editor/text/selection.ts` gives `{ storyId, from, to }`, or null. `BookWindow` passes it to `AiTools` with `useTextSelection()`.
- A list of chapters (the field `contents`) fills itself in, so typing never starts in its box.
- `renderer/fonts.ts` is the one set of fonts in the page window: use `fonts` after `loadFonts`. The check worker gets the list of faces with each request. `main/installed-fonts.ts` reads the Windows font folders, and `main/exports.ts` passes them to the export. A face with `noEmbedding` stops a print in the check.
- Emoji are pictures from `packages/text/fonts/emoji/emoji.txt.gz`, made by `node scripts/write-emoji.ts`. The page layout reports them as the problem kind `emoji`, for the check.
- `shrinkToFit` and `growToFit` in `packages/layouts` answer the two buttons on text that is too long.
- Never run on a real Windows PC: its fonts, and typing with a Japanese or Chinese input method.

## Faces, smart crop and Enhance (T-32, T-33)

- Faces: `packages/photos/src/faces.ts` runs the tiny detector weights of @vladmandic/face-api 1.7.15 in the picture worker. Its sums are in `mixer.wat`. After changing that file, compile it with `wabt` into `assets/mixer.wasm`. `scripts/bundle-app.ts` copies the assets.
- Without the asset files, or when the detector fails, `faces` is empty and everything else works.
- Optional additions to the book: `analysis.detail`, `analysis.tones` and `photo.enhance`. Without `tones` a photo cannot be enhanced.
- `smartCrop` picks a new crop, `keepFaces` moves an existing one, `countLostFaces` counts cut faces. Placing, layouts, reflow, drafting and swaps use them. `frameCrop` and `backgroundCrop` in core `auto-crop.ts` give the first crop of a frame or a background, with both halves of a photo across the fold matching. Reset crop uses `cropOn`.
- When an analysis arrives, `recrop` renews every crop that still equals the automatic one from before it, so a crop changed by hand stays. Locked frames and pages stay too. It adds no undo step, and undo and redo apply it again to the older pages they bring back.
- Blur is measured on the faces when there are any, on the sharpest one of at least half the size of the largest. Otherwise it is measured on the whole photo.
- Sharpening changes a value by at most 10 of 255 and works on the pixels of each picture, so it is finer in print than on screen.
- Enhance: `describePage` adds the photo's `tones` to the look when `enhance` is over 0, so the page, the print PDF, pictures and Illustrator all get it from `applyLook`. `usualEnhance` is 0.7.
- Book check: a face is reported as cut when 10 to 90% of it is outside the frame.

| What | Result |
| --- | --- |
| Faces found in 48 generated scenes | 128 of 142, none false |
| Crops that cut no face, when all faces have room | 390 of 390 |
| The same, with frames too narrow for all faces | 390 of 456 (86%). Middle crops: 272 of 456 |
| Drafted books, 3 shapes, 12 seeds, 46 photos with faces, 3 runs | 4,964 of 4,968 placed photos cut no face |
| Whole analysis of one photo, machine busy | 141 ms in the middle, 65 to 80 ms of it for faces |
| Added files | 195 KB, 158 KB compressed |

## Sizes and kinds of book

- `SizeId` in core `book.ts` is one family: photo books, trade books, notebooks, `magazine` and `wall`. `setup.ts` lists them (`resizableSizes` are photo and trade books, `otherSizes` the rest) and holds the one spine and paper estimate.
- `limits.ts` is the one place for page counts. Use `pagesToAdd(book, wanted)` whenever pages are added, so a magazine gets whole steps, four unless its printer profile says otherwise. The commands still take pages in pairs, and the check says how many are missing.
- The size decides which optional parts a book has: `issue` and `insideCovers` for a magazine, `notebook`, `wall`. `bookProblem` refuses any other mix, so a book never changes kind and undo stays exact.
- `allPages` goes in reading order: cover, inside front, pages, inside back. Use it wherever something must reach every page.
- Printer measurements belong to a size, cover, page count and paper for every kind, through `profileFor` and `isMeasuredFor`.
- `core/tests/kinds.test.ts` saves, undoes and redoes every optional part. `nothing-lost.test.ts` runs random actions on all seven shapes, linked text included.

## Long text and trade books

- `packages/core/src/links.ts` lists the boxes of a story, `margins.ts` holds the fold margin and the text area.
- `packages/text/src/flow.ts` breaks a story into boxes. It keeps the measured paragraphs, so an edit only measures what changed. `packages/render/src/flow.ts` keeps the last flow of each story.
- `packages/layouts/src/flowing.ts` adds and removes pages, links and unlinks boxes, and turns headings into chapters. `apps/desktop/src/renderer/book/in-step.ts` runs it after every edit, in the same undo step.
- A title, subtitle, chapter or heading moves on when the lines after it would not fit in its box. This holds in linked boxes only.
- Text follows its pages only while at least one of its boxes is shown. A page with a note, a background, a lock or waiting photos is never removed.
- Copying one linked box copies the whole text, and a message says so.
- `packages/text/src/import/` reads Word, RTF and plain text in the sandboxed window. The main process only unpacks the file, with limits. A file dropped on the window opens the same dialog; photos dropped with it are added as usual. Wall art takes no text file.

## Other formats

- A planner's lines and dates are drawn from `notebook` at render time, so no page holds them.
- Magazine: 8.5 x 11 in, 24 to 240 pages in steps of 4, and a printer profile can set another step (public help pages of a book printer). Notebooks: 5 x 8, 6 x 9 and 8 x 10 in, 72 to 480 pages (same). Magazine spines, notebook boards and paper thickness are estimates.
- Wall art starts at a depth of 1.5 in with 0.5 in for the back, the usual sizes at canvas printers. `changeWall` moves frames that touch the edge. Mirrored edges are drawn when exporting, not in the editor.
- PDF inspection leaves out the last part-pixel of an area, because neighbouring mirrored areas meet inside it.
- Barcode: 0.33 mm modules, 22.85 mm bars, quiet zones of 11 and 7 modules (GS1).
- An EPUB is written page by page to disk and zipped from there, so memory hardly grows with the book.
- The EPUB checker needs Java and is used in tests only.

## Sample book, help, large books and accessibility (T-42, T-43, T-45, T-46)

- `apps/desktop/sample/sample.pbook` ships as `sample.pbook`. Home copies it into the books folder once and opens that copy. `write-sample-book.ts` makes it again after `npm run app` or a bundle; its arrangement differs a little each time, so look at the result.
- Help pages are in `renderer/help/pages.ts`. Names between asterisks are buttons, and `help.spec.ts` fails when one is not in the app. `shortcuts.spec.ts` presses every shortcut in `shortcuts.ts`.
- The tour opens with the first book that can be changed, waits when that book starts by drafting, and ends when its button leaves the page.
- `editor/pictures.ts` keeps at most 128 MB of page pictures, shows the thumbnail first and reads the neighboring pages ahead.
- `packages/export/src/inspect.ts` compares with the previews first and with the originals only when a page looks different. Photos are turned into inks before they are made smaller, in the same order as in the PDF.
- `tokens.css` maps the tokens to Windows colors in a contrast theme. Text on the accent needs `forced-color-adjust: none`.
- `accessibility.spec.ts` runs axe-core (MPL-2.0, tests only) on every screen, with no exceptions. For T-43, `book-tools`, `journey`, `keyboard` and `photos.spec.ts` changed: a button inside a list option is not allowed, so the use badge is plain text and the photo’s name says “Used 2 times”, and strip pages are labeled “2 and 3”, as they are named.
- `large-book.spec.ts` turns the pages of an analyzed book of 440 pages, and in a second test measures memory during the first analysis of 1,000 photos. Set `LARGE_BOOK` to a book file to measure that one instead.
- The analysis runs in two processes of its own, each started again after 50 photos. On Linux the system GLib that Electron loads clashes with the one inside sharp, and every picture leaks about 1 MB. Plain Node does not leak. Windows is not tried. Import and export still use worker threads, so on Linux they likely leak too.
- Warnings are matched by their kind and facts, not their words, so new wording keeps accepted warnings accepted. `formerText` does this for books saved before.
- For T-42, `exports.spec.ts` changed, because it fixed words the plan has differently: missing photos in the export window. `app.ts` and `check/desk.ts` changed because `capture` now takes every picture at 100% and 200%, light and dark. A picture at 200% in a run at 100% changes the pixel ratio only; `states`, `home`, `photos`, `settings`, `ai` and `windows.spec.ts` also start the app at 200%.

## Phone import and local model (T-49, T-59)

- `main/phone/server.ts` is the only file besides `google/loopback.ts` that may listen. It binds one private address, answers only its subnet, gives the first visitor of a code a cookie, and checks every photo by content. `requests.ts` beside it adds the photos as they arrive.
- `page.html` is the phone's page. `tokens.css` is put into it, so both follow the same colors.
- `phone.spec.ts` starts a second Electron as the phone. It pretends the PC has a home address, so it runs on any machine and opens nothing to the network.
- `packages/ai/src/ollama.ts` is the second provider. It asks `/api/show` before each question, so a model in Ollama's cloud never gets a photo. A run with it costs nothing and has no limit.
- Never tried: a real phone, whether iPhones hand over HEIC unchanged, the Windows Firewall question, and a real Ollama.

## Tests and tools

- `.loop/repros/M9-audit-1/stale-spine.spec.ts` cannot pass as written: it clicks the crop marks switch, which book printers no longer have. `new-book.spec.ts` covers the finding with another printer profile.
- App tests share `apps/desktop/tests/app.ts`. Start the app with its `start`. Never call `app.evaluate` before the first window has loaded: it can leave that window blank. `capture(page, name)` puts pictures in `dist/screens`, and `layouts.spec.ts` draws every layout, cover and theme there.
- The editor tests run in `tests/editor/harness.html`, and the check, preview and export tests in `tests/check/harness.html`. Neither is shipped. `desk.ts` opens a real book file in it.
- Vitest files with heavy tests set `testTimeout` to 60 seconds or more, because GitHub's Windows machines are up to five times slower. Speed targets take the best of several tries.
- App tests run one at a time, about 15 minutes in all. They share one screen, and a window opened by another test takes the focus and ends a drag. `scripts/test-app.ts` fetches Electron before the first test, so the download does not use up its time.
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
| Open 440 pages with 1,000 photos of 6 megapixels, machine busy | 2.0 to 3.0 s, first photo after 2.7 to 3.7 s |
| Turn a page in that book | 36 ms, at most 96. Before: 275 ms, at most 1,091. |
| Memory after turning all 440 pages | 1,056 MB for all parts of the app once its photos are analyzed |
| Memory during the first analysis of 1,000 photos of 1,600 pixels, turning all pages | at most 1,253 MB in use. It was 2,222 MB. Counting shared memory once for each process gives 1,792 MB. Target 1.5 GB. |
| Print that book, machine busy | 574 s, 644 MB. The plan has no time target. |
| Print 440 full-photo pages, machine busy | 448 s, 889 MB, 2.34 GB file |
| EPUB of 40 and of 120 pages of 24 megapixel photos, machine busy | 38 s and 126 s, 515 and 585 MB, files of 47 and 141 MB |

Proposed target for 500 HEIC photos: 8 minutes. The plan is not changed; the owner decides.
