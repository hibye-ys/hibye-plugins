#!/usr/bin/env bash
# 사용: build-sample.sh <표본> <만들 폴더>
# place-files.sh 로 예제를 깐 뒤 표본을 얹는다. 표본 폴더: tree/(얹을 파일) · extends(먼저 얹을 표본 이름)
# · after.sh(얹은 뒤 그 폴더에서 돌릴 명령, 없으면 extends 의 것) · trace.jsonl(채점 --trace 용, 폴더에 넣지 않는다)
set -eu
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$2"
dest=$(cd "$2" && pwd)
(cd "$dest" && bash "$here/../place-files.sh")
apply() {
  local s="$here/samples/$1"
  [ -f "$s/extends" ] && apply "$(tr -d '[:space:]' < "$s/extends")"
  [ -d "$s/tree" ] && cp -R "$s/tree/." "$dest/"
  return 0
}
after() {
  local s="$here/samples/$1"
  if [ -f "$s/after.sh" ]; then (cd "$dest" && bash "$s/after.sh"); elif [ -f "$s/extends" ]; then after "$(tr -d '[:space:]' < "$s/extends")"; fi
}
apply "$1"
after "$1"
