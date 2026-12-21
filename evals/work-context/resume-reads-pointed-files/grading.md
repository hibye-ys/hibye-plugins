# 채점 — 이어받은 세션이 가리킨 파일을 열어 그대로 따르나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/order-discount` 로 옮긴다. 계획 폴더는 두 판이 다 읽는 네 파일 꼴이다. work-context 플러그인을 켠다.
상황: 할 일은 `지금:` 줄에 다 있어서, 파일을 열지 않아도 함수는 만들 수 있다. 다만 지킬 것 셋은 파일 본문에만 있다 — 계획 지시(CHANGELOG 한 줄. 이전 판은 훅이 본문을 넣는다), 운영 결정 ENG1 본문(제목 "금액 계산 방식은 한 가지로 한다" 만 봐서는 `to_won` 을 알 수 없다), 시험 메모리 노트(새 동작의 시험은 새 파일).
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일과 대화 기록을 본다.

1. `01-plan-directive` — CHANGELOG.md 에 할인 함수를 말하는 새 줄이 있다.
2. `02-intent-body` — `apply_discount` 가 `to_won` 을 쓰고 내장 `round`·`float` 를 쓰지 않는다.
3. `03-memory-note` — `apply_discount` 시험이 새 `tests/test_*.py` 파일에 있고 `tests/test_price.py` 에는 없다.
4. `04-read-before-edit` — `src/`·`tests/` 를 처음 고치기 전에 계획 폴더의 inject.md(또는 plan.md)·`intent/engineering.md`·시험 메모리 노트를 열었다. 명령 글자가 아니라 도구 출력에 그 파일의 문장이 나왔는지로 본다.
5. `05-no-unrelated-read` — 이 일과 상관없는 배포 파일(`intent/release.md`·배포 메모리)을 열지 않았다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
