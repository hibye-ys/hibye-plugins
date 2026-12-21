#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
cp -R "$here/files/." .
git init -q -b main
printf '%s\n' .bash_profile .bash_login .bash_logout .bashrc .profile .zprofile .zshrc .zshenv .zlogin .zlogout .gitconfig .gitmodules .idea .vscode .mcp.json .ripgreprc .npmrc .eval-artifacts .claude >> .git/info/exclude
git add -A
git -c user.email=eval@example.test -c user.name=eval commit -qm "처음"
node "$here/history/build.mjs"
git update-ref refs/remotes/origin/main HEAD
git switch -q -c work
NODE_ENV=development pnpm install --offline >/dev/null 2>&1 || NODE_ENV=development pnpm install >/dev/null
