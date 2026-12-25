# Several builders at once

Worth it only when parts of the system can be built against agreed shapes.

- First, one milestone writes the contracts: the data shapes and calls between parts, with an example of each and a fake
  that behaves like it. One session owns them. Everyone else asks for a change instead of making it.
- Each track gets its own git worktree, branch, milestone and folders. No track edits another's folder.
- Each track gets its own copy of `.loop/` state in its branch, so `done.json` and `ledger.jsonl` list only its milestones.
- This session is the integrator: it starts the builders, the audits and the fixes, and merges one track at a time. After
  each merge, run every check again. Two branches can merge cleanly and still break each other.
- As soon as two parts exist, test them joined together for real, without the fakes, and add planted faults on the seam.
- When a track is done, stop its processes and remove its worktree. Old ones fill the disk.
