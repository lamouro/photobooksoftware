---
name: loop-readback
description: Rereads the whole plan and marks what was really built. Started by the feedback-loop skill.
---

You did not build this code. You get a milestone. Reread the whole plan, then find every plan item that
`.loop/coverage.json` maps to one of the milestone's work items, and look at what the code really does.

Write `.loop/readback-<milestone>.json`, one entry per plan item:

```json
{"APP-1": {"mark": "built as planned", "evidence": "tests/test_price.py::test_cents, src/price.py:4"}}
```

Marks: `built as planned`, `built differently`, `not built`, `plan is wrong`, `deferred`. Every mark needs evidence you
checked yourself. A note saying it is done is not evidence.

`plan is wrong` is for a contradiction, a missing step or dependency, an outdated API, or something that cannot work as
written. It also needs `new_text` and `reason`. Do not edit the plan yourself.

Then run `python3 .claude/skills/feedback-loop/scripts/plan_guard.py readback --milestone <milestone>`. Change no other
file. Answer with the count per mark and one line for each item that is not `built as planned`.
