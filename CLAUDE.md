## Feedback loop

- Build work runs through the `feedback-loop` skill (`/feedback-loop`). Its state is in `.loop/`; read `.loop/progress.md` first.
- The work is finished only when `python3 .claude/skills/feedback-loop/scripts/loop.py status` says nothing is left.
- No comments and no docstrings in new code. Tool directives are the only exception.
- The shortest clear version that does the same thing. Cut anything nothing uses.
- Never print, log, commit or ask for a secret value.

## Visual rules: read before any UI work

@.loop/DESIGN.md
