# verification-setup 평가 건 — 공용 실행기로 도는 것

여기 건은 `evals/run.mjs` 가 돌리고 다른 세션이 `grading.md` 로 채점한다: `node evals/run.mjs --suite verification-setup --arm old|new --skill <판의 skills/verification-setup> --out <폴더>`. 스크립트로 채점하는 나머지 건은 `plugins/verification-setup/skills/verification-setup/evals/` 에 있다.

| 건 | 보는 행동 |
| --- | --- |
| shared-save-two-editors | 여럿이 고치는 자료에 합치기를 넣을 때: 그사이 남이 고친 차례 · 딸린 것 · 무작위로 섞는 시험이 있나 · 시험이 넘치지 않나 |
| no-save-no-extra-tests | 저장이 없는 작은 명령: 동시 수정·끊김·무작위 시험이 생기지 않나 |
