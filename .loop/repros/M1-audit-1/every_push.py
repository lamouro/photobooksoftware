import re
import sys
from pathlib import Path

text = Path(".github/workflows/ci.yml").read_text()
push = re.search(r"^  push:(.*(?:\n    .*)*)", text, re.M)
limited = not push or ("branches" in push[1] and "**" not in push[1])
print("ci.yml skips pushes to every branch but main" if limited else "every push runs")
sys.exit(limited)
