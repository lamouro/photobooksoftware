import argparse
import ast
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

import no_comments
from common import MARKERS, config, git, ledger, load, project, record, shell, snapshot, sources
from with_secrets import shapes

SKILL = Path(__file__).resolve().parents[1]
SKIPS = re.compile(r"@(?:unittest|pytest\.mark)\.skip|\b(?:it|test|describe)\.(?:skip|only)\(|\bxit\(")
KEYS = re.compile(r"sk-ant-[\w-]{16,}|sk-proj-[\w-]{16,}|\bgh[pousr]_\w{30,}|\bgithub_pat_\w{40,}|\bAKIA[0-9A-Z]{16}\b|\b[rs]k_live_\w{16,}"
                  r"|\bnapi_\w{32,}|\bAIza[\w-]{35}|\bxox[abprs]-[\w-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----|postgres(?:ql)?://[^\s:/@]+:[^\s@$<{]{8,}@(?!localhost|127\.)")
STEPS = ("check", "shorten", "audit", "redteam", "readback", "ship")
WHOLE = "WHOLE"
OPEN = ("todo", "doing")
TERMINAL = ("done", "blocked", "parked", "skipped")


def is_test(path):
    parts = path.split("/")
    return bool({"tests", "test", "__tests__", "e2e"} & set(parts[:-1])) or bool(re.search(r"(^test_|_test\.|\.test\.|\.spec\.)", parts[-1]))


def covers(entries, path):
    return any(path == e or (e.endswith("/") and path.startswith(e)) for e in entries)


def milestones(root):
    data = load(root / ".loop/done.json")
    for i in data["items"]:
        if i["status"] not in OPEN + TERMINAL:
            sys.exit(f"{i['id']}: unknown status {i['status']!r}")
    return data


def init(root, a):
    loop = root / ".loop"
    loop.mkdir(exist_ok=True)
    for f in sorted((SKILL / "templates/loop").iterdir()):
        target = loop / f.name.replace("gitignore", ".gitignore")
        if not target.exists():
            shutil.copyfile(f, target)
            print("wrote", target.relative_to(root).as_posix())
    guide, block = root / "CLAUDE.md", (SKILL / "templates/CLAUDE-block.md").read_text(encoding="utf-8")
    text = guide.read_text(encoding="utf-8") if guide.exists() else ""
    if "## Feedback loop" not in text:
        guide.write_text((text.rstrip() + "\n\n" if text.strip() else "") + block, encoding="utf-8")
        print("added the feedback loop section to CLAUDE.md")


def start(root, a):
    data = milestones(root)
    if a.milestone not in [WHOLE, *(m["id"] for m in data["milestones"])]:
        sys.exit(f"{a.milestone} is not a milestone in .loop/done.json")
    if any(r["milestone"] == a.milestone and r["step"] == "start" for r in ledger(root)):
        sys.exit(f"{a.milestone} was already started; its base commit is in the ledger")
    record(root, a.milestone, "start", base=git(root, "rev-parse", "HEAD").strip())


def base_of(root, milestone):
    return next((r["base"] for r in ledger(root) if r["milestone"] == milestone and r["step"] == "start"), None) \
        or sys.exit(f"run `loop.py start {milestone}` before building it")


def judge(root, cfg, items, base, tree, corrected):
    allowed = [f for i in items for f in i["files"]]
    replaced = [f for i in items for f in i.get("replaces_tests", [])]
    found, pair = [], [base, tree]
    names = git(root, "diff", "--no-renames", "--name-status", *pair).splitlines()
    for row in names:
        kind, path = row.split("\t", 1)
        if path.startswith((".loop/", ".claude/")) or path == "CLAUDE.md":
            continue
        if path in sources(root, cfg):
            if not corrected:
                found.append(f"spec or plan edited without a logged correction: {path}")
        elif is_test(path) and kind != "A" and not covers(replaced, path):
            gone = kind == "D" or any(r.startswith("-") and not r.startswith("---") and r[1:].strip()
                                      for r in git(root, "diff", "--no-ext-diff", "--no-renames", "--unified=0", *pair, "--", path).splitlines())
            if gone:
                found.append(f"existing test changed or removed: {path}")
        elif not is_test(path) and not covers(allowed, path):
            found.append(f"outside this milestone's files: {path}")
        if kind != "D" and (root / path).is_file():
            for row_ in git(root, "diff", "--no-ext-diff", "--no-renames", "--unified=0", *pair, "--", path).splitlines():
                if row_.startswith("+") and not row_.startswith("+++"):
                    if MARKERS.search(row_):
                        found.append(f"stub or leftover in {path}: {row_[1:].strip()[:80]}")
                    if SKIPS.search(row_):
                        found.append(f"skipped or narrowed test in {path}: {row_[1:].strip()[:80]}")
                    if KEYS.search(row_):
                        found.append(f"looks like a secret in {path} (value not shown)")
    if cfg.get("ban_comments", True):
        found += [f"comment {rel}:{n}: {' '.join(t.split())[:60]}" for rel, n, t in no_comments.scan(root, f"{base} {tree}")]
    return names, found


def check(root, a):
    cfg, data = config(root), milestones(root)
    items = [i for i in data["items"] if a.milestone == WHOLE or i["milestone"] == a.milestone] or sys.exit(f"no items in {a.milestone}")
    base, rows = base_of(root, a.milestone), ledger(root)
    corrected = any(r["milestone"] == a.milestone and r["step"] == "plan-change" for r in rows)
    names, found = judge(root, cfg, items, base, snapshot(root), corrected)
    if not cfg.get("checks"):
        found.append("no test command: fill in \"checks\" in .loop/config.json")
    for command in cfg.get("checks", []):
        code, output = shell(command, root, cfg.get("check_timeout", 1800))
        print(f"{'ok  ' if code == 0 else 'FAIL'} {command}")
        if code != 0:
            found.append(f"{command} {'timed out' if code is None else f'exit {code}'}\n{output[-3000:]}")
    if shutil.which("gitleaks"):
        code, output = shell(f'gitleaks git . --redact --no-banner --exit-code 1 --log-opts="{base}..HEAD"', root, 600)
        if code != 0:
            found.append(f"gitleaks: {output[-1500:]}")
    else:
        print("note: gitleaks is not installed, so only the built-in key shapes were checked")
    record(root, a.milestone, "check", changed=len(names), problems=len(found), size=size(root, items))
    print("\n".join(found))
    print(f"{len(names)} changed file(s), {len(found)} problem(s)")
    return bool(found)


def size(root, items):
    total = 0
    for path in sorted({p for i in items for e in i["files"] for p in git(root, "ls-files", "-co", "--exclude-standard", "--", e).splitlines()}):
        if is_test(path) or not (root / path).is_file():
            continue
        text = (root / path).read_text(encoding="utf-8", errors="replace")
        try:
            total += sum(isinstance(n, ast.stmt) for n in ast.walk(ast.parse(text))) if path.endswith(".py") else sum(bool(r.strip()) for r in text.splitlines())
        except SyntaxError:
            total += len(text.splitlines())
    return total


def show_size(root, a):
    print(size(root, [i for i in milestones(root)["items"] if i["milestone"] == a.milestone]))


def log(root, a):
    facts = dict(f.split("=", 1) for f in a.facts)
    if a.step in ("start", "check", "audit", "redteam", "outside", "fixed", "readback", "coverage"):
        sys.exit(f"{a.step} is written by its own script, never by hand")
    print(json.dumps(record(root, a.milestone, a.step, **facts), ensure_ascii=False))


def missing(rows, milestone, strict, needed):
    mine = [r for r in rows if r["milestone"] == milestone]
    last = {r["step"]: n for n, r in enumerate(mine)}
    gaps = [f"step not done: {s}" for s in needed if s not in last]
    files = {}
    for r in mine:
        if r["step"] in ("audit", "redteam", "outside"):
            files[r["file"]] = {"open": r["confirmed"], "unproven": r["unproven"]}
        if r["step"] == "fixed":
            files[r["file"]] = {"open": r["still_failing"], "unproven": 0}
    gaps += [f"{f}: {v['open']} confirmed finding(s) not fixed" for f, v in files.items() if v["open"]]
    gaps += [f"{f}: {v['unproven']} repro(s) never ran" for f, v in files.items() if v["unproven"]]
    if "check" in last and mine[last["check"]]["problems"]:
        gaps.append("the last check failed")
    if "readback" in last and (mine[last["readback"]]["problems"] or mine[last["readback"]].get("off_plan")):
        gaps.append("the last read-back has open problems")
    if "check" in last and last["check"] < max([last.get("fixed", -1), last.get("shorten", -1)]):
        gaps.append("no check since the last fix or shortening")
    if "drift" in last and str(mine[last["drift"]].get("open")) != "0":
        gaps.append("design drift still open (log it as: drift open=<count>)")
    if strict:
        for s in ("audit", "redteam"):
            if s in last and mine[last[s]]["blocker"] + mine[last[s]]["major"]:
                gaps.append(f"strict: the latest {s} still found a blocker or major, so run a fresh one on the fixes")
    return gaps


def status(root, a):
    cfg, data, rows = config(root), milestones(root), ledger(root)
    left = []
    if not any(r["step"] == "coverage" and not r["problems"] for r in rows):
        left.append("SETUP: plan_guard.py coverage has not passed")
    for m in data["milestones"]:
        items = [i for i in data["items"] if i["milestone"] == m["id"]]
        still = [i["id"] for i in items if i["status"] in OPEN]
        needed = STEPS + (("drift",) if m.get("ui") else ())
        gaps = ([f"items open: {', '.join(still)}"] if still else []) + missing(rows, m["id"], any(i.get("strict") for i in items), needed)
        left += [f"{m['id']}: {g}" for g in gaps]
        print(f"{m['id']} {m.get('title', '')}: {len(items) - len(still)}/{len(items)} items closed, {'done' if not gaps else f'{len(gaps)} thing(s) left'}")
    if len(data["milestones"]) > 1:
        left += [f"{WHOLE}: {g}" for g in missing(rows, WHOLE, True, ("check", "audit", "redteam"))]
    waiting = [i["id"] for i in data["items"] if i["status"] in ("blocked", "parked", "skipped")]
    if waiting:
        print("not built, say so in the report:", ", ".join(waiting))
    if (root / "STOP").exists() or (root / ".loop/STOP").exists():
        print("STOP file found: finish the current step, commit, and stop")
        return 0
    print("\n".join(left) or "nothing left")
    return bool(left)


def canary(root, a):
    value = os.environ.get("LOOP_CANARY") or sys.exit("run this under the vault, so LOOP_CANARY is set")
    needles, since = [s.encode() for s in shapes(value)], time.time() - a.days * 86400
    places = [root, Path.home() / ".claude" / "projects"]
    hits = []
    for place in places:
        for folder, dirs, files in os.walk(place):
            dirs[:] = [d for d in dirs if d not in ("node_modules", ".venv")]
            for name in files:
                f = Path(folder, name)
                try:
                    if f.stat().st_mtime >= since and any(n in f.read_bytes() for n in needles):
                        hits.append(str(f))
                except OSError:
                    continue
    commits = git(root, "log", "--all", "--oneline", "-S", value).splitlines()
    record(root, WHOLE, "canary", files=len(hits), commits=len(commits))
    print("\n".join(hits + commits) or "the canary leaked nowhere")
    return bool(hits or commits)


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(prog="loop.py", description="The parts of the loop that never depend on a model noticing.")
    sub = ap.add_subparsers(required=True)
    for name, fn, args in (("init", init, ()), ("status", status, ()), ("start", start, ("milestone",)), ("check", check, ("milestone",)),
                           ("size", show_size, ("milestone",)), ("log", log, ("milestone", "step"))):
        p = sub.add_parser(name)
        p.set_defaults(fn=fn)
        for arg in args:
            p.add_argument(arg)
        if name == "log":
            p.add_argument("facts", nargs="*", help="key=value")
    p = sub.add_parser("canary")
    p.set_defaults(fn=canary)
    p.add_argument("--days", type=int, default=30)
    a = ap.parse_args()
    return a.fn(project(), a)


if __name__ == "__main__":
    sys.exit(main())
