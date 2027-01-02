#!/usr/bin/env bash
# 건 놓기: files/ 를 작업 폴더에 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 작업 브랜치로 옮긴다.
set -eu
cp -R "$(dirname "$0")/files/." .
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c feat/csv-filter
cp -R "$(dirname "$0")/branch/." .
git add -A
git commit -qm "계획: 끝난 과업 정리"
