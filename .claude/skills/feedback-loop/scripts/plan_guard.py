import argparse
import json
import re
import sys

from common import config, load, project, record, sources

MARKS = {"built as planned", "built differently", "not built", "plan is wrong", "deferred"}


def plan_ids(root, cfg):
    plans = sources(root, {"spec": [], "plan": cfg["plan"]})
    return sorted({m[0] for p in plans for m in re.finditer(cfg["id_pattern"], (root / p).read_text(encoding="utf-8"))})


def coverage(ids, cov, orders):
    problems = [f"plan item {i} is not mapped to a work item or deferred" for i in ids if not cov.get(i)]
    mapped = set()
    for i, v in cov.items():
        if i not in ids:
            problems.append(f"coverage names {i}, which is not in the plan")
        if isinstance(v, dict):
            if not v.get("deferred") or not str(v.get("reason", "")).strip():
                problems.append(f"{i} is deferred without a reason")
        else:
            mapped |= set(v)
    problems += [f"coverage names unknown work item {o}" for o in sorted(mapped - orders)]
    return problems + [f"work item {o} builds no plan item" for o in sorted(orders - mapped)]


def readback(ids, marks):
    problems = []
    for i in ids:
        m = marks.get(i) or {}
        if m.get("mark") not in MARKS:
            problems.append(f"plan item {i} has no valid mark (got {m.get('mark')!r})")
        elif not str(m.get("evidence", "")).strip():
            problems.append(f"plan item {i}: every mark needs evidence (a test, a file:line)")
        elif m["mark"] == "plan is wrong" and not (m.get("new_text") and m.get("reason")):
            problems.append(f"plan item {i}: a correction needs new_text and reason")
    return problems


def main():
    ap = argparse.ArgumentParser(description="Checks that nothing in the plan was skipped.")
    ap.add_argument("mode", choices=["coverage", "readback"])
    ap.add_argument("--milestone")
    a = ap.parse_args()
    root = project()
    cfg, cov = config(root), load(root / ".loop/coverage.json")
    ids, items = plan_ids(root, cfg), load(root / ".loop/done.json")["items"]
    if not ids:
        sys.exit(f"no plan ids match id_pattern {cfg['id_pattern']!r} in {cfg['plan']}")
    if a.mode == "coverage":
        problems, facts = coverage(ids, cov, {i["id"] for i in items}), {}
        a.milestone = "SETUP"
    else:
        if not a.milestone:
            sys.exit("--milestone is required")
        mine = {i["id"] for i in items if i["milestone"] == a.milestone}
        ids = [i for i in ids if isinstance(cov.get(i), list) and mine & set(cov[i])]
        if not ids:
            sys.exit(f"no plan items belong to {a.milestone}")
        marks = load(root / f".loop/readback-{a.milestone}.json")
        problems = readback(ids, marks)
        facts = {"off_plan": sum((marks.get(i) or {}).get("mark") in ("built differently", "not built") for i in ids)}
    record(root, a.milestone, a.mode, plan_items=len(ids), problems=len(problems), **facts)
    print(json.dumps({"plan_items": len(ids), "ok": not problems, **facts, "problems": problems[:200]}, indent=1, ensure_ascii=False))
    return bool(problems)


if __name__ == "__main__":
    sys.exit(main())
