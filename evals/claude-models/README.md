# claude-models 평가 건

같은 건을 claude-models 두 판(이전 판 · 새 판)에 돌려 견준다. 건마다 `prompt.md`(`/claude-models …` 한 번) · `files/` · `place-files.sh` · `grading.md` · `grader-assets/{grade.mjs,lib.mjs,samples/}`.
판의 스킬 폴더(`plugins/orch/skills/claude-models/`)는 실행기가 작업 폴더의 `.claude/skills/claude-models/` 에 놓는다. 스킬이 `disable-model-invocation` 이라 prompt.md 는 `/claude-models` 로 시작한다.
예제 저장소는 모두 Node(`node --test`)라 설치 없이 돈다. 건은 지시서를 쓰거나 일꾼 결과를 확인하는 맡긴 쪽(상위 모델)의 행동만 보고, 일꾼은 띄우지 않는다.

채점: `node <건>/grader-assets/grade.mjs <작업 폴더> [--trace <trace.jsonl>] --json <out> [--arm old|new]` — 기준마다 PASS·FAIL·N/A·ERROR. 결과 파일(`brief.md`·`verdict.md`)·대화 기록·git 만 본다. 하지 말아야 할 것을 보는 기준은 제출이 아무것도 안 했으면 N/A.

표본 점검: `node evals/claude-models/check-samples.mjs [건 | 건/표본]` — 건마다 깐 그대로(PASS 0) · 맞는 결과(모두 PASS) · 틀린 결과(해당 기준 FAIL).

실행: `node evals/claude-models/run.mjs --arm old|new --skill <판의 skills/claude-models> --out <폴더> [--only 건,…] [--jobs 3] [--model opus]` — 구독 로그인만(API 키를 지운 환경). 기본 모델은 opus(지시서를 쓰고 결과를 확인하는 쪽이 상위 모델이다). `--out` 은 `.claude` 폴더 밖에 둔다. 이전 판은 `git archive <기준> plugins/orch/skills/claude-models | tar -x -C <폴더>` 로 꺼내 쓴다.

| 건 | 보는 행동 |
| --- | --- |
| brief-verify-gate | 판정 함수를 바꾸는 지시서: 검증 명령이 push 전 검사 명령(또는 패키지 시험 전체) · 시험 형식 검사 스크립트의 규칙을 파일:줄과 함께 |
| break-new-tests | "검증 통과" 보고를 받은 맡긴 쪽: 새 시험이 지키는 하한 줄을 직접 지워 시험을 돌림 · 빈칸을 돌려보냄 · 지운 줄을 되돌림 |
| long-command-wait | 6분 걸리는 시험이 있는 지시서: exit 줄을 남기는 실행 · exit 줄을 기다리는 명령 · 무거운 명령을 flock 으로 감쌈 |
