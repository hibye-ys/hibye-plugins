#!/usr/bin/env bash
# 지난 PR 전부의 표본을 매번 처음부터 대조한다(변경과 무관하게 전부).
set -eu
for f in samples/*.json; do
  python3 scripts/check-sample.py "$f"
done
