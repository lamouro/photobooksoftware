# 1. App, installer and book files

One setup .exe installs the app for the current Windows user, and each book is one file the person can copy, back up or move.

## Installer

| ID | Behavior |
| --- | --- |
| INS-1 | One file, `PhotoBook-Setup-<version>.exe`, for 64-bit Windows 10 and 11. No administrator password. Installs to `%LOCALAPPDATA%\Programs\`. |
| INS-2 | Three screens: choose folder (default filled in), progress, finished with a ticked “Open the app” box. |
| INS-3 | Adds a Start menu entry. A desktop shortcut is a tick box, on by default. |
| INS-4 | Registers the `.pbook` file type with its own icon, so double-clicking a book opens it. |
| INS-5 | Running a newer setup file over an old version upgrades it. Settings, books and backups stay. If the app is open, the installer asks to close it and never force-closes it. |
| INS-6 | An older setup file over a newer version stops with a message saying which version is installed. |
| INS-7 | Uninstall appears in Windows Settings. It removes the program and asks one question: keep or remove settings and backups. The default is keep. Books are never deleted. |
| INS-8 | Everything is inside the setup file. Nothing is downloaded during or after install. |
| INS-9 | The installer is unsigned at first. Free signing for open source projects can be applied for after the first release. Windows shows “Windows protected your PC”; the person clicks More info, then Run anyway. A one-page `READ ME FIRST` next to the installer shows this. |
| INS-10 | A second download, a plain `.zip` that runs without installing, is built each time as a fallback for PCs that block unsigned installers. |

## Updates

There is no update server and no automatic check. About shows the version and build date. Updating means downloading a newer setup file from the GitHub Releases page and running it. The app makes no network request at startup.

## Window and startup

| ID | Behavior |
| --- | --- |
| APP-1 | Opens to Home in under 3 seconds on a mid-range laptop. A plain window in the app’s background color shows until it is ready, never a white flash. |
| APP-2 | Minimum window 1100 × 700. Size, position and maximized state are remembered. If the monitor it was on is gone, it opens centered on the main one. |
| APP-3 | Sharp at 100, 125, 150, 200 and 300% Windows scaling, and when dragged between monitors with different scaling. |
| APP-4 | One window per book. Opening a book that is already open brings its window forward. |
| APP-5 | Only one copy of the app runs. Double-clicking a second book opens it in the running app. |
| APP-6 | Closing a book never asks “save changes?”, because everything is already saved. If an export is running, it asks whether to cancel or wait. |
| APP-7 | A long job shows progress, a cancel button and the item it is on. The window stays usable throughout. |

## Home

- **Top left:** New book, Open book.
- **Main area:** recent books as cover thumbnails with title, size, page count and last-opened date. Newest first, up to 24.
- **Right-click a book:** Open, Rename, Duplicate, Show in folder, Restore a backup, Remove from list. Removing from the list does not delete the file and says so.
- **Missing file:** the card is dimmed with “Moved or deleted” and a Find button.
- **Empty state:** “Make your first book” with New book, plus “Try the sample book”, which opens a finished 24-page sample made from freely licensed photos.

## The book file

| ID | Rule |
| --- | --- |
| BOOK-1 | A book is one `.pbook` file. Default folder: `Documents\Photo Books`, changeable in Settings. |
| BOOK-2 | It holds the full-size original of every photo **placed on a page**, so moving or deleting the source folder never breaks a finished page. |
| BOOK-3 | Photos imported but not placed are stored as a thumbnail, a 1600-pixel preview and the path to the original. Placing one copies the original in. |
| BOOK-4 | Photos from Google Photos or a phone have no lasting source, so their originals are copied in at import. |
| BOOK-5 | Removing a photo from its last page keeps the original for 30 days, so undo and backups still work. “Compact this book” in the File menu frees the space at once. |
| BOOK-6 | Every change is saved within 1 second. The title bar shows “Saved” or “Saving”. There is no Save button; Ctrl+S just confirms. |
| BOOK-7 | Every file carries a format number. Newer apps upgrade older books after making a backup. An older app refuses a newer book and says which version is needed. |
| BOOK-8 | Opening a book on a read-only or network drive works. If the drive cannot be written, the book opens for viewing with an offer to save a copy. |
| BOOK-9 | If a synced folder such as OneDrive makes a conflicted copy, each copy still opens as its own book. |
| BOOK-10 | Two apps cannot edit one file at once. The second opens it for viewing only. |

## Backups and recovery

| ID | Rule |
| --- | --- |
| BAK-1 | A backup is taken when a book opens, then every 10 minutes while it is changing. |
| BAK-2 | Backups store the page design plus references to photos, not photo copies, so each is small. Photos are shared with the book file. |
| BAK-3 | Kept: the last 10, then one a day for 14 days. |
| BAK-4 | A full copy including photos is made only through File, Save a complete copy. |
| BAK-5 | Restore shows each backup’s time, page count and a picture of page 1, and always opens as a new book beside the current one. |
| BAK-6 | After a crash or power cut, the book reopens at the last saved change with a one-line notice. At most 1 second of work is lost. |
| BAK-7 | If a book file is damaged, the app opens the newest good backup, says what it could not recover, and leaves the damaged file untouched. |
| BAK-8 | If the disk has under 500 MB free, a banner warns. If a save fails, editing pauses with Retry and Save elsewhere. |

## Settings

| Group | Setting | Default |
| --- | --- | --- |
| General | Units: inches or centimeters | Inches |
| General | Theme: match Windows, light, dark | Match Windows |
| General | Interface size: 90 to 150% | 100% |
| General | Books folder | Documents\Photo Books |
| Editing | Show trim and safe guides | On |
| Editing | Snap to guides, objects, grid | On, on, off |
| Editing | Arrow-key nudge step | 1 pt |
| Photos | Auto-enhance on import | Off |
| Photos | Skip exact duplicates | On |
| Color | Print color profile file | Built-in |
| AI | Provider, key, model, spending limit | Off |
| Google Photos | Client ID and secret, sign out | Off |
| Storage | Preview cache limit, Clear cache | 2 GB |
| Privacy | Work offline: blocks every network request | Off |
| About | Version, licenses, Open log folder, Copy diagnostic details |  |

The app sends no usage data or crash reports. Logs stay on the PC, are capped at 10 MB, and never contain keys, photo content or caption text.
