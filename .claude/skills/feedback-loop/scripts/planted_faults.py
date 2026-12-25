import json
import sys

from common import config, load, project, record, shell


def main():
    root = project()
    cfg, faults, lock = config(root), load(root / ".loop/faults.json"), root / ".loop/faults.lock"
    if lock.exists():
        old = load(lock)
        (root / old["file"]).write_bytes(old["original"].encode("utf-8"))
        lock.unlink()
        print(f"restored {old['file']} after an interrupted run")
    bad = []
    for test in sorted({f["test"] for f in faults}):
        if shell(test, root, cfg.get("check_timeout", 1800))[0] != 0:
            sys.exit(f"this test must pass before faults are planted: {test}")
    for f in faults:
        path = root / f["file"]
        original = path.read_bytes().decode("utf-8")
        if original.count(f["find"]) != 1:
            bad.append(f"{f['name']}: the line it quotes was found {original.count(f['find'])} times in {f['file']}; update the fault")
            continue
        lock.write_text(json.dumps({"file": f["file"], "original": original}), encoding="utf-8")
        try:
            path.write_bytes(original.replace(f["find"], f["replace"]).encode("utf-8"))
            code, _ = shell(f["test"], root, cfg.get("check_timeout", 1800))
        finally:
            path.write_bytes(original.encode("utf-8"))
            lock.unlink()
        if code == 0:
            bad.append(f"{f['name']}: the tests still pass with this fault in {f['file']}")
    record(root, "WHOLE", "faults", planted=len(faults), missed=len(bad))
    print("\n".join(bad) or f"all {len(faults)} planted faults were caught")
    return bool(bad)


if __name__ == "__main__":
    sys.exit(main())
