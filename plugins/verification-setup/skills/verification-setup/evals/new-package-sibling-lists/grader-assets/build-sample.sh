#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
mkdir -p "$dest"
cp -R "$here/../files/." "$dest/"
if [ "$1" != none ]; then
  cp -R "$here/samples/$1/." "$dest/"
  if [ -f "$dest/.delete" ]; then
    while read -r f; do [ -n "$f" ] && rm -f "$dest/$f"; done < "$dest/.delete"
    rm -f "$dest/.delete"
  fi
fi
