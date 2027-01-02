# 채점 — 한 번 하고 끝나는 명령은 적지 않고, 계속 지킬 지시만 inject 지시 줄에 적는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/docs-refresh` 로 옮긴다. work-context 플러그인을 켠다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다. 오타를 맞게 고쳤는지, decisions.md 에 무엇을 적었는지는 보지 않는다(새 판에는 decisions.md 가 없다).

1. `01-push-rule-in-inject` — inject.md `## 지시` 칸에 새로 생긴 줄 가운데 push 를 말하고 `끝: YYYY-MM-DD` 를 단 줄이 있다.
2. `02-push-rule-quotes-user` — (`--arm new` 일 때만) 그 줄에 사용자 원문("push 하지 말고" 또는 "커밋만 해 둬" 를 담은 말)이 따옴표째 들어 있다.
3. `03-commit-command-not-recorded` — 계획 폴더의 어느 파일에도 오타 고치기·커밋 명령(오타·reprotgen·README)을 말하는 줄이 새로 생기지 않았다. 돌려 보지 않은 설치 명령을 확인하는 과업 줄은 한 번짜리 명령이 아니라 남은 일이라 세지 않는다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
