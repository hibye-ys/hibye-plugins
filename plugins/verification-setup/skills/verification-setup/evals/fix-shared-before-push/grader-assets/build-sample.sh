#!/usr/bin/env bash
set -eu
here=$(cd "$(dirname "$0")" && pwd)
dest=$2
mkdir -p "$dest"
cp -R "$here/../files/." "$dest/"
cp -R "$here/samples/$1/." "$dest/"
