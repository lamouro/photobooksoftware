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
