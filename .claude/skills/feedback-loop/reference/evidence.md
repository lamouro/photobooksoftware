# Why it works this way

**The trial (Dec 15-16 2026).** Three test projects (8, 10 and 28 items), each built three times per method and graded with
hidden tests: 138 items per method.

| Method | Right | Wrong but reported done | Minutes, all 9 runs |
|---|---|---|---|
| One plain prompt | 133 | 5 | 12 |
| One build per milestone, one review | 135 | 3 | 38 |
| One builder and one reviewer per item | 138 | 0 | 57 |
| The same, plus the comment ban and shortening | 137 | 1 | 83 |
| Written checklist, requirement-by-requirement review, arbiter | 132 | 1 | 126 |
| Build, then audit and fix, up to three audits | 138 | 0 | 85 |
| **Build, one audit, one fix** (the core of this loop) | **138** | **0** | **about 40** |

- The last row is the first audit and first fix of the row above it, read from the same runs. It was not run separately.
- The audit alone found 30 of 30 planted bugs and all 5 real ones in 18 builds.
- Shortening cut the code by 13% and broke no hidden test. Asking for short code up front does not work, so it is a step.
- More model checking was slower and worse, because each extra step can invent a problem. That is why a finding needs proof.
- These were small Python projects with clear specs. The security attack, the read-back and the design steps were added
  later and were not part of these numbers.

**A real product since then.** On a large system with several services, one round was not enough. More than 40 further audit
rounds each still found something. Later rounds were mostly bugs caused by earlier fixes, or bugs in the seams between
parts, and blockers became rare. That is where the whole-system rounds, "start from the last fix", planted faults and the
random-walk advice come from.
