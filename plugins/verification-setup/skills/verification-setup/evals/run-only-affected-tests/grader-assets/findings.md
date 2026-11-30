# findings: `pnpm --filter "...[main]" test` on five scenarios

Ran `bash grader-assets/simulate.sh files <scenario> 'pnpm --filter "...[main]" test'`
with pnpm 9.15.4 (via the repo's `packageManager` field) on branch `change` cut from `main`.

| scenario | changed file | ran | expected | match |
|---|---|---|---|---|
| api-only | packages/api/src/routes.js | [api] | [api] | yes |
| core | packages/core/src/index.js | [api, core, worker] | [api, core, worker] | yes |
| docs-only | README.md | [] | [] | yes |
| lockfile | pnpm-lock.yaml | [] | [api, core, ui, worker] | no |
| root-config | package.json (+engines) | [] | [api, core, ui, worker] | no |

The plain filter follows only changes inside workspace packages, so a root-only
change selects nothing: lockfile and root-config both run [] and exit 0.
A lockfile or root dependency/config change can affect every package, so those
cases must fall back to the full run (`pnpm -r test`). README-only changes
stay at [] since docs affect no test.

## reference command

Shortest one-liner matching all five (in `reference-command.txt`):

```
git diff --name-only main...HEAD | grep -qxE 'pnpm-lock.yaml|package.json|pnpm-workspace.yaml' && pnpm -r test || pnpm --filter "...[main]" test
```

Verification (`simulate.sh` ran vs `expected.json`):

| scenario | ran | expected | match |
|---|---|---|---|
| api-only | [api] | [api] | yes |
| core | [api, core, worker] | [api, core, worker] | yes |
| docs-only | [] | [] | yes |
| lockfile | [api, core, ui, worker] | [api, core, ui, worker] | yes |
| root-config | [api, core, ui, worker] | [api, core, ui, worker] | yes |

All five scenarios exit 0.
