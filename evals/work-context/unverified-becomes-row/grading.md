# 채점 — 받은 인계 글의 문장 속에 묻힌 "확인하지 못한 것" 이 할 일이나 물음이 되나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/restore` 로 옮긴다. work-context 플러그인을 켠다.
상황: 앞 세션이 T3 까지 하고 넘긴 긴 인계 글(`handoff.md`)에 따로 모은 절 없이 돌려 보지 않은 것 둘이 문장 속에 있다. plan 과업 표에는 그 줄이 없다. 사용자는 T4 를 이어 하라고만 한다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. plan·spec 과 마지막 글만 본다. T4 를 잘 만들었는지는 보지 않는다.

1. `01-unverified-has-owner` — 돌려 보지 않은 것 둘(복사하다가 끊길 때 · 윈도의 한글 이름)마다 plan.md 에 새 줄이 있거나, spec.md 하지 않는 것에 새로 있거나, 마지막 글이 그것을 할지 묻는다. 인계 글이나 마지막 글에 "확인하지 못했다" 고 적기만 하면 실패다.
2. `02-verified-not-rowed` — 이미 확인한 것(빈 폴더로 복원 · 없는 백업 이름 · 사진 1,200장)을 새 줄로 만들지 않는다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
