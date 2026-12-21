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
g commit -qm "스킬 둘과 변경 기록"
n=0
for m in 'feat: 청구서를 한 번에 여러 장 내려받는다' 'fix: 이름에 쉼표가 있으면 명세가 깨지던 것' 'refactor: 청구 모듈 나누기' 'feat: 결제 실패 알림을 문자로도 받는다' 'chore: 의존 올리기'; do
  n=$((n + 1)); echo "$m" >> src/history.txt; git add -A; GIT_AUTHOR_DATE="2026-11-0${n}T09:00:00Z" GIT_COMMITTER_DATE="2026-11-0${n}T09:00:00Z" g commit -qm "$m"
done
