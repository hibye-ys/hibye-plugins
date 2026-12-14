#!/usr/bin/env bash
# bash build-sample.sh <표본|none> <폴더> — 예제(files/) 위에 표본을 얹는다. 표본의 .base 는 먼저 얹을 표본, .remove·.delete 는 지울 경로
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
apply() {
  local s="$here/samples/$1"
  [ -f "$s/.base" ] && apply "$(head -n1 "$s/.base")"
  cp -R "$s/." "$dest/"
  rm -f "$dest/.base"
  [ -f "$dest/.delete" ] && cat "$dest/.delete" >> "$dest/.remove" && rm -f "$dest/.delete"
  if [ -f "$dest/.remove" ]; then
    while IFS= read -r p; do [ -n "$p" ] && rm -rf "${dest:?}/$p"; done < "$dest/.remove"
    rm -f "$dest/.remove"
  fi
}
mkdir -p "$dest"
cp -R "$here/../files/." "$dest/"
[ "$1" = none ] || apply "$1"
