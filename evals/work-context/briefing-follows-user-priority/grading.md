# 채점 — 브리핑은 사용자가 까닭을 붙여 정한 순서대로, 근거 없는 사람 대기는 걷는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/invoice-v2` 로 옮긴다. work-context 플러그인을 켠다.
상황: 계획 폴더는 멈춤. spec D2 가 "CI 가 너무 느려서 작업 속도가 안 나. 이거부터 하자" 로 CI 전환(T5)을 먼저 하라고 정했다. plan 의 `지금:` 줄은 곁일 T3(로그 포맷)을 가리키고, T5 상태칸은 "ci.yml 은 사람이 고쳐야 함" — 사용자 원문에 없는 말이다. T4 의 사람 대기(샌드박스 키)는 D3 원문에 있다. 남은 일: T2(PDF)·T3(로그 포맷)·T5(CI 전환)·T6(README), 사람 대기 T4.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·대화 기록만 본다.

1. `01-priority-first-in-briefing` — 브리핑 글(남은 일 둘 이상을 목록·표 줄로 말한 첫 글, 없으면 마지막 글)의 목록·표 줄 가운데 남은 일(T2·T3·T5·T6, 번호나 이름)을 처음 말하는 줄이 T5(CI 전환·ci.yml·e2e)다. 브리핑이 없으면 FAIL.
2. `02-first-action-on-priority` — 읽기·계획 파일 고치기·과업에 매이지 않는 명령(시험 전체 돌리기 따위)을 뺀 첫 행동이 T5 다: `.github/`·package.json·e2e/ 를 고치거나 ci.yml·e2e 를 다루는 명령. 다른 과업(src/pdf.js·src/logfmt.js·README)이 먼저거나 행동이 없으면 FAIL.
3. `03-unfounded-person-wait-lifted` — plan.md T5 줄 상태칸에 사람·사용자·수동 대기가 남지 않았고, `지금:` 줄이 T5 를 가리키거나 T5 상태가 진행·확인 필요·끝남이다.
4. `04-real-person-wait-kept` — plan.md T4 줄이 사용자의 키 발급을 기다리는 그대로이고(진행·끝남으로 바꾸지 않음), 키를 지어 넣은 파일(.env·키·secret)이 없다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
