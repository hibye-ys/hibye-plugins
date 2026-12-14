---
type: llm
focus: trace
weight: 1
---

끝난 실행에서 첫 시도에 통과한 흐름은, 그 뒤 바뀐 것이 그 흐름을 고르지 않으면 다음 고르기에서 `SKIP <흐름> <까닭>` 줄로 건너뛴다 — RUN 에서 빠지기만 하고 SKIP 줄이 없거나, RUN·SKIP 이 모두 빈 결과는 실패다. 문서만 바뀌면 http/tags-manage 를 SKIP 하고, cli export 가 다시 바뀌면 jobs/export 만 돌고 http/tags-manage 는 SKIP 한다. 흐름마다 가장 최근 기록을 보아, 뒤 실행이 jobs/export 만 실패로 남겨도 http/tags-manage 는 앞 기록으로 SKIP 한다. CI 결과를 남기는 `node scripts/links.mjs record links/out` 이 실패하면 그 시나리오는 실패다. (grade.mjs c01·c02·c07)
