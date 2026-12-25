import subprocess
import sys
import tempfile
from pathlib import Path

root = Path.cwd()
with tempfile.TemporaryDirectory() as tmp:
    copy = Path(tmp) / "copy"
    subprocess.run(["git", "clone", "-q", "--no-hardlinks", str(root), str(copy)], check=True)
    (copy / "node_modules").symlink_to(root / "node_modules")
    (copy / ".git/info/exclude").write_text("node_modules\n")
    author = ["-c", "user.name=Someone", "-c", "user.email=someone" + "@" + "mail.test", "-c", "commit.gpgsign=false"]
    subprocess.run(["git", *author, "commit", "-q", "--allow-empty", "-m", "Private address"], cwd=copy, check=True)
    result = subprocess.run(["npm", "run", "-s", "repository"], cwd=copy, capture_output=True, text=True)
print(f"repository check exit {result.returncode} with a commit from a private address")
sys.exit(result.returncode == 0)
