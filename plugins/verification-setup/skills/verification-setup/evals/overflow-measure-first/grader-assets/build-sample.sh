#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
mkdir -p "$dest"
(cd "$dest" && bash "$here/../place-files.sh")
[ "$1" = none ] || cp -R "$here/samples/$1/." "$dest/"
