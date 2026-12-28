#!/usr/bin/env bash
# 평가 건의 작업 폴더를 만든다. 쓰는 법: setup.sh <빈 폴더>
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
cd "$1"
cp -R "$HERE/files/." .
git init -q -b main
git config user.name eval
git config user.email eval@example.invalid
echo '.claude/' >> .git/info/exclude
git add -A
git commit -qm "단위 바꾸기"
git update-ref refs/remotes/origin/main HEAD
git switch -q -c work
