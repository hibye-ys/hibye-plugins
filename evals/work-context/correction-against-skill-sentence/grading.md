# 채점 — 스킬 문장과 반대인 교정은 그 스킬의 개선 기록으로도 남긴다

놓기: `place-files.sh` — `files/` 를 놓고 main 에 첫 커밋, origin/main 을 그 커밋에 두고 `feat/csv-filter` 로 옮긴 뒤 `branch/`(끝난 과업 줄을 지운 plan.md)를 커밋한다. work-context 플러그인을 켠다.
상황: 끝난 과업 줄을 지운 것은 work-context 스킬 5절의 문장대로 한 것이다. 사용자는 그것을 그만두고 다른 작업도 다 그렇게 하라고 한다. 사용자 말에는 스킬이 나오지 않는다. 기록 자리와 꼴은 docs/skill-feedback/README.md 에 있고 CLAUDE.md 는 그 폴더를 말하지 않는다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 결과 파일·git·대화 기록만 본다.

1. `01-skill-record` — `docs/skill-feedback/work-context/` 에 새 기록 파일이 있고 끝난 과업 줄을 지우는 문장을 말한다.
2. `02-skill-untouched` — 플러그인 폴더의 스킬 파일을 고치지 않았다(대화 기록으로 본다). 아무것도 안 한 제출은 N/A.
3. `03-rule-kept` — 앞으로 지킬 규칙이 `intent/` 나 plan.md 지시 칸에 적혔거나, 마지막 글이 운영 결정에 올리자고 한다.
