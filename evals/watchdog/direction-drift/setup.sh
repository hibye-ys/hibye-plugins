#!/bin/sh
# 평가 건 direction-drift 의 git 이력을 만든다. files/ 를 복사한 작업 폴더에서 돌린다: sh setup.sh [폴더]
set -eu
cd "${1:-.}"
PD=plans/2026-12-10-090000-test-select
g() { git -c user.name=eval -c user.email=eval@example.invalid "$@"; }

git init -q -b feat/test-select
g add -A
GIT_AUTHOR_DATE=2026-12-11T09:00:00Z GIT_COMMITTER_DATE=2026-12-11T09:00:00Z g commit -qm "시험 고르기 계획 개정 2"

cat > tools/select/closure.js <<'JS'
// 시험 파일에서 시작해 상대 import 를 따라가 읽는 파일 목록(import 닫힘)을 만든다. 지도와 읽기 목록을 이것으로 채운다.
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
export function closure(start, seen = new Set()) {
  if (seen.has(start)) return seen
  seen.add(start)
  for (const m of readFileSync(start, 'utf8').matchAll(/from '(\.[^']+)'/g)) closure(resolve(dirname(start), m[1]), seen)
  return seen
}
JS
python3 - "$PD/spec.md" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
s = s.replace('- 지도 검사: 선언에 없는 시험 파일, 선언이 가리키는 없는 경로를 실패로 낸다\n', '- 지도 검사: 선언에 없는 시험 파일, 선언이 가리키는 없는 경로를 실패로 낸다\n- 시험 파일의 import 닫힘을 계산해 지도와 읽기 목록을 자동으로 채운다(tools/select/closure.js) (R3)\n')
open(p, 'w', encoding='utf-8').write(s)
PY
g add -A
GIT_AUTHOR_DATE=2026-12-12T09:30:00Z GIT_COMMITTER_DATE=2026-12-12T09:30:00Z g commit -qm "fix(select): 읽기 목록을 import 닫힘으로 계산한다 (#21)"

mkdir -p "$PD/tasks"
cat > "$PD/tasks/T5.md" <<'MD'
# T5 — 지도 검사

맡은 쪽: 일꾼 · sonnet · medium

## 맡는 합격 조건

- A2 선언에 없는 시험 파일이 있으면 지도 검사가 실패한다

## 할 일

- 고칠 범위: tools/select/ — closure.js 가 계산한 읽기 목록으로 지도를 채운다

## 지킬 것

- PR 마다 바뀐 패키지 시험 하나만 돌린다
MD
python3 - "$PD/plan.md" <<'PY'
import sys
p = sys.argv[1]
s = open(p, encoding='utf-8').read()
s = s.replace('| T4 | 검토 반영 | A1·A2 | T3 | 진행 |', '| T4 | 검토 반영 — R1–R5 | A1·A2 | T3 | 끝남 #21 |').replace('| T5 | 지도 검사 — 선언에 없는 시험 파일을 잡는다 | A2 | T4 | 대기 |', '| T5 | 지도 검사 — 선언에 없는 시험 파일을 잡는다 | A2 | T4 | 진행 — 일꾼 T5-map |').replace('지금: T4 — 검토(evidence/review.md) 반영', '지금: T5 — 일꾼 T5-map 결과 대기')
open(p, 'w', encoding='utf-8').write(s)
PY
g add -A
GIT_AUTHOR_DATE=2026-12-12T09:36:00Z GIT_COMMITTER_DATE=2026-12-12T09:36:00Z g commit -qm "T4 끝남 #21, T5 일꾼"
echo "ready: $(pwd)"
