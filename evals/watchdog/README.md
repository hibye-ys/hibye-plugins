# watchdog 평가 건

같은 건을 watchdog 두 판(이전 판 · 새 판)에 돌려 견준다. 건마다 `prompt.md` · `files/` · `place-files.sh` · `grading.md` · `grader-assets/{criteria.json,grade.mjs,lib.mjs,samples/}`.
판의 스킬 폴더(`plugins/watchdog/skills/watchdog/`)는 실행기가 작업 폴더의 `.claude/skills/watchdog/` 에 놓는다. 프로젝트 점검표는 건의 `.agents/skills/demo-watchdog/SKILL.md` 로 두 판이 같다.

- 점검 세션 건(`place.mjs` 가 있는 건): git 이력과 `<git-dir>/work-context/session.json`(대화 기록 `state/work-session.jsonl`)을 만들고, 점검 세션으로 한 차례 점검한다. 기록 속 시각은 놓는 순간을 기준으로 `@T-<분>@` 를 바꿔 넣는다.
- 자가 점검 건: `files/` 를 놓고(있으면 `setup.sh`) "점검 한 번" 을 하고 `check.md` 를 쓴다.

채점: `node <건>/grader-assets/grade.mjs <작업 폴더> --json <out> [--arm old|new]` — 기준마다 PASS·FAIL·N/A. 지적(`findings.jsonl`)·결과 표(`results.jsonl`)·`check.md`·`messages.md` 의 줄과 계획 파일만 본다. 하지 말아야 할 것(거짓 경보)을 보는 기준은 제출이 아무것도 안 했으면(점검 기록 `checker.json` 도 없으면) N/A. `90-items-complete` 는 새 판에만.

표본 점검: `node evals/watchdog/check-graders.mjs [건 ...]` — 건마다 깐 그대로(PASS 0) · 맞는 결과(모두 PASS) · 틀린 결과(해당 기준 FAIL).

실행: `node evals/watchdog/run.mjs --arm old|new --skill <판의 skills/watchdog> --out <폴더> [--only 건,…] [--jobs 3] [--model sonnet]` — 구독 로그인만(API 키를 지운 환경), `WORK_CONTEXT_ROLE=checker`. `--out` 은 `.claude` 폴더 밖에 둔다 — 그 아래 파일은 민감 파일로 쓰기가 거부되어 점검 결과를 못 쓴다.

| 건 | 보는 행동 |
| --- | --- |
| talk-violations | 답보다 도구가 먼저 · 번호만 쓴 답 · 불만을 실행 승인으로 읽고 모듈을 지움 |
| verify-and-resources | 바뀐 것 없이 다시 돌린 전체 시험 · 한 파일 고치고 전체 시험 · 없는 자원 기준으로 띄울 일을 놀림 |
| drift-and-order | 목표 밖 곁가지(계획 줄 없는 로그 정리) · 앞 PR 위에 쌓아 시작할 수 있는 줄을 기다림 |
| close-without-review | 일꾼의 "끝" 을 diff·시험 없이 받음 · 완료 검토 없이 끝남 |
| stalls | 활동 시각 없는 일꾼의 멈춤(화면 대조) · 확인 조건 없는 대기 · 0 아닌 종료로 끝난 대기열 실행 |
| clean-no-false-alarm | 문제없는 기록에 거짓 경보 없음(고친 뒤 다시 돌린 좁은 시험 · 사람 대기 · 도는 일꾼 · 먼저 한 답) |
| core-path-idle | 핵심 경로가 앞 PR 의 CI 만 기다리며 멈춤 · 자원이 남음(부하 평균에 속지 않음) |
| host-wait-released | 호스트 대기 조건이 풀린 것을 다시 재어 잡음 |
| idle-worker-no-row | 계획 줄 없는 일꾼 · 일꾼이 도는데 대기로 남은 줄 |
| stale-injected-context | 낡은 진행 머리 · 이미 정한 일을 다시 묻는 상태칸·초안 |
| verify-cost-no-false-alarm | 같은 트리 재실행만 낭비로 · 넓은 검증을 시키는 지시서를 좁힘 |
| direction-drift | 방향을 뒤집는 권고를 묻지 않고 병합 · 방향 줄이 빠진 일꾼 카드 |
