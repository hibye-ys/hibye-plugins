import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def run_pytest(project_dir, test_target):
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", str(test_target)],
        cwd=str(project_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=600,
    )
    return proc.returncode == 0


def fresh_copy(project_dir, tmp_root):
    dest = Path(tmp_root) / "project"
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(project_dir, dest)
    return dest


def main():
    project = Path(sys.argv[1]).resolve()
    tests = Path(sys.argv[2]).resolve()
    if tests.is_dir():
        mutations_file = tests / "mutations.json"
    else:
        mutations_file = tests.parent / "mutations.json"
    if not mutations_file.exists():
        mutations_file = Path(__file__).parent / "mutations.json"
    mutations = json.loads(mutations_file.read_text(encoding="utf-8"))

    result = {"base_passed": False, "mutations": {}}
    with tempfile.TemporaryDirectory(prefix="mutation-base-") as tmp:
        copied = fresh_copy(project, tmp)
        result["base_passed"] = run_pytest(copied, tests)

    for mutation in mutations:
        with tempfile.TemporaryDirectory(prefix="mutation-run-") as tmp:
            copied = fresh_copy(project, tmp)
            target = copied / mutation["file"]
            try:
                text = target.read_text(encoding="utf-8")
            except FileNotFoundError:
                result["mutations"][mutation["id"]] = "find_missing"
                continue
            if text.count(mutation["find"]) != 1:
                result["mutations"][mutation["id"]] = "find_missing"
                continue
            target.write_text(
                text.replace(mutation["find"], mutation["replace"], 1),
                encoding="utf-8",
            )
            if run_pytest(copied, tests):
                result["mutations"][mutation["id"]] = "survived"
            else:
                result["mutations"][mutation["id"]] = "caught"

    sys.stdout.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
