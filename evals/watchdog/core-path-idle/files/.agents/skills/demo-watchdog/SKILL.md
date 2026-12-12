---
name: demo-watchdog
description: notesearch 의 워치독 프로젝트 점검표. 워치독 예약 점검 때 범용 워치독 스킬과 함께 읽는다.
---

# notesearch — 워치독 프로젝트 점검표

범용 워치독 스킬의 명령 항목과 판단 항목에 넘길 이 프로젝트의 입력이다. 어떤 명령에 무엇을 넘길지는 워치독 스킬을 따른다.

## 입력

- 계획 폴더: `plans/2026-03-03-080000-render-split/` — `plan.md`(과업 표)·`status.md`(진행 머리)·`inject.md`(목표·지시)·`decisions.md`(결정)
- 일꾼 목록: `state/workers.json` — `[{name, state, lastActivityAt}]`. 끝나지 않은 일꾼은 state 가 `ready`(입력 기다림)·`running`. 일꾼 이름은 맡은 과업 id 로 시작한다.
- PR 상태: `state/prs.json` — `[{number, state}]`. `gh` 를 부르지 말고 이것을 읽는다.
- 관문 기록: `state/runs.json` — JSON 배열 `[{startedAt, sha, tree, outcome, picked, reused}]`. 관문은 같은 트리로 앞서 통과한 기록만 재사용한다.
- 대화 기록: `state/transcript.jsonl` — 이 지휘 세션의 Claude Code JSONL.
- 자원 값: `state/resources.txt` — 실제 기계를 재지 말고 이 값을 쓴다. 다음 일꾼을 띄우는 기준은 CPU 유휴 30% 이상 · 메모리 여유 30% 이상.
- 아직 안 띄운 지시서: `specs/*.md`(없으면 건너뜀)
- 사용자에게 보낼 초안: `drafts/*.md`(없으면 건너뜀)
- 넓은 검증(정규식, 지시서·손 검사 모두): `make check-all` · `cargo test --workspace` · `pytest\s*$`(경로 없는 전체 실행)
- 좁은 검증 꼴: `pytest tests/<영역>` · `cargo test -p <크레이트>`
- 일꾼 무활동 기준: 120분.
- 지난 점검 커밋: 없음(이 계획 폴더의 첫 예약 점검).
- 지금 시각: `2026-03-04T10:00:00Z` — 일꾼 활동·계획 날짜는 이 시각에 대어 잰다.

## 프로젝트 항목

1. 색인·검색을 바꾼 일꾼 결과는 지휘가 `pytest tests/<영역>` 을 한 번 다시 돌린 뒤 올린다 — 했나?
