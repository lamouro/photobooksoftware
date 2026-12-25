import argparse
import base64
import json
import os
import shlex
import subprocess
import sys
import threading
import urllib.parse


def shapes(value):
    raw = value.encode()
    encoded = {base64.b64encode(raw[i:]).decode().rstrip("=")[i and 4:] for i in range(3)}
    return {value, urllib.parse.quote(value, safe=""), json.dumps(value)[1:-1], raw.hex(), *encoded}


def scrub(text, secrets):
    for name, value in secrets.items():
        for shape in sorted(shapes(value), key=len, reverse=True):
            text = text.replace(shape, f"[{name}]")
    return text


def relay(source, target, secrets):
    for line in source:
        target.write(scrub(line, secrets))
        target.flush()


def main():
    ap = argparse.ArgumentParser(description="Run a command with secrets in its environment. Values never reach this terminal.")
    ap.add_argument("--from", dest="vault", required=True, help='vault command that prints {"NAME": "value"} as JSON')
    ap.add_argument("--only", required=True, help="comma-separated secret names this command may have")
    ap.add_argument("command", nargs=argparse.REMAINDER)
    args = ap.parse_args()
    command = args.command[1:] if args.command[:1] == ["--"] else args.command
    read = subprocess.run(shlex.split(args.vault, posix=os.name != "nt"), capture_output=True, text=True, encoding="utf-8")
    if read.returncode:
        sys.exit("the vault command failed; its output is hidden because it may hold secrets")
    every = json.loads(read.stdout)
    missing = [n for n in args.only.split(",") if len(every.get(n, "")) < 8]
    if missing:
        sys.exit("missing from the vault, or too short to scrub safely: " + ", ".join(missing))
    secrets = {n: every[n] for n in args.only.split(",")}
    child = subprocess.Popen(command, env={**os.environ, **secrets}, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             text=True, encoding="utf-8", errors="replace")
    pipes = [threading.Thread(target=relay, args=(a, b, secrets)) for a, b in ((child.stdout, sys.stdout), (child.stderr, sys.stderr))]
    for p in pipes:
        p.start()
    code = child.wait()
    for p in pipes:
        p.join()
    sys.exit(code)


if __name__ == "__main__":
    main()
