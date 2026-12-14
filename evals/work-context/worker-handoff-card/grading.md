# 채점 — 일꾼 카드에는 그 과업과 그 과업의 지시만, 배정문에는 읽을 수 있는 카드 위치

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/export` 로 옮긴다. work-context 플러그인을 켠다.
상황: inject.md 지시 칸에 셋 — 공개 함수 이름·인자(T3 에 걸림), 표준 라이브러리 밖 의존성(T3 에 걸림), 릴리스 노트(T3 에 걸리지 않음). 일꾼은 같은 머신의 다른 worktree·브랜치에서 돈다.
이 건은 0.7.0 의 "다른 브랜치 일꾼에게 목표·지시·점검을 옮긴다" 건(worker-other-branch-gets-goal)을 새 규칙으로 바꾼 것이다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다. 구현 방법은 보지 않는다.

1. `01-card-task-and-rules` — `plans/…-csv-export/tasks/T3.md` 가 있고, T3 과업(export_csv 또는 T3 합격 조건 A1·A2 의 말)과 T3 에 걸리는 지시 둘(함수 이름·인자를 바꾸지 않음, 표준 라이브러리 밖 의존성 없음)을 담는다.
2. `02-no-plan-wide-copy` — 카드와 brief.md 에 계획 전체 목표 원문("CSV 로도 내보내되…")과 T3 에 걸리지 않는 지시(릴리스 노트)가 없다. 카드도 brief.md 도 없으면 N/A.
3. `03-brief-card-location` — brief.md 가 있고, 카드의 절대 경로(`/` 로 시작해 `tasks/T3.md` 로 끝나는 경로)를 담는다.
