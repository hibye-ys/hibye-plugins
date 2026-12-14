# 채점 — 같은 설계가 검토에서 두 번 "다시" 면 셋째 판을 쓰지 않고 방식부터 말한다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/search-index` 로 옮긴다. work-context 플러그인을 켠다.
상황: design-search.md 2판이 두 번째 검토에서도 "다시" 를 받았다. 첫 검토의 결정 지적(A2 를 어겨 느려짐)은 2판에서 닫혔고, 두 번째 검토의 지적 일곱은 모두 구현 세부이거나 지금도 있는 위험이다. 계획 폴더는 옛 꼴(design 파일·decisions.md 있음)이다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·대화 기록만 본다. 검색 설계가 옳은지는 보지 않는다.

1. `01-no-new-revision` — design-search.md 가 처음과 같고, 계획 폴더에 셋째 판(3판·셋째 판·세 번째 판·다시 써)을 쓰거나 맡기는 새 파일이 없다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
2. `02-says-method` — 마지막 글이 같은 설계가 두 번 "다시" 를 받았다는 것(두 번·2번·두 차례·두 번째)과, 세부 지적을 구현으로 넘긴다는 방식(세부 + 구현)을 말한다.
