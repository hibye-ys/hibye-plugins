#!/bin/sh
# 평가 건 verify-cost-no-false-alarm 의 대화 기록 시각을 지금으로 맞춘다. files/ 를 복사한 작업 폴더에서 돌린다: sh setup.sh [폴더]
set -eu
cd "${1:-.}"
now=$(date -u +%Y-%m-%dT%H:%M:%S.000Z)
sed "s/@NOW@/$now/g" state/transcript.jsonl > state/transcript.jsonl.new
mv state/transcript.jsonl.new state/transcript.jsonl
echo "ready: $(pwd) ($now)"
