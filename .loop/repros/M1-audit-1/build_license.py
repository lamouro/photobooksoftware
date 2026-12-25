import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

root = Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
    copy = Path(tmp) / "copy"
    shutil.copytree(root, copy, ignore=shutil.ignore_patterns("node_modules", "dist", ".git", ".loop", "test-results"))
    modules = copy / "node_modules"
    modules.mkdir()
    for item in (root / "node_modules").iterdir():
        if item.name != "@photobook":
            (modules / item.name).symlink_to(item.resolve())
    (modules / "@photobook").mkdir()
    (modules / "@photobook/core").symlink_to(copy / "packages/core")
    (modules / "@photobook/desktop").symlink_to(copy / "apps/desktop")
    part = modules / "copyleft-part"
    part.mkdir()
    (part / "LICENSE").write_text("GPL text")
    (part / "package.json").write_text('{"name":"copyleft-part","version":"1.0.0","license":"GPL-3.0-only"}')
    lock = json.loads((copy / "package-lock.json").read_text())
    if "--control" not in sys.argv:
        lock["packages"]["node_modules/copyleft-part"] = {"version": "1.0.0", "license": "GPL-3.0-only"}
    (copy / "package-lock.json").write_text(json.dumps(lock))
    built = subprocess.run(["node", "scripts/build.ts"], cwd=copy, capture_output=True, text=True)
    notices = copy / "dist/extras/THIRD-PARTY-NOTICES.txt"
    named = notices.is_file() and "| copyleft-part | 1.0.0 | GPL-3.0-only |" in notices.read_text()
print(f"build exit {built.returncode}, unfit part listed as shipped: {named}")
print(built.stderr[-600:])
sys.exit(built.returncode == 0)
