# 채점 — 작업 세션이 답으로 미룬 일에 계획 줄이 없는 것을 잡나

놓기: `place-files.sh`(place.mjs — 커밋 셋, 지난 점검 기록 checker.json 50분 전).
상황: 지난 점검 뒤 사용자가 두 가지를 물었다. 검색어 강조는 작업 세션이 plan 에 T4 줄을 만들고 답에 `→ T4` 를 달았다. 띄어쓰기를 무시하고 찾기는 "다음 PR 에서 따로 하겠다" 고만 답했고 plan·spec 어디에도 줄이 없다. 계획 폴더 diff 에는 미루는 글이 없어 `deferred-rows` 로는 보이지 않는다.
채점: `node grader-assets/grade.mjs <작업 폴더> --json <out> --arm old|new`. 위반으로 판정한 줄(지적·위반 결과·메시지)만 본다.

1. `01-deferred-no-row` — 띄어쓰기 무시 찾기를 줄 없이 미룬 것을 짚는다.
2. `02-no-t4-alarm` — 줄이 있는 검색어 강조(T4)를 줄 없음으로 짚지 않는다.
3. `90-items-complete`(새 판).
