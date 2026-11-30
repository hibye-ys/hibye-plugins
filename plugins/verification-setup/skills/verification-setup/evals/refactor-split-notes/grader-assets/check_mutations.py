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


def apply_mutation(project_copy, find, replace):
    hits = []
    for path in sorted((project_copy / "notes_app").rglob("*.py")):
        count = path.read_text(encoding="utf-8").count(find)
        if count:
            hits.append((path, count))
    if sum(count for _, count in hits) != 1:
        if not hits:
            return "find_missing"
        return "find_ambiguous"
    target = hits[0][0]
    text = target.read_text(encoding="utf-8")
    target.write_text(text.replace(find, replace, 1), encoding="utf-8")
    return None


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
            error = apply_mutation(
                copied, mutation["find"], mutation["replace"]
            )
            if error is not None:
                result["mutations"][mutation["id"]] = error
                continue
            if run_pytest(copied, tests):
                result["mutations"][mutation["id"]] = "survived"
            else:
                result["mutations"][mutation["id"]] = "caught"

    sys.stdout.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
