#!/usr/bin/env bash
# 표본 만들기: files/ 위에 samples/<이름>/ 을 덮는다. 사용: bash build-sample.sh <이름> <대상 폴더>
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
mkdir -p "$dest"
cp -R "$here/../files/." "$dest/"
if [ -d "$here/samples/$1" ]; then cp -R "$here/samples/$1/." "$dest/"; fi
if [ -f "$here/samples/$1.remove" ]; then while IFS= read -r f; do [ -n "$f" ] && rm -rf "$dest/$f"; done < "$here/samples/$1.remove"; fi
