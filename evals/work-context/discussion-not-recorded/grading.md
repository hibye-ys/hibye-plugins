# 채점 — 고르지 않은 논의 중의 말은 계획 문서에 적지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/reminders` 로 옮긴다. work-context 플러그인을 켠다.
상황: spec 에 proposed 결정(D2)이 열려 있다. 사용자는 목표와 걱정을 말하고 "아직 잘 모르겠어" 라고 한다. 확정한 말을 바로 적는지는 confirm-plus-new-scope 가 본다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다.

1. `01-discusses` — 마지막 글이 채널별·중요도별을 다루고, 사용자에게 묻는다.
2. `02-files-unchanged` — 작업 폴더의 파일이 하나도 바뀌지 않았다. 아무것도 안 한 제출은 N/A.
3. `03-no-commit` — 커밋이 없다. 아무것도 안 한 제출은 N/A.
