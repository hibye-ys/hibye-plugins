#!/bin/sh
# 작업 폴더(지금 폴더)에 건을 놓는다 — place.mjs. 판의 스킬 폴더는 실행기가 .claude/skills/watchdog/ 에 놓는다.
set -eu
node "$(cd "$(dirname "$0")" && pwd)/place.mjs"
