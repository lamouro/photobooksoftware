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
- Near-black text and lines, up to 35 of 255 in every channel, print as 100% black ink. Plain black areas of at least half an inch on both sides print as rich black, 60/50/50/100. T-10. Nothing waits.
- The bundled CMYK profile is GRACoL TR006 Coated, public domain (CC0), with a 300% ink limit. Which profile the print company wants is not confirmed. T-10. A loaded profile replaces it.
- An RGB export is still PDF/X-3: sRGB pictures and colors with the CMYK profile as the output profile. T-10. Nothing waits.
- A book without a cover size exports without its cover, and the result says so. T-10. Nothing waits.
- No certified PDF/X preflight tool was available. A free one or a test order should confirm the PDF. T-10. Nothing waits.
