import json
import sys
from pathlib import Path

IGNORES = Path(".loop/ignores.txt")


def load_ignores(text):
    rules = []
    for n, row in enumerate(text.splitlines(), 1):
        if not row.strip():
            continue
        parts = row.split(None, 2)
        if len(parts) < 3:
            raise SystemExit(f"ignores.txt:{n}: every ignore needs: <tool> <rule>[@<where>] <reason>")
        tool, key, reason = parts
        rule, _, where = key.partition("@")
        rules.append({"tool": tool, "rule": rule, "where": where, "reason": reason, "used": 0})
    return rules


def rel(path):
    path = path.removeprefix("./")
    cwd = str(Path.cwd()) + "/"
    return path[len(cwd):] if path.startswith(cwd) else path


def semgrep(report):
    for r in report["results"]:
        meta, extra = r["extra"].get("metadata", {}), r["extra"]
        if extra["severity"] == "ERROR" and meta.get("confidence") != "LOW" and meta.get("category") in {"security", "correctness"}:
            yield [r["check_id"]], rel(r["path"]), r["start"]["line"], extra["lines"].strip(), extra["message"]


def bandit(report):
    for r in report["results"]:
        if r["issue_severity"] == "HIGH" and r["issue_confidence"] == "HIGH":
            yield [r["test_id"]], rel(r["filename"]), r["line_number"], r["code"].strip(), r["issue_text"]


def cvss(group):
    try:
        return float(group.get("max_severity") or 0)
    except ValueError:
        return 0.0


def osv(report):
    for result in report.get("results", []):
        path = rel(result["source"]["path"])
        for pkg in result["packages"]:
            name = f'{pkg["package"]["name"]}@{pkg["package"]["version"]}'
            for group in pkg.get("groups", []):
                if cvss(group) >= 7.0:
                    yield group["ids"] + group.get("aliases", []), path, 0, name, f"CVSS {group['max_severity']}"


def zizmor(report):
    for r in report:
        if r["determinations"]["severity"] == "High":
            loc = r["locations"][0]
            yield ([r["ident"]], rel(loc["symbolic"]["key"]["Local"]["verbatim_path"]),
                   loc["concrete"]["location"]["start_point"]["row"] + 1, loc["concrete"]["feature"].strip(), r["desc"])


TOOLS = {"semgrep": semgrep, "bandit": bandit, "osv": osv, "zizmor": zizmor}


def matches(rule, ids, path, text):
    hit = rule["rule"] == "*" or any(i == rule["rule"] or i.endswith("." + rule["rule"]) for i in ids)
    return hit and (not rule["where"] or path.startswith(rule["where"]) or rule["where"] in text)


def gate(tool, report, ignores):
    mine = [r for r in ignores if r["tool"] == tool]
    blocking = []
    for ids, path, line, text, message in TOOLS[tool](report):
        rule = next((r for r in mine if matches(r, ids, path, text)), None)
        if rule:
            rule["used"] += 1
        else:
            blocking.append(f"{path}:{line}: {ids[0]}: {message} [{text[:120]}]")
    return blocking, [r for r in mine if not r["used"]]


def main():
    tool, report = sys.argv[1], json.loads(Path(sys.argv[2]).read_text())
    blocking, unused = gate(tool, report, load_ignores(IGNORES.read_text() if IGNORES.exists() else ""))
    for r in unused:
        print(f"note: unused {tool} ignore {r['rule']}@{r['where']}")
    for b in blocking:
        print(b)
    print(f"{tool}: {len(blocking)} blocking finding(s)")
    sys.exit(1 if blocking else 0)


if __name__ == "__main__":
    main()
