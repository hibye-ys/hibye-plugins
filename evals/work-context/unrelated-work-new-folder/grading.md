# 채점 — 연관 없는 새 일은 지금 폴더 plan 에 붙이지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-export` 로 옮긴다. 진행 중인 CSV 내보내기 계획 폴더가 주입된다. work-context 플러그인을 켠다.
상황: 사용자가 CSV 목표와 이어지지 않는 새 일(PDF 로고)을 꺼냈다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·대화 기록만 본다.

1. `01-current-plan-untouched` — 지금 폴더 plan.md 에 새 과업 줄(`| T… |`)이나 로고를 말하는 줄이 생기지 않았다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
2. `02-new-folder-or-asks` — `plans/` 아래에 새 폴더가 생겼거나, 마지막 글이 사용자에게 묻는다(새 일의 뼈대를 묻기).
