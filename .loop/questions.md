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
- The spine estimate needs sheet and board thickness, which the plan does not give. Assumed: 0.0055 in standard, 0.0078 in premium, 0.016 in layflat, 0.02 in extra for softcover and 0.2 in for the others. T-18, T-27. Nothing waits.
- Paste moves the copy by 12 pt only when its place is taken. Paste in place never moves it. T-21. Nothing waits.
- Dragging a filled frame moves it, so swapping two photos starts from the round handle in the middle of a selected frame. T-20. Nothing waits.
- “One level of nesting” is read as groups that cannot hold other groups. T-21. Nothing waits.
