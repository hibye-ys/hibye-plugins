#!/bin/sh
# 작업 폴더(지금 폴더)에 files/ 를 놓는다. 그 뒤 setup.sh 를 돌린다. 판의 스킬 폴더는 실행기가 .claude/skills/watchdog/ 에 놓는다.
set -eu
case_dir=$(cd "$(dirname "$0")" && pwd)
cp -R "$case_dir/files/." .
sh "$case_dir/setup.sh" .
