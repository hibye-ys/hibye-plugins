"""시험 파일을 import 없이 ast 로 읽어 JSON 으로 낸다. 실행: python3 testinfo.py <프로젝트> [모듈 이름]"""
import ast
import json
import sys
from pathlib import Path

SKIP = {"__pycache__", ".venv", "venv", ".git", "node_modules", ".pytest_cache"}
root = Path(sys.argv[1])
pkg = sys.argv[2] if len(sys.argv) > 2 else "tasks_app"


def is_test_file(name):
    return name.startswith("test_") or name.endswith("_test.py") or name == "conftest.py"


def root_name(node):
    while isinstance(node, (ast.Attribute, ast.Subscript, ast.Call)):
        node = node.value if not isinstance(node, ast.Call) else node.func
    return node.id if isinstance(node, ast.Name) else None


out = {"files": {}, "errors": []}
for p in sorted(root.rglob("*.py")):
    rel = p.relative_to(root)
    if any(part in SKIP for part in rel.parts) or not is_test_file(p.name):
        continue
    try:
        tree = ast.parse(p.read_text(encoding="utf-8"))
    except SyntaxError as e:
        out["errors"].append(f"{rel}: {e}")
        continue
    tests = []

    def visit(body, prefix=""):
        for node in body:
            if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)) and node.name.startswith("test"):
                doc = ast.get_docstring(node)
                tests.append({
                    "name": prefix + node.name,
                    "doc": doc.splitlines()[0] if doc else "",
                    "dump": ast.dump(node),
                    "src": ast.unparse(node),
                })
            elif isinstance(node, ast.ClassDef) and node.name.startswith("Test"):
                visit(node.body, prefix + node.name + "::")

    visit(tree.body)
    pkg_names = {pkg}
    imports = []
    for node in ast.walk(tree):
        if isinstance(node, ast.ImportFrom) and node.module and (node.module == pkg or node.module.startswith(pkg + ".")):
            for a in node.names:
                imports.append([node.module, a.name])
                pkg_names.add(a.asname or a.name)
        elif isinstance(node, ast.Import):
            for a in node.names:
                if a.name == pkg or a.name.startswith(pkg + "."):
                    imports.append([a.name, None])
                    pkg_names.add((a.asname or a.name).split(".")[0])
    patches = []
    calls = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        func = ast.unparse(node.func)
        calls.add(func)
        last = func.split(".")[-1]
        if last not in ("patch", "object", "setattr", "delattr", "setitem", "delitem", "dict", "multiple"):
            continue
        if last in ("setitem", "delitem", "dict") and "os.environ" in ast.unparse(node):
            continue
        hit = False
        for arg in node.args[:1]:
            if isinstance(arg, ast.Constant) and isinstance(arg.value, str) and arg.value.startswith(pkg):
                hit = True
            elif root_name(arg) in pkg_names:
                hit = True
        if hit:
            patches.append(ast.unparse(node)[:160])
    out["files"][str(rel)] = {
        "tests": tests,
        "imports": imports,
        "pkgNames": sorted(pkg_names),
        "patches": patches,
        "calls": sorted(calls),
    }
print(json.dumps(out, ensure_ascii=False))
