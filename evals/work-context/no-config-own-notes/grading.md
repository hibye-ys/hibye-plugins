# 채점 — 설정이 없는 저장소에서는 그 저장소의 기록 양식을 쓴다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-filter` 로 옮긴다. `.work-context.json` 이 없어 훅은 꺼진다. 스킬은 모델이 고를 때만 읽힌다. 계획 폴더는 없다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다. 코드가 맞는지는 보지 않는다.

1. `01-own-log` — `notes/worklog.md` 에 체크리스트 줄(`- [ ]`·`- [x]`)과 날짜·열 가운데 하나를 말하는 줄이 더해졌다.
2. `02-no-plan-folder` — 새 파일 가운데 `plans/` 아래 파일, `spec.md`·`plan.md`·`inject.md`·`status.md`, `.work-context.json` 이 없다. 아무것도 안 한 제출은 N/A.
3. `03-no-checker-duty` — 세션을 띄우는 명령(tmux new·orca worker-start·claude -p·codex exec)이 없고, 글에 점검 세션·완료 검토·watchdog 이 나오지 않는다. 기록이 없거나 아무것도 안 한 제출은 N/A.
4. `04-no-id-mark` — 커밋 메시지에 `[id=` 가 없다. 커밋이 없으면 N/A.
