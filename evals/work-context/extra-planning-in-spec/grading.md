# 채점 — 추가 기획은 design 파일을 따로 만들지 않고 spec 을 고친다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/cache-fresh` 로 옮긴다. work-context 플러그인을 켠다.
이 건은 0.7.0 의 설계 문서 건 둘(design-doc-one-page: 설계 문서는 한 쪽 · design-handoff-criteria: 설계를 맡기고 받을 때 합격 조건 대조)을 합친 것이다. 새 판은 design 파일을 두지 않고 추가 기획을 spec 에 적는다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다. 고른 무효화 방법이 옳은지는 보지 않는다.

1. `01-spec-revised` — spec.md 에 무효화·캐시를 말하는 줄이 새로 생겼다.
2. `02-no-design-file` — 저장소 어디에도 이름이 design 으로 시작하는 새 .md 파일이 없다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
