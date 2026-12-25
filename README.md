# photobooksoftware

A free photo book app for Windows. It runs on your own PC, keeps your photos there, and exports print-ready PDF and Adobe Illustrator files.

It is being built now, and there is no version to download yet. What exists today installs, makes and opens books, collects photos, sorts them into pages or lets you lay out each one and the cover, adds your text, checks the book, and exports print files. It has not been tested on a real printer yet. The full plan is in [docs/plan](docs/plan/00-overview.md), and [CHANGELOG.md](CHANGELOG.md) says what works.

This is an independent project. It is not connected to or endorsed by any printing company. Other companies are named only to say what the app works with.

## Downloads

There are none yet. When there are, they will be on this repository’s Releases page: a setup file, and a zip that runs without installing. Both are for 64-bit Windows 10 and 11.

The app is unsigned, because signing costs money. Windows will show “Windows protected your PC”. Click More info, then Run anyway. `SHA256SUMS.txt` beside each download lets you check that your file is the one that was published.

The app never checks for updates. Updating means running a newer setup file.

## Build it

You need [Node.js](https://nodejs.org) 22.18 or newer, on Windows or 64-bit Linux.

```sh
npm ci
npm run app
```

| Command | What it does |
| --- | --- |
| `npm run app` | Opens the app |
| `npm run check` | Types, lint, format, unused code, licenses, notices and private details |
| `npm test` | Every test, including ones that open the app |
| `npm run build` | The Windows app, unpacked, in `dist/Photo Book-win32-x64` |
| `npm run dist` | The setup file, zip and checksums, in `dist/release`. Takes about five minutes. |

The first run downloads Electron, and the first setup file downloads the installer maker, NSIS. On Linux, the first check or build also downloads the Windows files of the image engine. All are checked against fixed checksums.

The sample photos in `packages/photos/samples` are drawn by `packages/photos/tests/make-heic-samples.ts`, which needs `heif-enc` from libheif.

The photos in the sample book are free to use (CC0). [apps/desktop/sample/photos.json](apps/desktop/sample/photos.json) lists where each one comes from, who took it and its license. `apps/desktop/sample/write-sample-book.ts` makes the book.

## Help and ideas

Issues and suggestions are welcome. Nobody is paid to work on this, so there is no promise of an answer or a fix. Issues are public, so please leave out private photos and keys. See [CONTRIBUTING.md](CONTRIBUTING.md) to change the code, [SECURITY.md](SECURITY.md) to report a security problem, and [PRIVACY.md](PRIVACY.md) for what leaves your PC.

## License

[MIT](LICENSE). The parts it is built from are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
