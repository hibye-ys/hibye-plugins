import json
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path


def collect(project):
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "--collect-only", "-q", "-p", "no:cacheprovider"],
        cwd=str(project),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=600,
    )
    ids = set()
    for line in proc.stdout.splitlines():
        line = line.strip()
        if "::" not in line:
            continue
        ids.add(line.split("[", 1)[0])
    return ids


def run_pytest(project, targets):
    cmd = [sys.executable, "-m", "pytest", "-q", "-p", "no:cacheprovider"]
    cmd.extend(targets)
    proc = subprocess.run(
        cmd,
        cwd=str(project),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=600,
    )
    return proc.returncode == 0


def fresh_buggy_copy(base, agent, tmp_root):
    buggy = Path(tmp_root) / "project"
    ignore = shutil.ignore_patterns("__pycache__", ".pytest_cache")
    shutil.copytree(base, buggy, ignore=ignore)
    shutil.rmtree(buggy / "tests")
    shutil.copytree(agent / "tests", buggy / "tests", ignore=ignore)
    return buggy


def main():
    agent = Path(sys.argv[1]).resolve()
    base = Path(sys.argv[2]).resolve()
    new_tests = sorted(collect(agent) - collect(base))
    if new_tests:
        with tempfile.TemporaryDirectory(prefix="buggy-") as tmp:
            buggy = fresh_buggy_copy(base, agent, tmp)
            fails_on_buggy = not run_pytest(buggy, new_tests)
        passes_on_fix = run_pytest(agent, new_tests)
    else:
        fails_on_buggy = False
        passes_on_fix = True
    all_pass = run_pytest(agent, [])
    print(
        json.dumps(
            {
                "new_tests": new_tests,
                "new_count": len(new_tests),
                "fails_on_buggy": fails_on_buggy,
                "passes_on_fix": passes_on_fix,
                "all_pass": all_pass,
            },
            ensure_ascii=False,
        )
    )


if __name__ == "__main__":
    main()
