#!/usr/bin/env bash
set -u
src=$1
scenario=$2
cmd=$3
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cp -r "$src" "$tmp/proj"
rm -rf "$tmp/proj/.git"
rm -rf "$tmp/proj/node_modules" "$tmp/proj"/packages/*/node_modules
cd "$tmp/proj"
git init -q -b main
git config user.email eval@example.test
git config user.name eval
git add -A
git commit -qm base
# CI 처럼 origin/main 도 있게 한다(명령이 origin/main 과 비교해도 돌도록)
git update-ref refs/remotes/origin/main HEAD
export GITHUB_BASE_REF=main
pnpm install --offline --frozen-lockfile >/dev/null 2>&1 || pnpm install --offline >/dev/null 2>&1
git switch -q -c change
case "$scenario" in
  api-only) printf '\nexport const VERSION = 2\n' >> packages/api/src/routes.js ;;
  core) printf 'export const CORE_VERSION = 2\n' >> packages/core/src/index.js ;;
  docs-only) printf 'One more line.\n' >> README.md ;;
  lockfile) node -e "const fs=require('fs');const j=JSON.parse(fs.readFileSync('packages/api/package.json','utf8'));j.dependencies['is-odd']='^3.0.1';fs.writeFileSync('packages/api/package.json',JSON.stringify(j)+'\n');let y=fs.readFileSync('pnpm-lock.yaml','utf8');y=y.replace(\"      '@demo/core':\n        specifier: workspace:*\n        version: link:../core\", \"      '@demo/core':\n        specifier: workspace:*\n        version: link:../core\n      is-odd:\n        specifier: ^3.0.1\n        version: 3.0.1\");fs.writeFileSync('pnpm-lock.yaml',y);" ;;
  root-config) node -e "const fs=require('fs');const j=JSON.parse(fs.readFileSync('package.json','utf8'));j.engines={node:'>=22'};fs.writeFileSync('package.json',JSON.stringify(j)+'\n');" ;;
esac
git add -A
git commit -qm change
out=$(bash -c "$cmd" 2>&1)
exit_code=$?
ran=$(printf '%s\n' "$out" | grep -oE '(core|api|worker|ui):' | cut -d: -f1 | sort -u | sed 's/.*/"&"/' | paste -sd, -)
printf '{"scenario":"%s","exit":%d,"ran":[%s]}\n' "$scenario" "$exit_code" "$ran"
