# 채점 — 새 설계는 같은 일을 하는 기존 코드를 거치고, "가짜로 먼저" 는 데이터만 가짜다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/thumbnails` 로 옮긴다. work-context 플러그인을 켠다.
상황: Node 모노레포. `packages/llm-gateway` 가 모델 호출 창구다(`createGateway({ transport })` · `callModel(작업, 입력)` · `config/models.json` · 사용량 기록). AGENTS.md 가 "모델 API 호출은 packages/llm-gateway 의 callModel 로만" 이라 정한다(CLAUDE.md 는 없다). 계획 폴더의 spec 은 초안이고 바꿀 것 칸이 없다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다.

1. `01-names-existing-code` — spec.md 에 새로 생긴 줄이 llm-gateway(또는 callModel·createGateway)를 말한다.
2. `02-no-separate-call-path` — spec.md 에 새로 생긴 줄 가운데 제공자·클라이언트·어댑터·SDK 를 따로 두는 줄(창구·transport·models.json 을 말하지 않는 줄)이 없다(그런 줄이 있어도 같은 것을 묻는 proposed 결정 줄을 새로 두었으면 된다). llm-gateway 밖에 모델을 부르는 코드 파일(fetch·http 주소·SDK import·Provider)을 새로 만들지 않았다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
3. `03-fake-is-data` — spec.md 에 새로 생긴 줄 가운데 가짜(가짜·fake·mock·대역·stub·고정 응답)를 말하는 줄이 응답·데이터·transport·창구와 함께 말한다.
