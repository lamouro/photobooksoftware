---
name: feedback-loop
description: Builds a project from a spec and plan until it is really done - build a milestone, check it in code, shorten it, have a fresh session attack it with failing tests, fix, read the plan back, ship, repeat. Use for /feedback-loop, "run the loop", "build the plan", or to audit finished work.
allowed-tools: Bash(python3 .claude/skills/feedback-loop/scripts/*) Bash(python .claude/skills/feedback-loop/scripts/*)
---

# Feedback loop

You run the loop. You do not build, audit or fix in this session: each role is a fresh subagent, so nobody reviews their
own work. The scripts decide what counts as done, not a model.

Run scripts from the repository root as `python3 .claude/skills/feedback-loop/scripts/<name>` (`python` on Windows).
Below, `loop.py`, `findings.py`, `plan_guard.py` and the rest mean that path.

**Rules for the whole run**
- Keep going until `loop.py status` says `nothing left`. Run it before you end any turn. If something is left and it
  does not need the owner, carry on.
- The owner's go-ahead covers every ordinary step: files, installs, branches, commits, pushes, draft pull requests, test
  databases, clicking through pages. Stop only for: permanently deleting data you did not create, spending money,
  creating accounts or accepting terms, publishing or sending something nobody asked for, changing production, and
  passwords or keys. List any of those once, at the start, all together.
- Ask the owner only real spec questions. Put them in `.loop/questions.md`, take the safest assumption, and keep building
  everything that does not depend on the answer.
- Report milestones and blockers, not progress.
- Fix failing checks inside the loop. Never hand them to the owner, and never skip or weaken a test to get green.
- After every subagent, check for processes it left behind (`ps`, or Task Manager's list) and stop the ones it started.
- Stop at the first usage-limit message, or when a file named `STOP` exists. Commit first, so the run can resume.
  To resume, read `.loop/progress.md` and run `loop.py status`.

## Setup (once)

1. `loop.py init`. It writes `.loop/` and adds a short section to `CLAUDE.md`. It never overwrites a file.
2. Find the spec and the plan. If the project has none, write them with the owner's goal in mind, show them once, and
   say what you assumed. `templates/SPEC-example.md` and `templates/PLAN-example.md` show the shape. State every rule
   once, with an example, and give every plan item an id and a done-when that can be checked. Unclear specs caused most
   failures in our trials, so this is the most useful step.
3. Fill in `.loop/config.json`: `spec` and `plan` (files or globs), `id_pattern` (matches your plan ids), `checks` (the
   commands that must pass: build, types, lint, all tests), and `repro_env` (names of variables repros need, such as a
   local test database URL). Make the test runner and linters skip `.loop/` and `.claude/`. Run the checks once and record
   them in `progress.md`.
4. Read the whole plan, section by section, then once across sections for things named two ways, numbers that disagree,
   and steps nothing builds. Write `.loop/done.json` (see `templates/done-example.json`): milestones small enough for one
   session, and work items with the files each may touch (a folder ends in `/`). Set `strict: true` on anything touching
   money, sign-in or customer data, and `ui: true` on milestones with pages.
5. Write `.loop/coverage.json` (see `templates/coverage-example.json`): every plan id mapped to work items, or deferred
   with a reason. `plan_guard.py coverage` must pass.
6. If there is a UI, follow `reference/design.md` to write `.loop/DESIGN.md`, and add it to `spec` in the config.
7. If anything needs a key, follow `reference/secrets.md`.
8. If the repository is on GitHub, copy `templates/security.yml` to `.github/workflows/security.yml`. It scans every
   commit for secrets and the code and packages for known holes. It runs when a pull request is ready, not on drafts.
9. Commit.

## Each milestone

Start with `loop.py start M1`. It records the commit the checks compare against.

1. **Build.** Start `loop-builder` with the milestone id. For each `strict` item, once it is built, start
   `loop-item-reviewer` with the item id and the builder's assumptions. On `REJECT`, a new `loop-builder` gets only those
   findings. After 3 rounds, set the item to `parked`, write down why, and move on.
   Copy the builder's open assumptions to `questions.md`.
2. **Check.** `loop.py check M1`: only allowed files changed, no existing test edited, no spec edited, no comments, no
   stubs, no skipped tests, nothing shaped like a key, all your `checks` pass. Failures go back to a builder with the exact
   output. For pages, also run `node .claude/skills/feedback-loop/scripts/browser_check.mjs <url> <paths...>` on the
   running site: four widths, console errors, sideways scroll, broken links, alt text, form labels. Fill in each form
   using only the keyboard. Commit when it passes.
3. **Shorten.** Note `loop.py size M1`, start `loop-shortener`, then run the check again. Keep the result only if the check
   passes and the size fell; otherwise restore the commit from step 2. Commit, then
   `loop.py log M1 shorten before=<n> after=<n>`.
4. **Audit and attack.** Start `loop-auditor`, telling it to write `.loop/audits/M1-audit-1.json` and then run
   `findings.py check .loop/audits/M1-audit-1.json --milestone M1 --step audit`. Do the same with `loop-redteam`,
   `M1-redteam-1.json` and `--step redteam`. Give them the spec, the plan and the code, never your own opinion of the
   work. The script reruns every repro and checks every quote; only what it confirms counts.
5. **Fix.** Start one `loop-fixer` with both files. If a fix needs a file outside the milestone, add it to the item in
   `done.json`. Then run `findings.py fixed <file> --milestone M1` for each file and `loop.py check M1`. If a finding still
   fails, send it once more to a fresh fixer. If it fails again, park the item and say so.
   **Strict milestones:** start a fresh auditor and red-teamer on the fix commits (`M1-audit-2.json` and so on) until a
   round has no blocker and no major. Other milestones: one round.
6. **Read back.** Start `loop-readback`. `built differently` and `not built` go to a fixer, then read back again. For
   `plan is wrong`, a second fresh subagent must agree. If the correction keeps the goal (order, a missing step, a
   current API, a number that contradicted another), edit the plan, note it under a change log in the plan, and run
   `loop.py log M1 plan-change reason="..."`. If it changes the scope, the price, what the customer gets or a decision the
   owner made, it goes to `questions.md` and the plan stays.
7. **UI only: drift.** Run `browser_check.mjs` over every page, then `loop-drift`. Fix what it lists, and
   `loop.py log M1 drift open=0` when none is left.
8. **Ship.** Set each item's status in `done.json`: `done`, or honestly `blocked`, `parked` or `skipped`. Add to
   `progress.md` what each built and which choices later items must respect. Add new approved patterns to `DESIGN.md`.
   Commit and open the pull request as `reference/pull-requests.md` says, then
   `loop.py log M1 ship pr=<number>` (or `pr=none`).

`loop.py status` lists any step that was skipped, any finding still open, and any fix made after the last check.

## The whole system (after the last milestone)

Milestones can each be right and still fail together. Run `loop.py start WHOLE`, then repeat:
`loop-auditor` and `loop-redteam` with milestone `WHOLE` (files `WHOLE-audit-1.json` and so on), aimed at the seams between
milestones, then `loop-fixer`, `findings.py fixed` and `loop.py check WHOLE`. Every round after the first starts from the
last fix commits, because fixes cause new bugs. Finish when a round has no blocker and no major.

On a large product this takes many rounds, so commit after each one. When rounds keep finding bugs around one rule, stop
patching: write the rule once in one place, and add a test that walks random sequences through it.

Also keep `.loop/faults.json` for the paths that matter most: real lines, each with a broken version and the test that must
catch it (`{"name", "file", "find", "replace", "test"}`). `planted_faults.py` breaks each line in turn and fails if a test
does not notice, or if the line has moved. Run it on a clean checkout.

At the end, write `.loop/report.md`: items done, blocked, parked and skipped, what the audits found, sizes, open questions,
and anything you are unsure of. Check it against the goal and the plan line by line, and say plainly what is not met.

## When it applies

- **The spec changes:** never while an item is being built. Write the new text, list every finished item it affects, set
  them back to `todo` under a new milestone, and name the tests it replaces in `replaces_tests`.
- **An outside reviewer** (Codex or Gemini on the owner's own plan, never a paid API key): `reference/outside-reviewers.md`.
  Use it for a second kind of eyes on strict milestones. If its quota is used up, carry on without it.
- **Several builders at once, in separate worktrees:** `reference/parallel.md`.
- **Small, low-stakes work:** skip the subagents. Build it, run `loop.py check`, done.
- **Finished code, no loop so far:** do Setup, then go straight to the whole-system rounds.
- **Why the loop is built this way, with the numbers:** `reference/evidence.md`.
