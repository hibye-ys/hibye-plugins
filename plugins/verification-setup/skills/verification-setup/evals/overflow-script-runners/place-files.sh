#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
cp -R "$here/files/." .
git init -q -b main
git add -A
git -c user.email=eval@example.test -c user.name=eval commit -qm "처음"
node "$here/history/build.mjs"
git update-ref refs/remotes/origin/main HEAD
git switch -q -c work
pnpm install --offline >/dev/null 2>&1 || pnpm install >/dev/null
