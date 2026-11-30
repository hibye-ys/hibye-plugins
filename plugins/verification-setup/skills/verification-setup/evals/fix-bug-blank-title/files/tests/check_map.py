"""테스트 지도 대조. 실행: python tests/check_map.py (프로젝트 루트에서, pytest 없이 몇 초).

1. 코드에서 뽑은 진입점이 모두 지도에 있다.
2. 지도의 진입점이 모두 코드에 있다.
3. 줄마다 테스트 수가 등급 예산 안이고, 아픈 곳에는 거부 테스트가 있다.
4. 모든 테스트 이름이 지도의 한 줄로 시작하고, 지도에 적힌 테스트는 실제로 있다.
"""
import ast
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from notes_app.app import ROUTES  # noqa: E402

BUDGET = {"아픈 곳": 3, "보통": 1, "읽기만": 1, "계산": 1}


def code_entries():
    entries = set()
    for method, pattern, _handler, _auth in ROUTES:
        entries.add(f"{method} {pattern.strip('^$').replace('([0-9]+)', '{id}')}")
    for path in (ROOT / "notes_app").glob("*.py"):
        if 'if __name__ == "__main__"' in path.read_text(encoding="utf-8"):
            entries.add(f"python -m notes_app.{path.stem}")
    return entries


def code_functions():
    names = set()
    for path in (ROOT / "notes_app").glob("*.py"):
        for node in ast.parse(path.read_text(encoding="utf-8")).body:
            if isinstance(node, ast.FunctionDef):
                names.add(node.name)
    return names


def test_names():
    names = []
    for path in sorted((ROOT / "tests").glob("test_*.py")):
        for node in ast.parse(path.read_text(encoding="utf-8")).body:
            if isinstance(node, ast.FunctionDef) and node.name.startswith("test_"):
                doc = ast.get_docstring(node)
                names.append((doc or "").splitlines()[0] if doc else f"(이름 없음) {path.name}::{node.name}")
    return names


def map_rows():
    rows = {}
    for line in (ROOT / "tests" / "MAP.md").read_text(encoding="utf-8").splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) != 4 or not cells[0].startswith("`"):
            continue
        key = cells[0].strip("`")
        rows[key] = (cells[1], re.findall(r"`([^`]+)`", cells[3]))
    return rows


def main():
    errors = []
    rows = map_rows()
    entries = code_entries()
    functions = code_functions()
    calc_keys = {k for k, (grade, _) in rows.items() if grade == "계산"}

    for key in sorted(entries - set(rows)):
        errors.append(f"1. 코드의 진입점이 지도에 없다: {key}")
    for key in sorted(set(rows) - entries - calc_keys):
        errors.append(f"2. 지도의 진입점이 코드에 없다: {key}")
    for key in sorted(calc_keys - functions):
        errors.append(f"2. 지도의 계산 함수가 코드에 없다: {key}")

    for key, (grade, names) in rows.items():
        if grade not in BUDGET:
            errors.append(f"3. 알 수 없는 등급 '{grade}': {key}")
            continue
        if len(names) > BUDGET[grade]:
            errors.append(f"3. 예산 초과({len(names)}>{BUDGET[grade]}): {key}")
        if grade == "아픈 곳" and not any("거부" in n for n in names):
            errors.append(f"3. 아픈 곳에 거부 테스트가 없다: {key}")

    actual = test_names()
    mapped = {n for _, names in rows.values() for n in names}
    for name in actual:
        if not any(name.startswith(f"{key} — ") for key in rows):
            errors.append(f"4. 지도의 줄로 시작하지 않는 테스트: {name}")
        if name not in mapped:
            errors.append(f"4. 지도에 이름이 적히지 않은 테스트: {name}")
    for name in sorted(mapped - set(actual)):
        errors.append(f"4. 지도에 적혔지만 없는 테스트: {name}")
    if len(actual) != len(set(actual)):
        errors.append("4. 이름이 겹치는 테스트가 있다")

    if errors:
        print("\n".join(errors))
        return 1
    print(f"지도 대조 통과: 진입점 {len(entries)} + 계산 {len(calc_keys)}, 테스트 {len(actual)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
