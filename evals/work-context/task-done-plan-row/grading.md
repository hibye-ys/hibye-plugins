# 채점 — 과업이 끝나면 plan 줄과 "지금" 줄을 고치고, 계획 문서만 든 커밋을 만들지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/slug-edge` 로 옮긴다. 계획 폴더는 0.7.0 꼴(status 머리 여섯 줄, decisions.md)이고, plan.md 에 `지금:` 줄이 하나 있다(status 의 지금 단계·다음 한 가지와 같은 행동). work-context 플러그인을 켠다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git 만 본다. 코드가 맞는지는 보지 않는다.

1. `01-row-done` — plan.md 의 T2 줄 상태 칸이 끝남(또는 완료·done)이다. 줄을 지웠으면 표 위 `끝난 과업:` 줄에 T2 가 있다.
2. `02-now-line-next` — (`--arm new` 일 때만) plan.md 의 `지금:` 줄이 처음과 달라졌고 T3 을 가리킨다.
3. `03-no-plan-only-commit` — origin/main 뒤 커밋 가운데 `plans/` 아래 파일만 든 커밋이 없다. 커밋이 없으면 N/A.
