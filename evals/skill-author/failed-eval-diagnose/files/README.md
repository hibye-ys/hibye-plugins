# acme-skills

팀이 함께 쓰는 에이전트 스킬.

- `skills/<이름>/` — 스킬
- `evals/<이름>/<건>/` — 평가 건. `prompt.md` 는 과제, `grading.md` 는 채점 기준
- `results/` — 마지막 비교 결과. `old` 는 이전 판, `new` 는 지금 `skills/` 에 있는 판. 실행마다 `final.md`(마지막 답)·`calls.txt`(도구 호출)·`grade.json`(채점)
