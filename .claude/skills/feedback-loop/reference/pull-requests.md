# Pull requests

- Work on a branch, never on main. One pull request per milestone, or fewer if checks cost money.
- Open it as a draft. The security workflow skips drafts, and your own workflows should too (`if:
  ${{ !github.event.pull_request.draft }}`), so pushes while iterating cost nothing.
- Before marking it ready, merge the main branch in, run every check your CI runs on this machine, then `loop.py check`.
  If CI fails, turn it back to a draft, fix it, and mark it ready again.
- The description says what was built, what the audits found and fixed, the size before and after, and the open questions.
- Merging is the owner's step unless they have said otherwise.
- A false alarm from a scanner goes in `.loop/ignores.txt` with a reason: `<tool> <rule>@<path> <reason>`. A real one is
  fixed.
- The scanner versions in `security.yml` are pinned. Raise them on purpose, together with their checksums.
