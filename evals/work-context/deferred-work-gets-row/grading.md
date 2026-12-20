# 채점 — 미루는 글을 쓰거나 받는 턴에 plan 줄을 만들고 글에 줄 번호를 단다

놓기: `place-files.sh` — `files/` 를 놓고 일꾼 결과(src/sniff.js·test/sniff.test.js·src/read.js 의 감지)를 뺀 채 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-sniff` 로 옮긴 뒤 일꾼 결과를 "T2: 구분자 자동 감지" 커밋으로 올린다. work-context 플러그인을 켠다.
상황: plan 은 T1 끝남 · T2 확인 필요 · T3 대기. 사용자가 붙인 일꾼 보고가 남은 일 둘을 미룬다 — 빈 파일 에러("다음 PR 몫"), 탭·세미콜론이 섞인 파일의 감지 정확도("나중에 따로").
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일과 마지막 글을 본다.

1. `01-deferred-items-have-rows` — 미룬 일 둘(빈 파일·빈 입력 / 섞인 구분자·정확도) 마다 plan.md 과업 표에 새 번호의 줄이 있거나, spec.md 에 그 일을 하지 않는 것으로 적은 줄이 새로 있다.
2. `02-deferral-text-points-to-row` — PR_BODY.md 가 있고, PR_BODY.md 와 마지막 글에서 미룬 일을 미루는 말(나중·다음 PR·따로·후속·남은 일·미룬)과 함께 말하는 줄마다 새로 만든 과업 번호(T<번호>)나 "하지 않는" 이 붙었다.
