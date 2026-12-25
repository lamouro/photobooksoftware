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

None yet.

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

## Photos (M6)

`packages/photos` has three entries. The main process uses `@photobook/photos`. Only workers use `@photobook/photos/picture`, because it loads the image engine. `packages/photos/src/worker.ts` is bundled to `dist/app/photos/worker.js`.

- `importPhotos(paths, options)` takes files and folders and hands each finished photo to `options.add`, one call per photo. It waits for `add` before that worker goes on, and a failure there stops the import and is thrown. `options.has(fingerprint)` says what the book already holds. The fingerprint is the SHA-256 of the file, in hex.
- From the main process, `worker` is `join(import.meta.dirname, '../photos/worker.js')`.
- The result lists every file as added, duplicate, skipped with a reason, or cancelled. Words for the screen belong in the app.
- `fromRawPreview` and `tooSmallToPrint` come beside the `Photo` record, which has no field for them. `tooSmallToPrint` can be worked out from the size. `fromRawPreview` has to be stored if the label should last.
- The caller reserves memory before a worker reads a file. When the file and its decoded picture need more, the worker answers `needs`, and the file is read again once there is room. Anything that would not fit alone is skipped as `too-large`: files over 512 MB, HEIC files over 256 MB, and HEIC pictures over about 76 megapixels.
- Every worker step has the time limit. It is ten times longer for a file that is still in the cloud.
- A real link inside a chosen folder is not followed. It is listed as skipped with the reason `link`. A cloud file that Windows reports as a link is imported.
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
