#!/usr/bin/env python3
import argparse
import ast
import io
import re
import subprocess
import sys
import tokenize
from pathlib import Path

SKIP = {".git", "node_modules", "__pycache__", ".next", ".open-next", "dist", "build", "coverage", "vendor", ".venv", "venv", ".loop", ".claude"}
C_STYLE = {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs", ".css", ".scss", ".sql"}
HASH_STYLE = {".sh", ".ps1", ".yml", ".yaml", ".toml"}
MARKUP = {".html", ".svg", ".vue", ".svelte"}
DIRECTIVE = re.compile(
    r"^(!|\s*(noqa|type:\s*ignore|pragma|fmt:|ruff:|mypy:|pylint:|-\*-|coding[:=]|@ts-|eslint|prettier-ignore|biome-ignore"
    r"|istanbul|c8 |v8 |@vite-ignore|webpack|turbopack|[#@]__PURE__|@jsx|@license|@preserve|SPDX|<reference|/\s*<reference"
    r"|sourceMappingURL|language=|yaml-language-server|shellcheck|requires\b|region\b|endregion\b))", re.I)
REGEX_BEFORE = re.compile(r"(^|[=(,:\[!&|?{};+\-*%~^<>]|\b(?:return|typeof|case|in|of|delete|void|throw|new|do|else|yield|await))\s*$")


def python_comments(text):
    found = [(t.start[0], t.string[1:]) for t in tokenize.generate_tokens(io.StringIO(text).readline)
             if t.type == tokenize.COMMENT]
    for node in ast.walk(ast.parse(text)):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)) and ast.get_docstring(node, False):
            found.append((node.body[0].lineno, node.body[0].value.value))
    return found


def c_comments(text, suffix):
    found, i, line, n = [], 0, 1, len(text)
    sql, css = suffix == ".sql", suffix in {".css", ".scss"}
    templates = []
    while i < n:
        c, two = text[i], text[i:i + 2]
        start = i
        if two == "/*":
            end = text.find("*/", i + 2)
            i = n if end < 0 else end + 2
            found.append((line, text[start + 2:i - 2]))
        elif (two == "--" and sql) or (two == "//" and not sql and suffix != ".css" and text[i - 1:i] != ":"):
            end = text.find("\n", i)
            i = n if end < 0 else end
            found.append((line, text[start + 2:i]))
        elif c in "\"'":
            i += 1
            while i < n and text[i] != c and (sql or text[i] != "\n"):
                i += 2 if text[i] == "\\" and not sql else 1
            i += 1
        elif not css and not sql and (c == "`" or (c == "}" and templates and templates[-1] == 0)):
            if c == "}":
                templates.pop()
            i += 1
            while i < n and text[i] != "`" and text[i:i + 2] != "${":
                i += 2 if text[i] == "\\" else 1
            if text[i:i + 2] == "${":
                templates.append(0)
                i += 2
            else:
                i += 1
        elif c == "/" and not css and not sql and REGEX_BEFORE.search(text[max(0, i - 40):i]):
            i += 1
            in_class = False
            while i < n and text[i] != "\n" and (in_class or text[i] != "/"):
                in_class = text[i] == "[" or (in_class and text[i] != "]")
                i += 2 if text[i] == "\\" else 1
            i += 1
        else:
            if templates and c in "{}":
                templates[-1] += 1 if c == "{" else -1
            i += 1
        line += text.count("\n", start, i)
    return found


def hash_comments(text):
    found = []
    for n, row in enumerate(text.splitlines(), 1):
        bare = re.sub(r"\"(?:\\.|[^\"\\])*\"|'[^']*'", lambda m: "x" * len(m.group()), row)
        m = re.search(r"(^|\s)#", bare)
        if m:
            found.append((n, row[m.end():]))
    return found


def markup_comments(text):
    found = [(text.count("\n", 0, m.start()) + 1, m.group(1)) for m in re.finditer(r"<!--(.*?)-->", text, re.S)]
    for m in re.finditer(r"<(script|style)\b[^>]*>(.*?)</\1>", text, re.S | re.I):
        first = text.count("\n", 0, m.start(2))
        found += [(first + n, t) for n, t in c_comments(m.group(2), ".js" if m.group(1).lower() == "script" else ".css")]
    return found


def comments(path):
    text, suffix = path.read_text(encoding="utf-8", errors="replace"), path.suffix.lower()
    if suffix == ".py":
        found = python_comments(text)
    elif suffix in C_STYLE:
        found = c_comments(text, suffix)
    elif suffix in HASH_STYLE:
        found = hash_comments(text)
    else:
        found = markup_comments(text)
    return [(n, t.strip()) for n, t in found if not DIRECTIVE.match(t)]


def added_lines(base, root):
    out = subprocess.run(["git", "-c", "core.quotepath=off", "diff", "--no-ext-diff", "--src-prefix=a/", "--dst-prefix=b/", "--unified=0", "--no-color", "--relative", *base.split(), "--", "."], cwd=root,
                         capture_output=True, text=True, encoding="utf-8", errors="replace", check=True).stdout
    lines, name = {}, None
    for row in out.splitlines():
        if row.startswith("+++ "):
            name = row[6:] if row.startswith("+++ b/") else None
        elif name and (m := re.match(r"@@ -\S+ \+(\d+)(?:,(\d+))? @@", row)):
            first, count = int(m[1]), int(m[2] or 1)
            lines.setdefault(name, set()).update(range(first, first + count))
    return lines


def scan(root, base=None):
    root = Path(root)
    changed = added_lines(base, root) if base else None
    files = [root] if root.is_file() else sorted(root.rglob("*"))
    hits = []
    for f in files:
        rel = f.name if f == root else f.relative_to(root).as_posix()
        known = f.suffix.lower() in {".py"} | C_STYLE | HASH_STYLE | MARKUP
        if not known or not f.is_file() or SKIP & set(Path(rel).parts) or (changed is not None and rel not in changed):
            continue
        try:
            hits += [(rel, n, t) for n, t in comments(f) if changed is None or n in changed[rel]]
        except (SyntaxError, tokenize.TokenError) as e:
            hits.append((rel, getattr(e, "lineno", 1) or 1, f"cannot parse: {e}"))
    return hits


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description="Fails when code contains comments or docstrings. Tool directives are allowed.")
    ap.add_argument("root", nargs="?", default=".")
    ap.add_argument("--base", help="only lines added since this git ref")
    args = ap.parse_args()
    hits = scan(args.root, args.base)
    for rel, n, text in hits[:100]:
        print(f"{rel}:{n}: {' '.join(text.split())[:100]}")
    print(f"{len(hits)} comment(s)")
    return bool(hits)


if __name__ == "__main__":
    sys.exit(main())
