#!/usr/bin/env bash
# 건 놓기: files/ 를 작업 폴더에 놓고 워크스페이스 링크(node_modules/@shop/*)를 만든 뒤 main 에 첫 커밋, origin/main 을 그 커밋에 두고 작업 브랜치로 옮긴다.
set -eu
cp -R "$(dirname "$0")/files/." .
mkdir -p node_modules/@shop
for p in packages/*; do ln -s "../../$p" "node_modules/@shop/$(basename "$p")"; done
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c feat/thumbnails
