# Questions for the owner

One per line: what the spec leaves open, what was assumed, which items wait on it.

- License: MIT assumed. T-01. Nothing waits.
- App name: the working name in the plan is used and kept in one constant. T-01, T-48. Nothing waits.
- A real Windows PC, Illustrator, a Google key and an AI key have not been available. Everything is built against fakes and GitHub's Windows machines, and those checks stay marked as not tested. T-11, T-17, T-39, T-48.
- HEIC decoding may be covered by patents in some countries. To check before a public release. T-12, T-48.
- Two commits already in history carry a personal author address. History was not rewritten, so the owner decides whether to leave them or have them rewritten. The check skips exactly those two and fails on any other commit whose author or committer is not a no-reply address. T-01. Nothing waits.
- Before merging on GitHub, turn on "Keep my email addresses private" in the GitHub email settings. Otherwise the merge commit carries the personal address again and the check on main fails. T-01, every merge.
- "Every push is scanned" is read as: the secrets job in `ci.yml` runs on every push to every branch and scans the whole history. The Linux and Windows jobs, which also check for private details, run for ready pull requests, main and version tags, and skip drafts. `security.yml` is unchanged. T-01. Nothing waits.
