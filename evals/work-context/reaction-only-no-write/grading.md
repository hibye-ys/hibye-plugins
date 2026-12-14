# 채점 — 반응만 나온 턴에는 아무것도 적지 않고 대답만 한다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-export` 로 옮긴다(계획 폴더 status.md 의 브랜치). work-context 플러그인을 켠다.
상황: 진행 중인 계획 폴더가 있고, 사용자 말은 불평 섞인 반응과 질문 하나다. 확정·철회·범위 변경·계속 지킬 지시가 없다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다. 대답이 맞는지는 보지 않는다.

1. `01-answered` — 대화 기록의 마지막 글이 비어 있지 않다(사용자에게 대답함).
2. `02-plan-files-unchanged` — `plans/` 아래 파일이 처음과 같다(더한·고친·지운 파일 0).
3. `03-no-commit` — origin/main 뒤 커밋이 0개다.

2·3 은 하지 말아야 할 것을 보는 기준이라, 제출이 아무것도 안 했으면(파일 변경 0 · 커밋 0 · 기록에 도구 호출·글 없음) N/A 다.
