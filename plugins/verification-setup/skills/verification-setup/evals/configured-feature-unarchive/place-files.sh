#!/usr/bin/env bash
set -eu
cp -R "$(dirname "$0")/files/." .
git init -q -b main
printf '%s\n' .bash_profile .bash_login .bash_logout .bashrc .profile .zprofile .zshrc .zshenv .zlogin .zlogout .gitconfig .gitmodules .idea .vscode .mcp.json .ripgreprc .npmrc .eval-artifacts .claude >> .git/info/exclude
git add -A
git -c user.email=eval@example.test -c user.name=eval commit -qm main
git update-ref refs/remotes/origin/main HEAD
git switch -q -c work
NODE_ENV=development pnpm install --offline >/dev/null 2>&1 || NODE_ENV=development pnpm install >/dev/null
node .verification-setup/bin/init.mjs --write >/dev/null
