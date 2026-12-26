# 3. Photos: import, HEIC, library and Google Photos

Photos come in from a folder, a drag, a phone, a Google download or the Google Photos picker. All five end in the same library, and originals are never changed.

## File types

| Type | Handling |
| --- | --- |
| JPG, PNG, WebP | Read directly |
| HEIC, HEIF | Decoded by the bundled decoder, with no Windows add-on needed |
| TIFF | First page only, 8 or 16 bit, RGB, gray or CMYK |
| AVIF, BMP, GIF | Read; a GIF uses its first frame |
| Camera raw (CR3, NEF, ARW, DNG) | The embedded JPG preview is used when it is large enough, labeled “from raw preview”. Otherwise skipped with a reason. |
| Video, Live Photo motion | Skipped and counted; the still from a Live Photo is used |
| PDF, SVG | Not accepted as photos |

## Import steps

| ID | Behavior |
| --- | --- |
| IMP-1 | Add photos opens a file window. Add folder includes subfolders. Both also work by dropping onto the window. |
| IMP-2 | Dropping photos straight onto a page imports and places them in one step. |
| IMP-3 | Thumbnails appear as each photo finishes. The person can keep working. |
| IMP-4 | Each file: read, identify by content rather than file ending, fingerprint, read date and orientation, decode, turn upright, convert to sRGB for the screen, make a 320-pixel thumbnail and a 1600-pixel preview. |
| IMP-5 | Exact duplicates, matched by fingerprint, are skipped and counted. Renaming a file does not fool it. |
| IMP-6 | One bad file never stops the rest. The summary reads like “212 added, 6 already here, 2 couldn’t be read”, with a list and reasons. |
| IMP-7 | Cancel keeps what has finished. |
| IMP-8 | The original’s color profile is kept for print export. Files with no profile are treated as sRGB. |
| IMP-9 | Photos over 75 megapixels are accepted and scaled down at export. |
| IMP-10 | Files under 200 pixels on the short side are imported with a “too small to print” mark. |
| IMP-11 | A file in OneDrive that is not on the PC yet is downloaded by Windows when read. The progress line says it is waiting. |

**Date taken** comes from, in order: the photo’s own data, the Google download’s side file, a date in the file name, then the file’s modified date. The source is stored, and guesses show a small mark. Dates can be shifted together for a camera with the wrong clock.

## HEIC

- The bundled decoder has been tried on one sample: a 1280 × 854 photo decoded in 0.18 seconds. Speed on 12 and 48 megapixel iPhone photos is measured in task T-12.
- Decoding runs off the main window in up to 4 workers, limited so memory stays under 1.5 GB.
- The person never chooses a format. HEIC looks like any other photo.
- The original HEIC is what gets stored. A full-size version is decoded again at export, so there is no quality lost to a middle copy.
- 10-bit HDR photos are converted to standard range. The HDR glow cannot print.
- Bursts and edited photos use the primary image in the file.

## Library panel

| ID | Behavior |
| --- | --- |
| LIB-1 | A thumbnail grid on the left of the editor, resizable, and expandable to full window. Stays smooth at 5,000 photos. |
| LIB-2 | Sort by date taken, file name, date added or rating, either direction. |
| LIB-3 | Filter: unused, used, favorites, rating, blurry, possible duplicates, too small, date range, source, portrait or landscape. Filters combine. |
| LIB-4 | Search by file name, album or tag. |
| LIB-5 | A number shows how often a photo is used. Clicking it jumps to the page. |
| LIB-6 | Rate with keys 1 to 5, clear with 0, favorite with F, hide with X. |
| LIB-7 | Space opens a large preview with date, size, camera and largest good print size. Arrow keys move through. |
| LIB-8 | Albums inside the book: create, rename, reorder, drag photos in. A photo can be in several. |
| LIB-9 | Removing a used photo asks first and names the pages. The source file on disk is never touched. |
| LIB-10 | If an unplaced photo’s source is missing, its thumbnail stays with a “can’t find original” mark and a Find button that relinks the whole folder. |
| LIB-11 | Edited outside the app: “This photo changed. Use the new version?” is offered per photo and never happens silently. |

## From a phone

Phone import works over home Wi-Fi with no outside service. It ships with the second group of features.

1. The app shows a QR code. The phone opens a page served by the PC itself.
2. The person picks photos on the phone and they copy across, HEIC included.
3. The link uses a random one-time code, works only on the local network, accepts photos only, and stops when the window closes or after 15 minutes idle.
4. Windows may ask to allow the app on private networks. The screen explains this before it appears.

## Google Photos

Google [removed whole-library access in March 2025](https://developers.google.com/photos/support/updates), so there are two routes. Neither needs a server of ours.

### Route A: a Google download, no setup

The person exports albums from Google Takeout or downloads an album as a `.zip`, then drops the zip or folder on the app. The app unpacks it, reads the side files for dates and descriptions, keeps album names as albums, merges multi-part downloads, and skips the duplicates Takeout creates.

### Route B: pick directly from Google Photos

This needs a free Google key the person creates once. A guided page in the app walks through it with a button for each step:

1. Make the key: open Google Cloud's quick setup, choose Desktop app, accept Google's terms and download the key file. The audience is Personal there. That mode [needs no verification and its sign-in does not expire weekly](https://support.google.com/cloud/answer/15549945?hl=en&ref_topic=15540269), but works only for the account that made it. With an External audience, the person adds their own address as a test user, and sign-in lasts 7 days at a time.
2. Turn on the Google Photos Picker API.
3. Drop the key file on the guide, or paste the ID and secret. The app tests them.

Then, each time:

| Step | What happens |
| --- | --- |
| 1 | “Add from Google Photos” opens the normal browser. Sign-in happens on Google’s own page, never inside the app. |
| 2 | The person selects photos in Google’s window and presses Done. Google allows searching there by album title, date or place. |
| 3 | The app checks for completion at the interval Google returns, then downloads the originals. |
| 4 | Links expire after 60 minutes. The app renews them and carries on, so a large import survives. |
| 5 | The session is deleted at Google’s end when finished. |

| ID | Rule |
| --- | --- |
| GOO-1 | The app asks only for permission to read the photos picked. |
| GOO-2 | Sign-in uses the system browser, a one-time local address and PKCE, the method Google documents for desktop apps. |
| GOO-3 | The secret and sign-in are encrypted by Windows for this user, and are never stored in a book. |
| GOO-4 | Google removes location from these downloads. The app says so where grouping by place is offered. |
| GOO-5 | Videos are skipped and counted. |
| GOO-6 | Closing the browser early, losing the network, revoked access and an expired sign-in each have their own message and one button to continue. |
| GOO-8 | Setup takes the key file Google offers to download: drop it on the guide or choose it, and the ID and secret are filled in and tested. Copying them by hand still works. The app never copies the file or keeps its path. |
| GOO-9 | “Add from Google Photos” sits beside Add photos in the strip, in the empty book and in Auto-sort. Once set up, it is one click to Google's own window, and the photos arrive without a download by hand. |
| GOO-10 | The guide says in one line why a key is needed, and that Google lets apps receive only the photos picked, never the whole library. |
| GOO-7 | Sign out deletes the stored sign-in and revokes it at Google. |

## Other sources

- **Dropbox, iCloud, OneDrive:** their Windows folders appear as shortcuts in Add folder when found. No sign-in and no key.
- **Lightroom:** Add folder reads exported folders, keeping star ratings and captions stored in the photos. Lightroom catalog files are not read.
- **SmugMug and social networks:** use their download, then Add folder. Connecting directly would need a registered service for each.
