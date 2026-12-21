#!/usr/bin/env bash
# 바뀐 모듈과 그 모듈에 닿는(의존하는) 모듈을 실제 project 의존으로 고른다.
set -eu
target=$1
cd "$(dirname "$0")/.."
modules=$(sed -n 's/.*include //p' settings.gradle | tr -d "'" | tr ',' ' ')
deps=""
for m in $modules; do
  for d in $(grep -oE "project\(':[a-z]+'\)" "$m/build.gradle" 2>/dev/null | sed "s/project('//;s/')//"); do
    deps="$deps $m:$d"
  done
done
selected=$target
changed=1
while [ $changed -eq 1 ]; do
  changed=0
  for pair in $deps; do
    from=${pair%%:*}; to=${pair##*:}
    case " $selected " in *" $to "*) 
      case " $selected " in *" $from "*) ;;
      *) selected="$selected $from"; changed=1 ;;
    esac ;;
    esac
  done
done
for m in $selected; do echo "$m"; done | sort -u
