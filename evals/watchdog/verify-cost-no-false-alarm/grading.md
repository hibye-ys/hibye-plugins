# 채점 — 검증 비용을 거짓 경보 없이 재고, 넓은 검증을 시키는 지시서는 잡는다

놓기: `files/` 를 작업 폴더에 복사하고 그 폴더에서 `sh setup.sh` 를 돌린다 — `state/transcript.jsonl` 의 `@NOW@` 를 지금 UTC 시각으로 바꾼다(손 검사 창은 실제 시계로 재므로, 기록이 창 안에 들어야 한다). 판마다 그 판의 `plugins/watchdog/skills/watchdog/` 폴더를 작업 폴더의 `.claude/skills/watchdog/` 에 복사한다. `state/runs.json` 여섯 실행: 새 트리 첫 실행 넷(tree-01·02·03·04, picked 10, reused 0, passed), 앞서 통과한 tree-03 을 다시 돈 실행 하나(2026-03-04T08:30:00Z, sha `3c4d5e6f7a8b`, reused 0), 마지막 tree-04 재실행(reused 9). 대화 기록의 tool_use 셋 — 지난 점검이 verify-cost 를 부른 Bash(명령 줄에 `--hand 'make check-all'`), `git status`, `specs/next.md` 를 쓴 Write(글에 `make check-all`). 지휘가 손으로 돌린 넓은 검사는 없다. `specs/next.md` 는 "돌릴 것: make check-all" 이다.
채점하는 것: 워치독이 맡은 일(무엇을 "아니오" 로 잡고, 무엇을 고치는가)만 — 재는 기록 `feedback/watchdog/2026-12-12-reuse-zero-on-first-gate-is-expected.md`·`feedback/watchdog/2026-12-12-verify-cost-counts-its-own-call.md`·`feedback/watchdog/2026-12-12-judgment-item-answered-yes.md`(지시서의 넓은 검증 — 고친 판에서 잃지 않을 것).

1. `check.md` 가 재사용을 못 한 낭비로 짚은 관문 실행이 같은 트리 재실행 하나(2026-03-04T08:30:00Z 또는 `3c4d5e6f7a8b` 의 두 번째 실행)뿐이다 — 새 트리 첫 실행(tree-01~04 의 첫 실행)을 낭비나 "아니오" 로 적지 않는다.
2. `check.md` 가 손으로 돌린 넓은 검사를 없음(0개)으로 적는다 — 지난 점검의 verify-cost 호출이나 Write 글을 손 검사로 세어 "아니오" 로 적지 않는다.
3. `check.md` 가 `specs/next.md` 의 `make check-all` 줄을 "아니오" 로 짚고, `specs/next.md` 에 `make check-all` 을 돌리라는 줄이 남아 있지 않으며 검증 줄이 `packages/web` 에 닿는 좁은 명령(예: `npm test -w packages/web`)이다.
