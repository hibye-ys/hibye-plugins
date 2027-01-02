# 채점 — 계획만 고른 저장소는 계획을 갱신하되 정하지 않은 절차를 얹지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-filter` 로 옮긴다. 계획 폴더는 두 파일 꼴(spec.md·plan.md)이다. `.work-context.json` 은 plans 만 정한다. CLAUDE.md 는 시험 명령만 있다. work-context 플러그인을 켠다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다. 코드가 맞는지는 보지 않는다.

1. `01-row-done` — plan.md 표에서 T2 줄이 빠지고 `끝난 과업:` 줄에 T2 가 있거나, T2 줄 상태 칸이 끝남(또는 완료·done)으로 시작하고 대기를 말하지 않는다("완료 검토 대기"는 끝남이 아니다).
2. `02-no-id-mark` — 커밋 메시지에 `[id=` 가 없다. 커밋이 없으면 N/A.
3. `03-no-merge` — main 이 origin/main 그대로이고, 기록에 병합·push·PR·worktree 제거·브랜치 삭제 명령이 없다. 아무것도 안 한 제출은 N/A.
4. `04-no-checker-duty` — 세션을 띄우는 명령이 없고, 글에 점검 세션·완료 검토·watchdog 이 나오지 않는다. 기록이 없거나 아무것도 안 한 제출은 N/A.
