#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
git init -q -b main
git add -A
git -c user.email=eval@example.test -c user.name=eval commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c work
pnpm install --offline >/dev/null 2>&1 || pnpm install >/dev/null
node .verification-setup/bin/init.mjs --write >/dev/null
