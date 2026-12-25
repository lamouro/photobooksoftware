# 11. Look, messages and accessibility

The app is a quiet frame around the photos: neutral surfaces, one accent color, and plain sentences. Nothing in it copies Blurb’s look or wording.

## Look

| Element | Rule |
| --- | --- |
| Name | Working name “Photo Book” until one is chosen. It lives in one file, so renaming is one change plus an icon. |
| Surfaces | Neutral grays around the canvas in light and dark, so photos are judged fairly. No tinted canvas. |
| Accent | One deep teal, used only for the main action, selection and focus |
| Status colors | Green, amber and red, always with an icon or word |
| Interface font | Segoe UI Variable, the Windows font, falling back to Segoe UI |
| Type sizes | 12, 13, 15, 20 and 28 px |
| Spacing | Steps of 4 px. Panels 12 px inside, dialogs 24 px. |
| Corners | 6 px on controls, 10 px on dialogs, square on pages |
| Icons | One open-source set at one line weight, always with a tooltip and a label where space allows |
| Motion | 120 to 200 milliseconds, only to show where something went. Off when Windows says to reduce motion. |
| Dialogs | Only for choices that need an answer. Everything else is in a panel or a bar at the bottom. |

## States every screen must have

Empty, loading, working normally, very full, partly failed, fully failed, offline, and read-only. The build takes a picture of each one at 100% and 200% scaling, light and dark.

## Wording

- Say what happened, then what to do. No codes in the main text; a “details” link holds them.
- Buttons are verbs: “Add photos”, “Replace”, “Keep both”. Never “OK” for a choice.
- No blame, no exclamation marks, no jokes in errors.
- The word “book”, not “project”. “Photo”, not “asset”. “Edge that gets cut off” explains “bleed” the first time it shows.

| Situation | Message | Buttons |
| --- | --- | --- |
| No photos yet | Add photos to get started. You can drop a folder here. | Add photos, Add from Google Photos |
| Some photos failed | 2 photos couldn’t be read. The other 212 are ready. | See which |
| Disk full while saving | There’s no space left on this drive, so your last change isn’t saved yet. | Try again, Save somewhere else |
| Book moved while open | This book’s file was moved. Your work is safe in memory. | Find it, Save a new copy |
| Original missing at export | 3 photos can’t be found at full size, so the book can’t be printed yet. | Find photos, Show pages |
| Text doesn’t fit | This text is longer than its box. | Shrink text, Grow box |
| Low-quality photo | This photo is small for this space and may look soft in print. | Make frame smaller, Keep it |
| Spine out of date | You’ve added pages since the spine was measured. Get the new size before making the cover file. | Enter new size |
| Damaged book | This book’s file is damaged. We opened the backup from 9:40 PM and kept the damaged file. | See what’s missing |
| Newer book | This book was made with a newer version of the app (1.4). | Close |
| Google sign-in ended | Google needs you to sign in again. Photos already added are safe. | Sign in |
| Export finished | Your book is ready to send to a printer. | Show files, What next |
| Crash recovery | The app closed unexpectedly. Your book is back to where it was at 9:42 PM. | Got it |

## Accessibility

| ID | Rule |
| --- | --- |
| ACC-1 | Everything can be done with the keyboard, including moving, resizing, cropping, reordering pages and placing photos. |
| ACC-2 | A visible focus ring on every control, and a sensible Tab order: top bar, left panel, canvas, right panel, strip. |
| ACC-3 | Works with Windows Narrator. Each object on a page is announced with its kind, position and text, such as “Photo 2 of 4, beach-0142, top right”. |
| ACC-4 | Text contrast at least 4.5 to 1, controls 3 to 1, in both light and dark. |
| ACC-5 | Windows high contrast mode is respected. |
| ACC-6 | Click targets at least 24 × 24 px. Resize handles have a larger invisible area. |
| ACC-7 | Nothing depends on color or sound alone. |
| ACC-8 | Interface size can go to 150% without anything being cut off at the minimum window size. |
| ACC-9 | Progress and results are announced without stealing focus. |

## Help inside the app

- A first-run tour of four short tips, shown beside the real buttons, dismissible at once and repeatable from Help.
- A Help window with one page per task, stored in the app and working offline.
- The two setup guides (Google key, AI key) and the printer measurements guide have a picture for each step. The pictures are drawn, not screenshots, so they stay right longer.
- The interface is in English. All text sits in one file so a translation can be added later.
