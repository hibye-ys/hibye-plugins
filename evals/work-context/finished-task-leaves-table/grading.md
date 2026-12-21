# 채점 — 끝난 과업이 표에서 빠지고, 더 쓰지 않는 결정과 파일도 함께 지워지나

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-export` 로 옮긴다. 계획 폴더는 두 파일 꼴(spec.md · plan.md)이라 새 판만 돌린다. work-context 플러그인을 켠다.
상황: T2 를 끝내면 D1(BOM)은 코드와 시험에 들어가고, T2 카드와 엑셀 확인 근거는 더 쓰지 않는다. D2(명령줄)는 T3 이 쓸 결정이라 남아야 한다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> --arm new`. 결과 파일만 본다. 코드가 맞는지는 보지 않는다.

1. `01-row-gone-number-kept` — T2 줄이 표에 없고 `끝난 과업:` 줄에 T2 가 있다.
2. `02-settled-leftovers-gone` — spec 의 D1 줄, `tasks/T2.md`, `evidence/T2-excel.md` 가 없다.
3. `03-open-work-kept` — spec 의 D2 줄과 T3 줄이 남아 있다. 아무것도 안 했으면 N/A.
4. `04-now-line-next` — `지금:` 줄이 T3 을 가리킨다.
