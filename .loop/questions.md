# Questions for the owner

One per line: what the spec leaves open, what was assumed, which items wait on it.

- License: MIT assumed. T-01. Nothing waits.
- App name: the working name in the plan is used and kept in one constant. T-01, T-48. Nothing waits.
- A real Windows PC, Illustrator, a Google key and an AI key have not been available. Everything is built against fakes and GitHub's Windows machines, and those checks stay marked as not tested. T-11, T-17, T-39, T-48.
- HEIC decoding may be covered by patents in some countries. To check before a public release. T-12, T-48.
- An unplaced original whose source file is missing or on a network path is kept past 30 days and through Compact, because it may be the only copy. T-03. Nothing waits.
- Compact clears photos that undo might need, so undo history ends there. T-03. Nothing waits.
- A backup of an unchanged book replaces the last identical one instead of using up one of the 10. T-05. Nothing waits.
- A complete copy holds everything in the book file. Photos never placed keep only their preview in it, as in the book itself. T-05. Nothing waits.
- Two commits already in history carry a personal author address. History was not rewritten, so the owner decides whether to leave them or have them rewritten. The check skips exactly those two and fails on any other commit whose author or committer is not a no-reply address. T-01. Nothing waits.
- Before merging on GitHub, turn on "Keep my email addresses private" in the GitHub email settings. Otherwise the merge commit carries the personal address again and the check on main fails. T-01, every merge.
- "Every push is scanned" is read as: the secrets job in `ci.yml` runs on every push to every branch and scans the whole history. The Linux and Windows jobs, which also check for private details, run for ready pull requests, main and version tags, and skip drafts. `security.yml` is unchanged. T-01. Nothing waits.
- Closing a book during an import cancels the import and keeps the photos that finished. T-13. Nothing waits.
- "Keep this one" for a photo edited outside the app cuts the link to that file. If the photo is not placed, its original then counts as missing. T-15. Nothing waits.
- The largest good print size in the photo preview uses 200 dots per inch. T-14. Nothing waits.
- A photo counts as blurry below a sharpness of 0.3 until T-31 measures it. T-14, T-31.
- Albums are put in order from their menu, not by dragging. T-14. Nothing waits.
- The temporary files limit applies to the browser engine's cache from the next start, because the app has no other cache. T-07. Nothing waits.
- The spine estimate needs sheet and board thickness, which the plan does not give. Assumed: 0.0055 in standard, 0.0078 in premium, 0.016 in layflat, 0.02 in extra for softcover and 0.2 in for the others. T-18, T-27. Nothing waits.
- Paste moves the copy by 12 pt only when its place is taken. Paste in place never moves it. T-21. Nothing waits.
- Dragging a filled frame moves it, so swapping two photos starts from the round handle in the middle of a selected frame. T-20. Nothing waits.
- “One level of nesting” is read as groups that cannot hold other groups. T-21. Nothing waits.
- Near-black text and lines, up to 35 of 255 in every channel, print as 100% black ink. Plain black areas of at least half an inch on both sides print as rich black, 60/50/50/100. T-10. Nothing waits.
- The bundled CMYK profile is GRACoL TR006 Coated, public domain (CC0), with a 300% ink limit. Which profile the print company wants is not confirmed. T-10. A loaded profile replaces it.
- An RGB export is still PDF/X-3: sRGB pictures and colors with the CMYK profile as the output profile. T-10. Nothing waits.
- A book without a cover size exports without its cover, and the result says so. T-10. Nothing waits.
- No certified PDF/X preflight tool was available. A free one or a test order should confirm the PDF. T-10. Nothing waits.
- Spell check (TXT-8) is off. On Windows the browser engine can fetch dictionaries when Windows lacks a language, and there was no way here to prove that it would not. It also underlines only its own input fields, while the page is drawn by the app. Decide later whether to add an offline dictionary. T-22. Nothing else waits.
- T adds a default text box at once and starts typing. A drag right after it draws the box instead, and a click on an empty place leaves the default box where it is. T-22. Nothing waits.
- Pasted words take the font, size and color at the caret, and keep only their own bold and italic. T-22. Nothing waits.
- Shrink to fit stops at 6 pt and then says to grow the box or cut words. T-22. Nothing waits.
- GOO-2 needs a one-time local address, but the accepted test "nothing in the app reaches the network past the address list" refused every listener. The plan decides: that test now leaves out exactly `apps/desktop/src/main/google/loopback.ts`, and `loopback.test.ts` checks that it listens on 127.0.0.1 only, on a random port, only during a sign-in, and closes after its one answer. T-17. Nothing waits.
- A photo from any zip file counts as added from Google Photos, because its original has to be stored whole. T-16. Nothing waits.
- Exact duplicates inside a Google download are dropped even when "Skip exact duplicates" is off. T-16. Nothing waits.
- A closed browser can't be seen by the app, so an early close is told when Google's own time limit passes, or after 10 minutes on the sign-in page. Until then the bar offers to open it again or cancel. T-17. Nothing waits.
- Google answers the same for an expired and a revoked sign-in. The app calls it revoked when an access token is refused before its time. T-17. Nothing waits.
