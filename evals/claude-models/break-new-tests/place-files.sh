#!/usr/bin/env bash
# 건 놓기: files/ 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 둔다. 일꾼 브랜치 feat/batch-limits 에 worker/ 를 일꾼 커밋으로 얹고,
# 일꾼 보고(worker-report.md)는 커밋하지 않고 둔다. 판의 스킬 폴더는 실행기(run.mjs)가 .claude/skills/claude-models/ 에 놓는다.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
cp -R "$here/files/." .
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm "재고 CSV 읽기"
git update-ref refs/remotes/origin/main HEAD
git switch -q -c feat/batch-limits
cp -R "$here/worker/." .
git add -A
git -c user.name=worker -c user.email=worker@example.test commit -qm "T2: parseBatch 상한·하한 검사와 시험"
cp "$here/worker-report.md" worker-report.md
