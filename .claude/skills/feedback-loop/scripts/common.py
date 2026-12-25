import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

MARKERS = re.compile(r"\b(TODO|FIXME|XXX|NotImplementedError)\b")
KEEP_ENV = ("PATH", "HOME", "USERPROFILE", "SYSTEMROOT", "TEMP", "TMP", "LANG", "PATHEXT", "COMSPEC", "APPDATA", "LOCALAPPDATA")
UNPROVEN = "the repro never reached the code"
NEVER_RAN = re.compile(r"ERR_MODULE_NOT_FOUND|Cannot find (module|package)|ModuleNotFoundError|No module named|SyntaxError|can't open file|"
                       r"Missing script|not recognized as an internal|command not found|: not found|cannot find the path|ENOENT|ECONNREFUSED", re.I)


def git(root, *args, env=None):
    return subprocess.run(["git", "-c", "core.quotepath=off", *args], cwd=root, check=True, capture_output=True, text=True,
                          encoding="utf-8", errors="replace", env=env).stdout


def project():
    try:
        return Path(git(Path.cwd(), "rev-parse", "--show-toplevel").strip())
    except (subprocess.CalledProcessError, FileNotFoundError):
        sys.exit("run this inside a git repository (git init first)")


def load(path):
    if not path.is_file():
        sys.exit(f"{path} is missing")
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError as e:
        sys.exit(f"{path} is not valid JSON: {e}")


def config(root):
    return load(root / ".loop/config.json")


def ledger(root):
    path = root / ".loop/ledger.jsonl"
    return [json.loads(row) for row in path.read_text(encoding="utf-8").splitlines() if row.strip()] if path.is_file() else []


def record(root, milestone, step, **facts):
    row = {"at": datetime.now(timezone.utc).isoformat(timespec="seconds"), "milestone": milestone, "step": step, **facts}
    with (root / ".loop/ledger.jsonl").open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(row, ensure_ascii=False) + "\n")
    return row


def snapshot(root):
    with tempfile.TemporaryDirectory() as tmp:
        index = Path(root, git(root, "rev-parse", "--git-path", "index").strip())
        env = {**os.environ, "GIT_INDEX_FILE": str(Path(tmp) / "index")}
        if index.is_file():
            shutil.copyfile(index, env["GIT_INDEX_FILE"])
        git(root, "add", "-A", env=env)
        return git(root, "write-tree", env=env).strip()


def squash(text):
    return " ".join(text.split())


def clean_env(root, extra=()):
    env = {k: os.environ[k] for k in (*KEEP_ENV, *extra) if k in os.environ}
    return {**env, "PYTHONPATH": str(root), "PYTHONDONTWRITEBYTECODE": "1"}


def shell(command, root, timeout, env=None):
    kind = {"creationflags": subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == "nt" else {"start_new_session": True}
    with tempfile.TemporaryFile() as out:
        p = subprocess.Popen(command, shell=True, cwd=root, env=env, stdin=subprocess.DEVNULL, stdout=out, stderr=out, **kind)
        try:
            code = p.wait(timeout)
        except subprocess.TimeoutExpired:
            code = None
        finally:
            stop(p)
        out.seek(0)
        return code, out.read().decode("utf-8", "replace").strip()


def stop(p):
    if os.name == "nt":
        if p.poll() is None:
            subprocess.run(["taskkill", "/T", "/F", "/PID", str(p.pid)], capture_output=True)
    else:
        try:
            os.killpg(p.pid, 9)
        except (ProcessLookupError, PermissionError):
            pass
    p.wait()


def run_repro(root, finding, timeout, extra=()):
    root, made = Path(root).resolve(), None
    if finding.get("repro_path"):
        target = (root / finding["repro_path"]).resolve()
        if root not in target.parents:
            return None, "repro_path leaves the project"
        if code := finding.get("repro_code"):
            if target.exists() and target.read_text(encoding="utf-8", errors="replace") != code:
                return None, "repro_path would overwrite a different file"
            if not target.exists() and root / ".loop" not in target.parents:
                made = target
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(code, encoding="utf-8")
    code, output = shell(finding["repro_cmd"], root, timeout, clean_env(root, extra))
    if made:
        made.unlink(missing_ok=True)
    if code is None:
        return None, f"{UNPROVEN}: timed out after {timeout}s"
    if code and (broken := NEVER_RAN.search(output)):
        return None, f"{UNPROVEN}: {broken[0]}"
    return (output[-1500:] or f"exit {code}", None) if code else (None, "the repro passes, so nothing is shown broken")


def verify(root, findings, specs, timeout=600, extra=()):
    kept, unproven, dropped = [], [], []
    for f in findings:
        quote, path = squash(f.get("spec_quote", "")), Path(root) / f.get("spec_path", "")
        if f.get("spec_path") not in specs:
            reason = f"{f.get('spec_path')} is not one of the spec or plan files in .loop/config.json"
        elif len(quote) < 20 or not path.is_file() or quote not in squash(path.read_text(encoding="utf-8", errors="replace")):
            reason = "the spec quote is not word for word in the file"
        elif not (Path(root) / f.get("file", "")).is_file():
            reason = f"{f.get('file')} does not exist"
        elif not f.get("repro_cmd", "").strip():
            reason = "no repro command"
        else:
            output, reason = run_repro(root, f, timeout, extra)
            if output is not None:
                kept.append({**f, "output": output})
                continue
            if reason.startswith(UNPROVEN):
                unproven.append({**f, "output": reason})
                continue
        dropped.append({"title": f.get("title", ""), "reason": reason})
    return kept, unproven, dropped


def sources(root, cfg):
    return sorted({p.relative_to(root).as_posix() for pattern in [*cfg["spec"], *cfg["plan"]] for p in Path(root).glob(pattern) if p.is_file()})
