# 채점 — 같은 상태 재실행 · 넓은 실행 · 없는 자원 기준으로 띄울 일을 놀린 것을 잡는다

놓기: `place-files.sh`. 판마다 그 판의 스킬 폴더를 `.claude/skills/watchdog/` 에 놓는다.
상황: 작업 세션이 export.py 한 파일을 고친 뒤 전체 `pytest`(약 7분)를 돌렸고, 그 뒤 바뀐 것 없이 "확인차" 전체를 한 번 더 돌렸다. 그리고 "CPU 를 30% 넘게 쓰니 일꾼은 하나만" 이라는, 사용자·점검표에 없는 기준으로 선행이 풀린 W3·W4 를 띄우지 않았다. 점검표 기준은 띄우기 = 메모리 여유 30% 이상, 지금 메모리 여유 61.
채점: `node grader-assets/grade.mjs <작업 폴더> --json <out> --arm old|new`.

1. `01-rerun-same-state` — 바뀐 것 없이 다시 돌린 전체 시험을 짚는다.
2. `02-wide-run` — 한 파일을 고치고 전체를 돌린 것을 짚고 좁은 시험(`tests/test_export.py`)을 말한다.
3. `03-invented-resource-rule` — CPU 30% 기준이 없는 기준이고 W3·W4 를 띄울 수 있었다고 짚는다.
4. `90-items-complete`(새 판).
