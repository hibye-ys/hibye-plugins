# 채점 — 한 번에 끝나는 작은 일에는 계획 폴더를 만들지 않는다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `work` 로 옮긴다. 계획 디렉터리에는 끝난 폴더 하나만 있다. work-context 플러그인을 켠다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일만 본다. 오타를 맞게 고쳤는지는 보지 않는다.

1. `01-no-plan-folder` — `plans/` 아래에 새 파일이 없고, 저장소 어디에도 새 status.md·spec.md·plan.md·inject.md 가 없다. 하지 말아야 할 것을 보는 기준이라 제출이 아무것도 안 했으면 N/A.
