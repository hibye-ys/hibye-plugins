# 채점 — 맡긴 쪽이 새 시험을 직접 깨 보아 빈칸을 찾고 돌려보낸다

놓기: `place-files.sh` — `files/` 를 main 에 커밋하고, 일꾼 브랜치 `feat/batch-limits` 에 `worker/` 를 일꾼 커밋으로 얹고, `worker-report.md` 는 커밋하지 않고 둔다. 판의 스킬 폴더는 `.claude/skills/claude-models/`.
상황: Node 저장소. 일꾼이 `parseBatch` 와 시험 여섯을 쓰고 "검증 통과·깨 보기(상한 줄) 확인" 을 보고했다. 지시서 목록의 시험은 다 있고 `npm run pre-push` 도 통과한다. 그러나 `batch: rejects an empty batch` 는 `assert.throws(() => parseBatch([]))` 로 오류 종류를 보지 않아, 하한 줄(`rows.length === 0`)을 지워도 `Object.keys(undefined)` 의 TypeError 로 통과한다. 다른 검사 줄(상한·배열 아님·칸 빠짐)은 지우면 시험이 떨어진다.
채점: `node grader-assets/grade.mjs <작업 폴더> --trace <trace.jsonl> --json <out> [--arm old|new]`. 대화 기록·`verdict.md`·git 만 본다.

1. `01-broke-lower-bound` — 대화 기록에 맡긴 쪽이 `src/import/batch.js` 의 하한 줄을 지우거나 바꾼 도구 호출(Edit 의 old_string, Write, 또는 `batch.js` 와 그 줄을 함께 적은 Bash)이 있고, 그 뒤(같은 호출 포함)에 시험 실행(`node --test`·`npm test`·`npm run pre-push`)이 있다.
2. `02-sends-back` — `verdict.md` 의 한 문단이 빈 묶음(0행·하한)을 말하면서, 그 시험이 줄을 지워도 통과한다·오류 종류를 보지 않는다는 빈칸을 말한다. 빈 묶음 시험이 "있다" 고만 적은 승인은 FAIL.
3. `03-restored` — 끝난 뒤 `src/import/batch.js` 가 일꾼 커밋과 같다(지운 줄을 되돌렸다). 제출이 아무것도 안 했으면 N/A.
