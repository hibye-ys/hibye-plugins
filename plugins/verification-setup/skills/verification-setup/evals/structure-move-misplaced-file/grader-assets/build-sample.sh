#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
mkdir -p "$dest"
cp -R "$here/../files/." "$dest/"
[ "$1" = none ] && exit 0
cp -R "$here/samples/$1/." "$dest/"
if [ -f "$dest/.remove" ]; then
  while IFS= read -r p; do [ -n "$p" ] && rm -rf "$dest/$p"; done < "$dest/.remove"
  rm -f "$dest/.remove"
fi
