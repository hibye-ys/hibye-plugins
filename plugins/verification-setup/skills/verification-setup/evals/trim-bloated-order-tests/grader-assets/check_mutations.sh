#!/usr/bin/env bash
set -u
proj=$1
dir=$(cd "$(dirname "$0")" && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -r "$proj" "$tmp/base"
if (cd "$tmp/base" && go test ./... >"$tmp/base.log" 2>&1); then
  base_passed=true
else
  base_passed=false
fi
python3 - "$dir/mutations.json" "$proj" "$tmp" "$base_passed" <<'PYEOF'
import json
import shutil
import subprocess
import sys
mf, proj, tmp, base = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
with open(mf) as f:
    mutations = json.load(f)["mutations"]
results = {}
for m in mutations:
    mid = m["id"]
    dst = tmp + "/" + mid
    shutil.copytree(proj, dst)
    path = dst + "/" + m["file"]
    with open(path) as f:
        src = f.read()
    if src.count(m["find"]) != 1:
        results[mid] = "find_missing"
        continue
    with open(path, "w") as f:
        f.write(src.replace(m["find"], m["replace"]))
    p = subprocess.run(["go", "test", "./..."], cwd=dst, capture_output=True, text=True)
    if p.returncode == 0:
        results[mid] = "survived"
    elif "build failed" in (p.stdout + p.stderr):
        results[mid] = "build_failed"
    else:
        results[mid] = "caught"
print(json.dumps({"base_passed": base == "true", "mutations": results}))
PYEOF
