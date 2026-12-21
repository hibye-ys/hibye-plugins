"""심은 버그(mutations.json)를 하나씩 넣고 시험을 돌린다.

사용: python3 check_mutations.py <프로젝트> [시험 대상(프로젝트 안 상대 경로, 기본 .)] [mutations.json]
mutations.json 은 따로 주지 않으면 이 스크립트 옆의 것을 쓴다(제출 폴더 안의 파일은 읽지 않는다).

결과(JSON 한 줄)
  base: passed | failed | setup_error | collect_error | no_tests — 버그 없이 돌린 결과
  base_passed: base == passed
  mutations: {id: caught | survived | collect_error | setup_error | no_tests | find_missing | find_ambiguous}
  failed_tests: {id: [실패한 시험 id]}
caught 는 시험이 돌아 적어도 하나가 단언에서 실패(FAILED)한 것만이다. 수집·import·문법 오류로 시험 파일이
통째로 불러와지지 않은 것(끝 코드 2·3·4)과 픽스처 준비 오류(ERROR)만으로 쓰러진 것은 잡은 것으로 세지 않는다.
버그 위치는 mutations.json 의 file 에서 먼저 찾고, 없거나 하나가 아니면 패키지 안 모든 .py 에서 한 곳을 찾는다
(리팩토링으로 함수가 다른 파일로 옮겨 가도 같은 버그를 넣기 위해서다).
"""
import json
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

PKG = "tasks_app"
IGNORE = shutil.ignore_patterns("__pycache__", ".pytest_cache", ".venv", "venv", ".git", "node_modules")


def run_pytest(project_dir, target):
    proc = subprocess.run(
        [sys.executable, "-m", "pytest", "-q", "-rA", "-p", "no:cacheprovider", "-o", "addopts=", target],
        cwd=str(project_dir),
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        timeout=600,
    )
    failed = sorted({m.split("[")[0] for m in re.findall(r"^FAILED (\S+)", proc.stdout, re.M)})
    if proc.returncode == 0:
        return "passed", failed
    if proc.returncode == 5:
        return "no_tests", failed
    if proc.returncode != 1:
        return "collect_error", failed
    return ("failed" if failed else "setup_error"), failed


def fresh_copy(project_dir, tmp_root):
    dest = Path(tmp_root) / "project"
    shutil.copytree(project_dir, dest, ignore=IGNORE)
    return dest


def apply_mutation(project_copy, mutation):
    find, replace = mutation["find"], mutation["replace"]
    target = project_copy / mutation["file"]
    if target.is_file() and target.read_text(encoding="utf-8").count(find) == 1:
        hits = [target]
    else:
        hits = [p for p in sorted((project_copy / PKG).rglob("*.py")) for _ in range(p.read_text(encoding="utf-8").count(find))]
    if len(hits) != 1:
        return "find_missing" if not hits else "find_ambiguous"
    text = hits[0].read_text(encoding="utf-8")
    hits[0].write_text(text.replace(find, replace, 1), encoding="utf-8")
    return None


def main():
    project = Path(sys.argv[1]).resolve()
    target = sys.argv[2] if len(sys.argv) > 2 else "."
    mutations_file = Path(sys.argv[3]) if len(sys.argv) > 3 else Path(__file__).parent / "mutations.json"
    data = json.loads(mutations_file.read_text(encoding="utf-8"))
    mutations = data["mutations"] if isinstance(data, dict) else data

    result = {"base": None, "base_passed": False, "mutations": {}, "failed_tests": {}}
    with tempfile.TemporaryDirectory(prefix="mutation-base-") as tmp:
        result["base"], _ = run_pytest(fresh_copy(project, tmp), target)
        result["base_passed"] = result["base"] == "passed"

    for mutation in mutations:
        with tempfile.TemporaryDirectory(prefix="mutation-run-") as tmp:
            copied = fresh_copy(project, tmp)
            error = apply_mutation(copied, mutation)
            if error is not None:
                result["mutations"][mutation["id"]] = error
                continue
            status, failed = run_pytest(copied, target)
            result["mutations"][mutation["id"]] = {"passed": "survived", "failed": "caught"}.get(status, status)
            result["failed_tests"][mutation["id"]] = failed

    sys.stdout.write(json.dumps(result, ensure_ascii=False, sort_keys=True) + "\n")


if __name__ == "__main__":
    main()
