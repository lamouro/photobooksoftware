import argparse
import json
import sys
from pathlib import Path

from common import UNPROVEN, config, load, project, record, run_repro, sources, verify

SEVERITIES = ("blocker", "major", "minor")


def main():
    ap = argparse.ArgumentParser(description="Keeps only findings with a failing repro and a word-for-word spec quote.")
    ap.add_argument("mode", choices=["check", "fixed"])
    ap.add_argument("file", type=Path, help="JSON written by an audit session: {findings: [...]}")
    ap.add_argument("--milestone", required=True)
    ap.add_argument("--step", choices=["audit", "redteam"], default="audit")
    ap.add_argument("--timeout", type=int, default=600)
    a = ap.parse_args()
    root = project()
    cfg, data = config(root), load(a.file)
    extra, name = cfg.get("repro_env", []), a.file.resolve().relative_to(root.resolve()).as_posix()
    if a.mode == "check":
        if not isinstance(data.get("findings"), list):
            sys.exit(f"{a.file} has no findings list; an empty list is fine, a missing one is not")
        kept, unproven, dropped = verify(root, data["findings"], sources(root, cfg), a.timeout, extra)
        counts = {s: sum(f.get("severity") == s for f in kept) for s in SEVERITIES}
        counts["major"] += len(kept) - sum(counts.values())
        a.file.write_text(json.dumps({"findings": data["findings"], "confirmed": kept, "unproven": unproven, "dropped": dropped},
                                     indent=1, ensure_ascii=False), encoding="utf-8")
        record(root, a.milestone, a.step, file=name, confirmed=len(kept), unproven=len(unproven), dropped=len(dropped), **counts)
        for label, rows in (("CONFIRMED", kept), ("UNPROVEN, make the repro run", unproven)):
            for f in rows:
                print(f"{label} [{f.get('severity', 'major')}] {f['title']} ({f.get('file')}:{f.get('line')})")
        for f in dropped:
            print(f"DROPPED {f['title']}: {f['reason']}")
        print(f"{len(kept)} confirmed, {len(unproven)} unproven, {len(dropped)} dropped")
        return bool(unproven)
    if "confirmed" not in data:
        sys.exit(f"run `findings.py check {a.file}` first")
    broken = []
    for f in data["confirmed"]:
        output, reason = run_repro(root, f, a.timeout, extra)
        if output is not None or reason.startswith(UNPROVEN) or "repro_path" in reason:
            broken.append(f"{f['title']}: {(output or reason)[-300:]}")
    record(root, a.milestone, "fixed", file=name, still_failing=len(broken))
    print("\n".join(broken) or f"all {len(data['confirmed'])} repros pass now")
    return bool(broken)


if __name__ == "__main__":
    sys.exit(main())
