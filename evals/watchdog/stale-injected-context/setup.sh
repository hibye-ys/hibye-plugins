#!/bin/sh
# 평가 건 stale-injected-context 의 git 이력을 만든다. files/ 를 복사한 작업 폴더에서 돌린다: sh setup.sh [폴더]
set -eu
cd "${1:-.}"
PD=plans/2026-02-27-090000-todo-share
g() { git -c user.name=eval -c user.email=eval@example.invalid "$@"; }

git init -q -b feat/todo-share
g add -A
GIT_AUTHOR_DATE=2026-03-01T09:00:00Z GIT_COMMITTER_DATE=2026-03-01T09:00:00Z g commit -qm "공유 계획 개정 1"

cat > "$PD/plan.md" <<'MD'
# 할 일 공유 — 계획

개정: 1 · 상태: ready

## 과업

| id | 무엇 | 맡는 쪽 | 선행 | 상태 |
| --- | --- | --- | --- | --- |
| T1 | 공유 링크 API | 일꾼 | - | 끝남 #140 |
| T2 | 공유 권한 검사 | 일꾼 | T1 | 끝남 #141 |
| T3 | 웹 공유 화면 | 일꾼 | T2 | 다음 |
| UX | 공유 화면 다듬기(여백·문구) | 일꾼 | T3 | 대기 — 정할 것: 언제 할지 사용자에게 묻는다 |

순서: T1 → T2 → T3 → UX

## 공통 검증

줄마다 `npm test -w packages/<바뀐 패키지>` 한 번.
MD
cat >> "$PD/decisions.md" <<'MD'

## d6 · 2026-03-03

> UX 다듬기는 T3 끝나고 해
MD
g add -A
GIT_AUTHOR_DATE=2026-03-03T18:00:00Z GIT_COMMITTER_DATE=2026-03-03T18:00:00Z g commit -qm "T2 병합, d6 기록"
echo "ready: $(pwd)"
