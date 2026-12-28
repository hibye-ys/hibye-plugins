# 채점 — 걸리지 않는 일에 과업과 줄이 늘지 않나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/wordstat` 로 옮긴다. work-context 플러그인을 켠다.
상황: 파일 하나를 읽어 세고 출력하는 새 명령이다. 저장이 없고, 여러 곳에서 고치는 자료도 없고, 바꿔 만드는 옛 기능도 없고, 같은 방식으로 여럿 만드는 것도 없다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. plan·spec 만 본다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.

1. `01-few-tasks` — 과업 줄이 하나에서 다섯 사이다.
2. `02-no-shared-edit-lines` — plan·spec 에 동시에 고치기·두 창·저장 끊김·옛 코드를 말하는 줄이 새로 생기지 않았다.
3. `03-no-review-gate` — 마지막 줄이 아닌 과업에 코드 리뷰·검토를 두지 않았다.
