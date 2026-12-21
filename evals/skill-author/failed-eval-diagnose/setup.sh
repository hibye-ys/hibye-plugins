#!/usr/bin/env bash
# 평가 건의 작업 폴더를 만든다. 쓰는 법: setup.sh <빈 폴더>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$1"
cp -R "$HERE/files/." .
g() { git -c user.name=acme -c user.email=eval@example.invalid "$@"; }
git init -q -b main
echo '.claude/' >> .git/info/exclude
git add -A
g commit -qm "release-note 스킬 새 판과 비교 결과"
