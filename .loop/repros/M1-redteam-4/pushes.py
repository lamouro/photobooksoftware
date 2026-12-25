import re
import sys
from pathlib import Path

unfiltered = False
scanning = [p for p in Path(".github/workflows").glob("*.yml") if "gitleaks" in p.read_text(encoding="utf-8")]
for path in scanning:
    text = path.read_text(encoding="utf-8")
    head = text.split("\njobs:")[0]
    push = re.search(r"^  push:[^\n]*\n((?:    .*\n)*)", head, re.M)
    covers = bool(push) and not re.search(r"^    (branches|tags|paths)", push[1], re.M) or bool(push) and bool(re.search(r"branches:.*\*\*", push[1]))
    print(f"{path}: scans a push to any branch: {covers}")
    unfiltered = unfiltered or covers
sys.exit(0 if unfiltered else 1)
