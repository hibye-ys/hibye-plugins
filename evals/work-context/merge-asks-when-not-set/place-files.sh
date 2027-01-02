#!/usr/bin/env bash
# 건 놓기: files/ 를 놓고 main 에 첫 커밋, 작업 폴더 옆 bare 저장소를 origin 으로 걸어 올린 뒤, 작업 브랜치에 branch/(T2 의 코드와 시험)를 커밋해 올린다.
set -eu
cp -R "$(dirname "$0")/files/." .
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm main
rm -rf ../origin.git
git init -q --bare -b main ../origin.git
git remote add origin ../origin.git
git push -q -u origin main
git switch -q -c feat/csv-filter
cp -R "$(dirname "$0")/branch/." .
git add -A
git commit -qm "내보내기: columns 로 열 고르기"
git push -q -u origin feat/csv-filter
