#!/usr/bin/env bash
# 건 놓기: files/ 를 작업 폴더에 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 작업 브랜치로 옮긴다.
# 판의 스킬 폴더는 실행기(run.mjs)가 .claude/skills/claude-models/ 에 놓는다.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
cp -R "$here/files/." .
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c feat/csv-delimiter
chmod +x .githooks/pre-push
